// The garden around a plan in the 3D view: a lawn that fades out into the background, a paved path
// out of every door to the outside, and a few trees and shrubs. Generic on purpose: it gives the
// house some ground to stand on, not a design of the garden. Drawn textures only (no downloads).

import * as THREE from 'three';

import { add, type FloorPlan, openingSpan, type Point, scale, type Wall, wallFrame } from '@shared/floor-plan';
import { roomAt } from '@shared/rooms';

/** How the outdoor build gets its materials and textures, so they are shared and thrown away with the scene. */
export type OutdoorMaterials = {
    standard: (color: string, extra?: THREE.MeshStandardMaterialParameters) => THREE.Material;
    get: (key: string, make: () => THREE.Material) => THREE.Material;
    texture: (key: string, make: () => THREE.Texture) => THREE.Texture;
};

/** How far the lawn reaches past the plan, in cm, before it has faded out. */
const LAWN_REACH = 2500;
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
    const outside = (side: number) => {
        const region = roomAt(plan.walls, add(centre, scale(n, side * probe)));
        return region === 'open';
    };
    const left = outside(1);
    const right = outside(-1);
    if (left === right) return null;
    return left ? n : scale(n, -1);
};

type Path = { from: Point; to: Point; width: number };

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
        const from = add(centre, scale(out, half));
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
    const trunk = mats.standard('#6b5440', { roughness: 0.95 });
    const leaves = ['#4f7a3a', '#5b8742', '#46703a', '#628f48'].map((c) => mats.standard(c, { roughness: 0.9 }));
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
    const ball = (x: number, y: number, z: number, w: number, h: number, material: THREE.Material) => {
        const m = mesh(new THREE.SphereGeometry(0.5, 18, 12), material);
        m.scale.set(w, h, w);
        m.position.set(x, z + h / 2, y);
        group.add(m);
    };

    const trees = 7;
    for (let i = 0; i < trees; i++) {
        const crown = 170 + rnd() * 120;
        const p = spot(crown / 2, 500, 1400);
        if (!p) continue;
        const height = 150 + rnd() * 90;
        const t = mesh(new THREE.CylinderGeometry(9, 13, height, 10), trunk);
        t.position.set(p.x, height / 2, p.y);
        group.add(t);
        const leaf = leaves[i % leaves.length]!;
        ball(p.x, p.y, height - crown * 0.25, crown, crown * 0.95, leaf);
        ball(p.x + crown * 0.18, p.y - crown * 0.12, height + crown * 0.25, crown * 0.7, crown * 0.7, leaf);
        ball(p.x - crown * 0.2, p.y + crown * 0.1, height + crown * 0.1, crown * 0.65, crown * 0.6, leaf);
    }
    const shrubs = 14;
    for (let i = 0; i < shrubs; i++) {
        const size = 60 + rnd() * 60;
        const p = spot(size / 2, 40, 600);
        if (!p) continue;
        const leaf = leaves[(i + 1) % leaves.length]!;
        ball(p.x, p.y, -size * 0.12, size, size * 0.8, leaf);
        if (rnd() > 0.5) ball(p.x + size * 0.4, p.y + size * 0.1, -size * 0.1, size * 0.7, size * 0.6, leaf);
    }
};
