// Detailed furniture for the 3D view, built in code at each item's own size: cushioned sofas with
// throw pillows, turned and tapered legs, drawer and door fronts with handles, a piano with its keys,
// taps, hob rings, a bookcase full of books, plants with leaves. A resized piece is built again at
// its new size (three seats on a long sofa, more doors on a wide wardrobe), never stretched.
//
// Layouts follow the planner's parts models (shared/furniture-models.ts) so a piece reads the same on
// the plan: the chaise of the corner sofa on the left, a desk's drawers on the right, the cupboards
// of an island at its back. All in piece space (see mesh-kit): x across, y back (−) to front (+), z up.

import type { FurnitureShape } from '../furniture';

import { Kit, type KitMaterial, mat, move, rotX, rotY, rotZ, seeded, type V3 } from './mesh-kit';

// ---------- materials ----------

/** The piece's own colour and finish, and a darker shade of it: the 3D view paints them per item. */
export const BODY = mat('body');
export const ACCENT = mat('accent');

const OAK = mat('oak', '#c9a57a', 0.6);
const WALNUT = mat('walnut', '#6b4a33', 0.5);
const METAL = mat('metal', '#b9bdc2', 0.35, { metalness: 0.9 });
const CHROME = mat('chrome', '#e9ebee', 0.12, { metalness: 1 });
const BRASS = mat('brass', '#c9a66b', 0.3, { metalness: 1 });
const COPPER = mat('copper', '#b87345', 0.3, { metalness: 1 });
const DARK = mat('dark', '#2e2d2b', 0.6);
const BLACK = mat('black', '#151515', 0.5);
const BLACK_GLASS = mat('blackglass', '#141516', 0.06);
const STONE = mat('stone', '#dcd9d3', 0.3);
const CERAMIC = mat('ceramic', '#f8f8f6', 0.08);
const LINEN = mat('linen', '#f1eee8', 0.95);
const FABRIC = mat('fabric', '#d9d1c4', 0.95);
/** The 3D view's own see-through glass and glowing lamp light. */
export const GLASS = mat('glass');
export const LIGHT = mat('light');
const LEAVES = mat('leaves', '#4d7a3a', 0.7, { doubleSide: true });
const SOIL = mat('soil', '#3e3128', 0.95);
const STEM = mat('stem', '#6a5a3f', 0.8);
const IVORY = mat('ivory', '#f6f3ea', 0.25);
const EBONY = mat('ebony', '#121212', 0.2);
const RING = mat('ring', '#6b6b6b', 0.5);
const PANEL = mat('panel', '#e3e2df', 0.3);
const BUTTON = mat('button', '#9ea2a6', 0.4);
const OVEN_WINDOW = mat('ovenwindow', '#050505', 0.05);
const SMOKED = mat('smoked', '#3b4045', 0.05);
const DOOR_FRAME = mat('doorframe', '#d7d7d4', 0.3);
const WATER = mat('water', '#c9dde0', 0.05);
const SEAT = mat('seat', '#fbfbfa', 0.2);
const book = (color: string) => mat(`book${color}`, color, 0.7);

/** How shiny each shape's own material is. */
export const BODY_ROUGHNESS: Partial<Record<FurnitureShape, number>> = {
    sofa: 0.95,
    cornerSofa: 0.95,
    armchair: 0.95,
    bed: 0.95,
    officeChair: 0.9,
    fridge: 0.3,
    appliance: 0.3,
    washer: 0.3,
    heatPump: 0.35,
    boiler: 0.4,
    ventilationUnit: 0.4,
    toilet: 0.1,
    basin: 0.1,
    bathtub: 0.1,
    shower: 0.1,
    cabinet: 0.45,
    tallCabinet: 0.45,
    wardrobe: 0.45,
    sink: 0.45,
    hob: 0.45,
    island: 0.45,
    piano: 0.12,
    basket: 0.9,
    plant: 0.8,
    lamp: 0.45,
};

// ---------- shared bits ----------

/** Four legs `inset` in from the corners: round and tapering to rFoot, or square. */
const legs4 = (
    k: Kit,
    w: number,
    d: number,
    inset: number,
    z0: number,
    z1: number,
    m: KitMaterial,
    r = 2,
    rFoot?: number,
    square = false,
) => {
    const xs = w / 2 - inset;
    const ys = d / 2 - inset;
    for (const sx of [-1, 1]) {
        for (const sy of [-1, 1]) {
            if (square) k.box(m, sx * xs - r, sx * xs + r, sy * ys - r, sy * ys + r, z0, z1, 0.4);
            else k.cyl(m, sx * xs, sy * ys, z0, z1, rFoot ?? r * 0.7, { rTop: r, segs: 16 });
        }
    }
};

/** A leg leaning from its foot up to `top`, thinning towards the floor. */
const splayed = (k: Kit, top: V3, foot: V3, rTop: number, rFoot: number, m: KitMaterial) =>
    k.rod(m, foot, top, rFoot, { rEnd: rTop, segs: 14 });

/** A round knob on a front at y. */
const knob = (k: Kit, x: number, y: number, z: number, m: KitMaterial, r = 1.4) => {
    k.rod(m, [x, y, z], [x, y + 1.2, z], r * 0.45, { segs: 12, caps: false });
    k.sphere(m, [x, y + 1.6, z], r, r * 0.7, r, 16, 8);
};

/** A level bar handle on two standoffs from x0 to x1, at height z, on a front at y. */
const barLevel = (k: Kit, x0: number, x1: number, y: number, z: number, m: KitMaterial, r = 0.6, standoff = 2.2) => {
    k.rod(m, [x0, y + standoff, z], [x1, y + standoff, z], r, { segs: 12 });
    for (const q of [x0 + 1.2, x1 - 1.2]) k.rod(m, [q, y, z], [q, y + standoff, z], r * 0.8, { segs: 10, caps: false });
};

/** An upright bar handle from z0 to z1 at x, on a front at y. */
const barUpright = (k: Kit, z0: number, z1: number, y: number, x: number, m: KitMaterial, r = 0.6, standoff = 2.2) => {
    k.rod(m, [x, y + standoff, z0], [x, y + standoff, z1], r, { segs: 12 });
    for (const q of [z0 + 1.2, z1 - 1.2]) k.rod(m, [x, y, q], [x, y + standoff, q], r * 0.8, { segs: 10, caps: false });
};

/** A door or drawer front on the face at y, with a hair gap all round. */
const front = (
    k: Kit,
    x0: number,
    x1: number,
    z0: number,
    z1: number,
    y: number,
    m: KitMaterial,
    { gap = 0.3, thick = 1.8, r = 0.3 } = {},
) => k.box(m, x0 + gap, x1 - gap, y - 0.2, y + thick - 0.2, z0 + gap, z1 - gap, r);

/** A short cylinder sticking out of a front at y: a dial or a button. */
const dial = (k: Kit, x: number, y: number, z: number, r: number, length: number, m: KitMaterial) =>
    k.rod(m, [x, y, z], [x, y + length, z], r, { segs: 20 });

const doorsAcross = (w: number, each = 50) => {
    const n = Math.max(1, Math.round(w / each));
    return [n, w / n] as const;
};

// ---------- seating ----------

const throwPillow = (k: Kit, m: KitMaterial, size = 40) =>
    k.cushion(m, -size / 2, size / 2, -6, 6, 0, size - 2, { puff: 3, r: 5 });

const sofa = (k: Kit, w: number, d: number, h: number) => {
    const seats = w >= 200 ? 3 : w >= 120 ? 2 : 1;
    const hw = w / 2;
    const hd = d / 2;
    const leg = 13;
    const arm = Math.min(17, w * 0.16);
    const back = Math.min(20, d * 0.22);
    const seat = Math.min(44, h * 0.52);
    const baseTop = seat - 13;
    const armTop = Math.min(h - 20, seat + 19);
    legs4(k, w, d, 7, 0, leg + 1, OAK, 2.2, 1.5);
    k.box(BODY, -hw + 1, hw - 1, -hd + 1, hd - 2, leg, baseTop, 3);
    k.box(BODY, -hw + arm - 2, hw - arm + 2, -hd, -hd + back, baseTop - 2, h - 18, 4);
    for (const [x0, x1] of [
        [-hw, -hw + arm],
        [hw - arm, hw],
    ] as const)
        k.cushion(BODY, x0, x1, -hd, hd, leg, armTop, { r: 6, puff: 0.6 });
    const inner = w - 2 * arm;
    const each = inner / seats;
    for (let i = 0; i < seats; i++) {
        const x0 = -hw + arm + each * i;
        k.cushion(BODY, x0 + 0.4, x0 + each - 0.4, -hd + back - 2, hd - 1, baseTop, seat, { puff: 1.3 });
        k.with(rotX(11, [-hd + back - 2, seat]), () =>
            k.cushion(BODY, x0 + 0.8, x0 + each - 0.8, -hd + back - 4, -hd + back + 14, seat - 1, h + 1, { puff: 2.2 }),
        );
    }
    for (const sx of [-1, 1]) {
        k.with(
            move(sx * (hw - arm - 18), -hd + back + 20, seat + 1)
                .multiply(rotX(25))
                .multiply(rotZ(sx * -12)),
            () => throwPillow(k, ACCENT),
        );
    }
};

const armchair = (k: Kit, w: number, d: number, h: number) => {
    const hw = w / 2;
    const hd = d / 2;
    const leg = 15;
    const arm = Math.min(15, w * 0.17);
    const back = Math.min(18, d * 0.22);
    const seat = Math.min(43, h * 0.5);
    const baseTop = seat - 12;
    for (const sx of [-1, 1])
        for (const sy of [-1, 1])
            splayed(k, [sx * (hw - 10), sy * (hd - 10), leg + 1], [sx * (hw - 6), sy * (hd - 6), 0], 2.2, 1.4, OAK);
    k.box(BODY, -hw + 1, hw - 1, -hd + 1, hd - 2, leg, baseTop, 3);
    k.with(rotX(6, [-hd, baseTop]), () =>
        k.cushion(BODY, -hw + 2, hw - 2, -hd, -hd + back, baseTop - 2, h, { r: 7, puff: 1 }),
    );
    for (const [x0, x1] of [
        [-hw, -hw + arm],
        [hw - arm, hw],
    ] as const)
        k.cushion(BODY, x0, x1, -hd + 2, hd - 1, leg, seat + 17, { r: 6, puff: 0.6 });
    k.cushion(BODY, -hw + arm + 0.3, hw - arm - 0.3, -hd + back, hd - 1, baseTop, seat, { puff: 1.4 });
    k.with(move(0, -hd + back + 9, seat).multiply(rotX(18)), () => throwPillow(k, ACCENT, 36));
};

const cornerSofa = (k: Kit, w: number, d: number, h: number) => {
    const hw = w / 2;
    const hd = d / 2;
    const leg = 13;
    const sd = Math.min(95, d * 0.5, w * 0.45);
    const back = 20;
    const arm = 18;
    const seat = Math.min(44, h * 0.52);
    const baseTop = seat - 13;
    const armTop = seat + 19;
    for (const [x, y] of [
        [-hw + 7, -hd + 7],
        [hw - 7, -hd + 7],
        [hw - 7, -hd + sd - 7],
        [-hw + 7, hd - 7],
        [-hw + sd - 7, hd - 7],
        [-hw + sd - 7, -hd + sd - 7],
    ] as const)
        k.cyl(OAK, x, y, 0, leg + 1, 1.5, { rTop: 2.2, segs: 16 });
    // The base under both legs of the L, the backs along the top and the left, an arm at each free end.
    k.box(BODY, -hw + 1, hw - 1, -hd + 1, -hd + sd - 1, leg, baseTop, 3);
    k.box(BODY, -hw + 1, -hw + sd - 1, -hd + sd - 4, hd - 1, leg, baseTop, 3);
    k.box(BODY, -hw, hw - arm + 2, -hd, -hd + back, baseTop - 2, h - 18, 4);
    k.box(BODY, -hw, -hw + back, -hd, hd - arm + 2, baseTop - 2, h - 18, 4);
    k.cushion(BODY, hw - arm, hw, -hd, -hd + sd, leg, armTop, { r: 6, puff: 0.6 });
    k.cushion(BODY, -hw, -hw + sd, hd - arm, hd, leg, armTop, { r: 6, puff: 0.6 });
    // Seat cushions: the corner, then along the top and down the left.
    k.cushion(BODY, -hw + back, -hw + sd, -hd + back, -hd + sd, baseTop, seat, { puff: 1.3 });
    const run = hw - arm - (-hw + sd);
    const n = Math.max(1, Math.round(run / 70));
    for (let i = 0; i < n; i++) {
        const x0 = -hw + sd + (run / n) * i;
        k.cushion(BODY, x0 + 0.4, x0 + run / n - 0.4, -hd + back, -hd + sd, baseTop, seat, { puff: 1.3 });
    }
    const down = hd - arm - (-hd + sd);
    const m = Math.max(1, Math.round(down / 70));
    for (let i = 0; i < m; i++) {
        const y0 = -hd + sd + (down / m) * i;
        k.cushion(BODY, -hw + back, -hw + sd, y0 + 0.4, y0 + down / m - 0.4, baseTop, seat, { puff: 1.3 });
    }
    // Back cushions leaning on both backs.
    const span = hw - arm - (-hw + back);
    const nb = Math.max(2, Math.round(span / 65));
    for (let i = 0; i < nb; i++) {
        const x0 = -hw + back + (span / nb) * i;
        k.with(rotX(11, [-hd + back - 2, seat]), () =>
            k.cushion(BODY, x0 + 0.8, x0 + span / nb - 0.8, -hd + back - 4, -hd + back + 14, seat - 1, h + 1, {
                puff: 2.2,
            }),
        );
    }
    const side = hd - arm - (-hd + back + 18);
    const ns = Math.max(1, Math.round(side / 65));
    for (let i = 0; i < ns; i++) {
        const y0 = -hd + back + 18 + (side / ns) * i;
        k.with(rotY(-11, [-hw + back - 2, seat]), () =>
            k.cushion(BODY, -hw + back - 4, -hw + back + 14, y0 + 0.8, y0 + side / ns - 0.8, seat - 1, h + 1, {
                puff: 2.2,
            }),
        );
    }
    for (const [x, y, a] of [
        [hw - arm - 22, -hd + back + 10, 0],
        [-hw + back + 30, -hd + back + 10, 15],
    ] as const)
        k.with(
            move(x, y, seat + 1)
                .multiply(rotZ(a))
                .multiply(rotX(25)),
            () => throwPillow(k, ACCENT),
        );
};

/** A wooden dining chair facing +y, with a fabric seat pad. */
const chair = (k: Kit, w: number, d: number, h: number) => {
    const hw = w / 2;
    const hd = d / 2;
    const seat = Math.min(46, h * 0.55);
    const t = 3.2;
    for (const sx of [-1, 1]) {
        const x = sx * (hw - t / 2 - 0.5);
        k.rod(BODY, [x, hd - 3, 0], [x, hd - 3, seat - 3], t / 2, { rEnd: (t / 2) * 1.1, segs: 14 });
        k.rod(BODY, [x, -hd + 3, 0], [x, -hd + 2.5, seat - 3], t / 2, { rEnd: (t / 2) * 1.1, segs: 14 });
        // The back legs run on up into the back posts, raked a little.
        k.rod(BODY, [x, -hd + 2.5, seat - 3], [x, -hd + 0.5, h], (t / 2) * 1.05, { rEnd: (t / 2) * 0.9, segs: 14 });
        k.rod(BODY, [x, -hd + 3, 14], [x, hd - 3, 14], 0.9, { segs: 10 });
    }
    k.box(BODY, -hw + 0.5, hw - 0.5, -hd + 1.5, hd - 1.5, seat - 6, seat - 3, 0.6);
    k.cushion(FABRIC, -hw + 1, hw - 1, -hd + 2.5, hd - 1, seat - 3.2, seat, { puff: 0.5, r: 1.2 });
    // A curved top rail and a lower rail across the back.
    for (const [z0, z1] of [
        [h - 12, h - 2],
        [seat + 10, seat + 14],
    ] as const) {
        const segs = 8;
        const yb = -hd + 0.5 + ((h - z1) / (h - seat + 3)) * 2;
        for (let i = 0; i < segs; i++) {
            const a0 = -hw + 2 + ((w - 4) * i) / segs;
            const a1 = -hw + 2 + ((w - 4) * (i + 1)) / segs;
            const yy = yb - (1.8 * (Math.sin((Math.PI * i) / segs) + Math.sin((Math.PI * (i + 1)) / segs))) / 2;
            k.box(BODY, a0, a1 + 0.05, yy - 1, yy + 1, z0, z1, i === 0 || i === segs - 1 ? 0.5 : 0.2, { seg: 1 });
        }
    }
    k.rod(BODY, [-hw + 2, 0, 16], [hw - 2, 0, 16], 0.9, { segs: 10 });
};

const stool = (k: Kit, w: number, d: number, h: number, bar: boolean) => {
    const r = Math.min(w, d) / 2;
    const sr = r * 0.92;
    if (bar) {
        // A padded round seat on four black legs with a foot ring.
        k.lathe(
            BODY,
            0,
            0,
            sr,
            sr,
            [
                [sr * 0.6, h - 5],
                [1.5, h - 5],
                [0.2, h - 3.5],
                [0, h - 1.5],
                [1.2, h],
                [sr, h],
            ],
            { segs: 40 },
        );
        k.cyl(BLACK, 0, 0, h - 7, h - 5, sr * 0.75, { segs: 32 });
        for (let i = 0; i < 4; i++) {
            const a = Math.PI / 4 + (i * Math.PI) / 2;
            k.rod(
                BLACK,
                [Math.cos(a) * (r - 1), Math.sin(a) * (r - 1), 0],
                [Math.cos(a) * sr * 0.55, Math.sin(a) * sr * 0.55, h - 6.5],
                1.1,
            );
        }
        const ring = Math.min(28, h * 0.4);
        const rr = sr * 0.55 + (r - 1 - sr * 0.55) * (1 - ring / (h - 6.5));
        k.torus(BLACK, [0, 0, ring], rr, 0.8, { segs: 40, tube: 8 });
    } else {
        // A turned wooden seat on three splayed legs, tied by rails.
        k.lathe(
            BODY,
            0,
            0,
            sr,
            sr,
            [
                [sr - 0.01, h - 3.5],
                [0.8, h - 3.5],
                [0, h - 2.5],
                [0.5, h - 0.4],
                [1.5, h],
                [sr, h - 0.6],
            ],
            { segs: 40 },
        );
        const rail = Math.min(16, h * 0.35);
        const rr = sr * 0.5 + (r - 2 - sr * 0.5) * (1 - rail / (h - 3.4));
        for (let i = 0; i < 3; i++) {
            const a = (i * 2 * Math.PI) / 3 + Math.PI / 2;
            const b = a + (2 * Math.PI) / 3;
            splayed(
                k,
                [Math.cos(a) * sr * 0.5, Math.sin(a) * sr * 0.5, h - 3.4],
                [Math.cos(a) * (r - 2), Math.sin(a) * (r - 2), 0],
                1.8,
                1.2,
                BODY,
            );
            k.rod(BODY, [Math.cos(a) * rr, Math.sin(a) * rr, rail], [Math.cos(b) * rr, Math.sin(b) * rr, rail], 0.8, {
                segs: 10,
            });
        }
    }
};

const officeChair = (k: Kit, w: number, d: number, h: number) => {
    const hw = w / 2;
    const hd = d / 2;
    const seat = Math.min(48, h * 0.5);
    // A five-star base on castors, a gas lift.
    const reach = Math.min(w, d) / 2 - 3;
    for (let i = 0; i < 5; i++) {
        const a = Math.PI / 2 + (i * 2 * Math.PI) / 5;
        const tip: V3 = [Math.cos(a) * reach, Math.sin(a) * reach, 7];
        k.path(BLACK, [[0, 0, 8.5], [tip[0] * 0.5, tip[1] * 0.5, 8], tip], 1.6, 10);
        k.sphere(BLACK, [tip[0], tip[1], 3], 3, 3, 3, 16, 8);
        k.rod(METAL, [tip[0], tip[1], 5], [tip[0], tip[1], 7], 0.8, { segs: 8 });
    }
    k.cyl(BLACK, 0, 0, 6, 10, 4.5, { rTop: 3.6, segs: 24 });
    k.cyl(CHROME, 0, 0, 10, seat - 9, 1.6, { segs: 20 });
    k.cyl(BLACK, 0, 0, seat - 13, seat - 7, 2.6, { segs: 20 });
    k.box(BLACK, -12, 12, -10, 10, seat - 8, seat - 5.5, 0.8);
    // Seat, a curved back on a spine, armrests.
    k.cushion(BODY, -hw * 0.82, hw * 0.82, -hd * 0.7, hd * 0.78, seat - 6, seat, { puff: 0.8, r: 3 });
    k.with(rotX(8, [-hd * 0.75, seat + 4]), () => {
        k.box(BLACK, -hw * 0.72, hw * 0.72, -hd * 0.82, -hd * 0.72, seat + 6, h, 2.5, { seg: 3 });
        k.cushion(BODY, -hw * 0.66, hw * 0.66, -hd * 0.74, -hd * 0.64, seat + 8, h - 2, { puff: 0.8, r: 2 });
    });
    k.path(
        BLACK,
        [
            [0, -hd * 0.62, seat - 6.5],
            [0, -hd * 0.8, seat - 4],
            [0, -hd * 0.86, seat + 10],
        ],
        1.6,
        10,
    );
    for (const sx of [-1, 1]) {
        const x = sx * hw * 0.84;
        k.path(
            BLACK,
            [
                [x * 0.85, -hd * 0.3, seat - 5.5],
                [x, -hd * 0.3, seat - 3],
                [x, -hd * 0.25, seat + 18],
            ],
            1.2,
            10,
        );
        k.box(BLACK, x - 3, x + 3, -hd * 0.55, hd * 0.25, seat + 18, seat + 21, 1.4);
    }
};

// ---------- tables ----------

const table = (k: Kit, w: number, d: number, h: number) => {
    const hw = w / 2;
    const hd = d / 2;
    if (h < 55) {
        // A low coffee table: a thick top, a shelf below, square legs.
        k.box(BODY, -hw, hw, -hd, hd, h - 4, h, 1.2, { seg: 3 });
        k.box(BODY, -hw + 6, hw - 6, -hd + 6, hd - 6, 10, 12, 0.6);
        legs4(k, w, d, 5, 0, h - 4, BODY, 2.6, undefined, true);
        return;
    }
    const top = 3.5;
    k.box(BODY, -hw, hw, -hd, hd, h - top, h, 1, { seg: 3 });
    // Apron rails under the top, and square legs tapering to the floor.
    k.box(BODY, -hw + 6, hw - 6, -hd + 6.5, -hd + 8.5, h - top - 9, h - top, 0.3);
    k.box(BODY, -hw + 6, hw - 6, hd - 8.5, hd - 6.5, h - top - 9, h - top, 0.3);
    k.box(BODY, -hw + 6.5, -hw + 8.5, -hd + 6, hd - 6, h - top - 9, h - top, 0.3);
    k.box(BODY, hw - 8.5, hw - 6.5, -hd + 6, hd - 6, h - top - 9, h - top, 0.3);
    for (const sx of [-1, 1])
        for (const sy of [-1, 1])
            k.lathe(
                BODY,
                sx * (hw - 8),
                sy * (hd - 8),
                3.2,
                3.2,
                [
                    [1, 0],
                    [0, h - top],
                ],
                { n: 8, segs: 24 },
            );
};

/** A turned pedestal: a wide soft foot, a waisted stem, flaring under the top. */
const pedestal = (k: Kit, x: number, y: number, foot: number, top: number) =>
    k.lathe(
        BODY,
        x,
        y,
        foot,
        foot,
        [
            [0, 0],
            [0, 2],
            [foot * 0.15, 3.5],
            [foot * 0.55, 8],
            [foot - 6, top * 0.35],
            [foot - 5.2, top * 0.7],
            [foot - 9, top - 1],
            [foot - 12, top],
        ],
        { segs: 48, sharp: [1] },
    );

const roundTable = (k: Kit, w: number, d: number, h: number) => {
    const hw = w / 2;
    const hd = d / 2;
    const top = w < 70 ? 3 : 3.5;
    k.lathe(
        BODY,
        0,
        0,
        hw,
        hd,
        [
            [1.6, h - top],
            [0.4, h - top + 0.6],
            [0, h - top / 2],
            [0.4, h - 0.4],
            [1.2, h],
        ],
        { segs: w > 80 ? 72 : 48 },
    );
    if (w < 70) {
        // A side table on three slim legs.
        for (let i = 0; i < 3; i++) {
            const a = Math.PI / 2 + (i * 2 * Math.PI) / 3;
            splayed(
                k,
                [Math.cos(a) * hw * 0.45, Math.sin(a) * hd * 0.45, h - top],
                [Math.cos(a) * hw * 0.78, Math.sin(a) * hd * 0.78, 0],
                1.6,
                1,
                BODY,
            );
        }
        k.lathe(
            BODY,
            0,
            0,
            hw * 0.55,
            hd * 0.55,
            [
                [0.1, h - top - 1.2],
                [0, h - top],
            ],
            { segs: 40 },
        );
    } else if (w > d * 1.4) {
        for (const x of [-hw * 0.5, hw * 0.5]) pedestal(k, x, 0, Math.min(hd, hw) * 0.55, h - top);
    } else pedestal(k, 0, 0, Math.min(hw, hd) * 0.5, h - top);
};

const desk = (k: Kit, w: number, d: number, h: number) => {
    const hw = w / 2;
    const hd = d / 2;
    const ped = Math.min(42, w * 0.3);
    k.box(BODY, -hw, hw, -hd, hd, h - 3, h, 0.8, { seg: 3 });
    // A drawer pedestal on the right.
    const x0 = hw - ped;
    const x1 = hw - 2;
    k.box(BODY, x0, x1, -hd + 3, hd - 3, 2, h - 3, 0.4);
    k.box(DARK, x0 + 1, x1 - 1, -hd + 4, hd - 5, 0, 2, 0.2);
    const rows = [
        [2, (h - 3) * 0.33],
        [(h - 3) * 0.33, (h - 3) * 0.66],
        [(h - 3) * 0.66, h - 3.5],
    ] as const;
    for (const [z0, z1] of rows) {
        front(k, x0, x1, z0, z1, hd - 3, BODY);
        barLevel(k, (x0 + x1) / 2 - 6, (x0 + x1) / 2 + 6, hd - 1.4, z1 - 5, METAL, 0.5);
    }
    // A black steel frame on the left, and a modesty panel at the back.
    for (const y of [-hd + 4, hd - 4]) k.rod(BLACK, [-hw + 4, y, 0], [-hw + 4, y, h - 3], 1.6);
    k.rod(BLACK, [-hw + 4, -hd + 4, h - 5], [-hw + 4, hd - 4, h - 5], 1.4);
    k.rod(BLACK, [-hw + 4, -hd + 4, 1.5], [-hw + 4, hd - 4, 1.5], 1.4);
    k.box(BODY, -hw + 6, x0, -hd + 3, -hd + 4.5, h - 30, h - 3, 0.3);
};

/** A table with chairs on both long sides, and at the ends of an oval one (as on the plan). */
const diningSet = (k: Kit, w: number, d: number, h: number, oval: boolean) => {
    const hw = w / 2;
    const hd = d / 2;
    const chairD = Math.min(45, d * 0.28);
    const tableD = d - chairD * 1.2;
    const tableW = oval ? w - chairD * 1.2 : w;
    const span = oval ? Math.max(Math.min(tableW - 20, tableW - tableD + 50), 1) : w;
    const perSide = Math.max(1, Math.floor((span + 10) / 60));
    const chairW = Math.min(45, (span / perSide) * 0.75);
    const tableH = Math.min(75, h);
    if (oval) roundTable(k, tableW, tableD, tableH);
    else table(k, tableW, tableD, tableH);
    for (let i = 0; i < perSide; i++) {
        const x = -span / 2 + (span / perSide) * (i + 0.5);
        k.with(move(x, -hd + chairD / 2), () => chair(k, chairW, chairD, h));
        k.with(move(x, hd - chairD / 2).multiply(rotZ(180)), () => chair(k, chairW, chairD, h));
    }
    if (oval) {
        const endW = Math.min(45, tableD * 0.5);
        k.with(move(-hw + chairD / 2, 0).multiply(rotZ(-90)), () => chair(k, endW, chairD, h));
        k.with(move(hw - chairD / 2, 0).multiply(rotZ(90)), () => chair(k, endW, chairD, h));
    }
};

// ---------- storage ----------

const plinth = (k: Kit, w: number, d: number, height: number, recess = 5, m = DARK) =>
    k.box(m, -w / 2 + 1, w / 2 - 1, -d / 2 + 1, d / 2 - recess, 0, height, 0.2);

type KitchenFront = readonly [number, number, 'drawer' | 'doors' | 'oven'];

/** A kitchen base unit: a plinth, the carcass, its fronts, a stone worktop. */
const kitchenBase = (k: Kit, w: number, d: number, h: number, fronts: KitchenFront[]) => {
    const hw = w / 2;
    const hd = d / 2;
    const top = 4;
    plinth(k, w, d - 2, 10, 6);
    k.box(BODY, -hw + 0.2, hw - 0.2, -hd, hd - 4, 10, h - top, 0.2);
    const y = hd - 4;
    for (const [z0, z1, kind] of fronts) {
        if (kind === 'drawer') {
            front(k, -hw, hw, z0, z1, y, BODY);
            const half = Math.min(14, w * 0.25);
            barLevel(k, -half, half, y + 1.6, z1 - 5, METAL, 0.55);
        } else if (kind === 'doors') {
            const [n, each] = doorsAcross(w, 50);
            for (let i = 0; i < n; i++) {
                const x0 = -hw + each * i;
                front(k, x0, x0 + each, z0, z1, y, BODY);
                const hx = n === 1 || i % 2 === 0 ? x0 + each - 4 : x0 + 4;
                barUpright(k, z1 - 18, z1 - 5, y + 1.6, hx, METAL, 0.55);
            }
        } else {
            // An oven: a black glass front with a window and a long handle.
            front(k, -hw, hw, z0, z1, y, BLACK_GLASS, { r: 0.4 });
            k.box(OVEN_WINDOW, -hw + 6, hw - 6, y + 1.5, y + 1.8, z0 + 6, z1 - 14, 0.2);
            barLevel(k, -hw + 8, hw - 8, y + 1.6, z1 - 6, METAL, 0.7, 3);
            for (const x of [-hw + 10, hw - 10]) dial(k, x, y + 1.6, z1 - 3, 1.6, 1.4, METAL);
        }
    }
    k.box(STONE, -hw, hw, -hd, hd, h - top, h, 0.3);
};

/** A low cabinet: a kitchen unit, a nightstand, a dresser, a filing cabinet or a sideboard, by its size. */
const cabinet = (k: Kit, w: number, d: number, h: number, type: string) => {
    const hw = w / 2;
    const hd = d / 2;
    if (type === 'baseCabinet' || type === 'wideCabinet') {
        const fronts: KitchenFront[] =
            type === 'baseCabinet'
                ? [
                      [h - 21, h - 4, 'drawer'],
                      [10, h - 21, 'doors'],
                  ]
                : [
                      [h - 21, h - 4, 'drawer'],
                      [h - 49, h - 21, 'drawer'],
                      [10, h - 49, 'drawer'],
                  ];
        kitchenBase(k, w, d, h, fronts);
        return;
    }
    if (type === 'nightstand' || (w <= 60 && h <= 65)) {
        const leg = Math.min(16, h * 0.3);
        for (const sx of [-1, 1])
            for (const sy of [-1, 1])
                splayed(k, [sx * (hw - 5), sy * (hd - 5), leg + 0.5], [sx * (hw - 3), sy * (hd - 3), 0], 1.6, 1.1, OAK);
        k.box(BODY, -hw, hw, -hd, hd - 1.8, leg, h, 0.8);
        const mid = leg + (h - leg) / 2;
        for (const [z0, z1] of [
            [leg + 1, mid],
            [mid, h - 1],
        ] as const) {
            front(k, -hw + 1, hw - 1, z0, z1, hd - 1.8, BODY);
            knob(k, 0, hd, (z0 + z1) / 2 + 2, BRASS, 1.2);
        }
        return;
    }
    if (type === 'dresser') {
        plinth(k, w, d, 8, 3, OAK);
        k.box(BODY, -hw, hw, -hd, hd - 1.8, 8, h, 0.8);
        const rows = 3;
        const each = (h - 9) / rows;
        for (let i = 0; i < rows; i++) {
            const z0 = 8.5 + each * i;
            if (i === rows - 1) {
                for (const [x0, x1] of [
                    [-hw + 1, 0],
                    [0, hw - 1],
                ] as const) {
                    front(k, x0, x1, z0, z0 + each, hd - 1.8, BODY);
                    knob(k, (x0 + x1) / 2, hd, z0 + each / 2, BRASS, 1.3);
                }
            } else {
                front(k, -hw + 1, hw - 1, z0, z0 + each, hd - 1.8, BODY);
                for (const x of [-w / 4, w / 4]) knob(k, x, hd, z0 + each / 2, BRASS, 1.3);
            }
        }
        return;
    }
    if (type === 'filingCabinet') {
        k.box(BODY, -hw, hw, -hd, hd - 1.5, 2, h, 0.8);
        k.box(DARK, -hw + 2, hw - 2, -hd + 2, hd - 4, 0, 2, 0.2);
        const rows = Math.max(2, Math.round(h / 25));
        const each = (h - 3) / rows;
        for (let i = 0; i < rows; i++) {
            const z0 = 2.5 + each * i;
            front(k, -hw + 1, hw - 1, z0, z0 + each, hd - 1.5, BODY, { r: 0.6 });
            const zc = z0 + each * 0.68;
            k.box(METAL, -6, 6, hd + 0.2, hd + 1.4, zc - 1, zc + 1.2, 0.4);
            k.box(METAL, -4, 4, hd + 0.2, hd + 0.6, zc + 3, zc + 6, 0.2);
        }
        return;
    }
    // A sideboard on legs, its doors fluted.
    const leg = Math.min(14, h * 0.18);
    for (const sx of [-1, 1])
        for (const sy of [-1, 1]) k.cyl(OAK, sx * (hw - 6), sy * (hd - 6), 0, leg + 0.5, 1.4, { rTop: 2, segs: 16 });
    k.box(BODY, -hw, hw, -hd, hd - 1.8, leg, h, 0.8);
    const [n, each] = doorsAcross(w, 45);
    for (let i = 0; i < n; i++) {
        const x0 = -hw + each * i + 0.8;
        const x1 = x0 + each - 1.6;
        front(k, x0, x1, leg + 1, h - 1, hd - 1.8, BODY);
        const flutes = Math.max(4, Math.floor((x1 - x0) / 3.2));
        const fw = (x1 - x0 - 2) / flutes;
        for (let f = 0; f < flutes; f++) {
            const fx = x0 + 1 + fw * (f + 0.5);
            k.rod(BODY, [fx, hd + 0.1, leg + 3], [fx, hd + 0.1, h - 3], fw * 0.42, { segs: 10 });
        }
        const hx = i % 2 === 0 ? x1 - 3 : x0 + 3;
        k.rod(BRASS, [hx, hd + 1, h - 22], [hx, hd + 1, h - 8], 0.7);
    }
};

/** A tall kitchen column (doors split low and high) or a wardrobe (full-height panelled doors, a cornice). */
const tallCabinet = (k: Kit, w: number, d: number, h: number, wardrobe: boolean) => {
    const hw = w / 2;
    const hd = d / 2;
    const pl = 10;
    plinth(k, w, d, pl, 5);
    k.box(BODY, -hw, hw, -hd, hd - 2, pl, h, 0.4);
    const [n, each] = doorsAcross(w, wardrobe ? 50 : 60);
    const split = pl + (h - pl) * 0.62;
    for (let i = 0; i < n; i++) {
        const x0 = -hw + each * i;
        const hx = n === 1 || i % 2 === 0 ? x0 + each - 4 : x0 + 4;
        if (!wardrobe) {
            front(k, x0, x0 + each, pl, split, hd - 2, BODY);
            front(k, x0, x0 + each, split, h, hd - 2, BODY);
            barUpright(k, split - 32, split - 4, hd - 0.4, hx, METAL);
            barUpright(k, split + 4, split + 30, hd - 0.4, hx, METAL);
        } else {
            front(k, x0, x0 + each, pl, h - 6, hd - 2, BODY);
            // A raised panel on each door.
            k.box(BODY, x0 + 7, x0 + each - 7, hd - 0.6, hd - 0.1, pl + 12, h - 20, 0.6);
            barUpright(k, h * 0.42, h * 0.42 + 40, hd - 0.4, hx, BRASS);
        }
    }
    if (wardrobe) k.box(BODY, -hw - 0.5, hw + 0.5, -hd, hd + 0.5, h - 6, h, 0.6);
};

const tvCabinet = (k: Kit, w: number, d: number, h: number) => {
    const hw = w / 2;
    const hd = d / 2;
    const leg = Math.min(12, h * 0.25);
    for (const sx of [-1, 1])
        for (const sy of [-1, 1])
            k.cyl(BLACK, sx * (hw - 8), sy * (hd - 6), 0, leg + 0.5, 1.2, { rTop: 1.4, segs: 14 });
    k.box(BODY, -hw, hw, -hd, hd, leg, h, 0.8, { seg: 3 });
    // An open middle with a shelf, slatted doors either side.
    const mid = Math.min(60, w * 0.34);
    k.box(DARK, -mid / 2, mid / 2, -hd + 2, hd + 0.1, leg + 2, h - 2, 0.2);
    k.box(BODY, -mid / 2 + 0.5, mid / 2 - 0.5, -hd + 2.5, hd + 0.2, (leg + h) / 2 - 0.8, (leg + h) / 2 + 0.8, 0.2);
    for (const [x0, x1] of [
        [-hw + 1, -mid / 2 - 0.5],
        [mid / 2 + 0.5, hw - 1],
    ] as const) {
        front(k, x0, x1, leg + 1, h - 1, hd - 0.2, BODY, { thick: 0.8 });
        const slats = Math.max(6, Math.floor((x1 - x0) / 3));
        const sw = (x1 - x0) / slats;
        for (let s = 0; s < slats; s++) {
            const sx = x0 + sw * s;
            k.box(WALNUT, sx + 0.35, sx + sw - 0.35, hd + 0.5, hd + 1.7, leg + 2, h - 2, 0.3, { seg: 1 });
        }
    }
};

const COVERS = ['#8a5a44', '#3f5a62', '#c8b48a', '#6f7a5c', '#b9b2a6', '#2f3438', '#a2673e', '#e4ddd0'];

const bookcase = (k: Kit, w: number, d: number, h: number) => {
    const hw = w / 2;
    const hd = d / 2;
    const t = 2.2;
    k.box(BODY, -hw, -hw + t, -hd, hd, 0, h, 0.3);
    k.box(BODY, hw - t, hw, -hd, hd, 0, h, 0.3);
    k.box(BODY, -hw + t, hw - t, -hd, -hd + 1, 0, h, 0);
    const levels = Math.max(1, Math.round(h / 36));
    const gap = h / levels;
    const rnd = seeded(4);
    for (let i = 0; i <= levels; i++) {
        const z = Math.min(i * gap, h - t);
        k.box(BODY, -hw + t, hw - t, -hd + 1, hd, z, z + t, 0.3);
        if (i >= levels || gap < 20) continue;
        // Books along part of each shelf, and a vase or a stack of books on some.
        let x = -hw + t + 1 + rnd() * 6;
        const end = hw - t - 1 - (i % 2 ? rnd() * w * 0.35 : 2);
        while (x < end) {
            const bw = 1.8 + rnd() * 2.2;
            const bh = Math.min(gap - t - 3, 18 + rnd() * 10);
            const bd = Math.max(8, d - 6 - rnd() * 4);
            if (x + bw > end) break;
            k.box(
                book(COVERS[Math.floor(rnd() * COVERS.length)]!),
                x,
                x + bw,
                -hd + 2,
                -hd + 2 + bd,
                z + t,
                z + t + bh,
                0.25,
                { seg: 1 },
            );
            x += bw + 0.1;
        }
        if (i % 2 && end + 12 < hw - t) {
            const cx = (end + hw - t) / 2;
            if (i % 4 === 1) {
                k.lathe(
                    CERAMIC,
                    cx,
                    0,
                    5,
                    5,
                    [
                        [5, z + t],
                        [0.5, z + t + 3],
                        [0, z + t + 9],
                        [2.2, z + t + 15],
                        [2.5, z + t + 16.5],
                    ],
                    { segs: 32, capEnd: false },
                );
            } else {
                for (let s = 0; s < 3; s++)
                    k.box(
                        book(COVERS[(i + s) % COVERS.length]!),
                        cx - 10 + s,
                        cx + 10 - s,
                        -7 + s,
                        7 - s,
                        z + t + s * 3,
                        z + t + s * 3 + 3,
                        0.25,
                        { seg: 1 },
                    );
            }
        }
    }
};

// ---------- kitchen ----------

const sinkUnit = (k: Kit, w: number, d: number, h: number) => {
    const hd = d / 2;
    kitchenBase(k, w, d, h, [[10, h - 4, 'doors']]);
    // A stainless bowl sunk in the worktop.
    const bw = Math.min(50, w - 16);
    const bd = d - 24;
    const cy = -hd + 12 + bd / 2;
    k.lathe(
        METAL,
        0,
        cy,
        bw / 2 + 1.5,
        bd / 2 + 1.5,
        [
            [0, h + 0.05],
            [1.5, h + 0.05],
            [1.5, h - 1],
            [2.2, h - 17],
            [6, h - 19],
        ],
        { n: 8, segs: 64, sharp: [1, 2], capStart: false },
    );
    k.cyl(CHROME, 0, cy + bd / 4, h - 19.05, h - 18.9, 3.5, { segs: 24 });
    // A swan-neck tap at the back.
    const ty = -hd + 6;
    k.cyl(CHROME, 0, ty, h, h + 3, 2.6, { segs: 24, bevel: 0.4 });
    const neck: V3[] = [
        [0, ty, h + 3],
        [0, ty, h + 28],
    ];
    for (let i = 1; i <= 12; i++) {
        const a = (Math.PI * i) / 12;
        neck.push([0, ty + 8 - 8 * Math.cos(a), h + 28 + 8 * Math.sin(a)]);
    }
    neck.push([0, ty + 16, h + 22]);
    k.path(CHROME, neck, 1.1, 14);
    k.rod(CHROME, [2.5, ty, h + 6], [7, ty, h + 7], 0.5, { segs: 10 });
};

const hobUnit = (k: Kit, w: number, d: number, h: number) => {
    const hw = w / 2;
    const hd = d / 2;
    kitchenBase(k, w, d, h, [
        [h - 19, h - 4, 'drawer'],
        [10, h - 19, 'oven'],
    ]);
    k.box(BLACK_GLASS, -hw + 3, hw - 3, -hd + 4, hd - 4, h, h + 0.6, 0.3);
    for (const [sx, sy, r] of [
        [-1, -1, 9],
        [1, -1, 7],
        [-1, 1, 7],
        [1, 1, 9],
    ] as const) {
        const x = (sx * w) / 4.4;
        const y = (sy * d) / 4.4;
        k.torus(RING, [x, y, h + 0.62], r, 0.12, { segs: 48, tube: 4 });
        k.torus(RING, [x, y, h + 0.62], r * 0.6, 0.1, { segs: 40, tube: 4 });
    }
};

const fridge = (k: Kit, w: number, d: number, h: number) => {
    const hw = w / 2;
    const hd = d / 2;
    const split = h * 0.36;
    k.box(BODY, -hw, hw, -hd, hd - 3, 1.5, h, 1.2);
    for (const [z0, z1] of [
        [1.5, split],
        [split, h],
    ] as const)
        k.box(BODY, -hw + 0.2, hw - 0.2, hd - 3, hd, z0 + 0.3, z1 - 0.3, 1.2, { seg: 3 });
    k.box(DARK, -hw + 2, hw - 2, -hd + 2, hd - 4, 0, 1.5, 0.2);
    barUpright(k, split + 6, split + 46, hd, hw - 5, METAL, 0.8, 2.8);
    barUpright(k, split - 32, split - 6, hd, hw - 5, METAL, 0.8, 2.8);
};

const dishwasher = (k: Kit, w: number, d: number, h: number) => {
    const hw = w / 2;
    const hd = d / 2;
    k.box(BODY, -hw, hw, -hd, hd - 2, 10, h, 0.6);
    plinth(k, w, d - 2, 10, 6);
    front(k, -hw, hw, 10, h - 11, hd - 2, BODY, { r: 0.6 });
    k.box(PANEL, -hw + 0.3, hw - 0.3, hd - 2, hd - 0.2, h - 11, h - 0.3, 0.4);
    k.box(BLACK_GLASS, -12, 12, hd - 0.3, hd + 0.1, h - 7.5, h - 3.5, 0.3);
    for (let i = 0; i < 4; i++) dial(k, hw - 22 + i * 4.5, hd - 0.2, h - 5.5, 0.9, 0.4, BUTTON);
    barLevel(k, -w * 0.32, w * 0.32, hd - 0.2, h - 16, METAL, 0.7, 2.5);
};

/** A kitchen island: cupboards facing the back, an overhang at the front for stools. */
const island = (k: Kit, w: number, d: number, h: number) => {
    const hw = w / 2;
    const hd = d / 2;
    const over = d >= 80 ? 25 : 3;
    const back = -hd + 2;
    k.box(DARK, -hw + 3, hw - 3, -hd + 6, hd - over, 0, 10, 0.2);
    k.box(BODY, -hw + 2, hw - 2, -hd + 2, hd - over, 10, h - 4, 0.3);
    const [n, each] = doorsAcross(w - 4, 60);
    for (let i = 0; i < n; i++) {
        const x0 = -hw + 2 + each * i;
        k.box(BODY, x0 + 0.3, x0 + each - 0.3, back - 1.8, back, h - 21 + 0.3, h - 4.3, 0.3);
        k.box(BODY, x0 + 0.3, x0 + each - 0.3, back - 1.8, back, 10.3, h - 21 - 0.3, 0.3);
        const cx = x0 + each / 2;
        k.rod(METAL, [cx - 10, back - 3.5, h - 9], [cx + 10, back - 3.5, h - 9], 0.6);
        for (const q of [cx - 9, cx + 9])
            k.rod(METAL, [q, back - 1.8, h - 9], [q, back - 3.5, h - 9], 0.45, { segs: 8, caps: false });
    }
    // Stone side panels down to the floor, and a thick worktop.
    k.box(STONE, -hw, -hw + 3, -hd, hd, 0, h - 4, 0.3);
    k.box(STONE, hw - 3, hw, -hd, hd, 0, h - 4, 0.3);
    k.box(STONE, -hw, hw, -hd, hd, h - 4, h, 0.4);
};

// ---------- bedroom ----------

const bed = (k: Kit, w: number, d: number, h: number) => {
    const hw = w / 2;
    const hd = d / 2;
    const head = 8;
    const frame = Math.max(h - 24, 15);
    for (const sx of [-1, 1])
        for (const sy of [-1, 1]) k.cyl(OAK, sx * (hw - 8), sy * (hd - 8), 0, 9, 2, { rTop: 2.6, segs: 16 });
    // An upholstered frame and a padded headboard in panels.
    k.cushion(BODY, -hw, hw, -hd + head - 2, hd, 8, frame, { r: 3, puff: 0.3 });
    k.cushion(BODY, -hw - 2, hw + 2, -hd, -hd + head, 0, h + 50, { r: 4, puff: 0.8 });
    const panels = Math.max(2, Math.round(w / 45));
    const pw = (w - 6) / panels;
    for (let i = 0; i < panels; i++) {
        const x0 = -hw + 3 + pw * i;
        k.cushion(BODY, x0 + 0.3, x0 + pw - 0.3, -hd + head - 1, -hd + head + 3, h - 6, h + 46, { r: 1.8, puff: 0.8 });
    }
    // The mattress, a duvet turned down at the top, pillows, a throw across the foot.
    k.cushion(LINEN, -hw + 2, hw - 2, -hd + head, hd - 2, frame - 0.5, h - 2, { r: 4, puff: 0.5 });
    const duvetTop = -hd + head + 48;
    k.cushion(LINEN, -hw + 0.5, hw - 0.5, duvetTop, hd - 0.5, h - 7, h + 3.5, { r: 3, puff: 1.2 });
    k.cushion(LINEN, -hw + 0.5, hw - 0.5, duvetTop - 10, duvetTop + 6, h - 4, h + 4.5, { r: 3, puff: 1.5 });
    const pillows = w >= 120 ? 2 : 1;
    const each = (w - 16) / pillows;
    for (let i = 0; i < pillows; i++) {
        const x0 = -hw + 8 + each * i;
        k.with(rotX(-18, [-hd + head + 6, h - 2]), () =>
            k.cushion(LINEN, x0 + 2, x0 + each - 2, -hd + head + 2, -hd + head + 14, h - 2, h + 34, {
                r: 5,
                puff: 3.5,
            }),
        );
        k.cushion(LINEN, x0 + 5, x0 + each - 5, -hd + head + 14, -hd + head + 42, h - 3, h + 9, { r: 4, puff: 3 });
    }
    k.cushion(ACCENT, -hw - 0.5, hw + 0.5, hd - 46, hd - 8, h + 2.5, h + 6.5, { r: 1.5, puff: 0.6 });
    k.cushion(ACCENT, -hw - 0.6, -hw + 1, hd - 46, hd - 8, h - 14, h + 5.5, { r: 0.7, puff: 0.2 });
    k.cushion(ACCENT, hw - 1, hw + 0.6, hd - 46, hd - 8, h - 14, h + 5.5, { r: 0.7, puff: 0.2 });
};

// ---------- bathroom ----------

const toilet = (k: Kit, w: number, d: number, h: number) => {
    const hw = w / 2;
    const hd = d / 2;
    const tank = Math.min(18, d * 0.3);
    const bowlD = d - tank;
    const cy = -hd + tank + bowlD / 2 - 1;
    const seat = Math.min(41, h * 0.55);
    // The cistern against the wall, with its lid and a flush button.
    k.box(BODY, -hw, hw, -hd, -hd + tank, seat, h, 2.5, { seg: 3 });
    k.box(BODY, -hw - 0.3, hw + 0.3, -hd - 0.3, -hd + tank + 0.3, h - 2.5, h, 1.2, { seg: 3 });
    k.cyl(CHROME, 0, -hd + tank / 2, h, h + 0.6, 2.8, { segs: 32, bevel: 0.2 });
    // A pedestal flaring up into the bowl, the water inside, the seat and the closed lid.
    k.lathe(
        BODY,
        0,
        cy + 3,
        hw * 0.55,
        bowlD * 0.3,
        [
            [0, 0],
            [0.6, 8],
            [1.6, 24],
            [-2, 32],
            [-hw * 0.4, seat - 4],
        ],
        { segs: 48 },
    );
    k.lathe(
        BODY,
        0,
        cy,
        hw * 0.92,
        bowlD / 2,
        [
            [4, seat - 6],
            [0.5, seat - 2.5],
            [0, seat - 0.5],
            [2.5, seat - 0.5],
            [8, seat - 6],
        ],
        { segs: 56, capStart: false },
    );
    k.lathe(
        WATER,
        0,
        cy,
        hw * 0.92 - 8,
        bowlD / 2 - 8,
        [
            [0, seat - 6],
            [5, seat - 16],
        ],
        { segs: 48, capStart: false },
    );
    k.lathe(
        SEAT,
        0,
        cy + 1,
        hw * 0.94,
        bowlD / 2 + 0.5,
        [
            [0, seat],
            [0, seat + 2],
            [0.6, seat + 4.2],
        ],
        { segs: 56 },
    );
    k.box(CHROME, -8, 8, -hd + tank, -hd + tank + 3, seat + 1, seat + 4, 1);
};

const washbasin = (k: Kit, w: number, d: number, h: number) => {
    const hw = w / 2;
    const hd = d / 2;
    k.lathe(
        BODY,
        0,
        -hd + 13,
        9,
        9,
        [
            [1, 0],
            [2.5, 10],
            [3, h - 20],
            [0, h - 14],
        ],
        { segs: 40 },
    );
    // A basin with a rolled rim and a hollow bowl.
    k.lathe(
        BODY,
        0,
        0,
        hw,
        hd,
        [
            [3, h - 15],
            [0.6, h - 10],
            [0, h - 3],
            [0.3, h - 0.5],
            [1.6, h],
            [3.5, h - 0.6],
            [5, h - 4],
            [14, h - 13],
        ],
        { n: 3, segs: 64 },
    );
    k.cyl(CHROME, 0, 2, h - 13.1, h - 12.9, 1.8, { segs: 20 });
    // A single-lever mixer at the back.
    const ty = -hd + 5.5;
    k.cyl(CHROME, 0, ty, h - 0.5, h + 12, 1.8, { segs: 24, bevel: 0.3 });
    k.rod(CHROME, [0, ty, h + 10], [0, ty + 10, h + 9], 1, { segs: 14 });
    k.rod(CHROME, [0, ty - 1, h + 12], [0, ty - 7, h + 15], 0.6, { segs: 10 });
};

const bathtub = (k: Kit, w: number, d: number, h: number) => {
    const hw = w / 2;
    const hd = d / 2;
    // One turned shell: up the outside, over the rolled rim, down into the bath.
    k.lathe(
        BODY,
        0,
        0,
        hw,
        hd,
        [
            [0, 0],
            [0, h - 2],
            [0.6, h - 0.3],
            [2.2, h],
            [6, h - 0.4],
            [7.5, h - 2.5],
            [12, h - 25],
            [19, 8],
            [Math.min(hw, hd) - 1, 6],
        ],
        { n: 6, segs: 80 },
    );
    // The waste, and a deck mixer with its spout at the foot end (+x).
    k.cyl(CHROME, hw - 16, 0, 6, 6.2, 2.5, { segs: 24 });
    k.cyl(CHROME, hw - 3.5, 0, h - 0.5, h + 6, 1.8, { segs: 24, bevel: 0.3 });
    k.rod(CHROME, [hw - 3.5, 0, h + 5], [hw - 14, 0, h + 4], 1.2, { segs: 14 });
    for (const y of [-9, 9]) {
        k.cyl(CHROME, hw - 3.5, y, h - 0.5, h + 4, 1.5, { segs: 20, bevel: 0.3 });
        k.cyl(CHROME, hw - 3.5, y, h + 4, h + 5.5, 2.4, { segs: 20, bevel: 0.4 });
    }
};

const shower = (k: Kit, w: number, d: number, h: number) => {
    const hw = w / 2;
    const hd = d / 2;
    const tray = 4;
    k.lathe(
        BODY,
        0,
        0,
        hw,
        hd,
        [
            [0, 0],
            [0, tray],
            [2.5, tray],
            [5, tray - 1.5],
        ],
        { n: 10, segs: 72, sharp: [1, 2] },
    );
    k.box(CHROME, -6, 6, -6, 6, tray - 1.45, tray - 1.3, 0.1);
    // A glass screen along the front in a slim black frame, its door half with a handle.
    const gy = hd - 1;
    k.box(GLASS, -hw + 1, 0, gy - 0.5, gy + 0.5, tray, h, 0);
    k.box(GLASS, 0.4, hw - 1, gy - 0.5, gy + 0.5, tray, h, 0);
    for (const [x0, x1] of [
        [-hw, -hw + 1.5],
        [hw - 1.5, hw],
    ] as const)
        k.box(BLACK, x0, x1, gy - 1, gy + 1, tray, h, 0.2);
    k.box(BLACK, -hw, hw, gy - 1, gy + 1, h - 1.5, h, 0.2);
    k.rod(BLACK, [2.5, gy + 1, 95], [2.5, gy + 1, 125], 0.8);
    // A riser on the back wall with a rain head, a hand shower and a mixer.
    const ry = -hd + 3;
    k.rod(CHROME, [0, ry, 95], [0, ry, h - 8], 1, { segs: 16 });
    k.rod(CHROME, [0, ry, h - 8], [0, ry + 22, h - 8], 0.9, { segs: 14 });
    k.cyl(CHROME, 0, ry + 25, h - 10, h - 8.5, 12, { segs: 48, bevel: 0.5 });
    k.box(CHROME, -7, 7, -hd, -hd + 4, 92, 100, 2);
    for (const x of [-5, 5]) k.rod(CHROME, [x, -hd + 4, 96], [x, -hd + 7, 96], 1.6, { segs: 16 });
    k.rod(CHROME, [0, ry - 0.5, 140], [0, ry + 4, 147], 2.2, { rEnd: 1.4, segs: 16 });
    k.rod(CHROME, [0, ry + 4, 147], [0, ry + 9, 162], 3.2, { rEnd: 4, segs: 20 });
};

// ---------- appliances ----------

const washer = (k: Kit, w: number, d: number, h: number, dryer: boolean) => {
    const hw = w / 2;
    const hd = d / 2;
    k.box(BODY, -hw, hw, -hd, hd, 1.5, h, 1.4, { seg: 3 });
    k.box(DARK, -hw + 2, hw - 2, -hd + 2, hd - 4, 0, 1.5, 0.2);
    // The control panel: a soap drawer (or a button strip), a dial and a display.
    k.box(PANEL, -hw + 1, hw - 1, hd - 0.2, hd + 0.4, h - 13, h - 1, 0.3);
    if (dryer) k.box(BUTTON, -hw + 2, -hw + 18, hd + 0.3, hd + 0.5, h - 8.5, h - 5.5, 0.4);
    else k.box(BODY, -hw + 2, -hw + 18, hd + 0.3, hd + 0.9, h - 12, h - 2, 0.4);
    dial(k, 6, hd + 0.4, h - 7, 3, 1.6, METAL);
    k.box(BLACK_GLASS, 12, 22, hd + 0.4, hd + 0.7, h - 9.5, h - 4.5, 0.3);
    // The round door: a chrome ring round a smoked glass bowl, and its handle.
    const zc = h * 0.42;
    const r = Math.min(w, h) * 0.27;
    k.with(move(0, hd + 0.2, zc), () => {
        k.torus(CHROME, [0, 1.6, 0], r, 1.8, { segs: 56, tube: 12, axis: 'y' });
        k.torus(DOOR_FRAME, [0, 1.2, 0], r - 2.2, 1.4, { segs: 56, tube: 10, axis: 'y' });
        k.sphere(SMOKED, [0, 0.6, 0], r - 3, 3.2, r - 3, 40, 12);
    });
    k.box(CHROME, r * 0.8, r * 0.8 + 3, hd + 1.5, hd + 3.6, zc - 4, zc + 4, 0.8);
};

// ---------- technical installations ----------

/** The indoor unit of a heat pump: a tall cabinet in two panels, with a display. */
const heatPump = (k: Kit, w: number, d: number, h: number) => {
    const hw = w / 2;
    const hd = d / 2;
    const split = h * 0.62;
    plinth(k, w, d, 4, 3);
    k.box(BODY, -hw, hw, -hd, hd - 2, 4, h, 1);
    front(k, -hw, hw, 4, split, hd - 1.8, BODY, { r: 0.8 });
    front(k, -hw, hw, split, h, hd - 1.8, BODY, { r: 0.8 });
    const zc = split + (h - split) * 0.55;
    k.box(BLACK_GLASS, -w * 0.18, w * 0.18, hd - 0.5, hd, zc - 5, zc + 5, 0.4);
    dial(k, w * 0.18 + 5, hd - 0.3, zc, 1.8, 0.8, METAL);
};

/** A hot water tank: a round insulated cylinder, its pipes on top and a thermostat on the front. */
const boiler = (k: Kit, w: number, d: number, h: number) => {
    const hw = w / 2;
    const hd = d / 2;
    const top = h - 9;
    k.lathe(DARK, 0, 0, hw, hd, [
        [4, 0],
        [4, 4],
    ]);
    k.lathe(BODY, 0, 0, hw, hd, [
        [2, 4],
        [0, 6],
        [0, top - 4],
        [1.2, top - 1.2],
        [4, top],
    ]);
    for (const sx of [-1, 1]) {
        k.cyl(METAL, sx * hw * 0.4, 0, top - 0.2, top + 2, 3);
        k.cyl(COPPER, sx * hw * 0.4, 0, top + 2, h, 1.4);
    }
    k.box(PANEL, -7, 7, hd - 3, hd + 0.4, h * 0.45 - 9, h * 0.45 + 9, 0.8);
    dial(k, 0, hd + 0.3, h * 0.45 - 3, 2.6, 0.5, DARK);
    k.box(BLACK_GLASS, -4, 4, hd + 0.3, hd + 0.6, h * 0.45 + 2, h * 0.45 + 6, 0.1);
};

/** A ventilation unit: a box with a service panel and a display, four air ducts on top. */
const ventilationUnit = (k: Kit, w: number, d: number, h: number) => {
    const hw = w / 2;
    const hd = d / 2;
    const top = h - Math.min(12, h * 0.15);
    const split = top * 0.72;
    const r = Math.min(w * 0.21, d * 0.4, 18) / 2;
    k.box(BODY, -hw, hw, -hd, hd - 2, 0, top, 1);
    front(k, -hw, hw, 0, split, hd - 1.8, BODY, { r: 0.8 });
    front(k, -hw, hw, split, top, hd - 1.8, PANEL, { r: 0.8 });
    const zc = (split + top) / 2;
    k.box(BLACK_GLASS, -w * 0.1, w * 0.1, hd - 0.5, hd, zc - 3, zc + 3, 0.3);
    for (const x of [-0.36, -0.12, 0.12, 0.36]) {
        k.cyl(DARK, x * w, 0, top - 0.2, top + 1.5, r + 0.8);
        k.cyl(METAL, x * w, 0, top + 1.5, h, r);
    }
};

// ---------- decor ----------

const piano = (k: Kit, w: number, d: number, h: number) => {
    const hw = w / 2;
    const hd = d / 2;
    const caseD = d - 22;
    const yb = -hd;
    const yf = -hd + caseD;
    // The tall case and its lid, the cheeks reaching forward to carry the keys, on toe blocks.
    k.box(BODY, -hw + 4, hw - 4, yb, yf, 0, h, 0.6);
    k.box(BODY, -hw + 3.5, hw - 3.5, yb - 0.5, yf + 1.5, h - 2, h, 0.6);
    for (const [x0, x1] of [
        [-hw, -hw + 4],
        [hw - 4, hw],
    ] as const) {
        const cx = (x0 + x1) / 2;
        k.box(BODY, x0, x1, yb, yf, 0, h, 0.6);
        k.box(BODY, x0, x1, yf, hd - 1, 62, 78, 0.8);
        k.box(BODY, cx - 2.5, cx + 2.5, hd - 6, hd - 1, 6, 62, 0.6);
        k.box(BODY, cx - 2.5, cx + 2.5, yf, hd, 0, 6, 0.6);
    }
    // The keys: white, the black ones between in twos and threes, the fallboard behind.
    const kz = 72;
    k.box(BODY, -hw + 4, hw - 4, yf, hd - 3, 62, kz, 0.4);
    const kx0 = -hw + 6;
    const kx1 = hw - 6;
    const whites = Math.max(14, Math.round((kx1 - kx0) / 2.6));
    const kw = (kx1 - kx0) / whites;
    for (let i = 0; i < whites; i++) {
        const x = kx0 + kw * i;
        k.box(IVORY, x + 0.08, x + kw - 0.08, yf + 1, hd - 3.2, kz, kz + 2.2, 0.15, { seg: 1 });
    }
    const pattern = [1, 1, 0, 1, 1, 1, 0];
    for (let i = 0; i < whites - 1; i++) {
        if (!pattern[(i + 5) % 7]) continue;
        const x = kx0 + kw * (i + 1);
        k.box(EBONY, x - kw * 0.3, x + kw * 0.3, yf + 1, hd - 8.2, kz + 2.2, kz + 3.4, 0.15, { seg: 1 });
    }
    k.box(BODY, -hw + 4, hw - 4, yf - 1, yf + 2, kz, kz + 9, 0.5);
    // The music desk, the lower panel, three brass pedals.
    k.with(rotX(12, [yf, 100]), () => k.box(BODY, -hw * 0.6, hw * 0.6, yf, yf + 1.5, 86, 112, 0.4));
    k.box(BODY, -hw + 5, hw - 5, yf, yf + 1.5, 8, 60, 0.6);
    for (const x of [-6, 0, 6]) k.box(BRASS, x - 1.2, x + 1.2, yf + 1, yf + 11, 6, 7.5, 0.5);
};

const plant = (k: Kit, w: number, d: number, h: number) => {
    const r = Math.min(w, d) / 2;
    const potR = r * 0.62;
    const potH = Math.min(38, h * 0.32);
    k.lathe(
        BODY,
        0,
        0,
        potR,
        potR,
        [
            [potR * 0.25, 0],
            [potR * 0.18, 1.5],
            [0, potH - 2],
            [-0.6, potH],
            [1.2, potH],
            [1.6, potH - 3],
        ],
        { segs: 48, capEnd: false },
    );
    k.cyl(SOIL, 0, 0, potH - 3.5, potH - 2.8, potR - 1.4, { segs: 40 });
    // Stems rising from the soil with big leaves, like a fiddle-leaf fig.
    const rnd = seeded(11);
    const stems = 5;
    const crown = h - potH;
    for (let s = 0; s < stems; s++) {
        const a = (s * 2 * Math.PI) / stems + rnd() * 0.6;
        const lean = 0.12 + rnd() * 0.18;
        const base: V3 = [Math.cos(a) * 2, Math.sin(a) * 2, potH - 3];
        const top: V3 = [Math.cos(a) * crown * lean, Math.sin(a) * crown * lean, potH + crown * (0.6 + rnd() * 0.35)];
        k.rod(STEM, base, top, 0.7, { segs: 8 });
        const n = 6 + Math.floor(rnd() * 4);
        for (let i = 0; i < n; i++) {
            const t = 0.3 + (0.7 * i) / (n - 1);
            const at: V3 = [
                base[0] + (top[0] - base[0]) * t,
                base[1] + (top[1] - base[1]) * t,
                base[2] + (top[2] - base[2]) * t,
            ];
            const la = a + (rnd() * 2 - 1) * 1.6;
            const size = Math.min(r * 0.75, 12 + rnd() * 9) * (1.1 - t * 0.35);
            k.leaf(LEAVES, at, [Math.cos(la), Math.sin(la), 0.5 + rnd() * 0.6], size * 1.4, size, {
                droop: 0.35,
                curl: 0.35,
            });
        }
    }
};

const floorLamp = (k: Kit, w: number, d: number, h: number) => {
    const r = Math.min(w, d) / 2;
    const shade = Math.min(34, h * 0.22);
    // A heavy round base, a slim stem, a drum shade with its light inside.
    k.cyl(BODY, 0, 0, 0, 2.5, r * 0.6, { segs: 48, bevel: 0.8 });
    k.cyl(BODY, 0, 0, 2.5, h - shade * 0.55, 0.9, { segs: 16 });
    k.cyl(BRASS, 0, 0, h - shade * 0.6, h - shade * 0.45, 2.2, { segs: 20, bevel: 0.3 });
    const opts = { segs: 56, capStart: false, capEnd: false };
    k.lathe(
        LIGHT,
        0,
        0,
        r,
        r,
        [
            [r * 0.14, h - shade],
            [0, h - shade],
            [r * 0.14, h],
        ],
        opts,
    );
    k.lathe(
        LIGHT,
        0,
        0,
        r - 0.4,
        r - 0.4,
        [
            [r * 0.14, h - 0.5],
            [0, h - shade + 0.5],
            [r * 0.14, h - shade + 0.5],
        ],
        opts,
    );
    k.torus(BRASS, [0, 0, h - shade], r, 0.3, { segs: 56, tube: 6 });
    k.torus(BRASS, [0, 0, h], r * 0.86, 0.3, { segs: 56, tube: 6 });
};

const basket = (k: Kit, w: number, d: number, h: number, laundry: boolean) => {
    const hx = w / 2;
    const hy = d / 2;
    const n = Math.abs(w - d) > 4 ? 2.6 : 2;
    // Woven bands: the wall bulges out and back every few cm, over a rolled rim, down inside.
    const profile: [number, number][] = [
        [hx * 0.12, 0],
        [hx * 0.1, 1.2],
    ];
    const bands = Math.floor((h - 4) / 3.2);
    for (let i = 0; i < bands; i++) profile.push([i % 2 ? 0.9 : 0.2, 1.5 + (i * (h - 5.5)) / bands]);
    profile.push([0.4, h - 3], [-0.4, h - 1.5], [0.2, h], [1.4, h], [1.6, h - 1.5], [2.2, h - 4]);
    k.lathe(BODY, 0, 0, hx, hy, profile, { n, segs: 64, capEnd: false });
    k.lathe(
        ACCENT,
        0,
        0,
        hx - 2.2,
        hy - 2.2,
        [
            [0, h - 4],
            [hx * 0.1, 2.5],
        ],
        { n, segs: 48, capStart: false },
    );
    // Rope handles on the short ends.
    for (const sx of [-1, 1]) {
        const pts: V3[] = [];
        for (let i = 0; i <= 8; i++) {
            const a = (Math.PI * i) / 8;
            pts.push([sx * (hx + 0.4 + 2.6 * Math.sin(a)), -6 * Math.cos(a), h - 7]);
        }
        k.path(ACCENT, pts, 0.8, 8);
    }
    // A towel tossed into a laundry basket.
    if (laundry)
        k.with(move(hx * 0.2, 0, h - 6).multiply(rotZ(20)), () =>
            k.cushion(LINEN, -hx * 0.5, hx * 0.5, -hy * 0.55, hy * 0.55, 0, 9, { r: 3.5, puff: 2.5 }),
        );
};

const roomDivider = (k: Kit, w: number, d: number, h: number) => {
    const hw = w / 2;
    const stile = 4.5;
    const thick = 3.5;
    // Feet across the depth, two stiles, two rails, and round slats between.
    for (const x of [-hw + stile / 2 + 1, hw - stile / 2 - 1]) {
        k.box(DARK, x - 3, x + 3, -d / 2, d / 2, 0, 3, 1);
        k.box(BODY, x - stile / 2, x + stile / 2, -thick / 2, thick / 2, 3, h, 0.8);
    }
    const x0 = -hw + 1 + stile;
    const x1 = hw - 1 - stile;
    k.box(BODY, x0, x1, -thick / 2, thick / 2, 10, 15, 0.6);
    k.box(BODY, x0, x1, -thick / 2, thick / 2, h - 5, h, 0.6);
    const slats = Math.max(2, Math.floor((x1 - x0) / 6));
    const gap = (x1 - x0) / slats;
    for (let i = 0; i < slats; i++) {
        const x = x0 + gap * (i + 0.5);
        k.rod(BODY, [x, 0, 15], [x, 0, h - 5], 1.4, { caps: false });
    }
};

// ---------- by shape ----------

/**
 * Builds the detailed model of a piece of `shape` at w × d × h cm into the kit; false for shapes
 * drawn otherwise (rugs, paintings). `type` picks a variant where one shape covers several pieces
 * (a bar stool, a nightstand, a dryer); Studio pieces get their shape's usual look.
 */
export const buildFurnitureModel = (k: Kit, shape: FurnitureShape, type: string, w: number, d: number, h: number) => {
    switch (shape) {
        case 'sofa':
            sofa(k, w, d, h);
            return true;
        case 'armchair':
            armchair(k, w, d, h);
            return true;
        case 'cornerSofa':
            cornerSofa(k, w, d, h);
            return true;
        case 'table':
            table(k, w, d, h);
            return true;
        case 'roundTable':
        case 'ovalTable':
            roundTable(k, w, d, h);
            return true;
        case 'diningSet':
            diningSet(k, w, d, h, false);
            return true;
        case 'ovalDiningSet':
            diningSet(k, w, d, h, true);
            return true;
        case 'chair':
            chair(k, w, d, h);
            return true;
        case 'stool':
            stool(k, w, d, h, h > 60);
            return true;
        case 'officeChair':
            officeChair(k, w, d, h);
            return true;
        case 'desk':
            desk(k, w, d, h);
            return true;
        case 'cabinet':
            cabinet(k, w, d, h, type);
            return true;
        case 'tallCabinet':
            tallCabinet(k, w, d, h, false);
            return true;
        case 'wardrobe':
            tallCabinet(k, w, d, h, true);
            return true;
        case 'tvCabinet':
            tvCabinet(k, w, d, h);
            return true;
        case 'shelf':
            bookcase(k, w, d, h);
            return true;
        case 'sink':
            sinkUnit(k, w, d, h);
            return true;
        case 'hob':
            hobUnit(k, w, d, h);
            return true;
        case 'fridge':
            fridge(k, w, d, h);
            return true;
        case 'appliance':
            dishwasher(k, w, d, h);
            return true;
        case 'island':
            island(k, w, d, h);
            return true;
        case 'bed':
            bed(k, w, d, h);
            return true;
        case 'toilet':
            toilet(k, w, d, h);
            return true;
        case 'basin':
            washbasin(k, w, d, h);
            return true;
        case 'bathtub':
            bathtub(k, w, d, h);
            return true;
        case 'shower':
            shower(k, w, d, h);
            return true;
        case 'washer':
            washer(k, w, d, h, type === 'dryer');
            return true;
        case 'heatPump':
            heatPump(k, w, d, h);
            return true;
        case 'boiler':
            boiler(k, w, d, h);
            return true;
        case 'ventilationUnit':
            ventilationUnit(k, w, d, h);
            return true;
        case 'piano':
            piano(k, w, d, h);
            return true;
        case 'plant':
            plant(k, w, d, h);
            return true;
        case 'lamp':
            floorLamp(k, w, d, h);
            return true;
        case 'basket':
            basket(k, w, d, h, type === 'laundryBasket');
            return true;
        case 'roomDivider':
            roomDivider(k, w, d, h);
            return true;
        default:
            return false;
    }
};
