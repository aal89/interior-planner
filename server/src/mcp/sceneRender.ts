import * as THREE from 'three';

// A three.js scene drawn into pixels in plain code, for pictures of the 3D view: the server has no
// graphics card, and compiles to a single binary. A depth buffer at twice the picture's size each way,
// so edges are smooth; the sun with shadows and soft light from around, as the 3D view lights it, with
// its tone mapping. No reflections.
//
// The website is served by the same process, on one thread and with little memory: the picture is drawn in
// strips, with buffers for one strip at a time, no objects are made per pixel, and every few milliseconds
// whatever else is waiting gets its turn.

/** A surface's own picture: colour (0–255, as stored) at a texture coordinate, already repeated. */
export type Sampler = (u: number, v: number) => readonly [number, number, number];

/** Gives a texture its picture, which `renderScene` looks up in place of an image. */
export const sampledTexture = (sample: Sampler): THREE.Texture => {
    const texture = new THREE.Texture();
    texture.userData.sample = sample;
    return texture;
};

/** Longest stretch of drawing (ms) before other requests get a turn. */
const STRETCH = 8;

/** Lets long work share the thread: `if (turns.due()) await turns.give()` inside its loops. */
export class Turns {
    private since = performance.now();
    due() {
        return performance.now() - this.since > STRETCH;
    }
    async give() {
        await new Promise<void>((resolve) => setImmediate(resolve));
        this.since = performance.now();
    }
}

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
type Triangles = { count: number; data: Float32Array; surface: Uint16Array; casts: Uint8Array };

const collect = async (root: THREE.Object3D, turns: Turns) => {
    root.updateMatrixWorld(true);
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

    // What each mesh draws, to make room for exactly that.
    type Part = { mesh: THREE.Mesh; material: THREE.Material; start: number; end: number };
    const parts: Part[] = [];
    let total = 0;
    root.traverseVisible((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        const geometry = o.geometry as THREE.BufferGeometry;
        const materials = o.material as THREE.Material | THREE.Material[];
        const length = (geometry.getIndex() ?? geometry.getAttribute('position')).count;
        const groups = Array.isArray(materials) ? geometry.groups : [{ start: 0, count: length, materialIndex: 0 }];
        for (const group of groups) {
            const material = Array.isArray(materials) ? materials[group.materialIndex ?? 0] : materials;
            if (!material) continue;
            const end = Math.min(length, group.start + group.count);
            total += Math.max(0, Math.floor((end - group.start) / 3));
            parts.push({ mesh: o, material, start: group.start, end });
        }
    });
    const triangles: Triangles = {
        count: 0,
        data: new Float32Array(total * 24),
        surface: new Uint16Array(total),
        casts: new Uint8Array(total),
    };

    const v = new THREE.Vector3();
    const normalMatrix = new THREE.Matrix3();
    let corners = new Float32Array(0);
    let last: THREE.Mesh | null = null;
    for (const { mesh, material, start, end } of parts) {
        const geometry = mesh.geometry as THREE.BufferGeometry;
        const index = geometry.getIndex();
        if (mesh !== last) {
            // Each corner once, then the triangles from them.
            last = mesh;
            const position = geometry.getAttribute('position');
            if (!geometry.getAttribute('normal')) geometry.computeVertexNormals();
            const normal = geometry.getAttribute('normal');
            const uv = geometry.getAttribute('uv') as THREE.BufferAttribute | undefined;
            normalMatrix.getNormalMatrix(mesh.matrixWorld);
            if (corners.length < position.count * 8) corners = new Float32Array(position.count * 8);
            for (let i = 0; i < position.count; i++) {
                if ((i & 1023) === 0 && turns.due()) await turns.give();
                v.fromBufferAttribute(position, i)
                    .applyMatrix4(mesh.matrixWorld)
                    .toArray(corners, i * 8);
                v.fromBufferAttribute(normal, i)
                    .applyMatrix3(normalMatrix)
                    .normalize()
                    .toArray(corners, i * 8 + 3);
                corners[i * 8 + 6] = uv ? uv.getX(i) : 0;
                corners[i * 8 + 7] = uv ? uv.getY(i) : 0;
            }
        }
        const surface = surfaceIndex(material);
        for (let i = start; i + 2 < end; i += 3) {
            const at = triangles.count++;
            if ((at & 1023) === 0 && turns.due()) await turns.give();
            for (let c = 0; c < 3; c++) {
                const from = (index ? index.getX(i + c) : i + c) * 8;
                for (let k = 0; k < 8; k++) triangles.data[at * 24 + c * 8 + k] = corners[from + k]!;
            }
            triangles.surface[at] = surface;
            triangles.casts[at] = mesh.castShadow ? 1 : 0;
        }
    }
    return { triangles, surfaces };
};

const SHADOW_SIZE = 2048;
/** How far (m) a surface must be behind what the sun sees before it is in the shade. */
const SHADOW_BIAS = 0.025;

/** What the sun sees: how far it reaches in each direction. Returns how lit a point is, 0–1. */
const shadowMap = async (triangles: Triangles, light: SceneLight, turns: Turns) => {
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
        if ((t & 63) === 0 && turns.due()) await turns.give();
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

/** Linear light to stored colour, in place: three.js's filmic (ACES) tone mapping, which the 3D view uses. */
const film = (v: number) => (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.432951) + 0.238081);
const develop = (c: [number, number, number]) => {
    const x = c[0] / 0.6;
    const y = c[1] / 0.6;
    const z = c[2] / 0.6;
    const r = film(0.59719 * x + 0.35458 * y + 0.04823 * z);
    const g = film(0.076 * x + 0.90834 * y + 0.01566 * z);
    const b = film(0.0284 * x + 0.13383 * y + 0.83777 * z);
    c[0] = toStored(1.60475 * r - 0.53108 * g - 0.07367 * b);
    c[1] = toStored(-0.10208 * r + 1.10813 * g - 0.00605 * b);
    c[2] = toStored(-0.00327 * r - 0.07276 * g + 1.07602 * b);
};

/** The light as the 3D view has it: the sun (warm), and light from above and below around it. */
const SUN: [number, number, number] = [0.764, 0.708, 0.63];
const SKY = 0.7;
const GROUND = 0.48;

const NEAR = 0.05;
/** The picture is drawn this many rows at a time. */
const STRIP = 80;

/**
 * Draws `root` as `camera` sees it into `into`: `width` × `height` px, 3 bytes each. `background` is where
 * there is nothing.
 */
export const renderScene = async (
    root: THREE.Object3D,
    camera: SceneCamera,
    light: SceneLight,
    { width, height, data: into }: { width: number; height: number; data: Uint8Array },
    background: readonly [number, number, number],
    turns: Turns,
): Promise<void> => {
    const { triangles, surfaces } = await collect(root, turns);
    const { data, count } = triangles;
    const lit = await shadowMap(triangles, light, turns);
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

    // What shows in the picture, cut off just before the camera: screen x and y and 1 / distance of each
    // corner. Of a triangle that was cut, also each corner's weights in the one it came from.
    let kept = 0;
    let screen = new Float32Array(9 * 8192);
    let source = new Uint32Array(8192);
    const cutWeights = new Map<number, number[]>();
    const clear: number[] = [];
    /** Keeps the triangle now in `screen` at `kept`, unless it covers nothing. Returns whether it did. */
    const keep = (t: number) => {
        const s = kept * 9;
        const ax = screen[s]!;
        const ay = screen[s + 1]!;
        const bx = screen[s + 3]!;
        const by = screen[s + 4]!;
        const cx = screen[s + 6]!;
        const cy = screen[s + 7]!;
        const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
        if (Math.abs(area) < 1e-9) return false;
        const surface = surfaces[triangles.surface[t]!]!;
        // Facing away: seen from inside, which only two-sided surfaces show.
        if (area > 0 && !surface.twoSided) return false;
        if (
            Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5)) > Math.min(W - 1, Math.floor(Math.max(ax, bx, cx) - 0.5))
        )
            return false;
        if (
            Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5)) > Math.min(H - 1, Math.floor(Math.max(ay, by, cy) - 0.5))
        )
            return false;
        if (surface.alpha < 1 || surface.alphaMap) clear.push(kept);
        source[kept++] = t;
        if (kept === source.length) {
            const [oldScreen, oldSource] = [screen, source];
            screen = new Float32Array(oldScreen.length * 2);
            source = new Uint32Array(oldSource.length * 2);
            screen.set(oldScreen);
            source.set(oldSource);
        }
        return true;
    };
    const put = (c: number, x: number, y: number, z: number) => {
        const s = kept * 9 + c * 3;
        screen[s] = W / 2 + (x / z) * focal;
        screen[s + 1] = H / 2 - (y / z) * focal;
        screen[s + 2] = 1 / z;
    };
    const view = new Float64Array(9);
    for (let t = 0; t < count; t++) {
        if ((t & 255) === 0 && turns.due()) await turns.give();
        let behind = 0;
        for (let c = 0; c < 3; c++) {
            const i = t * 24 + c * 8;
            const dx = data[i]! - ex;
            const dy = data[i + 1]! - ey;
            const dz = data[i + 2]! - ez;
            const z = -(dx * back.x + dy * back.y + dz * back.z);
            if (z < NEAR) behind++;
            view[c * 3] = dx * right.x + dy * right.y + dz * right.z;
            view[c * 3 + 1] = dx * above.x + dy * above.y + dz * above.z;
            view[c * 3 + 2] = z;
        }
        if (behind === 3) continue;
        if (behind === 0) {
            for (let c = 0; c < 3; c++) put(c, view[c * 3]!, view[c * 3 + 1]!, view[c * 3 + 2]!);
            keep(t);
            continue;
        }
        const corners = [0, 1, 2].map((c) => [
            view[c * 3]!,
            view[c * 3 + 1]!,
            view[c * 3 + 2]!,
            c === 0 ? 1 : 0,
            c === 1 ? 1 : 0,
            c === 2 ? 1 : 0,
        ]);
        const clipped: number[][] = [];
        for (let c = 0; c < 3; c++) {
            const [a, b] = [corners[c]!, corners[(c + 1) % 3]!];
            if (a[2]! >= NEAR) clipped.push(a);
            if (a[2]! >= NEAR !== b[2]! >= NEAR) {
                const f = (NEAR - a[2]!) / (b[2]! - a[2]!);
                clipped.push(a.map((v, k) => v + (b[k]! - v) * f));
            }
        }
        for (let c = 1; c + 1 < clipped.length; c++) {
            const cut = [clipped[0]!, clipped[c]!, clipped[c + 1]!];
            cut.forEach((p, k) => put(k, p[0]!, p[1]!, p[2]!));
            const n = kept;
            if (keep(t))
                cutWeights.set(
                    n,
                    cut.flatMap((p) => p.slice(3)),
                );
        }
    }

    /** Whether a kept triangle reaches into sample rows `from` up to `to`. */
    const reaches = (n: number, from: number, to: number) => {
        const ay = screen[n * 9 + 1]!;
        const by = screen[n * 9 + 4]!;
        const cy = screen[n * 9 + 7]!;
        return Math.max(ay, by, cy) >= from && Math.min(ay, by, cy) <= to;
    };

    // One strip: the nearest surface at each of its samples, and its pixels.
    const nearest = new Float32Array(W * STRIP * 2);
    const seen = new Int32Array(W * STRIP * 2);
    const picture = new Float32Array(width * STRIP * 3);

    /**
     * Goes over the samples kept triangle `n` covers in rows `from` up to `to`: a solid one is noted where it
     * is nearest, a see-through one painted over what is there.
     */
    const cover = (n: number, from: number, to: number, solid: boolean) => {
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
        const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5));
        const x1 = Math.min(W - 1, Math.floor(Math.max(ax, bx, cx) - 0.5));
        const y0 = Math.max(from, Math.ceil(Math.min(ay, by, cy) - 0.5));
        const y1 = Math.min(to - 1, Math.floor(Math.max(ay, by, cy) - 0.5));
        const dax = (by - cy) / area;
        const dbx = (cy - ay) / area;
        for (let y = y0; y <= y1; y++) {
            const py = y + 0.5;
            let wa = ((bx - x0 - 0.5) * (cy - py) - (by - py) * (cx - x0 - 0.5)) / area;
            let wb = ((cx - x0 - 0.5) * (ay - py) - (cy - py) * (ax - x0 - 0.5)) / area;
            const row = (y - from) * W;
            for (let x = x0; x <= x1; x++, wa += dax, wb += dbx) {
                const wc = 1 - wa - wb;
                if (wa < 0 || wb < 0 || wc < 0) continue;
                const inverse = wa * ia + wb * ib + wc * ic;
                if (inverse <= nearest[row + x]!) continue;
                if (solid) {
                    nearest[row + x] = inverse;
                    seen[row + x] = n;
                    continue;
                }
                const alpha = shade(n, x + 0.5, y + 0.5) / 4;
                if (alpha < 0.002) continue;
                develop(out);
                const o = (((y - from) >> 1) * width + (x >> 1)) * 3;
                for (let j = 0; j < 3; j++) picture[o + j]! += (out[j]! - picture[o + j]!) * alpha;
            }
        }
    };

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
        let u = wa / sum;
        let v = wb / sum;
        const from = cutWeights.size > 0 ? cutWeights.get(n) : undefined;
        if (from) {
            u = (wa * from[0]! + wb * from[3]! + wc * from[6]!) / sum;
            v = (wa * from[1]! + wb * from[4]! + wc * from[7]!) / sum;
        }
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

    const paint = (o: number, n: number, sx: number, sy: number, share: number) => {
        if (n >= 0) {
            shade(n, sx, sy);
            develop(out);
        }
        const c = n >= 0 ? out : background;
        picture[o]! += c[0] * share;
        picture[o + 1]! += c[1] * share;
        picture[o + 2]! += c[2] * share;
    };

    // See-through surfaces go over the solid ones, the farthest first.
    const distance = (n: number) => screen[n * 9 + 2]! + screen[n * 9 + 5]! + screen[n * 9 + 8]!;
    const seeThrough = new Set(clear);
    clear.sort((a, b) => distance(a) - distance(b));

    for (let top = 0; top < height; top += STRIP) {
        const rows = Math.min(STRIP, height - top);
        const [from, to] = [top * 2, (top + rows) * 2];
        nearest.fill(0);
        seen.fill(-1);
        picture.fill(0);
        for (let n = 0; n < kept; n++) {
            if ((n & 63) === 0 && turns.due()) await turns.give();
            if (reaches(n, from, to) && !seeThrough.has(n)) cover(n, from, to, true);
        }
        // Each picture pixel once, or from its four samples where surfaces meet.
        for (let y = 0; y < rows; y++) {
            if (turns.due()) await turns.give();
            for (let x = 0; x < width; x++) {
                const i = y * 2 * W + x * 2;
                const o = (y * width + x) * 3;
                const n = seen[i]!;
                if (n === seen[i + 1] && n === seen[i + W] && n === seen[i + W + 1]) {
                    paint(o, n, x * 2 + 1, from + y * 2 + 1, 1);
                    continue;
                }
                for (let k = 0; k < 4; k++)
                    paint(
                        o,
                        seen[i + (k & 1) + (k >> 1) * W]!,
                        x * 2 + (k & 1) + 0.5,
                        from + y * 2 + (k >> 1) + 0.5,
                        0.25,
                    );
            }
        }
        for (const n of clear) {
            if (turns.due()) await turns.give();
            if (reaches(n, from, to)) cover(n, from, to, false);
        }
        const start = top * width * 3;
        for (let i = 0; i < rows * width * 3; i++) into[start + i] = Math.round(picture[i]!);
    }
};
