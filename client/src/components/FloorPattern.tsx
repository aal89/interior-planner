import type { FloorPatternKind, Point } from '@shared/floor-plan';

// Floor patterns as SVG <pattern>s in world centimetres: drawn inside a path that carries the
// world-to-screen transform, they scale and turn with the plan like real boards and tiles.

/** `hex` mixed towards black (amount < 1) or white (amount > 1). */
export const shade = (hex: string, amount: number) => {
    const n = Number.parseInt(hex.slice(1), 16);
    const channel = (c: number) =>
        Math.round(amount <= 1 ? c * amount : c + (255 - c) * (amount - 1))
            .toString(16)
            .padStart(2, '0');
    return `#${channel((n >> 16) & 255)}${channel((n >> 8) & 255)}${channel(n & 255)}`;
};

/** Joints and grout: a thin darker line, in cm. */
const LINE = 'rgba(0,0,0,0.16)';
const LINE_WIDTH = 0.7;

/** Planks: 18 cm boards, joints staggered row by row. */
const Planks = ({ color }: { color: string }) => {
    const rows = [0, 40, 80, 20];
    return (
        <>
            {rows.map((joint, i) => (
                <g key={joint}>
                    <rect x={0} y={i * 18} width={120} height={18} fill={i % 2 ? shade(color, 0.97) : color} />
                    <line x1={0} y1={i * 18} x2={120} y2={i * 18} stroke={LINE} strokeWidth={LINE_WIDTH} />
                    <line x1={joint} y1={i * 18} x2={joint} y2={(i + 1) * 18} stroke={LINE} strokeWidth={LINE_WIDTH} />
                </g>
            ))}
        </>
    );
};

/** Basket-weave parquet: 30 cm squares of three strips, alternating direction. */
const Parquet = ({ color }: { color: string }) => (
    <>
        <rect width={60} height={60} fill={color} />
        {[
            [0, 0, false],
            [30, 0, true],
            [0, 30, true],
            [30, 30, false],
        ].map(([x, y, vertical]) => (
            <g key={`${x}-${y}`} transform={`translate(${x} ${y})`}>
                <rect width={30} height={30} fill={vertical ? shade(color, 0.95) : color} />
                {[0, 10, 20].map((o) =>
                    vertical ? (
                        <line key={o} x1={o} y1={0} x2={o} y2={30} stroke={LINE} strokeWidth={LINE_WIDTH} />
                    ) : (
                        <line key={o} x1={0} y1={o} x2={30} y2={o} stroke={LINE} strokeWidth={LINE_WIDTH} />
                    ),
                )}
            </g>
        ))}
    </>
);

/**
 * Herringbone: 60 × 12 cm planks, laid square to the tile and turned 45° by the pattern so the
 * rows run across. One staircase of planks steps by (W, W); the next sits (L, −L) further on,
 * which makes the tile 2L square.
 */
const HB_L = 60;
const HB_W = 12;
const HB_TILE = HB_L * 2;
const HERRINGBONE_PLANKS = (() => {
    const planks: { x: number; y: number; w: number; h: number; across: boolean }[] = [];
    for (let m = -2; m <= 2; m++) {
        for (let k = -20; k <= 20; k++) {
            const ox = m * HB_L + k * HB_W;
            const oy = -m * HB_L + k * HB_W;
            planks.push(
                { x: ox, y: oy, w: HB_L, h: HB_W, across: true },
                { x: ox + HB_L, y: oy + HB_W - HB_L, w: HB_W, h: HB_L, across: false },
            );
        }
    }
    return planks.filter((p) => p.x < HB_TILE && p.x + p.w > 0 && p.y < HB_TILE && p.y + p.h > 0);
})();

const Herringbone = ({ color }: { color: string }) => (
    <>
        {HERRINGBONE_PLANKS.map((p) => (
            <rect
                key={`${p.x},${p.y}`}
                x={p.x}
                y={p.y}
                width={p.w}
                height={p.h}
                fill={p.across ? color : shade(color, 0.95)}
                stroke={LINE}
                strokeWidth={LINE_WIDTH}
            />
        ))}
    </>
);

/** Chevron: planks with 45° cut ends meeting in a straight seam, rows pointing one way. */
const CHEVRON_HALF = 42;
const CHEVRON_ROW = 17;
const Chevron = ({ color }: { color: string }) => {
    const c = CHEVRON_HALF;
    const h = CHEVRON_ROW;
    // Rows from above the tile to below it, so the slanted planks fill its corners too.
    const rows = Array.from({ length: Math.ceil(c / h) + 3 }, (_, i) => (i - Math.ceil(c / h) - 1) * h);
    return (
        <>
            {rows.map((y) => (
                <g key={y} stroke={LINE} strokeWidth={LINE_WIDTH}>
                    <polygon points={`0,${y + c} ${c},${y} ${c},${y + h} 0,${y + c + h}`} fill={color} />
                    <polygon
                        points={`${c},${y} ${2 * c},${y + c} ${2 * c},${y + c + h} ${c},${y + h}`}
                        fill={shade(color, 0.95)}
                    />
                </g>
            ))}
        </>
    );
};

const Tiles = ({ color, size }: { color: string; size: number }) => (
    <>
        <rect width={size} height={size} fill={color} />
        <path d={`M 0 0 H ${size} M 0 0 V ${size}`} stroke={LINE} strokeWidth={LINE_WIDTH * 1.2} fill="none" />
    </>
);

const Checker = ({ color }: { color: string }) => {
    const dark = shade(color, 0.85);
    return (
        <>
            <rect width={100} height={100} fill={color} />
            <rect width={50} height={50} fill={dark} />
            <rect x={50} y={50} width={50} height={50} fill={dark} />
        </>
    );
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

const Terrazzo = ({ color }: { color: string }) => (
    <>
        <rect width={80} height={80} fill={color} />
        {TERRAZZO_CHIPS.map(([x, y, r, tone]) => (
            <ellipse key={`${x}-${y}`} cx={x} cy={y} rx={r} ry={r * 0.75} fill={shade(color, tone)} />
        ))}
    </>
);

/**
 * Tatami: 180 × 90 cm mats of woven rush, a dark cloth border (heri) along each long side, rows
 * staggered by half a mat so four corners never meet. The weave shows as faint lines across the mat.
 */
const TATAMI_L = 180;
const TATAMI_W = 90;
const TATAMI_HERI = 3.5;
const TATAMI_WEAVE = Array.from({ length: Math.floor(TATAMI_L / 3) - 1 }, (_, i) => (i + 1) * 3);
const TatamiMat = ({ x, y, color }: { x: number; y: number; color: string }) => {
    const heri = shade(color, 0.42);
    return (
        <g transform={`translate(${x} ${y})`}>
            <rect width={TATAMI_L} height={TATAMI_W} fill={color} />
            <path
                d={TATAMI_WEAVE.map((wx) => `M ${wx} ${TATAMI_HERI} V ${TATAMI_W - TATAMI_HERI}`).join(' ')}
                stroke={shade(color, 0.9)}
                strokeWidth={0.4}
            />
            <rect width={TATAMI_L} height={TATAMI_HERI} fill={heri} />
            <rect y={TATAMI_W - TATAMI_HERI} width={TATAMI_L} height={TATAMI_HERI} fill={heri} />
            {/* The short ends, where the mats butt up without a border: a plain dark joint. */}
            <path
                d={`M 0 0 V ${TATAMI_W} M ${TATAMI_L} 0 V ${TATAMI_W}`}
                stroke="rgba(0,0,0,0.3)"
                strokeWidth={LINE_WIDTH * 1.6}
            />
        </g>
    );
};

/** Mats laid in different directions catch the light differently: each row a slightly other tone. */
const Tatami = ({ color }: { color: string }) => (
    <>
        <TatamiMat x={0} y={0} color={color} />
        <TatamiMat x={-TATAMI_W} y={TATAMI_W} color={shade(color, 0.94)} />
        <TatamiMat x={TATAMI_W} y={TATAMI_W} color={shade(color, 0.94)} />
    </>
);

const SIZE: Record<Exclude<FloorPatternKind, 'solid'>, [number, number]> = {
    planks: [120, 72],
    parquet: [60, 60],
    herringbone: [HB_TILE, HB_TILE],
    chevron: [CHEVRON_HALF * 2, CHEVRON_ROW],
    tiles: [60, 60],
    smallTiles: [15, 15],
    checker: [100, 100],
    terrazzo: [80, 80],
    tatami: [TATAMI_L, TATAMI_W * 2],
};

/** Patterns laid out from the room's corner, so whole mats meet the walls; the rest run on from 0,0. */
const FROM_ROOM_CORNER: FloorPatternKind[] = ['tatami'];

/**
 * A `<pattern id>` for a floor of `color` in `kind`, turned by `angle` degrees. Null for solid.
 * `origin` is the room's north-west corner, where patterns laid to the room start.
 */
export const FloorPatternDef = ({
    id,
    kind,
    color,
    angle,
    origin,
}: {
    id: string;
    kind: FloorPatternKind;
    color: string;
    angle: number;
    origin?: Point;
}) => {
    if (kind === 'solid') return null;
    const [w, h] = SIZE[kind];
    // Herringbone is drawn square to its tile; turning it another 45° lays its rows across.
    const turn = angle + (kind === 'herringbone' ? 45 : 0);
    const shift = origin && FROM_ROOM_CORNER.includes(kind) ? `translate(${origin.x} ${origin.y})` : '';
    const transform = [shift, turn ? `rotate(${turn})` : ''].filter(Boolean).join(' ');
    return (
        <pattern id={id} patternUnits="userSpaceOnUse" width={w} height={h} patternTransform={transform || undefined}>
            {kind === 'planks' && <Planks color={color} />}
            {kind === 'parquet' && <Parquet color={color} />}
            {kind === 'herringbone' && <Herringbone color={color} />}
            {kind === 'chevron' && <Chevron color={color} />}
            {kind === 'tiles' && <Tiles color={color} size={60} />}
            {kind === 'smallTiles' && <Tiles color={color} size={15} />}
            {kind === 'checker' && <Checker color={color} />}
            {kind === 'terrazzo' && <Terrazzo color={color} />}
            {kind === 'tatami' && <Tatami color={color} />}
        </pattern>
    );
};

/** What to put in `fill` for a floor: the plain colour, or a reference to its pattern. */
export const floorFill = (id: string, kind: FloorPatternKind, color: string) =>
    kind === 'solid' ? color : `url(#${id})`;

/** A small square of floor for the picker, about a metre and a half across. */
export const FloorSwatch = ({
    kind,
    color,
    angle = 0,
    className,
}: {
    kind: FloorPatternKind;
    color: string;
    angle?: number;
    className?: string;
}) => {
    const id = `swatch-${kind}-${color.slice(1)}-${angle}`;
    return (
        <svg viewBox="0 0 150 150" className={className} aria-hidden="true">
            <defs>
                <FloorPatternDef id={id} kind={kind} color={color} angle={angle} />
            </defs>
            <rect width={150} height={150} fill={floorFill(id, kind, color)} />
        </svg>
    );
};
