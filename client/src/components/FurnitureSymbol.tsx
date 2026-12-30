import { useId } from 'react';

import { type CanopySpec, canopyParts, DEFAULT_CANOPY } from '@shared/canopy';
import {
    DEFAULT_STAIRWELL,
    RAILING_THICKNESS,
    railingLine,
    type StairwellSpec,
    stairwellOutline,
    stairwellRails,
} from '@shared/railing';
import { canBeBuiltIn, type CatalogItem, type FurnitureShape } from '@shared/furniture';
import { SWATCH_TILE_CM } from '@shared/materials';
import { isSeamlessSwatch } from '@shared/materials';

// Top-down symbols, drawn in the item's own frame: centimetres, centred on the origin, back at −y.
// Outlines take the stroke colour of the surrounding group; `body` parts are filled so furniture
// covers the grid and anything beneath it, `line` parts are details on top.

/**
 * Furniture bodies take the item's paint when it has one (`--furniture-fill`, with a darker
 * `--furniture-fill-dark` for dark mode), else the paper colour.
 */
const body =
    'fill-[var(--furniture-fill,var(--color-background))] dark:fill-[var(--furniture-fill-dark,var(--color-background))]';
/** Rugs: their paint, else a faint tint. */
const rugBody =
    'fill-[var(--furniture-fill,color-mix(in_srgb,var(--brand)_8%,transparent))] dark:fill-[var(--furniture-fill-dark,color-mix(in_srgb,var(--brand)_8%,transparent))]';
const line = 'fill-none';

type Props = {
    shape: FurnitureShape;
    width: number;
    depth: number;
    builtIn?: boolean;
    /** What a canopy is like; its type's usual look when missing. */
    canopy?: CanopySpec;
    /** What a stairwell opening is like; its type's usual look when missing. */
    stairwell?: StairwellSpec;
    /** Draw the finer things too: cushions, wood grain, a hob on the island, fringes on rugs. */
    detail?: boolean;
};

/** The posts of a canopy: solid, as they stand on the floor under it. */
export const CanopyPosts = ({ canopy, width, depth }: { canopy: CanopySpec; width: number; depth: number }) => (
    <>
        {canopyParts(canopy, width, depth, 260)
            .filter((p) => p.kind === 'post')
            .map((p, i) => (
                <Rect key={i} x={p.x0} y={p.y0} w={p.x1 - p.x0} h={p.y1 - p.y0} className="fill-foreground/70" />
            ))}
    </>
);

const pointsOf = (points: { x: number; y: number }[]) => points.map((p) => `${p.x},${p.y}`).join(' ');

/** A railing from above: its handrail as a band between two lines, along each piece of `line`. */
const Rail = ({ line }: { line: { x: number; y: number }[] }) => (
    <>
        {line.slice(1).map((b, i) => {
            const a = line[i];
            const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
            const o = {
                x: (-(b.y - a.y) / len) * (RAILING_THICKNESS / 2),
                y: ((b.x - a.x) / len) * (RAILING_THICKNESS / 2),
            };
            const band = [
                { x: a.x + o.x, y: a.y + o.y },
                { x: b.x + o.x, y: b.y + o.y },
                { x: b.x - o.x, y: b.y - o.y },
                { x: a.x - o.x, y: a.y - o.y },
            ];
            return <polygon key={i} points={pointsOf(band)} className="fill-foreground/70" />;
        })}
    </>
);

/** Accent fabric (cushions, throws), soft enough to sit with any paint. */
const accent = 'fill-[#e8c8bb] dark:fill-[#7a5b52]';
/** Faint detail lines: wood grain, rug rings. */
const faint = 'fill-none opacity-35';

/** A scatter cushion: a soft square turned a little, centred at (x, y). */
const Cushion = ({ x, y, size, turn }: { x: number; y: number; size: number; turn: number }) => (
    <g transform={`translate(${x} ${y}) rotate(${turn})`}>
        <Rect x={-size / 2} y={-size / 2} w={size} h={size * 0.8} r={size * 0.28} className={accent} />
        <Line x1={-size * 0.3} y1={-size * 0.05} x2={size * 0.3} y2={-size * 0.05} />
    </g>
);

/**
 * Wood grain across a table top, as a few long, gently wandering lines. `halfAt(y)` is the
 * top's half width at height y, so the lines stay inside round and oval tops.
 */
const Grain = ({ hd, halfAt }: { hd: number; halfAt: (y: number) => number }) => {
    const rows = Math.max(2, Math.floor((hd * 2) / 18));
    return (
        <g className={faint}>
            {Array.from({ length: rows }, (_, i) => {
                const y = -hd + ((hd * 2) / (rows + 1)) * (i + 1);
                const half = halfAt(y) - 6;
                if (half < 8) return null;
                const bow = (i % 2 ? 1 : -1) * Math.min(4, hd * 0.08);
                return (
                    <path
                        key={i}
                        d={`M ${-half} ${y} C ${-half * 0.4} ${y + bow} ${half * 0.2} ${y - bow} ${half} ${y + bow * 0.4}`}
                    />
                );
            })}
            {halfAt(0) > 40 && <ellipse cx={-halfAt(0) * 0.35} cy={hd * 0.15} rx={7} ry={2.2} />}
        </g>
    );
};

/** A free-form rug: a soft, organic outline fitted to its size. */
const ORGANIC_RUG: [number, number][] = [
    [0, -1],
    [0.55, -0.92],
    [0.98, -0.45],
    [0.9, 0.2],
    [1, 0.7],
    [0.5, 0.98],
    [-0.2, 0.85],
    [-0.75, 0.95],
    [-1, 0.4],
    [-0.88, -0.25],
    [-0.6, -0.85],
];
const organicPath = (hw: number, hd: number) => {
    const pts = ORGANIC_RUG.map(([x, y]) => ({ x: x * hw, y: y * hd }));
    const n = pts.length;
    const f = (v: number) => Math.round(v * 10) / 10;
    let d = `M ${f(pts[0].x)} ${f(pts[0].y)}`;
    // Closed Catmull–Rom spline through the points, as cubic Béziers.
    for (let i = 0; i < n; i++) {
        const p0 = pts[(i - 1 + n) % n];
        const p1 = pts[i];
        const p2 = pts[(i + 1) % n];
        const p3 = pts[(i + 2) % n];
        const c1 = { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 };
        const c2 = { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 };
        d += ` C ${f(c1.x)} ${f(c1.y)} ${f(c2.x)} ${f(c2.y)} ${f(p2.x)} ${f(p2.y)}`;
    }
    return `${d} Z`;
};

const Rect = ({
    x,
    y,
    w,
    h,
    r = 0,
    className = body,
    dashed = false,
}: {
    x: number;
    y: number;
    w: number;
    h: number;
    r?: number;
    className?: string;
    dashed?: boolean;
}) => (
    <rect
        x={x}
        y={y}
        width={Math.max(w, 0)}
        height={Math.max(h, 0)}
        rx={Math.min(r, w / 2, h / 2)}
        className={className}
        strokeDasharray={dashed ? '4 3' : undefined}
    />
);

const Line = ({ x1, y1, x2, y2 }: { x1: number; y1: number; x2: number; y2: number }) => (
    <line x1={x1} y1={y1} x2={x2} y2={y2} />
);

const Circle = ({
    cx = 0,
    cy = 0,
    r,
    className = body,
}: {
    cx?: number;
    cy?: number;
    r: number;
    className?: string;
}) => <circle cx={cx} cy={cy} r={Math.max(r, 0)} className={className} />;

/** A seat with a back rest and arms; `seats` cushions. */
const Sofa = ({ w, d, seats, detail = false }: { w: number; d: number; seats: number; detail?: boolean }) => {
    const hw = w / 2;
    const hd = d / 2;
    const back = Math.min(22, d * 0.25);
    const arm = Math.min(20, w * 0.14);
    const seatW = (w - arm * 2) / seats;
    return (
        <>
            <Rect x={-hw} y={-hd} w={w} h={d} r={8} />
            <Rect x={-hw + 2} y={-hd + 2} w={w - 4} h={back - 2} r={6} className={line} />
            <Rect x={-hw} y={-hd + back} w={arm} h={d - back} r={6} className={line} />
            <Rect x={hw - arm} y={-hd + back} w={arm} h={d - back} r={6} className={line} />
            {Array.from({ length: seats - 1 }, (_, i) => {
                const x = -hw + arm + seatW * (i + 1);
                return <Line key={i} x1={x} y1={-hd + back + 4} x2={x} y2={hd - 4} />;
            })}
            {detail &&
                (seats === 1 ? (
                    <Cushion x={0} y={-hd + back + 12} size={Math.min(34, seatW * 0.55)} turn={-6} />
                ) : (
                    <>
                        <Cushion x={-hw + arm + 20} y={-hd + back + 13} size={Math.min(36, seatW * 0.5)} turn={14} />
                        <Cushion x={hw - arm - 20} y={-hd + back + 13} size={Math.min(36, seatW * 0.5)} turn={-12} />
                    </>
                ))}
        </>
    );
};

const CornerSofa = ({ w, d, detail = false }: { w: number; d: number; detail?: boolean }) => {
    const hw = w / 2;
    const hd = d / 2;
    const seat = Math.min(95, d * 0.5, w * 0.45);
    const back = 22;
    const arm = 20;
    return (
        <>
            <polygon
                points={`${-hw},${-hd} ${hw},${-hd} ${hw},${-hd + seat} ${-hw + seat},${-hd + seat} ${-hw + seat},${hd} ${-hw},${hd}`}
                className={body}
                strokeLinejoin="round"
            />
            <polyline points={`${hw},${-hd + back} ${-hw + back},${-hd + back} ${-hw + back},${hd}`} className={line} />
            <Line x1={hw - arm} y1={-hd + back} x2={hw - arm} y2={-hd + seat} />
            <Line x1={-hw + back} y1={hd - arm} x2={-hw + seat} y2={hd - arm} />
            <Line x1={-hw + seat} y1={-hd + back} x2={-hw + seat} y2={-hd + seat} />
            <Line x1={(-hw + seat + hw - arm) / 2} y1={-hd + back} x2={(-hw + seat + hw - arm) / 2} y2={-hd + seat} />
            {detail && (
                <>
                    <Cushion x={-hw + back + 18} y={-hd + back + 18} size={34} turn={40} />
                    <Cushion x={hw - arm - 22} y={-hd + back + 14} size={32} turn={-10} />
                    <Cushion x={-hw + back + 14} y={hd - arm - 22} size={32} turn={80} />
                </>
            )}
        </>
    );
};

const Chair = ({ w, d, detail = false }: { w: number; d: number; detail?: boolean }) => {
    const hw = w / 2;
    const hd = d / 2;
    const back = Math.min(8, d * 0.18);
    return (
        <>
            <Rect x={-hw + 2} y={-hd + back} w={w - 4} h={d - back} r={5} />
            <Rect x={-hw} y={-hd} w={w} h={back} r={3} />
            {detail && w > 20 && (
                <Rect x={-hw + 7} y={-hd + back + 5} w={w - 14} h={d - back - 10} r={4} className={line} />
            )}
        </>
    );
};

const DiningSet = ({
    w,
    d,
    oval = false,
    detail = false,
}: {
    w: number;
    d: number;
    oval?: boolean;
    detail?: boolean;
}) => {
    const hw = w / 2;
    const hd = d / 2;
    const chairD = Math.min(45, d * 0.28);
    const tableD = d - chairD * 1.2;
    // An oval table leaves room for a chair at each end, and its side chairs keep to the
    // straight part (and a little beyond) so none stands off the rounded ends.
    const tableW = oval ? w - chairD * 1.2 : w;
    const span = oval ? Math.max(Math.min(tableW - 20, tableW - tableD + 50), 1) : w;
    const perSide = Math.max(1, Math.floor((span + 10) / 60));
    const chairW = Math.min(45, (span / perSide) * 0.75);
    const xs = Array.from({ length: perSide }, (_, i) => -span / 2 + (span / perSide) * (i + 0.5));
    return (
        <>
            {oval &&
                [-1, 1].map((side) => (
                    <g key={`e${side}`} transform={`translate(${side * (hw - chairD / 2)} 0) rotate(${side * 90})`}>
                        <Chair w={Math.min(45, tableD * 0.5)} d={chairD} detail={detail} />
                    </g>
                ))}
            {xs.map((x) => (
                <g key={`t${x}`} transform={`translate(${x} ${-hd + chairD / 2})`}>
                    <Chair w={chairW} d={chairD} detail={detail} />
                </g>
            ))}
            {xs.map((x) => (
                <g key={`b${x}`} transform={`translate(${x} ${hd - chairD / 2}) rotate(180)`}>
                    <Chair w={chairW} d={chairD} detail={detail} />
                </g>
            ))}
            <Rect x={-tableW / 2} y={-tableD / 2} w={tableW} h={tableD} r={oval ? tableD / 2 : 3} />
            {detail && <Grain hd={tableD / 2} halfAt={oval ? stadiumHalf(tableW / 2, tableD / 2) : () => tableW / 2} />}
        </>
    );
};

/** Half width at height y of a stadium (a rectangle with round ends) of half size hw × hd. */
const stadiumHalf = (hw: number, hd: number) => (y: number) => hw - hd + Math.sqrt(Math.max(0, hd * hd - y * y));
/** Half width at height y of an ellipse of half size hw × hd. */
const ellipseHalf = (hw: number, hd: number) => (y: number) => hw * Math.sqrt(Math.max(0, 1 - (y / hd) ** 2));

/** A kitchen island: worktop, and with detail a hob, a sink and the overhang for stools. */
const Island = ({ w, d, detail }: { w: number; d: number; detail: boolean }) => {
    const hw = w / 2;
    const hd = d / 2;
    const hob = Math.min(60, w * 0.28);
    const burner = Math.min(9, hob * 0.16);
    const sinkW = Math.min(50, w * 0.22);
    return (
        <>
            <Rect x={-hw} y={-hd} w={w} h={d} r={2} />
            <Line x1={-hw} y1={hd - 25} x2={hw} y2={hd - 25} />
            {detail && (
                <>
                    <Rect x={-hw + w * 0.12} y={-hd + 8} w={hob} h={Math.min(52, d - 38)} r={2} className={line} />
                    {[
                        [0.28, 0.3],
                        [0.72, 0.3],
                        [0.28, 0.72],
                        [0.72, 0.72],
                    ].map(([fx, fy]) => (
                        <Circle
                            key={`${fx}${fy}`}
                            cx={-hw + w * 0.12 + hob * fx}
                            cy={-hd + 8 + Math.min(52, d - 38) * fy}
                            r={burner}
                            className={line}
                        />
                    ))}
                    <Rect
                        x={hw - w * 0.12 - sinkW}
                        y={-hd + 10}
                        w={sinkW}
                        h={Math.min(40, d - 42)}
                        r={6}
                        className={line}
                    />
                    <Circle cx={hw - w * 0.12 - sinkW / 2} cy={-hd + 6} r={2.5} className="fill-current" />
                </>
            )}
        </>
    );
};

/** Fitted storage as designers draw it: the outline with a cross through each unit of about 60 cm. */
const BuiltIn = ({ w, d }: { w: number; d: number }) => {
    const hw = w / 2;
    const hd = d / 2;
    const units = Math.max(1, Math.round(w / 60));
    const uw = w / units;
    return (
        <>
            <Rect x={-hw} y={-hd} w={w} h={d} r={1} />
            {Array.from({ length: units }, (_, i) => {
                const x0 = -hw + uw * i;
                const x1 = x0 + uw;
                return (
                    <g key={i}>
                        {i > 0 && <Line x1={x0} y1={-hd} x2={x0} y2={hd} />}
                        <Line x1={x0} y1={-hd} x2={x1} y2={hd} />
                        <Line x1={x1} y1={-hd} x2={x0} y2={hd} />
                    </g>
                );
            })}
        </>
    );
};

const Bed = ({ w, d, detail = false }: { w: number; d: number; detail?: boolean }) => {
    const hw = w / 2;
    const hd = d / 2;
    const head = Math.min(8, d * 0.05);
    const pillows = w >= 120 ? 2 : 1;
    const pw = (w - 12 - (pillows - 1) * 6) / pillows;
    const ph = Math.min(40, d * 0.18);
    const fold = -hd + head + ph + 14;
    return (
        <>
            <Rect x={-hw} y={-hd} w={w} h={d} r={4} />
            <Rect x={-hw} y={-hd} w={w} h={head} className={line} />
            {Array.from({ length: pillows }, (_, i) => (
                <Rect key={i} x={-hw + 6 + i * (pw + 6)} y={-hd + head + 5} w={pw} h={ph} r={8} className={line} />
            ))}
            <Line x1={-hw} y1={fold} x2={hw} y2={fold} />
            <polyline points={`${hw - 28},${fold} ${hw},${fold + 28}`} className={line} />
            {detail && (
                <>
                    <Rect x={-hw + 1} y={hd - d * 0.24} w={w - 2} h={d * 0.18} r={2} className={accent} />
                    {[0.3, 0.7].map((f) => (
                        <Line
                            key={f}
                            x1={-hw + 1}
                            y1={hd - d * 0.24 + d * 0.18 * f}
                            x2={hw - 1}
                            y2={hd - d * 0.24 + d * 0.18 * f}
                        />
                    ))}
                </>
            )}
        </>
    );
};

export const FurnitureSymbol = ({
    shape,
    width: w,
    depth: d,
    builtIn = false,
    canopy,
    stairwell,
    detail = false,
}: Props) => {
    const hw = w / 2;
    const hd = d / 2;
    const m = Math.min(w, d);
    if (builtIn && canBeBuiltIn(shape)) return <BuiltIn w={w} d={d} />;
    switch (shape) {
        case 'sofa':
            return <Sofa w={w} d={d} seats={Math.max(1, Math.round((w - 40) / 65))} detail={detail} />;
        case 'armchair':
            return <Sofa w={w} d={d} seats={1} detail={detail} />;
        case 'cornerSofa':
            return <CornerSofa w={w} d={d} detail={detail} />;
        case 'table':
            return (
                <>
                    <Rect x={-hw} y={-hd} w={w} h={d} r={3} />
                    {detail && <Grain hd={hd} halfAt={() => hw} />}
                </>
            );
        case 'desk':
            return (
                <>
                    <Rect x={-hw} y={-hd} w={w} h={d} r={2} />
                    {detail && <Grain hd={hd} halfAt={() => hw - Math.min(42, w * 0.3)} />}
                    <Rect
                        x={hw - Math.min(42, w * 0.3)}
                        y={-hd + 4}
                        w={Math.min(42, w * 0.3) - 4}
                        h={d - 8}
                        className={line}
                    />
                </>
            );
        case 'roundTable':
            return (
                <>
                    <ellipse rx={hw} ry={hd} className={body} />
                    {detail && <Grain hd={hd} halfAt={ellipseHalf(hw, hd)} />}
                </>
            );
        case 'ovalTable':
            return (
                <>
                    <Rect x={-hw} y={-hd} w={w} h={d} r={d / 2} />
                    {detail && <Grain hd={hd} halfAt={stadiumHalf(hw, hd)} />}
                </>
            );
        case 'diningSet':
            return <DiningSet w={w} d={d} detail={detail} />;
        case 'ovalDiningSet':
            return <DiningSet w={w} d={d} oval detail={detail} />;
        case 'chair':
            return <Chair w={w} d={d} detail={detail} />;
        case 'island':
            return <Island w={w} d={d} detail={detail} />;
        case 'stool':
            return (
                <>
                    <ellipse rx={hw} ry={hd} className={body} />
                    <ellipse rx={hw * 0.55} ry={hd * 0.55} className={line} />
                </>
            );
        case 'officeChair':
            return (
                <>
                    {[0, 72, 144, 216, 288].map((a) => (
                        <line
                            key={a}
                            x1={0}
                            y1={0}
                            x2={Math.sin((a * Math.PI) / 180) * hw}
                            y2={Math.cos((a * Math.PI) / 180) * hd}
                        />
                    ))}
                    <Circle r={m * 0.32} />
                    <Rect x={-m * 0.36} y={-hd} w={m * 0.72} h={m * 0.14} r={4} />
                </>
            );
        case 'cabinet':
            return (
                <>
                    <Rect x={-hw} y={-hd} w={w} h={d} r={1} />
                    <Line x1={-hw} y1={hd - 4} x2={hw} y2={hd - 4} />
                </>
            );
        case 'tallCabinet':
            return <BuiltIn w={w} d={d} />;
        case 'wardrobe': {
            const hangers = Math.max(2, Math.round(w / 25));
            return (
                <>
                    <Rect x={-hw} y={-hd} w={w} h={d} r={1} />
                    <Line x1={-hw + 5} y1={0} x2={hw - 5} y2={0} />
                    {Array.from({ length: hangers }, (_, i) => {
                        const x = -hw + (w / hangers) * (i + 0.5);
                        return <Line key={i} x1={x - 3} y1={-hd * 0.65} x2={x + 3} y2={hd * 0.65} />;
                    })}
                    <Line x1={-hw} y1={hd - 4} x2={hw} y2={hd - 4} />
                </>
            );
        }
        case 'shelf': {
            const bays = Math.max(1, Math.round(w / 40));
            return (
                <>
                    <Rect x={-hw} y={-hd} w={w} h={d} r={1} />
                    {Array.from({ length: bays - 1 }, (_, i) => {
                        const x = -hw + (w / bays) * (i + 1);
                        return <Line key={i} x1={x} y1={-hd} x2={x} y2={hd} />;
                    })}
                </>
            );
        }
        case 'tvCabinet':
            return (
                <>
                    <Rect x={-hw} y={-hd} w={w} h={d} r={1} />
                    <Rect x={-w * 0.35} y={-hd + 6} w={w * 0.7} h={5} r={1} className="fill-current" />
                </>
            );
        case 'piano':
            return (
                <>
                    <Rect x={-hw} y={-hd} w={w} h={d} r={2} />
                    <Rect x={-hw + 8} y={hd - 18} w={w - 16} h={12} className={line} />
                    {Array.from({ length: Math.max(4, Math.floor((w - 16) / 6)) }, (_, i) => {
                        const x = -hw + 8 + 6 * (i + 1);
                        return x < hw - 8 ? <Line key={i} x1={x} y1={hd - 18} x2={x} y2={hd - 6} /> : null;
                    })}
                </>
            );
        case 'sink': {
            const bw = Math.min(50, w - 16);
            return (
                <>
                    <Rect x={-hw} y={-hd} w={w} h={d} r={1} />
                    <Rect x={-bw / 2} y={-hd + 12} w={bw} h={d - 22} r={6} className={line} />
                    <Circle cx={0} cy={-hd + 12 + (d - 22) / 2} r={2.5} className={line} />
                    <Circle cx={0} cy={-hd + 6} r={2.5} className="fill-current" />
                </>
            );
        }
        case 'hob': {
            const r = m * 0.16;
            return (
                <>
                    <Rect x={-hw} y={-hd} w={w} h={d} r={1} />
                    {[
                        [-1, -1],
                        [1, -1],
                        [-1, 1],
                        [1, 1],
                    ].map(([sx, sy]) => (
                        <Circle key={`${sx}${sy}`} cx={(sx * w) / 4} cy={(sy * d) / 4} r={r} className={line} />
                    ))}
                </>
            );
        }
        case 'fridge':
            return (
                <>
                    <Rect x={-hw} y={-hd} w={w} h={d} r={2} />
                    <Rect x={-hw + 4} y={-hd + 4} w={w - 8} h={d - 12} r={2} className={line} />
                    <Line x1={-hw + 8} y1={hd - 4} x2={-hw + w * 0.35} y2={hd - 4} />
                </>
            );
        case 'appliance':
            return (
                <>
                    <Rect x={-hw} y={-hd} w={w} h={d} r={2} />
                    <Rect x={-hw + 5} y={-hd + 5} w={w - 10} h={d - 10} r={3} className={line} />
                </>
            );
        case 'washer':
            return (
                <>
                    <Rect x={-hw} y={-hd} w={w} h={d} r={3} />
                    <Circle r={m * 0.32} className={line} />
                    <Circle r={m * 0.2} className={line} />
                </>
            );
        case 'heatPump':
            // A closed cabinet with its display at the front, and a fan to tell it from other cabinets.
            return (
                <>
                    <Rect x={-hw} y={-hd} w={w} h={d} r={2} />
                    <Line x1={-hw} y1={hd - 4} x2={hw} y2={hd - 4} />
                    <g transform="translate(0 -2)">
                        <Circle r={m * 0.3} className={line} />
                        {[0, 60, 120].map((a) => {
                            const r = (a * Math.PI) / 180;
                            const x = Math.cos(r) * m * 0.3;
                            const y = Math.sin(r) * m * 0.3;
                            return <Line key={a} x1={-x} y1={-y} x2={x} y2={y} />;
                        })}
                    </g>
                </>
            );
        case 'boiler':
            // A round tank with its two pipes.
            return (
                <>
                    <ellipse rx={hw} ry={hd} className={body} />
                    <ellipse rx={hw * 0.86} ry={hd * 0.86} className={line} />
                    <Circle cx={-hw * 0.4} r={m * 0.06} className={line} />
                    <Circle cx={hw * 0.4} r={m * 0.06} className={line} />
                </>
            );
        case 'ventilationUnit': {
            // A box with its four air ducts.
            const r = Math.min(w * 0.21, d * 0.4, 18) / 2;
            return (
                <>
                    <Rect x={-hw} y={-hd} w={w} h={d} r={2} />
                    <Line x1={-hw} y1={hd - 4} x2={hw} y2={hd - 4} />
                    {[-0.36, -0.12, 0.12, 0.36].map((x) => (
                        <Circle key={x} cx={x * w} r={r} className={line} />
                    ))}
                </>
            );
        }
        case 'bed':
            return <Bed w={w} d={d} detail={detail} />;
        case 'toilet': {
            const tank = Math.min(18, d * 0.3);
            return (
                <>
                    <ellipse
                        cx={0}
                        cy={-hd + tank + (d - tank) / 2}
                        rx={hw * 0.85}
                        ry={(d - tank) / 2}
                        className={body}
                    />
                    <Rect x={-hw} y={-hd} w={w} h={tank} r={3} />
                    <ellipse
                        cx={0}
                        cy={-hd + tank + (d - tank) / 2 + 3}
                        rx={hw * 0.55}
                        ry={(d - tank) / 2 - 8}
                        className={line}
                    />
                </>
            );
        }
        case 'basin':
            return (
                <>
                    <Rect x={-hw} y={-hd} w={w} h={d} r={6} />
                    <ellipse cx={0} cy={3} rx={hw * 0.7} ry={hd * 0.6} className={line} />
                    <Circle cx={0} cy={-hd + 5} r={2} className="fill-current" />
                </>
            );
        case 'bathtub':
            return (
                <>
                    <Rect x={-hw} y={-hd} w={w} h={d} r={6} />
                    <Rect
                        x={-hw + 7}
                        y={-hd + 7}
                        w={w - 14}
                        h={d - 14}
                        r={Math.min(30, (d - 14) / 2)}
                        className={line}
                    />
                    <Circle cx={hw - 20} cy={0} r={3} className={line} />
                </>
            );
        case 'shower':
            return (
                <>
                    <Rect x={-hw} y={-hd} w={w} h={d} r={2} />
                    <Rect x={-hw + 4} y={-hd + 4} w={w - 8} h={d - 8} r={2} className={line} />
                    <Line x1={-hw + 4} y1={-hd + 4} x2={hw - 4} y2={hd - 4} />
                    <Line x1={hw - 4} y1={-hd + 4} x2={-hw + 4} y2={hd - 4} />
                    <Circle r={4} />
                </>
            );
        case 'rug': {
            // Fringes along the short ends.
            const along = w >= d;
            const ends = along ? d : w;
            const count = Math.max(4, Math.floor(ends / 6));
            return (
                <>
                    <Rect x={-hw} y={-hd} w={w} h={d} r={2} className={rugBody} />
                    <Rect x={-hw + 8} y={-hd + 8} w={w - 16} h={d - 16} r={1} className={line} dashed />
                    {detail &&
                        Array.from({ length: count }, (_, i) => {
                            const t = -ends / 2 + (ends / count) * (i + 0.5);
                            return [-1, 1].map((side) =>
                                along ? (
                                    <Line key={`${i}${side}`} x1={side * hw} y1={t} x2={side * (hw + 6)} y2={t} />
                                ) : (
                                    <Line key={`${i}${side}`} x1={t} y1={side * hd} x2={t} y2={side * (hd + 6)} />
                                ),
                            );
                        })}
                </>
            );
        }
        case 'roundRug':
            return (
                <>
                    <ellipse rx={hw} ry={hd} className={rugBody} />
                    <ellipse rx={hw - 8} ry={hd - 8} className={line} strokeDasharray="4 3" />
                    {detail &&
                        [0.55, 0.3].map((f) => (
                            <ellipse key={f} rx={hw * f} ry={hd * f} className={faint} strokeDasharray="10 6" />
                        ))}
                </>
            );
        case 'organicRug':
            return (
                <>
                    <path d={organicPath(hw, hd)} className={rugBody} />
                    <path d={organicPath(hw - 9, hd - 9)} className={line} strokeDasharray="4 3" />
                    {detail && <path d={organicPath(hw * 0.45, hd * 0.45)} className={faint} strokeDasharray="10 6" />}
                </>
            );
        case 'plant':
            if (detail) {
                // Two rings of leaves of different sizes, each with its midrib.
                const leaves: [number, number][] = [
                    ...[0, 45, 90, 135, 180, 225, 270, 315].map((a): [number, number] => [a + 10, 1]),
                    ...[20, 92, 164, 236, 308].map((a): [number, number] => [a, 0.62]),
                ];
                return (
                    <>
                        {leaves.map(([a, k]) => (
                            <g key={`${a}-${k}`} transform={`rotate(${a})`}>
                                <ellipse
                                    cx={0}
                                    cy={-hd * 0.5 * k}
                                    rx={hw * 0.2 * k + 1}
                                    ry={hd * 0.5 * k}
                                    className="fill-[#7fb89a]/45 dark:fill-[#2f6b4f]/60"
                                />
                                <Line x1={0} y1={0} x2={0} y2={-hd * 0.92 * k} />
                            </g>
                        ))}
                        <Circle r={m * 0.12} />
                    </>
                );
            }
            return (
                <>
                    {[0, 60, 120, 180, 240, 300].map((a) => (
                        <ellipse
                            key={a}
                            cx={0}
                            cy={-hd * 0.5}
                            rx={hw * 0.22}
                            ry={hd * 0.5}
                            transform={`rotate(${a})`}
                            className="fill-brand/15"
                        />
                    ))}
                    <Circle r={m * 0.18} />
                </>
            );
        case 'basket': {
            // Seen from above: the rim, the opening inside it, and the weave as rings and spokes.
            const inner = 0.84;
            return (
                <>
                    <ellipse rx={hw} ry={hd} className={body} />
                    <ellipse rx={hw * inner} ry={hd * inner} className={line} />
                    {detail && (
                        <g className={faint}>
                            <ellipse rx={hw * 0.55} ry={hd * 0.55} />
                            <ellipse rx={hw * 0.28} ry={hd * 0.28} />
                            {[0, 45, 90, 135].map((a) => {
                                const r = (a * Math.PI) / 180;
                                const x = Math.cos(r) * hw * inner;
                                const y = Math.sin(r) * hd * inner;
                                return <Line key={a} x1={-x} y1={-y} x2={x} y2={y} />;
                            })}
                        </g>
                    )}
                    <Rect x={-hw - 1} y={-Math.min(6, hd * 0.3)} w={4} h={Math.min(12, d * 0.3)} r={1.5} />
                    <Rect x={hw - 3} y={-Math.min(6, hd * 0.3)} w={4} h={Math.min(12, d * 0.3)} r={1.5} />
                </>
            );
        }
        case 'painting':
            // Seen from above, a painting is a thin frame on the wall: drawn with a line along its face.
            return (
                <>
                    <Rect x={-hw} y={-hd} w={w} h={d} r={0.5} />
                    <Line x1={-hw + Math.min(6, w * 0.1)} y1={hd} x2={hw - Math.min(6, w * 0.1)} y2={hd} />
                    {detail && (
                        <>
                            <Line x1={-hw} y1={hd + 3} x2={-hw} y2={hd + 7} />
                            <Line x1={hw} y1={hd + 3} x2={hw} y2={hd + 7} />
                            <Line x1={-hw} y1={hd + 5} x2={hw} y2={hd + 5} />
                        </>
                    )}
                </>
            );
        case 'roomDivider': {
            // Two feet across its depth, and the thin screen of slats between them.
            const foot = 7;
            const band = Math.min(6, d);
            const slats = Math.max(2, Math.min(28, Math.floor((w - 12) / 8)));
            const gap = (w - 12) / slats;
            return (
                <>
                    <Rect x={-hw} y={-hd} w={foot} h={d} r={2} />
                    <Rect x={hw - foot} y={-hd} w={foot} h={d} r={2} />
                    <Rect x={-hw + 1} y={-band / 2} w={w - 2} h={band} r={1} />
                    {Array.from({ length: slats - 1 }, (_, i) => {
                        const x = -hw + 6 + gap * (i + 1);
                        return <Line key={i} x1={x} y1={-band / 2} x2={x} y2={band / 2} />;
                    })}
                </>
            );
        }
        case 'canopy': {
            const parts = canopyParts(canopy ?? DEFAULT_CANOPY, w, d, 260);
            return (
                <>
                    <Rect x={-hw} y={-hd} w={w} h={d} />
                    {parts.map((p, i) =>
                        p.kind === 'post' || (p.kind === 'roof' && parts.length > 60 && !detail) ? null : p.kind ===
                          'roof' ? (
                            <Line key={i} x1={p.x0} y1={p.y0} x2={p.x1} y2={p.y0} />
                        ) : (
                            <Rect key={i} x={p.x0} y={p.y0} w={p.x1 - p.x0} h={p.y1 - p.y0} className={line} />
                        ),
                    )}
                    <CanopyPosts canopy={canopy ?? DEFAULT_CANOPY} width={w} depth={d} />
                </>
            );
        }
        case 'railing':
            return (
                <>
                    <Rect x={-hw} y={-hd} w={w} h={d} />
                    <Rail line={railingLine(w)} />
                </>
            );
        case 'stairwell': {
            // As architects draw an opening in the floor: a dashed cross from corner to corner.
            const well = stairwell ?? DEFAULT_STAIRWELL;
            const k = well.round ? Math.SQRT1_2 : 1;
            return (
                <>
                    <polygon points={pointsOf(stairwellOutline(well, w, d))} className="fill-background" />
                    <g strokeDasharray="6 5" className={line}>
                        <Line x1={-hw * k} y1={-hd * k} x2={hw * k} y2={hd * k} />
                        <Line x1={-hw * k} y1={hd * k} x2={hw * k} y2={-hd * k} />
                    </g>
                    {stairwellRails(well, w, d).map((rail, i) => (
                        <Rail key={i} line={rail} />
                    ))}
                </>
            );
        }
        case 'lamp':
            return (
                <>
                    <Circle r={m / 2} />
                    <Circle r={m * 0.22} className={line} />
                    <Line x1={-hw * 0.7} y1={-hd * 0.7} x2={hw * 0.7} y2={hd * 0.7} />
                    <Line x1={hw * 0.7} y1={-hd * 0.7} x2={-hw * 0.7} y2={hd * 0.7} />
                </>
            );
    }
};

/**
 * A Studio piece's material: its swatch tiled across the item, in the item's own frame (cm), so
 * the texture turns and scales with it. Fill with `materialFill(id)`.
 */
export const MaterialPattern = ({ id, swatch }: { id: string; swatch: string }) => {
    const s = SWATCH_TILE_CM;
    // A drawn finish continues across its own edges: it tiles as it is.
    if (isSeamlessSwatch(swatch)) {
        return (
            <pattern id={id} patternUnits="userSpaceOnUse" width={s} height={s}>
                <image href={swatch} width={s} height={s} preserveAspectRatio="none" />
            </pattern>
        );
    }
    // A photo sample does not: four copies, mirrored across each other, so the edges of
    // neighbouring tiles always match and the texture shows no seams.
    return (
        <pattern id={id} patternUnits="userSpaceOnUse" width={s * 2} height={s * 2}>
            {[
                [1, 1],
                [-1, 1],
                [1, -1],
                [-1, -1],
            ].map(([sx, sy]) => (
                <image
                    key={`${sx}${sy}`}
                    href={swatch}
                    width={s}
                    height={s}
                    preserveAspectRatio="none"
                    transform={`translate(${s} ${s}) scale(${sx} ${sy}) translate(${-s} ${-s})`}
                />
            ))}
        </pattern>
    );
};

/** A pattern id from any text: only letters, digits, - and _. */
export const patternId = (text: string) => text.replace(/[^a-zA-Z0-9_-]/g, '_');

/**
 * The style that paints an item's body: its own paint first, else a Studio piece's material (the
 * pattern `patternRef` names, which must be in the same SVG), else a Studio piece's colour.
 */
export const furnitureFill = (
    paint: string | undefined,
    entry: Pick<CatalogItem, 'swatch' | 'color'>,
    patternRef: string,
    shade: (color: string) => string,
): React.CSSProperties | undefined => {
    const color = paint ?? (entry.swatch ? undefined : entry.color);
    if (color) return { '--furniture-fill': color, '--furniture-fill-dark': shade(color) } as React.CSSProperties;
    if (entry.swatch) {
        const url = `url(#${patternRef})`;
        return { '--furniture-fill': url, '--furniture-fill-dark': url } as React.CSSProperties;
    }
    return undefined;
};

/** A small picture of an item for the library, fitted into a square; Studio pieces in their material. */
export const FurnitureThumbnail = ({
    shape,
    width,
    depth,
    swatch,
    color,
    canopy,
    stairwell,
    className,
}: Props & Pick<CatalogItem, 'swatch' | 'color'> & { className?: string }) => {
    const id = patternId(`thumb${useId()}`);
    // The library shows items with their details: it is where you choose them.
    const pad = Math.max(width, depth) * 0.08;
    return (
        <svg
            viewBox={`${-width / 2 - pad} ${-depth / 2 - pad} ${width + pad * 2} ${depth + pad * 2}`}
            className={className}
            aria-hidden="true"
        >
            {swatch && (
                <defs>
                    <MaterialPattern id={id} swatch={swatch} />
                </defs>
            )}
            <g
                className="stroke-foreground/70 [&_*]:[vector-effect:non-scaling-stroke]"
                strokeWidth={1}
                style={furnitureFill(undefined, { swatch, color }, id, (c) => c)}
            >
                <FurnitureSymbol
                    shape={shape}
                    width={width}
                    depth={depth}
                    canopy={canopy}
                    stairwell={stairwell}
                    detail
                />
            </g>
        </svg>
    );
};
