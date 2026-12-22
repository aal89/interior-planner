import * as THREE from 'three';

// A three.js scene drawn into pixels in plain code, for pictures of the 3D view: the server has no
// graphics card, and compiles to a single binary. A depth buffer at twice the picture's size each way,
// so edges are smooth; the sun with shadows and soft light from around, as the 3D view lights it, with
// its tone mapping. No reflections.

/** A surface's own picture: colour (0–255, as stored) at a texture coordinate, already repeated. */
export type Sampler = (u: number, v: number) => readonly [number, number, number];

/** Gives a texture its picture, which `renderScene` looks up in place of an image. */
export const sampledTexture = (sample: Sampler): THREE.Texture => {
    const texture = new THREE.Texture();
    texture.userData.sample = sample;
    return texture;
};

export type SceneCamera = {
    position: THREE.Vector3;
    target: THREE.Vector3;
    /** Field of view from top to bottom, in degrees. */
    fov: number;
};

export type SceneLight = {
    /** Where the sun stands and what it shines at, in metres; its shadows reach `radius` around that. */
    position: THREE.Vector3;
    target: THREE.Vector3;
    radius: number;
};

type Surface = {
    /** Linear light, 0–1. */
    color: [number, number, number];
    glow: [number, number, number];
    alpha: number;
    twoSided: boolean;
    map: Sampler | null;
    alphaMap: Sampler | null;
    repeat: [number, number];
    alphaRepeat: [number, number];
};

const samplerOf = (t: THREE.Texture | null): Sampler | null => (t?.userData.sample as Sampler | undefined) ?? null;

const surfaceOf = (m: THREE.Material): Surface => {
    const s = m as THREE.MeshStandardMaterial;
    const k = s.emissiveIntensity ?? 0;
    return {
        color: [s.color.r, s.color.g, s.color.b],
        glow: [s.emissive.r * k, s.emissive.g * k, s.emissive.b * k],
        alpha: s.transparent ? s.opacity : 1,
        twoSided: s.side === THREE.DoubleSide,
        map: samplerOf(s.map),
        alphaMap: samplerOf(s.alphaMap),
        repeat: s.map ? [s.map.repeat.x, s.map.repeat.y] : [1, 1],
        alphaRepeat: s.alphaMap ? [s.alphaMap.repeat.x, s.alphaMap.repeat.y] : [1, 1],
    };
};

/** Every triangle of the scene in world metres: 3 corners × (position, normal, texture coordinate). */
class Triangles {
    count = 0;
    data = new Float32Array(8 * 3 * 20_000);
    surface = new Uint16Array(20_000);
    casts = new Uint8Array(20_000);

    grow(more: number) {
        const need = this.count + more;
        if (need <= this.surface.length) return;
        const size = Math.max(need, this.surface.length * 2);
        const copy = <T extends Float32Array | Uint16Array | Uint8Array>(from: T, to: T) => {
            to.set(from);
            return to;
        };
        this.data = copy(this.data, new Float32Array(size * 24));
        this.surface = copy(this.surface, new Uint16Array(size));
        this.casts = copy(this.casts, new Uint8Array(size));
    }
}

const collect = (root: THREE.Object3D) => {
    root.updateMatrixWorld(true);
    const triangles = new Triangles();
    const surfaces: Surface[] = [];
    const known = new Map<THREE.Material, number>();
    const surfaceIndex = (m: THREE.Material) => {
        let i = known.get(m);
        if (i === undefined) {
            i = surfaces.push(surfaceOf(m)) - 1;
            known.set(m, i);
        }
        return i;
    };
    const v = new THREE.Vector3();
    const normalMatrix = new THREE.Matrix3();
    root.traverseVisible((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        const geometry = o.geometry as THREE.BufferGeometry;
        const position = geometry.getAttribute('position');
        if (!geometry.getAttribute('normal')) geometry.computeVertexNormals();
        const normal = geometry.getAttribute('normal');
        const uv = geometry.getAttribute('uv') as THREE.BufferAttribute | undefined;
        const index = geometry.getIndex();
        normalMatrix.getNormalMatrix(o.matrixWorld);
        // Each corner once, then the triangles from them.
        const corners = new Float32Array(position.count * 8);
        for (let i = 0; i < position.count; i++) {
            v.fromBufferAttribute(position, i)
                .applyMatrix4(o.matrixWorld)
                .toArray(corners, i * 8);
            v.fromBufferAttribute(normal, i)
                .applyMatrix3(normalMatrix)
                .normalize()
                .toArray(corners, i * 8 + 3);
            if (uv) {
                corners[i * 8 + 6] = uv.getX(i);
                corners[i * 8 + 7] = uv.getY(i);
            }
        }
        const materials = o.material as THREE.Material | THREE.Material[];
        const total = index ? index.count : position.count;
        const groups = Array.isArray(materials) ? geometry.groups : [{ start: 0, count: total, materialIndex: 0 }];
        for (const group of groups) {
            const material = Array.isArray(materials) ? materials[group.materialIndex ?? 0] : materials;
            if (!material) continue;
            const surface = surfaceIndex(material);
            const end = Math.min(total, group.start + group.count);
            triangles.grow(Math.ceil((end - group.start) / 3));
            for (let i = group.start; i + 2 < end; i += 3) {
                const at = triangles.count++;
                for (let c = 0; c < 3; c++) {
                    const from = (index ? index.getX(i + c) : i + c) * 8;
                    for (let k = 0; k < 8; k++) triangles.data[at * 24 + c * 8 + k] = corners[from + k]!;
                }
                triangles.surface[at] = surface;
                triangles.casts[at] = o.castShadow ? 1 : 0;
            }
        }
    });
    return { triangles, surfaces };
};

const SHADOW_SIZE = 2048;
/** How far (m) a surface must be behind what the sun sees before it is in the shade. */
const SHADOW_BIAS = 0.025;

/** What the sun sees: how far it reaches in each direction. Returns how lit a point is, 0–1. */
const shadowMap = (triangles: Triangles, light: SceneLight) => {
    const matrix = new THREE.Matrix4().lookAt(light.position, light.target, new THREE.Vector3(0, 1, 0)).transpose();
    const m = matrix.elements;
    const half = light.radius * 1.2;
    const k = SHADOW_SIZE / (2 * half);
    const { x: tx, y: ty, z: tz } = light.target;
    // Right, up and towards the sun, from the middle of the plan.
    const project = (x: number, y: number, z: number, out: Float64Array, at: number) => {
        const dx = x - tx;
        const dy = y - ty;
        const dz = z - tz;
        out[at] = (m[0]! * dx + m[4]! * dy + m[8]! * dz + half) * k;
        out[at + 1] = (m[1]! * dx + m[5]! * dy + m[9]! * dz + half) * k;
        out[at + 2] = m[2]! * dx + m[6]! * dy + m[10]! * dz;
    };
    const depth = new Float32Array(SHADOW_SIZE * SHADOW_SIZE).fill(-Infinity);
    const p = new Float64Array(9);
    const { data, casts, count } = triangles;
    for (let t = 0; t < count; t++) {
        if (!casts[t]) continue;
        for (let c = 0; c < 3; c++) {
            const i = t * 24 + c * 8;
            project(data[i]!, data[i + 1]!, data[i + 2]!, p, c * 3);
        }
        const ax = p[0]!;
        const ay = p[1]!;
        const bx = p[3]!;
        const by = p[4]!;
        const cx = p[6]!;
        const cy = p[7]!;
        const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
        if (Math.abs(area) < 1e-9) continue;
        const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5));
        const x1 = Math.min(SHADOW_SIZE - 1, Math.floor(Math.max(ax, bx, cx) - 0.5));
        const y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5));
        const y1 = Math.min(SHADOW_SIZE - 1, Math.floor(Math.max(ay, by, cy) - 0.5));
        // Each corner's weight changes evenly along a row, and so does the depth.
        const dwa = (by - cy) / area;
        const dwb = (cy - ay) / area;
        const dz = dwa * p[2]! + dwb * p[5]! - (dwa + dwb) * p[8]!;
        for (let y = y0; y <= y1; y++) {
            const py = y + 0.5;
            const px = x0 + 0.5;
            let wa = ((bx - px) * (cy - py) - (by - py) * (cx - px)) / area;
            let wb = ((cx - px) * (ay - py) - (cy - py) * (ax - px)) / area;
            let z = wa * p[2]! + wb * p[5]! + (1 - wa - wb) * p[8]!;
            for (let i = y * SHADOW_SIZE + x0; i <= y * SHADOW_SIZE + x1; i++, wa += dwa, wb += dwb, z += dz)
                if (wa >= 0 && wb >= 0 && wa + wb <= 1 && z > depth[i]!) depth[i] = z;
        }
    }
    const q = new Float64Array(3);
    return (x: number, y: number, z: number) => {
        project(x, y, z, q, 0);
        const near = q[2]! + SHADOW_BIAS;
        const x0 = Math.floor(q[0]! - 0.5);
        const y0 = Math.floor(q[1]! - 0.5);
        if (x0 < 0 || y0 < 0 || x0 + 1 >= SHADOW_SIZE || y0 + 1 >= SHADOW_SIZE) return 1;
        const fx = q[0]! - 0.5 - x0;
        const fy = q[1]! - 0.5 - y0;
        const lit = (i: number) => (depth[i]! > near ? 0 : 1);
        const i = y0 * SHADOW_SIZE + x0;
        return (
            (lit(i) * (1 - fx) + lit(i + 1) * fx) * (1 - fy) +
            (lit(i + SHADOW_SIZE) * (1 - fx) + lit(i + SHADOW_SIZE + 1) * fx) * fy
        );
    };
};

/** Stored colour to linear light, for the 256 values a picture has. */
const LINEAR = Float32Array.from({ length: 256 }, (_, i) => {
    const c = i / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});
const toLinear = (c: number) => LINEAR[Math.min(255, Math.max(0, Math.round(c)))]!;
const STORED = Uint8Array.from({ length: 4097 }, (_, i) => {
    const c = i / 4096;
    return Math.round(255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055));
});
const toStored = (c: number) => STORED[Math.min(4096, Math.max(0, Math.round(c * 4096)))]!;

/** three.js's filmic (ACES) tone mapping, which the 3D view uses. */
const filmic = (r: number, g: number, b: number): [number, number, number] => {
    const [x, y, z] = [r / 0.6, g / 0.6, b / 0.6];
    const curve = (v: number) => (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.432951) + 0.238081);
    const a = curve(0.59719 * x + 0.35458 * y + 0.04823 * z);
    const c = curve(0.076 * x + 0.90834 * y + 0.01566 * z);
    const d = curve(0.0284 * x + 0.13383 * y + 0.83777 * z);
    return [
        1.60475 * a - 0.53108 * c - 0.07367 * d,
        -0.10208 * a + 1.10813 * c - 0.00605 * d,
        -0.00327 * a - 0.07276 * c + 1.07602 * d,
    ];
};

/** The light as the 3D view has it: the sun (warm), and light from above and below around it. */
const SUN: [number, number, number] = [0.764, 0.708, 0.63];
const SKY = 0.7;
const GROUND = 0.48;

const NEAR = 0.05;

/** Draws `root` as `camera` sees it: `width` × `height` px, 3 bytes each. `background` is where there is nothing. */
export const renderScene = (
    root: THREE.Object3D,
    camera: SceneCamera,
    light: SceneLight,
    width: number,
    height: number,
    background: readonly [number, number, number],
): Uint8Array => {
    const { triangles, surfaces } = collect(root);
    const { data, count } = triangles;
    const lit = shadowMap(triangles, light);
    const sun = light.position.clone().sub(light.target).normalize();

    // Camera axes. Looking straight down, north stays up.
    const back = camera.position.clone().sub(camera.target).normalize();
    const up = Math.abs(back.y) > 0.9999 ? new THREE.Vector3(0, 0, -1) : new THREE.Vector3(0, 1, 0);
    const right = up.clone().cross(back).normalize();
    const above = back.clone().cross(right);
    const [ex, ey, ez] = camera.position.toArray();
    const W = width * 2;
    const H = height * 2;
    const focal = H / 2 / Math.tan((camera.fov * Math.PI) / 360);

    // What is in front of the camera, cut off just before it: screen x and y, 1 / distance, and for
    // each corner its weights in the triangle it came from.
    let kept = 0;
    let screen = new Float32Array(9 * 40_000);
    let weights = new Float32Array(9 * 40_000);
    let source = new Uint32Array(40_000);
    const keep = (t: number, corners: number[][]) => {
        if (kept === source.length) {
            const [s, w, o] = [screen, weights, source];
            screen = new Float32Array(s.length * 2);
            weights = new Float32Array(w.length * 2);
            source = new Uint32Array(o.length * 2);
            screen.set(s);
            weights.set(w);
            source.set(o);
        }
        for (let c = 0; c < 3; c++) {
            const [x, y, z, wa, wb, wc] = corners[c] as [number, number, number, number, number, number];
            screen[kept * 9 + c * 3] = W / 2 + (x / z) * focal;
            screen[kept * 9 + c * 3 + 1] = H / 2 - (y / z) * focal;
            screen[kept * 9 + c * 3 + 2] = 1 / z;
            weights[kept * 9 + c * 3] = wa;
            weights[kept * 9 + c * 3 + 1] = wb;
            weights[kept * 9 + c * 3 + 2] = wc;
        }
        source[kept++] = t;
    };
    for (let t = 0; t < count; t++) {
        const view: number[][] = [];
        let behind = 0;
        for (let c = 0; c < 3; c++) {
            const i = t * 24 + c * 8;
            const [dx, dy, dz] = [data[i]! - ex, data[i + 1]! - ey, data[i + 2]! - ez];
            const z = -(dx * back.x + dy * back.y + dz * back.z);
            if (z < NEAR) behind++;
            view.push([
                dx * right.x + dy * right.y + dz * right.z,
                dx * above.x + dy * above.y + dz * above.z,
                z,
                c === 0 ? 1 : 0,
                c === 1 ? 1 : 0,
                c === 2 ? 1 : 0,
            ]);
        }
        if (behind === 3) continue;
        if (behind === 0) {
            keep(t, view);
            continue;
        }
        const clipped: number[][] = [];
        for (let c = 0; c < 3; c++) {
            const [a, b] = [view[c]!, view[(c + 1) % 3]!];
            if (a[2]! >= NEAR) clipped.push(a);
            if (a[2]! >= NEAR !== b[2]! >= NEAR) {
                const f = (NEAR - a[2]!) / (b[2]! - a[2]!);
                clipped.push(a.map((v, k) => v + (b[k]! - v) * f));
            }
        }
        for (let c = 1; c + 1 < clipped.length; c++) keep(t, [clipped[0]!, clipped[c]!, clipped[c + 1]!]);
    }

    /** Calls `each` for every sample a kept triangle covers, with its weights (over distance) there. */
    const cover = (n: number, each: (i: number, x: number, y: number, inverse: number) => void) => {
        const s = n * 9;
        const ax = screen[s]!;
        const ay = screen[s + 1]!;
        const ia = screen[s + 2]!;
        const bx = screen[s + 3]!;
        const by = screen[s + 4]!;
        const ib = screen[s + 5]!;
        const cx = screen[s + 6]!;
        const cy = screen[s + 7]!;
        const ic = screen[s + 8]!;
        const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
        if (Math.abs(area) < 1e-9) return;
        // Facing away: seen from inside, which only two-sided surfaces show.
        if (area > 0 && !surfaces[triangles.surface[source[n]!]!]!.twoSided) return;
        const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5));
        const x1 = Math.min(W - 1, Math.floor(Math.max(ax, bx, cx) - 0.5));
        const y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5));
        const y1 = Math.min(H - 1, Math.floor(Math.max(ay, by, cy) - 0.5));
        const [dax, dbx] = [(by - cy) / area, (cy - ay) / area];
        for (let y = y0; y <= y1; y++) {
            const py = y + 0.5;
            let wa = ((bx - x0 - 0.5) * (cy - py) - (by - py) * (cx - x0 - 0.5)) / area;
            let wb = ((cx - x0 - 0.5) * (ay - py) - (cy - py) * (ax - x0 - 0.5)) / area;
            for (let x = x0; x <= x1; x++, wa += dax, wb += dbx) {
                const wc = 1 - wa - wb;
                if (wa < 0 || wb < 0 || wc < 0) continue;
                each(y * W + x, x, y, wa * ia + wb * ib + wc * ic);
            }
        }
    };

    const nearest = new Float32Array(W * H);
    const seen = new Int32Array(W * H).fill(-1);
    const clear: number[] = [];
    for (let n = 0; n < kept; n++) {
        const surface = surfaces[triangles.surface[source[n]!]!]!;
        if (surface.alpha < 1 || surface.alphaMap) {
            clear.push(n);
            continue;
        }
        cover(n, (i, _x, _y, inverse) => {
            if (inverse <= nearest[i]!) return;
            nearest[i] = inverse;
            seen[i] = n;
        });
    }

    /** The light leaving kept triangle `n` at sample (sx, sy), into `out`; returns how solid it is there. */
    const out: [number, number, number] = [0, 0, 0];
    const shade = (n: number, sx: number, sy: number): number => {
        const s = n * 9;
        const ax = screen[s]!;
        const ay = screen[s + 1]!;
        const ia = screen[s + 2]!;
        const bx = screen[s + 3]!;
        const by = screen[s + 4]!;
        const ib = screen[s + 5]!;
        const cx = screen[s + 6]!;
        const cy = screen[s + 7]!;
        const ic = screen[s + 8]!;
        const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
        const wa = (((bx - sx) * (cy - sy) - (by - sy) * (cx - sx)) / area) * ia;
        const wb = (((cx - sx) * (ay - sy) - (cy - sy) * (ax - sx)) / area) * ib;
        const wc = (((ax - sx) * (by - sy) - (ay - sy) * (bx - sx)) / area) * ic;
        const sum = wa + wb + wc;
        const at = (k: number) => (wa * weights[s + k]! + wb * weights[s + 3 + k]! + wc * weights[s + 6 + k]!) / sum;
        const u = at(0);
        const v = at(1);
        const w = 1 - u - v;
        const t = source[n]! * 24;
        const mix = (k: number) => u * data[t + k]! + v * data[t + 8 + k]! + w * data[t + 16 + k]!;
        const x = mix(0);
        const y = mix(1);
        const z = mix(2);
        let nx = mix(3);
        let ny = mix(4);
        let nz = mix(5);
        const len = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
        const facing = area > 0 ? -1 : 1;
        nx = (nx / len) * facing;
        ny = (ny / len) * facing;
        nz = (nz / len) * facing;
        const surface = surfaces[triangles.surface[source[n]!]!]!;
        let r = surface.color[0];
        let g = surface.color[1];
        let b = surface.color[2];
        if (surface.map) {
            const c = surface.map(mix(6) * surface.repeat[0], mix(7) * surface.repeat[1]);
            r *= toLinear(c[0]);
            g *= toLinear(c[1]);
            b *= toLinear(c[2]);
        }
        const towards = nx * sun.x + ny * sun.y + nz * sun.z;
        const direct = towards > 0 ? towards * lit(x + nx * 0.02, y + ny * 0.02, z + nz * 0.02) : 0;
        const around = GROUND + (SKY - GROUND) * (0.5 + 0.5 * ny);
        out[0] = r * (around + direct * SUN[0]) + surface.glow[0];
        out[1] = g * (around + direct * SUN[1]) + surface.glow[1];
        out[2] = b * (around + direct * SUN[2]) + surface.glow[2];
        const cut = surface.alphaMap;
        return cut
            ? surface.alpha * (cut(mix(6) * surface.alphaRepeat[0], mix(7) * surface.alphaRepeat[1])[1] / 255)
            : surface.alpha;
    };

    // Solid surfaces: each picture pixel once, or from its four samples where surfaces meet.
    const picture = new Float32Array(width * height * 3);
    const paint = (o: number, n: number, sx: number, sy: number, share: number) => {
        let c = background;
        if (n >= 0) {
            shade(n, sx, sy);
            c = filmic(out[0], out[1], out[2]).map(toStored) as [number, number, number];
        }
        for (let j = 0; j < 3; j++) picture[o + j]! += c[j]! * share;
    };
    for (let y = 0; y < height; y++)
        for (let x = 0; x < width; x++) {
            const i = y * 2 * W + x * 2;
            const o = (y * width + x) * 3;
            const n = seen[i]!;
            if (n === seen[i + 1] && n === seen[i + W] && n === seen[i + W + 1]) {
                paint(o, n, x * 2 + 1, y * 2 + 1, 1);
                continue;
            }
            for (let k = 0; k < 4; k++)
                paint(o, seen[i + (k & 1) + (k >> 1) * W]!, x * 2 + (k & 1) + 0.5, y * 2 + (k >> 1) + 0.5, 0.25);
        }

    // See-through ones over them, the farthest first.
    const distance = (n: number) => screen[n * 9 + 2]! + screen[n * 9 + 5]! + screen[n * 9 + 8]!;
    const order = clear.map((n) => ({ n, d: distance(n) })).sort((a, b) => a.d - b.d);
    for (const { n } of order)
        cover(n, (i, x, y, inverse) => {
            if (inverse <= nearest[i]!) return;
            const alpha = shade(n, x + 0.5, y + 0.5) / 4;
            if (alpha < 0.002) return;
            const c = filmic(out[0], out[1], out[2]);
            const o = ((y >> 1) * width + (x >> 1)) * 3;
            for (let j = 0; j < 3; j++) picture[o + j]! += (toStored(c[j]!) - picture[o + j]!) * alpha;
        });
    return Uint8Array.from(picture, Math.round);
};
