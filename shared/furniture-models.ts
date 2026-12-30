// Furniture in 3D, as a handful of simple parts: boxes, cylinders and spheres. Pure: no React, no DOM.
//
// A model is described in the item's own frame, in centimetres, the same frame its plan symbol uses:
// x runs across its width (−width/2 … +width/2), y from its back (−depth/2) to its front (+depth/2),
// and z up from the floor. Every part fills a box: x and y are the box's centre, z its bottom, and
// w, d and h its size along x, y and z. A cylinder or sphere is the round shape that fills its box
// (an oval one when the sides differ). This is also the format an AI assistant uses to give a Studio
// piece a model of its own, so it is kept small and easy to check.

import type { FurnitureShape } from './furniture';

/**
 * What a part is made of. `body` is the item's own colour or finish and `accent` a darker shade of
 * it; the others are fixed materials.
 */
export const PART_MATERIALS = [
    'body',
    'accent',
    'wood',
    'metal',
    'dark',
    'stone',
    'ceramic',
    'linen',
    'glass',
    'leaf',
    'light',
] as const;
export type PartMaterial = (typeof PART_MATERIALS)[number];

export const PART_MATERIAL_DESCRIPTIONS: Record<PartMaterial, string> = {
    body: "the piece's own colour and finish (fabric, wood, lacquer…): use it for most of the piece",
    accent: 'a darker shade of the body: piping, a second fabric, contrasting panels',
    wood: 'natural oak, for legs, frames and tops that are not the body',
    metal: 'brushed steel: handles, legs, taps, frames',
    dark: 'near black: plinths, feet, screens, hob tops',
    stone: 'light grey worktop stone',
    ceramic: 'glossy white: sanitary ware, porcelain',
    linen: 'off-white fabric: mattresses, pillows, bedding',
    glass: 'clear glass, see-through',
    leaf: 'green foliage',
    light: 'a glowing lamp shade',
};

export type PartType = 'box' | 'cylinder' | 'sphere';

export type ModelPart = {
    type: PartType;
    /** Centre of its box across the item's width, cm. */
    x: number;
    /** Centre of its box from back to front, cm. */
    y: number;
    /** Bottom of its box above the floor, cm. */
    z: number;
    /** Size along x, y and z, cm. */
    w: number;
    d: number;
    h: number;
    material: PartMaterial;
    /** Cylinders: the direction they run in, `z` (upright) by default. */
    axis?: 'x' | 'y' | 'z';
    /** Cylinders: the size of their far end (the top, for upright ones) as a share of the near end, 0–1. */
    taper?: number;
};

/**
 * A model of its own for a Studio piece, with the size it was made for: when the piece (or an item
 * placed from it) has another size, its parts stretch to fit.
 */
export type FurnitureModel = { width: number; depth: number; height: number; parts: ModelPart[] };

/** At most this many parts: enough for a detailed piece, few enough to stay simple and fast. */
export const MAX_PARTS = 60;

/** The colours of the fixed materials (the 3D view adds shine and see-through glass). */
export const PART_MATERIAL_COLORS: Record<Exclude<PartMaterial, 'body' | 'accent'>, string> = {
    wood: '#c19a6b',
    metal: '#b9bdc2',
    dark: '#2e2d2b',
    stone: '#dcd9d3',
    ceramic: '#f8f8f6',
    linen: '#f1eee8',
    glass: '#d6e8ee',
    leaf: '#55803d',
    light: '#fff6e0',
};

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** One part read defensively, or null when it is malformed. */
const parsePart = (raw: unknown): ModelPart | null => {
    if (typeof raw !== 'object' || raw === null) return null;
    const p = raw as Record<string, unknown>;
    if (p.type !== 'box' && p.type !== 'cylinder' && p.type !== 'sphere') return null;
    if (![p.x, p.y, p.z, p.w, p.d, p.h].every(isNum)) return null;
    if ((p.w as number) <= 0 || (p.d as number) <= 0 || (p.h as number) <= 0) return null;
    if (!(PART_MATERIALS as readonly unknown[]).includes(p.material)) return null;
    const part: ModelPart = {
        type: p.type,
        x: p.x as number,
        y: p.y as number,
        z: p.z as number,
        w: p.w as number,
        d: p.d as number,
        h: p.h as number,
        material: p.material as PartMaterial,
    };
    if (p.type === 'cylinder' && (p.axis === 'x' || p.axis === 'y' || p.axis === 'z')) part.axis = p.axis;
    if (p.type === 'cylinder' && isNum(p.taper) && p.taper > 0 && p.taper < 1) part.taper = p.taper;
    return part;
};

/** A stored model read defensively: malformed parts are dropped, and a model without any is null. */
export const parseModel = (raw: unknown): FurnitureModel | null => {
    try {
        const data = (typeof raw === 'string' ? JSON.parse(raw) : raw) as Record<string, unknown> | null;
        if (typeof data !== 'object' || data === null) return null;
        const { width, depth, height, parts } = data;
        if (![width, depth, height].every((v) => isNum(v) && v > 0) || !Array.isArray(parts)) return null;
        const kept = parts
            .slice(0, MAX_PARTS)
            .map(parsePart)
            .filter((p): p is ModelPart => p !== null);
        if (kept.length === 0) return null;
        return { width: width as number, depth: depth as number, height: height as number, parts: kept };
    } catch {
        return null;
    }
};

/** A model's parts stretched from the size it was made for to `w` × `d` × `h`. */
export const scaleModel = (model: FurnitureModel, w: number, d: number, h: number): ModelPart[] => {
    const sx = w / model.width;
    const sy = d / model.depth;
    const sz = h / model.height;
    if (sx === 1 && sy === 1 && sz === 1) return model.parts;
    return model.parts.map((p) => ({
        ...p,
        x: p.x * sx,
        y: p.y * sy,
        z: p.z * sz,
        w: p.w * sx,
        d: p.d * sy,
        h: p.h * sz,
    }));
};

/** How far (cm) a part may reach past the footprint or the height before it is mentioned. */
const SLACK = 3;
/** Parts closer than this (cm) count as touching. */
const TOUCH = 1.5;

/**
 * What looks wrong with a model, in words an AI assistant can act on: parts sticking out of the
 * piece's footprint or above its height, nothing standing on the floor, parts floating in the air.
 */
export const modelWarnings = (model: FurnitureModel): string[] => {
    const warnings: string[] = [];
    const { width: w, depth: d, height: h, parts } = model;
    const label = (i: number) => `part ${i + 1} (${parts[i]!.type}, ${parts[i]!.material})`;
    parts.forEach((p, i) => {
        if (Math.abs(p.x) + p.w / 2 > w / 2 + SLACK)
            warnings.push(`${label(i)} reaches past the sides: x ± w/2 should stay within ±${w / 2}`);
        if (Math.abs(p.y) + p.d / 2 > d / 2 + SLACK)
            warnings.push(`${label(i)} reaches past the back or front: y ± d/2 should stay within ±${d / 2}`);
        if (p.z < -SLACK) warnings.push(`${label(i)} goes below the floor (z ${p.z})`);
        if (p.z + p.h > h + SLACK)
            warnings.push(`${label(i)} reaches above the height of ${h} cm (top at ${p.z + p.h})`);
    });
    if (!parts.some((p) => p.z <= TOUCH)) warnings.push('no part stands on the floor (z 0): the piece floats');
    // Parts in the air should rest on, hang from or touch another part.
    const touches = (a: ModelPart, b: ModelPart) =>
        Math.abs(a.x - b.x) <= (a.w + b.w) / 2 + TOUCH &&
        Math.abs(a.y - b.y) <= (a.d + b.d) / 2 + TOUCH &&
        a.z <= b.z + b.h + TOUCH &&
        b.z <= a.z + a.h + TOUCH;
    parts.forEach((p, i) => {
        if (p.z > TOUCH && !parts.some((q, j) => j !== i && touches(p, q)))
            warnings.push(`${label(i)} floats: it touches no other part and not the floor`);
    });
    return warnings;
};

// ---------- building blocks ----------

const part = (
    type: PartType,
    x: number,
    y: number,
    z: number,
    w: number,
    d: number,
    h: number,
    material: PartMaterial,
): ModelPart => ({ type, x, y, z, w, d, h, material });

/** A box between two corners: x0…x1, y0…y1, z0…z1. */
const slab = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, material: PartMaterial) =>
    part('box', (x0 + x1) / 2, (y0 + y1) / 2, z0, Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0), material);

/** An upright cylinder of `w` × `d` centred on x, y. */
const post = (
    x: number,
    y: number,
    z: number,
    w: number,
    d: number,
    h: number,
    material: PartMaterial,
    taper?: number,
) => {
    const p = part('cylinder', x, y, z, w, d, h, material);
    if (taper !== undefined) p.taper = taper;
    return p;
};

/** Four legs, `size` across, standing `inset` in from the corners of a w × d footprint. */
const legs = (w: number, d: number, inset: number, size: number, h: number, material: PartMaterial, round = true) => {
    const x = Math.max(w / 2 - inset - size / 2, 0);
    const y = Math.max(d / 2 - inset - size / 2, 0);
    return [
        [-x, -y],
        [x, -y],
        [-x, y],
        [x, y],
    ].map(([px, py]) =>
        round ? post(px!, py!, 0, size, size, h, material) : part('box', px!, py!, 0, size, size, h, material),
    );
};

/** Parts moved by dx, dy. */
const move = (parts: ModelPart[], dx: number, dy: number) => parts.map((p) => ({ ...p, x: p.x + dx, y: p.y + dy }));

/** Parts turned a quarter clockwise (seen from above) `quarters` times, about the item's centre. */
const turn = (parts: ModelPart[], quarters: number) => {
    let out = parts;
    for (let i = 0; i < ((quarters % 4) + 4) % 4; i++) {
        out = out.map((p) => {
            // Clockwise on screen (y down): (x, y) → (−y, x).
            const next: ModelPart = { ...p, x: -p.y, y: p.x, w: p.d, d: p.w };
            if (p.axis === 'x') next.axis = 'y';
            else if (p.axis === 'y') next.axis = 'x';
            return next;
        });
    }
    return out;
};

/**
 * Handles on the front face, one per door about 50 cm wide: long upright ones near the edge where a
 * pair of doors meets (or on the right of a single door), or short level ones centred on each door.
 */
const handles = (w: number, d: number, z: number, h: number, vertical: boolean) => {
    const doors = Math.max(1, Math.round(w / 50));
    const width = w / doors;
    return Array.from({ length: doors }, (_, i) => {
        const left = -w / 2 + width * i;
        if (!vertical) return part('box', left + width / 2, d / 2 + 1, z, Math.min(12, width * 0.4), 2, 1.5, 'metal');
        const x = doors === 1 ? w / 2 - 6 : i % 2 === 0 ? left + width - 4 : left + 4;
        return part('box', x, d / 2 + 1, z, 1.5, 2, Math.min(h, 30), 'metal');
    });
};

// ---------- shapes ----------

/** A sofa or armchair: legs, a base, seat cushions between the arms, and a back. */
const sofa = (w: number, d: number, h: number, seats: number): ModelPart[] => {
    const leg = 8;
    const back = Math.min(20, d * 0.22);
    const arm = Math.min(18, w * 0.14);
    const seat = Math.min(44, h * 0.55);
    const armTop = Math.min(h, seat + 18);
    const hw = w / 2;
    const hd = d / 2;
    const cushions: ModelPart[] = [];
    const inner = w - 2 * arm;
    for (let i = 0; i < seats; i++) {
        const x0 = -hw + arm + (inner / seats) * i;
        cushions.push(slab(x0 + 0.5, x0 + inner / seats - 0.5, -hd + back, hd - 1, seat - 12, seat, 'body'));
        cushions.push(slab(x0 + 1, x0 + inner / seats - 1, -hd + back, -hd + back + 14, seat, h - 4, 'body'));
    }
    return [
        ...legs(w, d, 6, 4, leg, 'dark'),
        slab(-hw, hw, -hd, hd, leg, seat - 12, 'body'),
        slab(-hw, hw, -hd, -hd + back, seat - 12, h, 'body'),
        slab(-hw, -hw + arm, -hd + back, hd, seat - 12, armTop, 'body'),
        slab(hw - arm, hw, -hd + back, hd, seat - 12, armTop, 'body'),
        ...cushions,
    ];
};

/** An L-shaped sofa: back along the top and the left, the chaise running down the left. */
const cornerSofa = (w: number, d: number, h: number): ModelPart[] => {
    const hw = w / 2;
    const hd = d / 2;
    const leg = 8;
    const seatDepth = Math.min(95, d * 0.5, w * 0.45);
    const back = 22;
    const arm = 20;
    const seat = Math.min(44, h * 0.55);
    const armTop = Math.min(h, seat + 18);
    return [
        ...legs(w, d, 6, 4, leg, 'dark'),
        // The base under both legs of the L.
        slab(-hw, hw, -hd, -hd + seatDepth, leg, seat - 12, 'body'),
        slab(-hw, -hw + seatDepth, -hd + seatDepth, hd, leg, seat - 12, 'body'),
        // Backs.
        slab(-hw, hw, -hd, -hd + back, seat - 12, h, 'body'),
        slab(-hw, -hw + back, -hd + back, hd, seat - 12, h, 'body'),
        // Arms at both free ends.
        slab(hw - arm, hw, -hd + back, -hd + seatDepth, seat - 12, armTop, 'body'),
        slab(-hw + back, -hw + seatDepth, hd - arm, hd, seat - 12, armTop, 'body'),
        // Seat cushions.
        slab(-hw + back + 0.5, hw - arm - 0.5, -hd + back, -hd + seatDepth - 1, seat - 12, seat, 'body'),
        slab(-hw + back, -hw + seatDepth - 1, -hd + seatDepth + 0.5, hd - arm - 0.5, seat - 12, seat, 'body'),
    ];
};

/** A rectangular table: a top on four legs. */
const table = (w: number, d: number, h: number): ModelPart[] => [
    slab(-w / 2, w / 2, -d / 2, d / 2, h - 4, h, 'body'),
    ...legs(w, d, 4, 5, h - 4, 'body', false),
];

/** A round or oval table: a top on one stem, or on two when it is long. */
const roundTable = (w: number, d: number, h: number): ModelPart[] => {
    const stems = w > d * 1.4 ? [-w / 4, w / 4] : [0];
    return [
        post(0, 0, h - 4, w, d, 4, 'body'),
        ...stems.flatMap((x) => [
            post(x, 0, 0, Math.min(d, w) * 0.5, Math.min(d, w) * 0.5, 2, 'body'),
            post(x, 0, 2, 8, 8, h - 6, 'body'),
        ]),
    ];
};

/** A dining chair facing +y: four legs, a seat and a back. */
const chair = (w: number, d: number, h: number): ModelPart[] => {
    const seat = Math.min(46, h * 0.55);
    return [
        ...legs(w, d, 2, 3.5, seat - 4, 'body', false),
        slab(-w / 2, w / 2, -d / 2, d / 2, seat - 4, seat, 'body'),
        slab(-w / 2, w / 2, -d / 2, -d / 2 + 4, seat, h, 'body'),
    ];
};

/** A table with chairs on both long sides, and at the ends of an oval one (as on the plan). */
const diningSet = (w: number, d: number, h: number, oval: boolean): ModelPart[] => {
    const hw = w / 2;
    const hd = d / 2;
    const chairD = Math.min(45, d * 0.28);
    const tableD = d - chairD * 1.2;
    const tableW = oval ? w - chairD * 1.2 : w;
    const span = oval ? Math.max(Math.min(tableW - 20, tableW - tableD + 50), 1) : w;
    const perSide = Math.max(1, Math.floor((span + 10) / 60));
    const chairW = Math.min(45, (span / perSide) * 0.75);
    const tableH = Math.min(75, h);
    const parts: ModelPart[] = oval ? roundTable(tableW, tableD, tableH) : table(tableW, tableD, tableH);
    for (let i = 0; i < perSide; i++) {
        const x = -span / 2 + (span / perSide) * (i + 0.5);
        parts.push(...move(chair(chairW, chairD, h), x, -hd + chairD / 2));
        parts.push(...move(turn(chair(chairW, chairD, h), 2), x, hd - chairD / 2));
    }
    if (oval) {
        const end = chair(Math.min(45, tableD * 0.5), chairD, h);
        parts.push(...move(turn(end, 3), -hw + chairD / 2, 0));
        parts.push(...move(turn(end, 1), hw - chairD / 2, 0));
    }
    return parts;
};

/** A cabinet: a dark plinth, the carcass, and handles. Fitted ones stand flush on their plinth. */
const cabinet = (w: number, d: number, h: number, tall: boolean): ModelPart[] => {
    const plinth = Math.min(10, h * 0.15);
    return [
        slab(-w / 2 + 1, w / 2 - 1, -d / 2, d / 2 - 5, 0, plinth, 'dark'),
        slab(-w / 2, w / 2, -d / 2, d / 2, plinth, h, 'body'),
        ...handles(w, d, tall ? h * 0.45 : h - 14, tall ? 30 : 0, tall),
    ];
};

/** Open shelving: sides, a back, shelves about every 35 cm, and some books. */
const shelf = (w: number, d: number, h: number): ModelPart[] => {
    const t = 2;
    const parts: ModelPart[] = [
        slab(-w / 2, -w / 2 + t, -d / 2, d / 2, 0, h, 'body'),
        slab(w / 2 - t, w / 2, -d / 2, d / 2, 0, h, 'body'),
        slab(-w / 2 + t, w / 2 - t, -d / 2, -d / 2 + 1, 0, h, 'body'),
    ];
    const levels = Math.max(1, Math.round(h / 35));
    const gap = h / levels;
    for (let i = 0; i <= levels; i++) {
        const z = Math.min(i * gap, h - t);
        parts.push(slab(-w / 2 + t, w / 2 - t, -d / 2 + 1, d / 2, z, z + t, 'body'));
        // A row of books on every other shelf, in a varying spot.
        if (i < levels && i % 2 === 0 && gap > 20) {
            const inner = w - 2 * t;
            const run = Math.min(inner * 0.45, 40);
            const x0 = -w / 2 + t + ((i * 0.37) % 1) * (inner - run);
            parts.push(slab(x0, x0 + run, -d / 2 + 2, d / 2 - 3, z + t, z + t + Math.min(gap - 6, 24), 'accent'));
        }
    }
    return parts;
};

/** A low media cabinet on short legs. */
const tvCabinet = (w: number, d: number, h: number): ModelPart[] => [
    ...legs(w, d, 4, 3, 10, 'dark'),
    slab(-w / 2, w / 2, -d / 2, d / 2, 10, h, 'body'),
    ...handles(w, d, h - 10, 0, false),
];

/** A kitchen base unit with a worktop. */
const kitchenUnit = (w: number, d: number, h: number): ModelPart[] => [
    ...cabinet(w, d - 2, h - 4, false).map((p) => ({ ...p, y: p.y - 1 })),
    slab(-w / 2, w / 2, -d / 2, d / 2, h - 4, h, 'stone'),
];

const sink = (w: number, d: number, h: number): ModelPart[] => {
    const bw = Math.min(50, w - 16);
    return [
        ...kitchenUnit(w, d, h),
        slab(-bw / 2, bw / 2, -d / 2 + 12, d / 2 - 10, h, h + 0.4, 'metal'),
        post(0, -d / 2 + 6, h, 4, 4, 28, 'metal'),
        slab(-1.5, 1.5, -d / 2 + 6, -d / 2 + 22, h + 25, h + 28, 'metal'),
    ];
};

const hob = (w: number, d: number, h: number): ModelPart[] => {
    const r = Math.min(w, d) * 0.3;
    return [
        ...kitchenUnit(w, d, h),
        slab(-w / 2 + 4, w / 2 - 4, -d / 2 + 4, d / 2 - 4, h, h + 0.6, 'dark'),
        ...[
            [-1, -1],
            [1, -1],
            [-1, 1],
            [1, 1],
        ].map(([sx, sy]) => post((sx! * w) / 4, (sy! * d) / 4, h + 0.6, r, r, 0.3, 'metal')),
    ];
};

/** A tall appliance: a door split for the freezer, with handles. */
const fridge = (w: number, d: number, h: number): ModelPart[] => [
    slab(-w / 2, w / 2, -d / 2, d / 2, 0, h, 'body'),
    slab(-w / 2 + 1, w / 2 - 1, d / 2, d / 2 + 0.4, h * 0.62, h * 0.62 + 1, 'dark'),
    part('box', w / 2 - 6, d / 2 + 2, h * 0.65, 2, 3, 30, 'metal'),
    part('box', w / 2 - 6, d / 2 + 2, h * 0.62 - 40, 2, 3, 30, 'metal'),
];

/** An under-counter appliance: a body, a control strip and a handle. */
const appliance = (w: number, d: number, h: number): ModelPart[] => [
    slab(-w / 2, w / 2, -d / 2, d / 2, 0, h, 'body'),
    slab(-w / 2 + 1, w / 2 - 1, d / 2, d / 2 + 0.5, h - 12, h - 1, 'dark'),
    part('box', 0, d / 2 + 1.5, h - 18, w * 0.6, 2, 2, 'metal'),
];

/** A washing machine: a body with a round door on the front. */
const washer = (w: number, d: number, h: number): ModelPart[] => {
    const door = Math.min(w, h) * 0.55;
    return [
        slab(-w / 2, w / 2, -d / 2, d / 2, 0, h, 'body'),
        slab(-w / 2 + 1, w / 2 - 1, d / 2, d / 2 + 0.5, h - 10, h - 1, 'dark'),
        { ...part('cylinder', 0, d / 2 + 1, h * 0.42 - door / 2, door, 2, door, 'metal'), axis: 'y' },
        {
            ...part('cylinder', 0, d / 2 + 2.2, h * 0.42 - door * 0.38, door * 0.76, 0.6, door * 0.76, 'glass'),
            axis: 'y',
        },
    ];
};

/** The indoor unit of a heat pump: a tall closed cabinet, a seam across it and a display. */
const heatPump = (w: number, d: number, h: number): ModelPart[] => [
    slab(-w / 2 + 2, w / 2 - 2, -d / 2 + 2, d / 2 - 3, 0, 4, 'dark'),
    slab(-w / 2, w / 2, -d / 2, d / 2 - 1, 4, h, 'body'),
    slab(-w / 2 + 1, w / 2 - 1, d / 2 - 1, d / 2 - 0.6, h * 0.62, h * 0.62 + 1, 'dark'),
    slab(-w * 0.18, w * 0.18, d / 2 - 1, d / 2, h * 0.8, h * 0.8 + 9, 'dark'),
];

/** A hot water tank: an upright cylinder with its pipes on top and a thermostat on the front. */
const boiler = (w: number, d: number, h: number): ModelPart[] => [
    post(0, 0, 0, w * 0.86, d * 0.86, 4, 'dark'),
    post(0, 0, 4, w, d, h - 12, 'body'),
    post(-w * 0.2, 0, h - 8, 4, 4, 8, 'metal'),
    post(w * 0.2, 0, h - 8, 4, 4, 8, 'metal'),
    { ...part('cylinder', 0, d / 2 - 0.5, h * 0.45, 9, 2, 9, 'dark'), axis: 'y' },
];

/** A ventilation unit: a box with four round air ducts on top and a display. */
const ventilationUnit = (w: number, d: number, h: number): ModelPart[] => {
    const duct = Math.min(w * 0.21, d * 0.4, 18);
    const top = h - Math.min(12, h * 0.15);
    return [
        slab(-w / 2, w / 2, -d / 2, d / 2 - 1, 0, top, 'body'),
        slab(-w / 2 + 1, w / 2 - 1, d / 2 - 1, d / 2 - 0.6, top * 0.7, top * 0.7 + 1, 'dark'),
        slab(-w * 0.12, w * 0.12, d / 2 - 1, d / 2, top * 0.82, top * 0.82 + 5, 'dark'),
        ...[-0.36, -0.12, 0.12, 0.36].map((x) => post(x * w, 0, top, duct, duct, h - top, 'metal')),
    ];
};

/** A bed: a frame on short legs, a mattress, pillows, a duvet and a headboard. */
const bed = (w: number, d: number, h: number): ModelPart[] => {
    const hw = w / 2;
    const hd = d / 2;
    const frame = Math.max(h - 22, 15);
    const head = 6;
    const pillows = w >= 120 ? 2 : 1;
    const pw = (w - 20) / pillows;
    return [
        ...legs(w, d, 4, 5, 8, 'dark'),
        slab(-hw, hw, -hd, hd, 8, frame, 'body'),
        slab(-hw, hw, -hd, -hd + head, 0, h + 45, 'body'),
        slab(-hw + 2, hw - 2, -hd + head, hd - 2, frame, h, 'linen'),
        ...Array.from({ length: pillows }, (_, i) =>
            part('sphere', -hw + 10 + pw * (i + 0.5), -hd + head + 20, h - 2, pw - 6, 32, 14, 'linen'),
        ),
        slab(-hw + 1, hw - 1, -hd + head + 42, hd - 1, h - 4, h + 3, 'linen'),
        slab(-hw + 0.5, hw - 0.5, hd - 40, hd - 0.5, h - 4, h + 3.5, 'accent'),
    ];
};

/** A wardrobe: a tall cabinet with long handles. */
const wardrobe = (w: number, d: number, h: number): ModelPart[] => cabinet(w, d, h, true);

const toilet = (w: number, d: number, h: number): ModelPart[] => {
    const tank = Math.min(18, d * 0.3);
    const bowl = d - tank;
    return [
        slab(-w / 2, w / 2, -d / 2, -d / 2 + tank, Math.min(40, h * 0.5), h, 'ceramic'),
        post(0, -d / 2 + tank + bowl / 2, 0, w * 0.6, bowl * 0.8, 30, 'ceramic', 1.35),
        post(0, -d / 2 + tank + bowl / 2, 30, w * 0.85, bowl, 10, 'ceramic'),
        post(0, -d / 2 + tank + bowl / 2, 40, w * 0.85, bowl, 2, 'ceramic'),
    ];
};

/** A washbasin on a pedestal, with a tap. */
const basin = (w: number, d: number, h: number): ModelPart[] => [
    post(0, -d / 2 + 10, 0, 18, 18, h - 15, 'ceramic', 1.2),
    slab(-w / 2, w / 2, -d / 2, d / 2, h - 15, h, 'ceramic'),
    post(0, -d / 2 + 5, h, 3, 3, 18, 'metal'),
    slab(-1.5, 1.5, -d / 2 + 5, -d / 2 + 15, h + 15, h + 18, 'metal'),
];

/** A bathtub: a floor and four rims, so it is hollow. */
const bathtub = (w: number, d: number, h: number): ModelPart[] => {
    const rim = 7;
    const hw = w / 2;
    const hd = d / 2;
    return [
        slab(-hw, hw, -hd, hd, 0, 15, 'ceramic'),
        slab(-hw, hw, -hd, -hd + rim, 15, h, 'ceramic'),
        slab(-hw, hw, hd - rim, hd, 15, h, 'ceramic'),
        slab(-hw, -hw + rim, -hd + rim, hd - rim, 15, h, 'ceramic'),
        slab(hw - rim, hw, -hd + rim, hd - rim, 15, h, 'ceramic'),
        post(hw - 20, 0, 15, 6, 6, 0.4, 'metal'),
    ];
};

/** A shower: a tray, a glass screen along the front, and a rain head on a riser. */
const shower = (w: number, d: number, h: number): ModelPart[] => [
    slab(-w / 2, w / 2, -d / 2, d / 2, 0, 5, 'ceramic'),
    slab(-w / 2, w / 2, d / 2 - 1, d / 2, 5, h, 'glass'),
    post(0, -d / 2 + 3, 5, 2.5, 2.5, h - 10, 'metal'),
    slab(-1, 1, -d / 2 + 3, -d / 2 + 18, h - 8, h - 6, 'metal'),
    post(0, -d / 2 + 22, h - 9, 22, 22, 2, 'metal'),
];

/** A desk: a top on legs, with a drawer pedestal on its right (as on the plan). */
const desk = (w: number, d: number, h: number): ModelPart[] => {
    const ped = Math.min(42, w * 0.3);
    return [
        slab(-w / 2, w / 2, -d / 2, d / 2, h - 3, h, 'body'),
        slab(w / 2 - ped, w / 2 - 2, -d / 2 + 2, d / 2 - 2, 0, h - 3, 'body'),
        ...[0.25, 0.55, 0.85].map((f) => part('box', w / 2 - ped / 2 - 1, d / 2 - 1, (h - 3) * f, 12, 2, 1.5, 'metal')),
        part('box', -w / 2 + 4, -d / 2 + 4, 0, 4, 4, h - 3, 'metal'),
        part('box', -w / 2 + 4, d / 2 - 4, 0, 4, 4, h - 3, 'metal'),
    ];
};

/** An office chair: a five-star base, a gas lift, a seat and a back. */
const officeChair = (w: number, d: number, h: number): ModelPart[] => {
    const seat = Math.min(48, h * 0.5);
    const base = Math.min(w, d) * 0.95;
    return [
        post(0, 0, 0, base, base, 5, 'dark'),
        post(0, 0, 5, 5, 5, seat - 12, 'metal'),
        slab(-w * 0.4, w * 0.4, -d * 0.38, d * 0.4, seat - 7, seat, 'body'),
        slab(-w * 0.36, w * 0.36, -d / 2, -d / 2 + 6, seat + 6, h, 'body'),
        slab(-2, 2, -d / 2 + 2, -d * 0.36, seat - 7, seat + 8, 'dark'),
    ];
};

/** A kitchen island: cupboards set back, under a worktop overhanging at the front for stools. */
const island = (w: number, d: number, h: number): ModelPart[] => {
    const overhang = d >= 80 ? 25 : 3;
    return [
        slab(-w / 2 + 3, w / 2 - 3, -d / 2 + 3, d / 2 - overhang, 0, 8, 'dark'),
        slab(-w / 2 + 2, w / 2 - 2, -d / 2 + 2, d / 2 - overhang, 8, h - 4, 'body'),
        slab(-w / 2, w / 2, -d / 2, d / 2, h - 4, h, 'stone'),
    ];
};

const stool = (w: number, d: number, h: number): ModelPart[] => [
    post(0, 0, h - 5, w, d, 5, 'body'),
    ...legs(w * 0.8, d * 0.8, 2, 3, h - 5, 'metal'),
];

/** A rug: a thin layer on the floor, round when its shape is. */
const rug = (w: number, d: number, round: boolean): ModelPart[] => [
    round ? post(0, 0, 0, w, d, 1, 'body') : slab(-w / 2, w / 2, -d / 2, d / 2, 0, 1, 'body'),
];

/** A plant: a pot and a few round clumps of leaves. */
const plant = (w: number, d: number, h: number): ModelPart[] => {
    const m = Math.min(w, d);
    const pot = Math.min(40, h * 0.3);
    const crown = h - pot;
    return [
        post(0, 0, 0, m * 0.45, m * 0.45, pot, 'body', 1),
        part('sphere', 0, 0, pot - 2, m * 0.75, m * 0.75, crown * 0.6, 'leaf'),
        part('sphere', -m * 0.12, m * 0.08, pot + crown * 0.3, m * 0.6, m * 0.6, crown * 0.5, 'leaf'),
        part('sphere', m * 0.1, -m * 0.08, pot + crown * 0.5, m * 0.55, m * 0.55, crown * 0.5, 'leaf'),
    ];
};

/** A floor lamp: a heavy base, a stem and a glowing shade. */
const lamp = (w: number, d: number, h: number): ModelPart[] => {
    const m = Math.min(w, d);
    const shade = Math.min(35, h * 0.25);
    return [
        post(0, 0, 0, m * 0.6, m * 0.6, 3, 'dark'),
        post(0, 0, 3, 2.5, 2.5, h - shade - 3, 'metal'),
        post(0, 0, h - shade, m, m, shade, 'light', 0.75),
    ];
};

/** An upright piano: a tall case at the back, a keyboard shelf at the front on two legs. */
const piano = (w: number, d: number, h: number): ModelPart[] => [
    slab(-w / 2, w / 2, -d / 2, d / 2 - 20, 0, h, 'body'),
    slab(-w / 2, w / 2, d / 2 - 20, d / 2, 68, 74, 'body'),
    slab(-w / 2 + 8, w / 2 - 8, d / 2 - 18, d / 2 - 6, 74, 75.5, 'ceramic'),
    part('box', -w / 2 + 4, d / 2 - 4, 0, 5, 5, 68, 'body'),
    part('box', w / 2 - 4, d / 2 - 4, 0, 5, 5, 68, 'body'),
];

/** A basket: a woven body with two darker bands, a rim with handles on the sides, and its dark opening. */
const basket = (w: number, d: number, h: number): ModelPart[] => {
    const rim = Math.min(3, h * 0.08);
    const band = Math.min(2, h * 0.05);
    return [
        post(0, 0, 0, w * 0.94, d * 0.94, h - rim, 'body'),
        ...[0.3, 0.62].map((f) => post(0, 0, (h - rim) * f, w * 0.96, d * 0.96, band, 'accent')),
        post(0, 0, h - rim, w, d, rim, 'accent'),
        post(0, 0, h - 0.4, w * 0.86, d * 0.86, 0.4, 'dark'),
        part('box', -w / 2 + 1.5, 0, h - rim - 5, 3, Math.min(12, d * 0.3), 3, 'accent'),
        part('box', w / 2 - 1.5, 0, h - rim - 5, 3, Math.min(12, d * 0.3), 3, 'accent'),
    ];
};

/** A room divider: an upright frame of slats between two posts, standing on two feet across its depth. */
const roomDivider = (w: number, d: number, h: number): ModelPart[] => {
    const stile = 5;
    const rail = 5;
    const thick = Math.min(4, d);
    const inner = w - stile * 2;
    // About one slat every 8 cm, and never more than the part budget allows.
    const slats = Math.max(2, Math.min(28, Math.floor(inner / 8)));
    const gap = inner / slats;
    return [
        slab(-w / 2, -w / 2 + stile + 2, -d / 2, d / 2, 0, 3, 'dark'),
        slab(w / 2 - stile - 2, w / 2, -d / 2, d / 2, 0, 3, 'dark'),
        slab(-w / 2 + 1, -w / 2 + 1 + stile, -thick / 2, thick / 2, 3, h, 'body'),
        slab(w / 2 - 1 - stile, w / 2 - 1, -thick / 2, thick / 2, 3, h, 'body'),
        slab(-w / 2 + 1 + stile, w / 2 - 1 - stile, -thick / 2, thick / 2, 8, 8 + rail, 'body'),
        slab(-w / 2 + 1 + stile, w / 2 - 1 - stile, -thick / 2, thick / 2, h - rail, h, 'body'),
        ...Array.from({ length: slats }, (_, i) =>
            part(
                'box',
                -inner / 2 + gap * (i + 0.5),
                0,
                8 + rail,
                Math.min(3, gap * 0.5),
                thick * 0.75,
                h - 8 - rail * 2,
                'body',
            ),
        ),
    ];
};

/** Where a painting hangs: its centre at eye level, and never lower than this off the floor. */
const PAINTING_CENTRE = 150;
const PAINTING_LOWEST = 60;

/** Where a painting `h` tall starts above the floor. */
export const paintingBottom = (h: number) => Math.max(PAINTING_LOWEST, PAINTING_CENTRE - h / 2);

/**
 * How a painting is framed: the frame's width, and the white mount inside it (small pieces only).
 * The 3D view puts the artwork itself on the front, inside both.
 */
export const paintingFrame = (w: number, h: number) => {
    const frame = Math.min(4, Math.max(1.5, Math.min(w, h) * 0.05));
    const mount = Math.max(w, h) <= 100 ? Math.min(w, h) * 0.1 : 0;
    return { frame, mount };
};

/** A painting: a frame around a mount (or the canvas itself), hung at eye level. */
const painting = (w: number, d: number, h: number): ModelPart[] => {
    const z = paintingBottom(h);
    const { frame } = paintingFrame(w, h);
    return [
        slab(-w / 2 + frame, w / 2 - frame, -d / 2, d / 2 - 0.6, z + frame, z + h - frame, 'linen'),
        slab(-w / 2, w / 2, -d / 2, d / 2, z, z + frame, 'body'),
        slab(-w / 2, w / 2, -d / 2, d / 2, z + h - frame, z + h, 'body'),
        slab(-w / 2, -w / 2 + frame, -d / 2, d / 2, z + frame, z + h - frame, 'body'),
        slab(w / 2 - frame, w / 2, -d / 2, d / 2, z + frame, z + h - frame, 'body'),
    ];
};

/** The parts of a catalogue shape at a size: built to that size, so legs stay legs when it is resized. */
export const shapeModel = (shape: FurnitureShape, w: number, d: number, h: number): ModelPart[] => {
    switch (shape) {
        case 'sofa':
            return sofa(w, d, h, w > 220 ? 3 : w > 130 ? 2 : 1);
        case 'armchair':
            return sofa(w, d, h, 1);
        case 'cornerSofa':
            return cornerSofa(w, d, h);
        case 'table':
            return table(w, d, h);
        case 'roundTable':
        case 'ovalTable':
            return roundTable(w, d, h);
        case 'diningSet':
            return diningSet(w, d, h, false);
        case 'ovalDiningSet':
            return diningSet(w, d, h, true);
        case 'chair':
            return chair(w, d, h);
        case 'stool':
            return stool(w, d, h);
        case 'officeChair':
            return officeChair(w, d, h);
        case 'cabinet':
            return cabinet(w, d, h, false);
        case 'tallCabinet':
            return cabinet(w, d, h, true);
        case 'wardrobe':
            return wardrobe(w, d, h);
        case 'shelf':
            return shelf(w, d, h);
        case 'tvCabinet':
            return tvCabinet(w, d, h);
        case 'sink':
            return sink(w, d, h);
        case 'hob':
            return hob(w, d, h);
        case 'fridge':
            return fridge(w, d, h);
        case 'appliance':
            return appliance(w, d, h);
        case 'washer':
            return washer(w, d, h);
        case 'heatPump':
            return heatPump(w, d, h);
        case 'boiler':
            return boiler(w, d, h);
        case 'ventilationUnit':
            return ventilationUnit(w, d, h);
        case 'bed':
            return bed(w, d, h);
        case 'toilet':
            return toilet(w, d, h);
        case 'basin':
            return basin(w, d, h);
        case 'bathtub':
            return bathtub(w, d, h);
        case 'shower':
            return shower(w, d, h);
        case 'desk':
            return desk(w, d, h);
        case 'island':
            return island(w, d, h);
        case 'rug':
            return rug(w, d, false);
        case 'roundRug':
        case 'organicRug':
            return rug(w, d, true);
        case 'plant':
            return plant(w, d, h);
        case 'lamp':
            return lamp(w, d, h);
        case 'piano':
            return piano(w, d, h);
        case 'basket':
            return basket(w, d, h);
        case 'roomDivider':
            return roomDivider(w, d, h);
        case 'painting':
            return painting(w, d, h);
        case 'canopy':
        case 'railing':
        case 'stairwell':
            // Built from parts of their own (see canopy.ts and railing.ts).
            return [];
    }
};

const UPHOLSTERY = '#cfc7bb';
const TIMBER = '#b48a62';
const UNIT = '#e4dfd6';
const WHITE_GOODS = '#ecebe8';
const SANITARY = '#f4f4f2';
const RUG = '#cbbca4';

/** The colour of `body` for each shape when the item has no colour of its own. */
export const SHAPE_BODY_COLOR: Record<FurnitureShape, string> = {
    sofa: UPHOLSTERY,
    cornerSofa: UPHOLSTERY,
    armchair: UPHOLSTERY,
    bed: '#bfb2a0',
    table: TIMBER,
    roundTable: TIMBER,
    ovalTable: TIMBER,
    diningSet: TIMBER,
    ovalDiningSet: TIMBER,
    chair: TIMBER,
    stool: TIMBER,
    desk: TIMBER,
    shelf: TIMBER,
    tvCabinet: TIMBER,
    cabinet: UNIT,
    tallCabinet: UNIT,
    wardrobe: UNIT,
    sink: UNIT,
    hob: UNIT,
    island: UNIT,
    fridge: WHITE_GOODS,
    appliance: WHITE_GOODS,
    washer: WHITE_GOODS,
    heatPump: WHITE_GOODS,
    boiler: WHITE_GOODS,
    ventilationUnit: WHITE_GOODS,
    toilet: SANITARY,
    basin: SANITARY,
    bathtub: SANITARY,
    shower: SANITARY,
    officeChair: '#3d3d3d',
    rug: RUG,
    roundRug: RUG,
    organicRug: RUG,
    plant: '#c9b39a',
    lamp: '#3b3b3b',
    piano: '#2a2522',
    basket: '#c8a678',
    roomDivider: TIMBER,
    painting: '#2b2926',
    canopy: '#3d4145',
    railing: '#1f1f1f',
    stairwell: '#1f1f1f',
};

/**
 * A Studio piece's high-quality model: a GLB file an admin made (in Blender) and uploaded through
 * the MCP tools. The 3D view draws it in place of the model of parts, fitted to the item's size.
 * This is what the server measured when it came in.
 */
export type HqModelInfo = {
    /** Its size as made, in cm (before it is fitted to the piece). */
    width: number;
    depth: number;
    height: number;
    triangles: number;
    materials: number;
    textures: number;
    bytes: number;
    /** Unix seconds. */
    uploaded_at: number;
    uploaded_by: string | null;
};

/** Where the server serves a piece's high-quality model file. */
export const hqModelUrl = (file: string) => `/api/studio/models/${file}`;
