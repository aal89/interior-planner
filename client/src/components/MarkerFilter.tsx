import type { MarkerStyle } from '@/hooks/use-marker-style';

/** Marker strokes run at this angle (degrees, clockwise from the plan's x axis). */
export const MARKER_ANGLE = 35;

/**
 * A filter that makes flat colour look coloured in with felt-tip markers. Use it on a group in
 * world centimetres turned by MARKER_ANGLE (and turn its contents back), so the strokes are tied
 * to the plan and run diagonally: tone varies along long, narrow streaks; paper shows through
 * here and there; the colour darkens along the edges where strokes overlap; and the edges wobble.
 */
export const MarkerFilter = ({ id, style }: { id: string; style: MarkerStyle }) => {
    const s = style.streaks;
    const p = style.paper;
    return (
        <filter id={id} x="-5%" y="-5%" width="110%" height="110%" colorInterpolationFilters="sRGB">
            {/* Edges that wander a little, as a marker never follows a line exactly. */}
            <feTurbulence type="fractalNoise" baseFrequency="0.05" numOctaves={2} seed={7} result="wobble" />
            <feDisplacementMap
                in="SourceGraphic"
                in2="wobble"
                scale={4}
                xChannelSelector="R"
                yChannelSelector="G"
                result="src"
            />
            {/* The same colour, deeper: where strokes go over each other. */}
            <feComponentTransfer in="src" result="deeper">
                <feFuncR type="linear" slope={0.7} />
                <feFuncG type="linear" slope={0.66} />
                <feFuncB type="linear" slope={0.6} />
            </feComponentTransfer>
            {/* Streaks: long along the stroke direction, narrow across it. */}
            <feTurbulence type="fractalNoise" baseFrequency="0.006 0.12" numOctaves={3} seed={2} result="streakNoise" />
            <feColorMatrix
                in="streakNoise"
                type="matrix"
                values={`0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  ${2.4 * s} 0 0 0 ${-1.05 * s}`}
                result="streakMask"
            />
            <feComposite in="deeper" in2="streakMask" operator="in" result="deepStreaks" />
            <feComposite in="deepStreaks" in2="src" operator="over" result="streaked" />
            {/* Paper between strokes: knock the colour out where this noise is high. */}
            <feTurbulence type="fractalNoise" baseFrequency="0.008 0.3" numOctaves={2} seed={11} result="paperNoise" />
            <feColorMatrix
                in="paperNoise"
                type="matrix"
                values={`0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  ${3 * p} 0 0 0 ${-1.65 * p}`}
                result="holes"
            />
            <feComposite in="streaked" in2="holes" operator="out" result="paper" />
            {/* A darker rim along the edges, where the strokes overlap. */}
            <feMorphology in="src" operator="erode" radius={7} result="inner" />
            <feComposite in="src" in2="inner" operator="out" result="rim" />
            <feGaussianBlur in="rim" stdDeviation={2} result="rimSoft" />
            <feColorMatrix
                in="rimSoft"
                type="matrix"
                values={`0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 ${0.9 * style.edges} 0`}
                result="rimMask"
            />
            <feComposite in="deeper" in2="rimMask" operator="in" result="rimDeep" />
            <feComposite in="rimDeep" in2="paper" operator="atop" />
        </filter>
    );
};
