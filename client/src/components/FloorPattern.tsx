import type { FloorPatternKind } from '@/lib/floor-plan';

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

const SIZE: Record<Exclude<FloorPatternKind, 'solid'>, [number, number]> = {
    planks: [120, 72],
    parquet: [60, 60],
    tiles: [60, 60],
    smallTiles: [15, 15],
    checker: [100, 100],
    terrazzo: [80, 80],
};

/** A `<pattern id>` for a floor of `color` in `kind`, turned by `angle` degrees. Null for solid. */
export const FloorPatternDef = ({
    id,
    kind,
    color,
    angle,
}: {
    id: string;
    kind: FloorPatternKind;
    color: string;
    angle: number;
}) => {
    if (kind === 'solid') return null;
    const [w, h] = SIZE[kind];
    return (
        <pattern
            id={id}
            patternUnits="userSpaceOnUse"
            width={w}
            height={h}
            patternTransform={angle ? `rotate(${angle})` : undefined}
        >
            {kind === 'planks' && <Planks color={color} />}
            {kind === 'parquet' && <Parquet color={color} />}
            {kind === 'tiles' && <Tiles color={color} size={60} />}
            {kind === 'smallTiles' && <Tiles color={color} size={15} />}
            {kind === 'checker' && <Checker color={color} />}
            {kind === 'terrazzo' && <Terrazzo color={color} />}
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
