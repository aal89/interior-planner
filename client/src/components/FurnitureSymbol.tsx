import { canBeBuiltIn, type FurnitureShape } from '@/lib/furniture';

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
    'fill-[var(--furniture-fill,color-mix(in_srgb,#2dd4bf_8%,transparent))] dark:fill-[var(--furniture-fill-dark,color-mix(in_srgb,#2dd4bf_8%,transparent))]';
const line = 'fill-none';

type Props = { shape: FurnitureShape; width: number; depth: number; builtIn?: boolean };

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
const Sofa = ({ w, d, seats }: { w: number; d: number; seats: number }) => {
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
        </>
    );
};

const CornerSofa = ({ w, d }: { w: number; d: number }) => {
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
        </>
    );
};

const Chair = ({ w, d }: { w: number; d: number }) => {
    const hw = w / 2;
    const hd = d / 2;
    const back = Math.min(8, d * 0.18);
    return (
        <>
            <Rect x={-hw + 2} y={-hd + back} w={w - 4} h={d - back} r={5} />
            <Rect x={-hw} y={-hd} w={w} h={back} r={3} />
        </>
    );
};

const DiningSet = ({ w, d, oval = false }: { w: number; d: number; oval?: boolean }) => {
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
                        <Chair w={Math.min(45, tableD * 0.5)} d={chairD} />
                    </g>
                ))}
            {xs.map((x) => (
                <g key={`t${x}`} transform={`translate(${x} ${-hd + chairD / 2})`}>
                    <Chair w={chairW} d={chairD} />
                </g>
            ))}
            {xs.map((x) => (
                <g key={`b${x}`} transform={`translate(${x} ${hd - chairD / 2}) rotate(180)`}>
                    <Chair w={chairW} d={chairD} />
                </g>
            ))}
            <Rect x={-tableW / 2} y={-tableD / 2} w={tableW} h={tableD} r={oval ? tableD / 2 : 3} />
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

const Bed = ({ w, d }: { w: number; d: number }) => {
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
        </>
    );
};

export const FurnitureSymbol = ({ shape, width: w, depth: d, builtIn = false }: Props) => {
    const hw = w / 2;
    const hd = d / 2;
    const m = Math.min(w, d);
    if (builtIn && canBeBuiltIn(shape)) return <BuiltIn w={w} d={d} />;
    switch (shape) {
        case 'sofa':
            return <Sofa w={w} d={d} seats={Math.max(1, Math.round((w - 40) / 65))} />;
        case 'armchair':
            return <Sofa w={w} d={d} seats={1} />;
        case 'cornerSofa':
            return <CornerSofa w={w} d={d} />;
        case 'table':
            return <Rect x={-hw} y={-hd} w={w} h={d} r={3} />;
        case 'desk':
            return (
                <>
                    <Rect x={-hw} y={-hd} w={w} h={d} r={2} />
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
            return <ellipse rx={hw} ry={hd} className={body} />;
        case 'ovalTable':
            return <Rect x={-hw} y={-hd} w={w} h={d} r={d / 2} />;
        case 'diningSet':
            return <DiningSet w={w} d={d} />;
        case 'ovalDiningSet':
            return <DiningSet w={w} d={d} oval />;
        case 'chair':
            return <Chair w={w} d={d} />;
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
        case 'bed':
            return <Bed w={w} d={d} />;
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
        case 'rug':
            return (
                <>
                    <Rect x={-hw} y={-hd} w={w} h={d} r={2} className={rugBody} />
                    <Rect x={-hw + 8} y={-hd + 8} w={w - 16} h={d - 16} r={1} className={line} dashed />
                </>
            );
        case 'roundRug':
            return (
                <>
                    <ellipse rx={hw} ry={hd} className={rugBody} />
                    <ellipse rx={hw - 8} ry={hd - 8} className={line} strokeDasharray="4 3" />
                </>
            );
        case 'plant':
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
                            className="fill-[#2dd4bf]/15"
                        />
                    ))}
                    <Circle r={m * 0.18} />
                </>
            );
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

/** A small picture of an item for the library, fitted into a square. */
export const FurnitureThumbnail = ({ shape, width, depth, className }: Props & { className?: string }) => {
    const pad = Math.max(width, depth) * 0.08;
    return (
        <svg
            viewBox={`${-width / 2 - pad} ${-depth / 2 - pad} ${width + pad * 2} ${depth + pad * 2}`}
            className={className}
            aria-hidden="true"
        >
            <g className="stroke-foreground/70 [&_*]:[vector-effect:non-scaling-stroke]" strokeWidth={1}>
                <FurnitureSymbol shape={shape} width={width} depth={depth} />
            </g>
        </svg>
    );
};
