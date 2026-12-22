// Floor patterns (planks, parquet, tiles, tatami) as one repeating tile of plain shapes in world
// centimetres, so boards and tiles keep their real size. The editor and the 3D floor draw them as SVG
// patterns, the plan picture for AI assistants as pixels.

import type { FloorPatternKind, Point } from './floor-plan';

/** `hex` mixed towards black (amount < 1) or white (amount > 1). */
export const shade = (hex: string, amount: number) => {
    const n = Number.parseInt(hex.slice(1), 16);
    const channel = (c: number) =>
        Math.round(amount <= 1 ? c * amount : c + (255 - c) * (amount - 1))
            .toString(16)
            .padStart(2, '0');
    return `#${channel((n >> 16) & 255)}${channel((n >> 8) & 255)}${channel(n & 255)}`;
};

export type PatternStroke = { color: string; opacity: number; width: number };

/** One shape of a tile, in cm from its corner. Drawn in order, cut off at the tile's edges. */
export type PatternShape =
    | { kind: 'polygon'; points: Point[]; fill: string; stroke?: PatternStroke }
    | { kind: 'lines'; lines: [Point, Point][]; stroke: PatternStroke }
    | { kind: 'ellipse'; x: number; y: number; rx: number; ry: number; fill: string };

/** A tile of `width` × `height` cm, repeated both ways from `origin` and turned `angle` degrees about it. */
export type PatternTile = {
    width: number;
    height: number;
    angle: number;
    origin: Point;
    shapes: PatternShape[];
};

/** Joints and grout: a thin darker line, in cm. */
const LINE_WIDTH = 0.7;
const JOINT: PatternStroke = { color: '#000000', opacity: 0.16, width: LINE_WIDTH };

const line = (x1: number, y1: number, x2: number, y2: number): [Point, Point] => [
    { x: x1, y: y1 },
    { x: x2, y: y2 },
];
const joints = (lines: [Point, Point][], stroke = JOINT): PatternShape => ({ kind: 'lines', lines, stroke });
const rect = (x: number, y: number, w: number, h: number, fill: string, stroke?: PatternStroke): PatternShape => ({
    kind: 'polygon',
    points: [
        { x, y },
        { x: x + w, y },
        { x: x + w, y: y + h },
        { x, y: y + h },
    ],
    fill,
    ...(stroke ? { stroke } : {}),
});

/** Planks: 18 cm boards, joints staggered row by row. */
const planks = (color: string): PatternShape[] =>
    [0, 40, 80, 20].flatMap((joint, i) => [
        rect(0, i * 18, 120, 18, i % 2 ? shade(color, 0.97) : color),
        joints([line(0, i * 18, 120, i * 18)]),
        joints([line(joint, i * 18, joint, (i + 1) * 18)]),
    ]);

/** Basket-weave parquet: 30 cm squares of three strips, alternating direction. */
const parquet = (color: string): PatternShape[] => [
    rect(0, 0, 60, 60, color),
    ...(
        [
            [0, 0, false],
            [30, 0, true],
            [0, 30, true],
            [30, 30, false],
        ] as const
    ).flatMap(([x, y, vertical]) => [
        rect(x, y, 30, 30, vertical ? shade(color, 0.95) : color),
        ...[0, 10, 20].map((o) => joints([vertical ? line(x + o, y, x + o, y + 30) : line(x, y + o, x + 30, y + o)])),
    ]),
];

/**
 * Herringbone: 60 × 12 cm planks, laid square to the tile and turned 45° by the pattern so the
 * rows run across. One staircase of planks steps by (W, W); the next sits (L, −L) further on,
 * which makes the tile 2L square.
 */
const HB_L = 60;
const HB_W = 12;
const HB_TILE = HB_L * 2;
const HERRINGBONE_PLANKS = (() => {
    const all: { x: number; y: number; w: number; h: number; across: boolean }[] = [];
    for (let m = -2; m <= 2; m++) {
        for (let k = -20; k <= 20; k++) {
            const ox = m * HB_L + k * HB_W;
            const oy = -m * HB_L + k * HB_W;
            all.push(
                { x: ox, y: oy, w: HB_L, h: HB_W, across: true },
                { x: ox + HB_L, y: oy + HB_W - HB_L, w: HB_W, h: HB_L, across: false },
            );
        }
    }
    return all.filter((p) => p.x < HB_TILE && p.x + p.w > 0 && p.y < HB_TILE && p.y + p.h > 0);
})();
const herringbone = (color: string): PatternShape[] =>
    HERRINGBONE_PLANKS.map((p) => rect(p.x, p.y, p.w, p.h, p.across ? color : shade(color, 0.95), JOINT));

/** Chevron: planks with 45° cut ends meeting in a straight seam, rows pointing one way. */
const CHEVRON_HALF = 42;
const CHEVRON_ROW = 17;
const chevron = (color: string): PatternShape[] => {
    const c = CHEVRON_HALF;
    const h = CHEVRON_ROW;
    // Rows from above the tile to below it, so the slanted planks fill its corners too.
    const rows = Array.from({ length: Math.ceil(c / h) + 3 }, (_, i) => (i - Math.ceil(c / h) - 1) * h);
    const plank = (corners: [number, number][], fill: string): PatternShape => ({
        kind: 'polygon',
        points: corners.map(([x, y]) => ({ x, y })),
        fill,
        stroke: JOINT,
    });
    return rows.flatMap((y) => [
        plank(
            [
                [0, y + c],
                [c, y],
                [c, y + h],
                [0, y + c + h],
            ],
            color,
        ),
        plank(
            [
                [c, y],
                [2 * c, y + c],
                [2 * c, y + c + h],
                [c, y + h],
            ],
            shade(color, 0.95),
        ),
    ]);
};

const tiles = (color: string, size: number): PatternShape[] => [
    rect(0, 0, size, size, color),
    joints([line(0, 0, size, 0), line(0, 0, 0, size)], { ...JOINT, width: LINE_WIDTH * 1.2 }),
];

const checker = (color: string): PatternShape[] => {
    const dark = shade(color, 0.85);
    return [rect(0, 0, 100, 100, color), rect(0, 0, 50, 50, dark), rect(50, 50, 50, 50, dark)];
};

/** Terrazzo: chips of darker and lighter stone, laid out by hand so the tile does not look regular. */
const TERRAZZO_CHIPS: [number, number, number, number][] = [
    [8, 10, 2.2, 0.75],
    [27, 6, 1.2, 1.15],
    [45, 14, 2.8, 0.8],
    [66, 9, 1.4, 0.7],
    [14, 31, 1.6, 1.12],
    [36, 37, 2.4, 0.72],
    [58, 30, 1.1, 0.78],
    [72, 44, 2.6, 0.82],
    [6, 55, 2, 0.7],
    [26, 60, 1.3, 1.15],
    [47, 56, 1.8, 0.74],
    [64, 68, 1.2, 1.1],
    [18, 74, 2.5, 0.8],
    [40, 76, 1, 0.72],
    [77, 74, 1.7, 0.76],
];
const terrazzo = (color: string): PatternShape[] => [
    rect(0, 0, 80, 80, color),
    ...TERRAZZO_CHIPS.map(
        ([x, y, r, tone]): PatternShape => ({ kind: 'ellipse', x, y, rx: r, ry: r * 0.75, fill: shade(color, tone) }),
    ),
];

/**
 * Tatami: 180 × 90 cm mats of woven rush, a dark cloth border (heri) along each long side, rows
 * staggered by half a mat so four corners never meet. The weave shows as faint lines across the mat.
 */
const TATAMI_L = 180;
const TATAMI_W = 90;
const TATAMI_HERI = 3.5;
const tatamiMat = (x: number, y: number, color: string): PatternShape[] => {
    const heri = shade(color, 0.42);
    const weave = Array.from({ length: Math.floor(TATAMI_L / 3) - 1 }, (_, i) => x + (i + 1) * 3);
    return [
        rect(x, y, TATAMI_L, TATAMI_W, color),
        joints(
            weave.map((wx) => line(wx, y + TATAMI_HERI, wx, y + TATAMI_W - TATAMI_HERI)),
            { color: shade(color, 0.9), opacity: 1, width: 0.4 },
        ),
        rect(x, y, TATAMI_L, TATAMI_HERI, heri),
        rect(x, y + TATAMI_W - TATAMI_HERI, TATAMI_L, TATAMI_HERI, heri),
        // The short ends, where the mats butt up without a border: a plain dark joint.
        joints([line(x, y, x, y + TATAMI_W), line(x + TATAMI_L, y, x + TATAMI_L, y + TATAMI_W)], {
            color: '#000000',
            opacity: 0.3,
            width: LINE_WIDTH * 1.6,
        }),
    ];
};
/** Mats laid in different directions catch the light differently: each row a slightly other tone. */
const tatami = (color: string): PatternShape[] => [
    ...tatamiMat(0, 0, color),
    ...tatamiMat(-TATAMI_W, TATAMI_W, shade(color, 0.94)),
    ...tatamiMat(TATAMI_W, TATAMI_W, shade(color, 0.94)),
];

const TILES: Record<
    Exclude<FloorPatternKind, 'solid'>,
    { size: [number, number]; shapes: (color: string) => PatternShape[] }
> = {
    planks: { size: [120, 72], shapes: planks },
    parquet: { size: [60, 60], shapes: parquet },
    herringbone: { size: [HB_TILE, HB_TILE], shapes: herringbone },
    chevron: { size: [CHEVRON_HALF * 2, CHEVRON_ROW], shapes: chevron },
    tiles: { size: [60, 60], shapes: (color) => tiles(color, 60) },
    smallTiles: { size: [15, 15], shapes: (color) => tiles(color, 15) },
    checker: { size: [100, 100], shapes: checker },
    terrazzo: { size: [80, 80], shapes: terrazzo },
    tatami: { size: [TATAMI_L, TATAMI_W * 2], shapes: tatami },
};

/** Patterns laid out from the room's corner, so whole mats meet the walls; the rest run on from 0,0. */
const FROM_ROOM_CORNER: FloorPatternKind[] = ['tatami'];

/**
 * The tile of a floor of `color` in `kind`, turned by `angle` degrees; null for a solid floor. `corner`
 * is the room's north-west corner, where patterns laid to the room start.
 */
export const floorPatternTile = (
    kind: FloorPatternKind,
    color: string,
    angle: number,
    corner?: Point,
): PatternTile | null => {
    if (kind === 'solid') return null;
    const { size, shapes } = TILES[kind];
    return {
        width: size[0],
        height: size[1],
        // Herringbone is drawn square to its tile; turning it another 45° lays its rows across.
        angle: angle + (kind === 'herringbone' ? 45 : 0),
        origin: corner && FROM_ROOM_CORNER.includes(kind) ? corner : { x: 0, y: 0 },
        shapes: shapes(color),
    };
};
