import type { FloorPatternKind, Point } from '@shared/floor-plan';
import { floorPatternTile, type PatternShape, type PatternStroke } from '@shared/floor-patterns';

// Floor patterns (shared/floor-patterns.ts) as SVG <pattern>s in world centimetres: drawn inside a path
// that carries the world-to-screen transform, they scale and turn with the plan like real boards and tiles.

const strokeProps = ({ color, opacity, width }: PatternStroke) => ({
    stroke: color,
    strokeOpacity: opacity,
    strokeWidth: width,
});

const Shape = ({ shape }: { shape: PatternShape }) => {
    switch (shape.kind) {
        case 'polygon':
            return (
                <polygon
                    points={shape.points.map((p) => `${p.x},${p.y}`).join(' ')}
                    fill={shape.fill}
                    {...(shape.stroke && strokeProps(shape.stroke))}
                />
            );
        case 'lines':
            return (
                <path
                    d={shape.lines.map(([a, b]) => `M ${a.x} ${a.y} L ${b.x} ${b.y}`).join(' ')}
                    fill="none"
                    {...strokeProps(shape.stroke)}
                />
            );
        case 'ellipse':
            return <ellipse cx={shape.x} cy={shape.y} rx={shape.rx} ry={shape.ry} fill={shape.fill} />;
    }
};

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
    const tile = floorPatternTile(kind, color, angle, origin);
    if (!tile) return null;
    return (
        <pattern
            id={id}
            patternUnits="userSpaceOnUse"
            width={tile.width}
            height={tile.height}
            patternTransform={`translate(${tile.origin.x} ${tile.origin.y}) rotate(${tile.angle})`}
        >
            {tile.shapes.map((shape, i) => (
                <Shape key={i} shape={shape} />
            ))}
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
