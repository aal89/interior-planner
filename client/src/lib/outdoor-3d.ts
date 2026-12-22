// The garden around a plan in the 3D view: a lawn that fades out into the background, a paved path
// out of every door to the outside, and a few trees and shrubs. Generic on purpose: it gives the
// house some ground to stand on, not a design of the garden. Drawn textures only (no downloads).

import * as THREE from 'three';

import { add, type FloorPlan, openingSpan, type Point, scale, type Wall, wallFrame } from '@shared/floor-plan';
import { isOutdoors, roomAt } from '@shared/rooms';

import { Kit, type KitMaterial, mat, seeded as seededKit, type V3 } from '@/lib/mesh-kit';

/** How the outdoor build gets its materials and textures, so they are shared and thrown away with the scene. */
export type OutdoorMaterials = {
    standard: (color: string, extra?: THREE.MeshStandardMaterialParameters) => THREE.Material;
    get: (key: string, make: () => THREE.Material) => THREE.Material;
    texture: (key: string, make: () => THREE.Texture) => THREE.Texture;
};

/** How far the lawn reaches past the plan, in cm, before it has faded out. */
const LAWN_REACH = 2500;

// ---------- trees and bushes ----------
// Stylised like the rest of the 3D view: a tapering trunk with branches under lumpy clumps of
// foliage. Built in cm in piece space (mesh-kit), standing on their spot.

const GREENS = ['#4f7a3a', '#5b8742', '#46703a', '#628f48', '#3f6a34'];
const foliage = (seed: number) => [0, 1, 2].map((i) => mat(`foliage${(seed + i) % 5}`, GREENS[(seed + i) % 5], 0.85));
const BARK = mat('bark', '#6b5440', 0.95);
const BIRCH_BARK = mat('birchbark', '#e9e4da', 0.85);
const BIRCH_MARK = mat('birchmark', '#3a3632', 0.9);
const BLOSSOM = ['#f2d7e0', '#f5f1e6', '#d9c4e8'].map((c, i) => mat(`blossom${i}`, c, 0.8));

/** A branch from `start`, forking into two thinner ones `depth` more times; its tips go in `tips`. */
const branch = (
    k: Kit,
    rnd: () => number,
    start: V3,
    dir: V3,
    length: number,
    r: number,
    depth: number,
    tips: V3[],
) => {
    const end: V3 = [start[0] + dir[0] * length, start[1] + dir[1] * length, start[2] + dir[2] * length];
    k.rod(BARK, start, end, r, { rEnd: r * 0.7, segs: 8 });
    if (depth === 0) {
        tips.push(end);
        return;
    }
    for (const side of [-0.5, 0.5]) {
        const a = Math.atan2(dir[1], dir[0]) + side * (0.8 + rnd() * 0.6);
        const up = Math.min(0.95, dir[2] + (rnd() * 0.35 - 0.1));
        const flat = Math.sqrt(Math.max(0.05, 1 - up * up));
        branch(
            k,
            rnd,
            end,
            [Math.cos(a) * flat, Math.sin(a) * flat, up],
            length * (0.6 + rnd() * 0.15),
            r * 0.7,
            depth - 1,
            tips,
        );
    }
};

/** A broad tree: a trunk forking into branches under a big rounded crown. */
const roundTree = (k: Kit, seed: number) => {
    const rnd = seededKit(seed);
    const leaves = foliage(seed);
    const trunk = 170 + rnd() * 40;
    const lean: V3 = [rnd() * 12 - 6, rnd() * 12 - 6, 0];
    k.path(
        BARK,
        [
            [0, 0, 0],
            [lean[0] * 0.5, lean[1] * 0.5, trunk * 0.5],
            [lean[0], lean[1], trunk],
        ],
        12,
        12,
    );
    k.cyl(BARK, 0, 0, 0, 25, 18, { rTop: 12, segs: 12 });
    const tips: V3[] = [];
    for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2 + rnd() * 0.8 - 0.4;
        branch(k, rnd, [lean[0], lean[1], trunk - 5], [Math.cos(a) * 0.7, Math.sin(a) * 0.7, 0.7], 70, 7, 1, tips);
    }
    k.blob(leaves[0]!, [lean[0], lean[1], trunk + 90], 140, 140, 110, { seed, rough: 0.22, detail: 4 });
    tips.forEach((t, i) => {
        const r = 60 + rnd() * 30;
        k.blob(leaves[(i + 1) % 3]!, [t[0] * 1.1, t[1] * 1.1, t[2] + 25], r, r, r * 0.85, {
            seed: seed + i + 1,
            rough: 0.3,
        });
    });
};

/** A tall narrow tree, like a hornbeam: a straight trunk, stacked oval clumps. */
const tallTree = (k: Kit, seed: number) => {
    const rnd = seededKit(seed);
    const leaves = foliage(seed);
    const h = 520 + rnd() * 80;
    k.cyl(BARK, 0, 0, 0, h * 0.45, 11, { rTop: 7, segs: 12 });
    k.blob(leaves[0]!, [0, 0, h * 0.62], 85, 85, h * 0.3, { seed, rough: 0.2, detail: 4 });
    for (let i = 0; i < 6; i++) {
        const a = (i * 2 * Math.PI) / 6 + rnd();
        const r = 45 + rnd() * 20;
        k.blob(leaves[(i + 1) % 3]!, [Math.cos(a) * 50, Math.sin(a) * 50, h * (0.42 + 0.5 * rnd())], r, r, r * 1.2, {
            seed: seed + i + 3,
            rough: 0.3,
        });
    }
};

/** A light birch with three pale stems and an airy crown of small clumps. */
const birch = (k: Kit, seed: number) => {
    const rnd = seededKit(seed);
    const leaves = foliage(seed + 1);
    const tips: V3[] = [];
    for (let s = 0; s < 3; s++) {
        const a = (s * 2 * Math.PI) / 3 + rnd() * 0.5;
        const lean = 0.12 + rnd() * 0.1;
        const foot: V3 = [Math.cos(a) * 6, Math.sin(a) * 6, 0];
        const top: V3 = [Math.cos(a) * 480 * lean, Math.sin(a) * 480 * lean, 430 + rnd() * 80];
        k.rod(BIRCH_BARK, foot, top, 7, { rEnd: 3.5, segs: 10 });
        // The dark marks along the stem.
        for (let m = 0; m < 7; m++) {
            const t = 0.1 + m * 0.11;
            const r = 7 - 3.5 * t + 0.3;
            k.sphere(
                BIRCH_MARK,
                [foot[0] + (top[0] - foot[0]) * t, foot[1] + (top[1] - foot[1]) * t, top[2] * t],
                r,
                r,
                1.5,
                10,
                4,
            );
        }
        tips.push(top);
    }
    for (let i = 0; i < 14; i++) {
        const base = tips[i % 3]!;
        const r = 40 + rnd() * 25;
        const c: V3 = [base[0] + rnd() * 140 - 70, base[1] + rnd() * 140 - 70, base[2] - (rnd() * 180 - 20)];
        k.blob(leaves[i % 3]!, c, r, r, r * 0.8, { seed: seed + i, rough: 0.35, detail: 2 });
    }
};

/** A clipped ball (like box), a loose spreading mound, or a shrub dotted with blossom. */
const bush = (k: Kit, seed: number, kind: 'round' | 'mound' | 'flowering') => {
    const rnd = seededKit(seed);
    const leaves = foliage(seed);
    if (kind === 'round') {
        k.blob(leaves[0]!, [0, 0, 42], 55, 55, 48, { seed, rough: 0.08, detail: 4 });
        return;
    }
    if (kind === 'mound') {
        for (let i = 0; i < 6; i++) {
            const a = (i * 2 * Math.PI) / 6 + rnd();
            const r = 30 + rnd() * 15;
            k.blob(leaves[i % 3]!, [Math.cos(a) * 32, Math.sin(a) * 26, r * 0.65], r, r, r * 0.85, {
                seed: seed + i,
                rough: 0.3,
            });
        }
        k.blob(leaves[0]!, [0, 0, 40], 42, 42, 38, { seed: seed + 9, rough: 0.3 });
        return;
    }
    const blossom: KitMaterial = BLOSSOM[seed % BLOSSOM.length]!;
    const clumps: [V3, number][] = [];
    for (let i = 0; i < 4; i++) {
        const a = (i * 2 * Math.PI) / 4 + rnd();
        const r = 32 + rnd() * 10;
        const c: V3 = [Math.cos(a) * 24, Math.sin(a) * 24, r * 0.8];
        clumps.push([c, r]);
        k.blob(leaves[i % 3]!, c, r, r, r * 0.9, { seed: seed + i, rough: 0.28 });
    }
    for (let i = 0; i < 70; i++) {
        const [c, r] = clumps[i % clumps.length]!;
        const u = rnd() * Math.PI * 2;
        const v = rnd() * 1.2 - 0.2;
        const out = Math.sqrt(1 - v * v) * r * 1.02;
        k.sphere(blossom, [c[0] + Math.cos(u) * out, c[1] + Math.sin(u) * out, c[2] + v * r * 0.92], 3, 3, 3, 8, 5);
    }
};

type GardenPlant = { width: number; draw: (k: Kit, seed: number) => void };
const TREES: GardenPlant[] = [
    { width: 300, draw: roundTree },
    { width: 300, draw: roundTree },
    { width: 230, draw: tallTree },
    { width: 300, draw: birch },
];
const BUSHES: GardenPlant[] = [
    { width: 115, draw: (k, s) => bush(k, s, 'round') },
    { width: 150, draw: (k, s) => bush(k, s, 'mound') },
    { width: 125, draw: (k, s) => bush(k, s, 'flowering') },
];
/** One tile of the grass texture, in cm. */
const GRASS_TILE = 250;
/** Paths: how far they run out from the wall, how wide they are at least, and their stone. */
const PATH_LENGTH = 700;
const PATH_MIN_WIDTH = 110;
const PATH_COLOR = '#cfc9bf';
const PAVER = 50;

/** Seeded random numbers: the same plan always gets the same garden. */
const seeded = (seed: number) => {
    let s = seed >>> 0 || 1;
    return () => {
        s = (s * 1664525 + 1013904223) >>> 0;
        return s / 2 ** 32;
    };
};

/** A square canvas drawn by `draw`, as a repeating colour texture. */
const canvasTexture = (px: number, draw: (g: CanvasRenderingContext2D) => void, color = true) => {
    const canvas = document.createElement('canvas');
    canvas.width = px;
    canvas.height = px;
    const g = canvas.getContext('2d');
    if (g) draw(g);
    const texture = new THREE.CanvasTexture(canvas);
    if (color) texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.anisotropy = 4;
    return texture;
};

/** Grass: a mid green speckled with blades of lighter and darker greens. */
const drawGrass = (g: CanvasRenderingContext2D) => {
    const px = g.canvas.width;
    g.fillStyle = '#7da35a';
    g.fillRect(0, 0, px, px);
    const rnd = seeded(7);
    const greens = ['#6f9850', '#8db466', '#5f8a44', '#97bd6f', '#76a052'];
    // Soft patches first, so the lawn is not one flat colour…
    for (let i = 0; i < 40; i++) {
        g.fillStyle = `${greens[i % greens.length]}22`;
        const r = px * (0.05 + rnd() * 0.1);
        const x = rnd() * px;
        const y = rnd() * px;
        // Drawn on every side it wraps to, so the tile repeats without a seam.
        for (const dx of [-px, 0, px])
            for (const dy of [-px, 0, px]) {
                g.beginPath();
                g.arc(x + dx, y + dy, r, 0, Math.PI * 2);
                g.fill();
            }
    }
    // …then short blades.
    g.lineWidth = 1;
    for (let i = 0; i < px * 9; i++) {
        g.strokeStyle = greens[Math.floor(rnd() * greens.length)]!;
        const x = rnd() * px;
        const y = rnd() * px;
        const a = -Math.PI / 2 + (rnd() - 0.5) * 0.9;
        const l = 1.5 + rnd() * 3;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
        g.stroke();
    }
};

/** The lawn's fade: opaque in the middle, gone at the edge (white is kept, black is not). */
const drawFade = (g: CanvasRenderingContext2D) => {
    const px = g.canvas.width;
    const gradient = g.createRadialGradient(px / 2, px / 2, px * 0.2, px / 2, px / 2, px / 2);
    gradient.addColorStop(0, '#ffffff');
    gradient.addColorStop(0.55, '#ffffff');
    gradient.addColorStop(1, '#000000');
    g.fillStyle = gradient;
    g.fillRect(0, 0, px, px);
};

/** Paving: square stone slabs with slightly varied tones and thin joints. One tile is 2 × 2 slabs. */
const drawPaving = (g: CanvasRenderingContext2D) => {
    const px = g.canvas.width;
    const slab = px / 2;
    const rnd = seeded(3);
    g.fillStyle = '#b5aea3';
    g.fillRect(0, 0, px, px);
    for (let i = 0; i < 2; i++)
        for (let j = 0; j < 2; j++) {
            const tone = 200 + Math.floor(rnd() * 14);
            g.fillStyle = `rgb(${tone}, ${tone - 5}, ${tone - 12})`;
            g.fillRect(i * slab + 1.5, j * slab + 1.5, slab - 3, slab - 3);
        }
};

/** A door in an outside wall: the side of the wall facing out, or null when it leads between rooms. */
const outsideSide = (plan: FloorPlan, wall: Wall, centre: Point): Point | null => {
    const { n, half } = wallFrame(wall);
    const probe = half + 30;
    const outside = (side: number) => isOutdoors(plan.walls, add(centre, scale(n, side * probe)));
    const left = outside(1);
    const right = outside(-1);
    if (left === right) return null;
    return left ? n : scale(n, -1);
};

type Path = { from: Point; to: Point; width: number };

/** How far (cm) to look for the far side of a canopy or terrace a door opens onto. */
const COVERED_REACH = 1500;

/**
 * Where the path of a door starts: at `face`, on the wall outside it, or, when the door opens onto an
 * area with open edges (a canopy with its own floor), past that area. Null when a wall is in the way.
 */
const pathStart = (plan: FloorPlan, face: Point, out: Point): Point | null => {
    for (let t = 0; t <= COVERED_REACH; t += 5) {
        const p = add(face, scale(out, t + 10));
        if (!isOutdoors(plan.walls, p)) return null;
        if (roomAt(plan.walls, p, false) === 'open') return add(face, scale(out, t));
    }
    return null;
};

/** A path out of every door that leads outside: from the wall face straight out. */
const doorPaths = (plan: FloorPlan): Path[] => {
    const paths: Path[] = [];
    for (const o of plan.openings) {
        if (o.kind !== 'door') continue;
        const wall = plan.walls.find((w) => w.id === o.wallId);
        const span = wall && openingSpan(o, wall);
        if (!wall || !span) continue;
        const { d, half } = wallFrame(wall);
        const centre = add(wall.a, scale(d, (span.t0 + span.t1) / 2));
        const out = outsideSide(plan, wall, centre);
        if (!out) continue;
        const from = pathStart(plan, add(centre, scale(out, half)), out);
        if (!from) continue;
        paths.push({ from, to: add(from, scale(out, PATH_LENGTH)), width: Math.max(PATH_MIN_WIDTH, o.width + 30) });
    }
    return paths;
};

/** How far `p` is from the segment a → b. */
const distToSegment = (p: Point, a: Point, b: Point) => {
    const ab = { x: b.x - a.x, y: b.y - a.y };
    const len2 = ab.x * ab.x + ab.y * ab.y || 1;
    const t = Math.min(1, Math.max(0, ((p.x - a.x) * ab.x + (p.y - a.y) * ab.y) / len2));
    return Math.hypot(p.x - (a.x + ab.x * t), p.y - (a.y + ab.y * t));
};

const mesh = (geometry: THREE.BufferGeometry, material: THREE.Material, shadows = true) => {
    const m = new THREE.Mesh(geometry, material);
    m.castShadow = shadows;
    m.receiveShadow = true;
    return m;
};

/**
 * Builds the garden into `group` (plan cm, y up). `bounds` is the plan's extent; `terrace` the margin
 * around it that the floor already covers (paved by the floor picture).
 */
export const buildOutdoor = (
    plan: FloorPlan,
    bounds: { min: Point; max: Point },
    terrace: number,
    mats: OutdoorMaterials,
    group: THREE.Group,
) => {
    const centre = { x: (bounds.min.x + bounds.max.x) / 2, y: (bounds.min.y + bounds.max.y) / 2 };
    const halfW = (bounds.max.x - bounds.min.x) / 2 + terrace;
    const halfD = (bounds.max.y - bounds.min.y) / 2 + terrace;

    // The lawn: a disc under the floor, its grass tiled every GRASS_TILE cm, fading out at its edge.
    const radius = Math.max(halfW, halfD) + LAWN_REACH;
    const tiles = (radius * 2) / GRASS_TILE;
    const grass = mats.texture(`outdoor:grass:${Math.round(tiles)}`, () => {
        const t = canvasTexture(512, drawGrass);
        t.repeat.set(tiles, tiles);
        return t;
    });
    const fade = mats.texture('outdoor:fade', () => canvasTexture(256, drawFade, false));
    const lawnMaterial = mats.get(
        `outdoor:lawn:${Math.round(radius)}`,
        () =>
            new THREE.MeshStandardMaterial({
                map: grass,
                alphaMap: fade,
                transparent: true,
                depthWrite: false,
                roughness: 1,
            }),
    );
    const lawnGeometry = new THREE.CircleGeometry(radius, 96);
    lawnGeometry.rotateX(-Math.PI / 2);
    const lawn = mesh(lawnGeometry, lawnMaterial, false);
    lawn.position.set(centre.x, -0.6, centre.y);
    // Drawn before the house and its floor, so the fade never hides them.
    lawn.renderOrder = -1;
    group.add(lawn);

    // Paths out of the doors, in slabs, just above the floor and the lawn.
    const paths = doorPaths(plan);
    const pathSide = mats.standard(PATH_COLOR, { roughness: 0.9 });
    for (const p of paths) {
        const length = Math.hypot(p.to.x - p.from.x, p.to.y - p.from.y);
        const key = `${Math.round(p.width)}:${Math.round(length)}`;
        const top = mats.get(`outdoor:path:${key}`, () => {
            const map = mats.texture(`outdoor:paving:${key}`, () => {
                const t = canvasTexture(256, drawPaving);
                t.repeat.set(p.width / (PAVER * 2), length / (PAVER * 2));
                return t;
            });
            return new THREE.MeshStandardMaterial({ map, roughness: 0.85 });
        });
        // A box's faces are ±x, ±y, ±z: the slabs on top (+y), plain stone on the sides.
        const slab = new THREE.Mesh(new THREE.BoxGeometry(p.width, 1.2, length), [
            pathSide,
            pathSide,
            top,
            pathSide,
            pathSide,
            pathSide,
        ]);
        slab.receiveShadow = true;
        slab.position.set((p.from.x + p.to.x) / 2, 0.1, (p.from.y + p.to.y) / 2);
        slab.rotation.y = Math.atan2(p.to.x - p.from.x, p.to.y - p.from.y);
        group.add(slab);
    }

    // Trees and shrubs on a loose ring around the terrace, clear of the paths.
    const rnd = seeded(Math.round(halfW * 31 + halfD * 17 + plan.walls.length));
    const placed: { p: Point; r: number }[] = [];
    const spot = (r: number, near: number, far: number): Point | null => {
        for (let attempt = 0; attempt < 30; attempt++) {
            const a = rnd() * Math.PI * 2;
            const reach = near + rnd() * (far - near);
            // Out from the terrace's edge in the direction a: a rounded rectangle around the house.
            const p = {
                x: centre.x + Math.cos(a) * (halfW + reach),
                y: centre.y + Math.sin(a) * (halfD + reach),
            };
            if (paths.some((path) => distToSegment(p, path.from, path.to) < path.width / 2 + r + 60)) continue;
            if (placed.some((o) => Math.hypot(o.p.x - p.x, o.p.y - p.y) < o.r + r + 40)) continue;
            placed.push({ p, r });
            return p;
        }
        return null;
    };
    // Built in the garden's own frame and stood on its spot: four kinds of tree, three of bush.
    const plantAt = (p: Point, size: number, draw: (k: Kit) => void) => {
        const kit = new Kit();
        draw(kit);
        const spot = new THREE.Group();
        for (const m of kit.meshes((km) => mats.standard(km.color ?? '#55803d', { roughness: km.roughness ?? 0.85 })))
            spot.add(m);
        spot.position.set(p.x, 0, p.y);
        spot.rotation.y = rnd() * Math.PI * 2;
        spot.scale.setScalar(size);
        group.add(spot);
    };

    const trees = 7;
    for (let i = 0; i < trees; i++) {
        const kind = TREES[Math.floor(rnd() * TREES.length)]!;
        const size = 0.8 + rnd() * 0.35;
        const p = spot((kind.width * size) / 2, 500, 1400);
        if (!p) continue;
        const seed = Math.floor(rnd() * 1000);
        plantAt(p, size, (k) => kind.draw(k, seed));
    }
    const shrubs = 14;
    for (let i = 0; i < shrubs; i++) {
        const kind = BUSHES[Math.floor(rnd() * BUSHES.length)]!;
        const size = 0.7 + rnd() * 0.5;
        const p = spot((kind.width * size) / 2, 40, 600);
        if (!p) continue;
        const seed = Math.floor(rnd() * 1000);
        plantAt(p, size, (k) => kind.draw(k, seed));
    }
};
