// A small kit for building detailed models in code for the 3D view: rounded boxes, soft cushions,
// turned (lathed) shapes, rods, balls, rings, leaves and lumpy foliage, collected per material and
// merged into one mesh each.
//
// Shapes are given in "piece space", in cm, the way the planner thinks of a piece: x across its width
// (0 in the middle), y from its back (negative) to its front (positive), z up from the floor. meshes()
// turns that into the 3D view's frame (x across, y up, +z the front).

import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export type V3 = readonly [number, number, number];

/** A material by name, made once per build by whoever turns the kit into meshes. */
export type KitMaterial = {
    key: string;
    color?: string | undefined;
    roughness?: number | undefined;
    metalness?: number | undefined;
    /** Leaves and other thin sheets seen from both sides. */
    doubleSide?: boolean | undefined;
};

export const mat = (
    key: string,
    color?: string,
    roughness?: number,
    extra: Omit<KitMaterial, 'key' | 'color' | 'roughness'> = {},
): KitMaterial => ({ key, color, roughness, ...extra });

// ---------- transforms (piece space) ----------

export const move = (x: number, y: number, z = 0) => new THREE.Matrix4().makeTranslation(x, y, z);

/** Turns about an upright axis through `about` (x, y); positive turns x towards y. */
export const rotZ = (deg: number, about: readonly [number, number] = [0, 0]) =>
    move(about[0], about[1])
        .multiply(new THREE.Matrix4().makeRotationZ(THREE.MathUtils.degToRad(deg)))
        .multiply(move(-about[0], -about[1]));

/** Tilts about a line along x through (y, z) = about: positive tips the top towards the back. */
export const rotX = (deg: number, about: readonly [number, number] = [0, 0]) =>
    move(0, about[0], about[1])
        .multiply(new THREE.Matrix4().makeRotationX(THREE.MathUtils.degToRad(deg)))
        .multiply(move(0, -about[0], -about[1]));

/** Tilts about a line along y through (x, z) = about: positive tips the top towards +x. */
export const rotY = (deg: number, about: readonly [number, number] = [0, 0]) =>
    new THREE.Matrix4()
        .makeTranslation(about[0], 0, about[1])
        .multiply(new THREE.Matrix4().makeRotationY(THREE.MathUtils.degToRad(deg)))
        .multiply(new THREE.Matrix4().makeTranslation(-about[0], 0, -about[1]));

// ---------- noise, for foliage ----------

const hash = (x: number, y: number, z: number, seed: number) => {
    let h = (x * 374761393 + y * 668265263 + z * 2147483647 + seed * 144665) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
};

/** Smooth value noise in 3D, about −1…1. */
export const noise3 = (x: number, y: number, z: number, seed = 0) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const zi = Math.floor(z);
    const f = (t: number) => t * t * (3 - 2 * t);
    const u = f(x - xi);
    const v = f(y - yi);
    const w = f(z - zi);
    const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
    const c = (dx: number, dy: number, dz: number) => hash(xi + dx, yi + dy, zi + dz, seed);
    const x00 = lerp(c(0, 0, 0), c(1, 0, 0), u);
    const x10 = lerp(c(0, 1, 0), c(1, 1, 0), u);
    const x01 = lerp(c(0, 0, 1), c(1, 0, 1), u);
    const x11 = lerp(c(0, 1, 1), c(1, 1, 1), u);
    return lerp(lerp(x00, x10, v), lerp(x01, x11, v), w) * 2 - 1;
};

/** Seeded random numbers 0…1. */
export const seeded = (seed: number) => {
    let s = seed * 2654435761 + 1;
    return () => {
        s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
        return s / 2 ** 32;
    };
};

// ---------- the kit ----------

const SWAP_YZ = new THREE.Matrix4().set(1, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 1);

/** Sorts a superellipse's points round its centre: n = 2 an ellipse, higher a rounder rectangle. */
const superellipse = (hx: number, hy: number, n: number, segs: number, rot: number) => {
    const out: [number, number][] = [];
    const ca = Math.cos(rot);
    const sa = Math.sin(rot);
    for (let i = 0; i < segs; i++) {
        const t = (2 * Math.PI * i) / segs;
        const c = Math.cos(t);
        const s = Math.sin(t);
        const x = hx * Math.sign(c) * Math.abs(c) ** (2 / n);
        const y = hy * Math.sign(s) * Math.abs(s) ** (2 / n);
        out.push([x * ca - y * sa, x * sa + y * ca]);
    }
    return out;
};

export type LatheOptions = {
    /** 2: an ellipse; higher: a rounder rectangle. */
    n?: number;
    segs?: number;
    /** Profile points where the surface creases rather than curving smoothly. */
    sharp?: number[];
    capStart?: boolean;
    capEnd?: boolean;
    /** Turns the shape about its axis, radians. */
    rot?: number;
};

export class Kit {
    private parts = new Map<string, { material: KitMaterial; geometries: THREE.BufferGeometry[] }>();
    private stack: THREE.Matrix4[] = [new THREE.Matrix4()];

    /** Adds a geometry (position and normal, indexed) in the current transform. */
    add(material: KitMaterial, g: THREE.BufferGeometry) {
        for (const name of Object.keys(g.attributes))
            if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
        g.morphAttributes = {};
        g.applyMatrix4(this.stack[this.stack.length - 1]!);
        let entry = this.parts.get(material.key);
        if (!entry) {
            entry = { material, geometries: [] };
            this.parts.set(material.key, entry);
        }
        entry.geometries.push(g);
    }

    /** Builds what `draw` makes moved by `m`, on top of any outer transform. */
    with(m: THREE.Matrix4, draw: () => void) {
        this.stack.push(this.stack[this.stack.length - 1]!.clone().multiply(m));
        try {
            draw();
        } finally {
            this.stack.pop();
        }
    }

    /** One mesh per material, in the 3D view's frame (x across, y up, +z the front). */
    meshes(material: (m: KitMaterial) => THREE.Material, shadows = true): THREE.Mesh[] {
        const out: THREE.Mesh[] = [];
        for (const { material: m, geometries } of this.parts.values()) {
            const merged = mergeGeometries(geometries);
            for (const g of geometries) g.dispose();
            if (!merged) continue;
            // Swapping y and z mirrors the shape: turn every triangle back the right way round.
            merged.applyMatrix4(SWAP_YZ);
            const index = merged.getIndex();
            if (index) {
                const a = index.array;
                for (let i = 0; i < a.length; i += 3) {
                    const t = a[i + 1]!;
                    a[i + 1] = a[i + 2]!;
                    a[i + 2] = t;
                }
            }
            merged.computeBoundingSphere();
            const mesh = new THREE.Mesh(merged, material(m));
            mesh.userData.kitMaterial = m;
            mesh.castShadow = shadows;
            mesh.receiveShadow = true;
            out.push(mesh);
        }
        this.parts.clear();
        return out;
    }

    // ---------- shapes ----------

    /**
     * A box between two corners, its edges rounded by r. A cushion: puff > 0 makes its faces bulge
     * out, with `cuts` rows across each face to shape the bulge.
     */
    box(
        material: KitMaterial,
        x0: number,
        x1: number,
        y0: number,
        y1: number,
        z0: number,
        z1: number,
        r = 0.4,
        { seg = 2, puff = 0, cuts = 0 }: { seg?: number; puff?: number; cuts?: number } = {},
    ) {
        const lo = [Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1)];
        const hi = [Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1)];
        const c = [0, 1, 2].map((i) => (lo[i]! + hi[i]!) / 2);
        const h = [0, 1, 2].map((i) => (hi[i]! - lo[i]!) / 2);
        const rr = Math.max(0, Math.min(r, h[0]! * 0.98, h[1]! * 0.98, h[2]! * 0.98));
        const inner = h.map((v) => v - rr);
        const segs = rr > 0.02 ? seg : 0;
        /** Samples along one axis: through the rounding, across the face, through the rounding. */
        const samples = (axis: number) => {
            const out: number[] = [-h[axis]!];
            for (let k = segs - 1; k >= 1; k--) out.push(-inner[axis]! - (rr * k) / segs);
            if (segs) out.push(-inner[axis]!);
            for (let k = 1; k <= cuts; k++) out.push(-inner[axis]! + (2 * inner[axis]! * k) / (cuts + 1));
            if (segs) out.push(inner[axis]!);
            for (let k = 1; k <= segs - 1; k++) out.push(inner[axis]! + (rr * k) / segs);
            out.push(h[axis]!);
            return out;
        };
        const pos: number[] = [];
        const nor: number[] = [];
        const idx: number[] = [];
        const weight = [0.6, 0.6, 1];
        for (const a of [0, 1, 2]) {
            const u = (a + 1) % 3;
            const v = (a + 2) % 3;
            const su = samples(u);
            const sv = samples(v);
            for (const s of [1, -1]) {
                const base = pos.length / 3;
                for (const pv of sv) {
                    for (const pu of su) {
                        const P = [0, 0, 0];
                        P[a] = s * h[a]!;
                        P[u] = pu;
                        P[v] = pv;
                        const C = P.map((p, i) => Math.max(-inner[i]!, Math.min(inner[i]!, p)));
                        const D = P.map((p, i) => p - C[i]!);
                        const len = Math.hypot(D[0]!, D[1]!, D[2]!);
                        const n = len > 1e-9 ? D.map((d) => d / len) : [0, 0, 0].map((_, i) => (i === a ? s : 0));
                        const q = rr > 0 ? C.map((cc, i) => cc + n[i]! * rr) : P;
                        if (
                            puff &&
                            inner[u]! > 0 &&
                            inner[v]! > 0 &&
                            Math.abs(pu) <= inner[u]! &&
                            Math.abs(pv) <= inner[v]!
                        ) {
                            const fu = C[u]! / inner[u]!;
                            const fv = C[v]! / inner[v]!;
                            const amount = puff * weight[a]!;
                            q[a] = q[a]! + s * amount * (1 - fu * fu) * (1 - fv * fv);
                            // Tilt the normal with the bulge's slope.
                            n[u] = n[u]! + amount * ((2 * fu) / inner[u]!) * (1 - fv * fv);
                            n[v] = n[v]! + amount * ((2 * fv) / inner[v]!) * (1 - fu * fu);
                            const l = Math.hypot(n[0]!, n[1]!, n[2]!);
                            for (let i = 0; i < 3; i++) n[i] = n[i]! / l;
                        }
                        pos.push(q[0]! + c[0]!, q[1]! + c[1]!, q[2]! + c[2]!);
                        nor.push(n[0]!, n[1]!, n[2]!);
                    }
                }
                const nu = su.length;
                for (let j = 0; j < sv.length - 1; j++) {
                    for (let i = 0; i < nu - 1; i++) {
                        const p00 = base + j * nu + i;
                        const p10 = p00 + 1;
                        const p01 = p00 + nu;
                        const p11 = p01 + 1;
                        if (s > 0) idx.push(p00, p10, p11, p00, p11, p01);
                        else idx.push(p00, p11, p10, p00, p01, p11);
                    }
                }
            }
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
        g.setIndex(idx);
        this.add(material, g);
    }

    /** A soft cushion: a box with well rounded edges whose faces bulge out a little. */
    cushion(
        material: KitMaterial,
        x0: number,
        x1: number,
        y0: number,
        y1: number,
        z0: number,
        z1: number,
        { r, puff = 1.2 }: { r?: number; puff?: number } = {},
    ) {
        const half = Math.min(Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0)) / 2;
        this.box(material, x0, x1, y0, y1, z0, z1, r ?? half * 0.55, { seg: 3, puff, cuts: 3 });
    }

    /**
     * A turned shape round an upright axis at (cx, cy): rings of a superellipse hx × hy, each pulled
     * in by `inset` cm, at height z, from `profile` [[inset, z], …]. Walk the profile with the solid
     * on its inside (up the outside, over the top, down into a bowl) so its faces point outwards.
     */
    lathe(
        material: KitMaterial,
        cx: number,
        cy: number,
        hx: number,
        hy: number,
        profile: [number, number][],
        { n = 2, segs = 48, sharp = [], capStart = true, capEnd = true, rot = 0 }: LatheOptions = {},
    ) {
        const rings = profile.map(([inset, z]) =>
            superellipse(Math.max(hx - inset, 0.001), Math.max(hy - inset, 0.001), n, segs, rot).map(
                ([x, y]) => [cx + x, cy + y, z] as const,
            ),
        );
        // Each smooth run of rings is its own surface, so creases stay crisp.
        const cuts = [0, ...sharp.filter((i) => i > 0 && i < rings.length - 1), rings.length - 1];
        for (let r = 0; r < cuts.length - 1; r++) {
            const run = rings.slice(cuts[r]!, cuts[r + 1]! + 1);
            const pos: number[] = [];
            const idx: number[] = [];
            for (const ring of run) for (const p of ring) pos.push(p[0], p[1], p[2]);
            for (let i = 0; i < run.length - 1; i++) {
                for (let j = 0; j < segs; j++) {
                    const k = (j + 1) % segs;
                    const a = i * segs;
                    const b = (i + 1) * segs;
                    idx.push(a + j, a + k, b + k, a + j, b + k, b + j);
                }
            }
            const g = new THREE.BufferGeometry();
            g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
            g.setIndex(idx);
            g.computeVertexNormals();
            this.add(material, g);
        }
        const cap = (ring: (typeof rings)[number], up: boolean) => {
            const pos: number[] = [];
            const nor: number[] = [];
            const idx: number[] = [];
            const centre = ring.reduce(
                (s, p) => [s[0] + p[0] / segs, s[1] + p[1] / segs, s[2] + p[2] / segs],
                [0, 0, 0],
            );
            pos.push(centre[0], centre[1], centre[2]);
            for (const p of ring) pos.push(p[0], p[1], p[2]);
            for (let i = 0; i <= segs; i++) nor.push(0, 0, up ? 1 : -1);
            for (let j = 0; j < segs; j++) {
                const k = (j + 1) % segs;
                if (up) idx.push(0, 1 + j, 1 + k);
                else idx.push(0, 1 + k, 1 + j);
            }
            const g = new THREE.BufferGeometry();
            g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
            g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
            g.setIndex(idx);
            this.add(material, g);
        };
        if (capStart) cap(rings[0]!, false);
        if (capEnd) cap(rings[rings.length - 1]!, true);
    }

    /** An upright cylinder (tapering to rTop), its rims rounded by `bevel`. */
    cyl(
        material: KitMaterial,
        cx: number,
        cy: number,
        z0: number,
        z1: number,
        r: number,
        { rTop, segs = 32, bevel = 0 }: { rTop?: number; segs?: number; bevel?: number } = {},
    ) {
        const rt = rTop ?? r;
        if (bevel > 0) {
            const b = Math.min(bevel, (z1 - z0) / 2.2, r * 0.45, rt * 0.45);
            this.lathe(
                material,
                cx,
                cy,
                r,
                r,
                [
                    [b, z0],
                    [b * 0.3, z0 + b * 0.3],
                    [0, z0 + b],
                    [r - rt, z1 - b],
                    [r - rt + b * 0.3, z1 - b * 0.3],
                    [r - rt + b, z1],
                ],
                { segs },
            );
        } else {
            this.lathe(
                material,
                cx,
                cy,
                r,
                r,
                [
                    [0, z0],
                    [r - rt, z1],
                ],
                { segs },
            );
        }
    }

    /** A cylinder from a to b, its radius r at a and rEnd at b. */
    rod(
        material: KitMaterial,
        a: V3,
        b: V3,
        r: number,
        { rEnd, segs = 12, caps = true }: { rEnd?: number; segs?: number; caps?: boolean } = {},
    ) {
        const A = new THREE.Vector3(...a);
        const B = new THREE.Vector3(...b);
        const d = B.clone().sub(A);
        const length = d.length();
        if (length < 1e-4) return;
        const g = new THREE.CylinderGeometry(rEnd ?? r, r, length, segs, 1, !caps);
        const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
        g.applyMatrix4(new THREE.Matrix4().compose(A.add(B).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1)));
        this.add(material, g);
    }

    /** A tube along points, with a ball at every bend so the joins stay round. */
    path(material: KitMaterial, points: V3[], r: number, segs = 12) {
        for (let i = 0; i < points.length - 1; i++) {
            this.rod(material, points[i]!, points[i + 1]!, r, { segs, caps: i === 0 || i === points.length - 2 });
        }
        for (const p of points.slice(1, -1)) this.sphere(material, p, r, r, r, segs, Math.max(4, segs / 2));
    }

    sphere(material: KitMaterial, c: V3, rx: number, ry: number, rz: number, segs = 24, rings = 12) {
        const g = new THREE.SphereGeometry(1, segs, rings);
        g.applyMatrix4(new THREE.Matrix4().makeScale(rx, rz, ry));
        // Sphere geometry is built y up: stand it in piece space (z up).
        g.applyMatrix4(new THREE.Matrix4().makeRotationX(Math.PI / 2));
        g.translate(c[0], c[1], c[2]);
        this.add(material, g);
    }

    /** A ring of radius R (hy: its other half-size, for an oval), its tube r thick, round `axis`. */
    torus(
        material: KitMaterial,
        c: V3,
        R: number,
        r: number,
        {
            segs = 40,
            tube = 12,
            axis = 'z',
            hy,
        }: { segs?: number; tube?: number; axis?: 'x' | 'y' | 'z'; hy?: number } = {},
    ) {
        const g = new THREE.TorusGeometry(R, r, tube, segs);
        if (hy !== undefined) g.scale(1, hy / R, 1);
        if (axis === 'y') g.rotateX(Math.PI / 2);
        else if (axis === 'x') g.rotateY(Math.PI / 2);
        g.translate(c[0], c[1], c[2]);
        this.add(material, g);
    }

    /** A leaf blade from `base` pointing along `direction`, curving down towards its tip. */
    leaf(
        material: KitMaterial,
        base: V3,
        direction: V3,
        length: number,
        width: number,
        { droop = 0.25, curl = 0.15, segs = 6 } = {},
    ) {
        const d = new THREE.Vector3(...direction).normalize();
        let side = d.clone().cross(new THREE.Vector3(0, 0, 1));
        if (side.length() < 1e-3) side = new THREE.Vector3(1, 0, 0);
        side.normalize();
        const up = side.clone().cross(d).normalize();
        const pos: number[] = [];
        const idx: number[] = [];
        const B = new THREE.Vector3(...base);
        for (let i = 0; i <= segs; i++) {
            const t = i / segs;
            const half = (width / 2) * Math.sin(Math.PI * Math.min(1, t * 1.05)) ** 0.8;
            const centre = B.clone()
                .addScaledVector(d, length * t)
                .addScaledVector(up, -droop * length * t * t);
            for (const s of [-1, 0, 1]) {
                const q = centre
                    .clone()
                    .addScaledVector(side, half * s)
                    .addScaledVector(up, curl * width * (1 - Math.abs(s)) * 0.5);
                pos.push(q.x, q.y, q.z);
            }
        }
        for (let i = 0; i < segs; i++) {
            const a = i * 3;
            const b = (i + 1) * 3;
            idx.push(a, a + 1, b + 1, a, b + 1, b, a + 1, a + 2, b + 2, a + 1, b + 2, b + 1);
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setIndex(idx);
        g.computeVertexNormals();
        this.add(material, g);
    }

    /** A lumpy ball of foliage: a ball pushed in and out by noise. */
    blob(
        material: KitMaterial,
        c: V3,
        rx: number,
        ry: number,
        rz: number,
        { seed = 0, rough = 0.25, detail = 3 } = {},
    ) {
        const ico = new THREE.IcosahedronGeometry(1, detail);
        ico.deleteAttribute('normal');
        ico.deleteAttribute('uv');
        const g = mergeVertices(ico);
        ico.dispose();
        const p = g.getAttribute('position') as THREE.BufferAttribute;
        for (let i = 0; i < p.count; i++) {
            const x = p.getX(i);
            const y = p.getY(i);
            const z = p.getZ(i);
            const n = noise3(x * 1.6, y * 1.6, z * 1.6, seed) * 0.6 + noise3(x * 3.5, y * 3.5, z * 3.5, seed + 7) * 0.4;
            const k = 1 + rough * n;
            p.setXYZ(i, c[0] + x * rx * k, c[1] + y * ry * k, c[2] + z * rz * k);
        }
        g.computeVertexNormals();
        this.add(material, g);
    }
}
