// Geometry for hand-drawn notes. Pure: no React, no DOM.

import { dist, type Point, projectOnSegment } from '@shared/floor-plan';

/** Ramer–Douglas–Peucker: drop points closer than `tolerance` to the line through their neighbours. */
export const simplify = (points: Point[], tolerance: number): Point[] => {
    if (points.length < 3) return points;
    const first = points[0];
    const last = points[points.length - 1];
    let worst = -1;
    let worstDist = 0;
    for (let i = 1; i < points.length - 1; i++) {
        const d = dist(points[i], projectOnSegment(points[i], first, last).point);
        if (d > worstDist) {
            worst = i;
            worstDist = d;
        }
    }
    if (worstDist <= tolerance) return [first, last];
    return [
        ...simplify(points.slice(0, worst + 1), tolerance).slice(0, -1),
        ...simplify(points.slice(worst), tolerance),
    ];
};

/**
 * A smooth SVG path through the points (Catmull–Rom as cubic Béziers). Two points get a gentle
 * bow, so even a quick straight flick looks hand-drawn.
 */
export const smoothPath = (pts: Point[]): string => {
    if (pts.length === 0) return '';
    const f = (n: number) => Math.round(n * 10) / 10;
    if (pts.length === 1) return `M ${f(pts[0].x)} ${f(pts[0].y)}`;
    if (pts.length === 2) {
        const [a, b] = pts;
        const bow = 0.12;
        const c = { x: (a.x + b.x) / 2 - (b.y - a.y) * bow, y: (a.y + b.y) / 2 + (b.x - a.x) * bow };
        return `M ${f(a.x)} ${f(a.y)} Q ${f(c.x)} ${f(c.y)} ${f(b.x)} ${f(b.y)}`;
    }
    let d = `M ${f(pts[0].x)} ${f(pts[0].y)}`;
    for (let i = 0; i < pts.length - 1; i++) {
        const p0 = pts[Math.max(0, i - 1)];
        const p1 = pts[i];
        const p2 = pts[i + 1];
        const p3 = pts[Math.min(pts.length - 1, i + 2)];
        const c1 = { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 };
        const c2 = { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 };
        d += ` C ${f(c1.x)} ${f(c1.y)} ${f(c2.x)} ${f(c2.y)} ${f(p2.x)} ${f(p2.y)}`;
    }
    return d;
};

/** Distance from p to the polyline through `pts`. */
export const distToPolyline = (p: Point, pts: Point[]) => {
    if (pts.length === 1) return dist(p, pts[0]);
    let best = Infinity;
    for (let i = 0; i < pts.length - 1; i++)
        best = Math.min(best, dist(p, projectOnSegment(p, pts[i], pts[i + 1]).point));
    return best;
};

/** Unit direction of travel at one end of a stroke, measured over roughly `reach` along it. */
export const endDirection = (pts: Point[], end: 'start' | 'end', reach: number): Point => {
    const ordered = end === 'start' ? pts : [...pts].reverse();
    const from = ordered[0];
    let to = ordered[ordered.length - 1];
    for (const p of ordered) {
        if (dist(p, from) >= reach) {
            to = p;
            break;
        }
    }
    const len = dist(from, to) || 1;
    // Pointing outwards from the stroke at that end.
    return { x: (from.x - to.x) / len, y: (from.y - to.y) / len };
};

export type Cubic = [Point, Point, Point, Point];

const bezierAt = ([p0, c1, c2, p3]: Cubic, t: number): Point => {
    const u = 1 - t;
    const a = u * u * u;
    const b = 3 * u * u * t;
    const c = 3 * u * t * t;
    const d = t * t * t;
    return { x: a * p0.x + b * c1.x + c * c2.x + d * p3.x, y: a * p0.y + b * c1.y + c * c2.y + d * p3.y };
};

const bezierD1 = ([p0, c1, c2, p3]: Cubic, t: number): Point => {
    const u = 1 - t;
    return {
        x: 3 * u * u * (c1.x - p0.x) + 6 * u * t * (c2.x - c1.x) + 3 * t * t * (p3.x - c2.x),
        y: 3 * u * u * (c1.y - p0.y) + 6 * u * t * (c2.y - c1.y) + 3 * t * t * (p3.y - c2.y),
    };
};

const bezierD2 = ([p0, c1, c2, p3]: Cubic, t: number): Point => ({
    x: 6 * (1 - t) * (c2.x - 2 * c1.x + p0.x) + 6 * t * (p3.x - 2 * c2.x + c1.x),
    y: 6 * (1 - t) * (c2.y - 2 * c1.y + p0.y) + 6 * t * (p3.y - 2 * c2.y + c1.y),
});

/**
 * The single cubic Bézier from the first to the last point that best follows the stroke in
 * between (least squares, Schneider's method): what a wobbly hand-drawn line was meant to be.
 * Null for strokes of fewer than three points, which have nothing to smooth.
 */
export const fitCubic = (pts: Point[]): Cubic | null => {
    if (pts.length < 3) return null;
    const p0 = pts[0];
    const p3 = pts[pts.length - 1];
    // Start from chord-length parameters, then refine them towards each point's nearest spot on the curve.
    const lengths = [0];
    for (let i = 1; i < pts.length; i++) lengths.push(lengths[i - 1] + dist(pts[i - 1], pts[i]));
    const total = lengths[lengths.length - 1];
    if (total === 0) return null;
    let ts = lengths.map((l) => l / total);
    let curve: Cubic = [p0, p0, p3, p3];
    for (let iteration = 0; iteration < 5; iteration++) {
        let c11 = 0;
        let c12 = 0;
        let c22 = 0;
        let x1 = { x: 0, y: 0 };
        let x2 = { x: 0, y: 0 };
        ts.forEach((t, i) => {
            const u = 1 - t;
            const a1 = 3 * u * u * t;
            const a2 = 3 * u * t * t;
            const rest = {
                x: pts[i].x - (u * u * u * p0.x + t * t * t * p3.x),
                y: pts[i].y - (u * u * u * p0.y + t * t * t * p3.y),
            };
            c11 += a1 * a1;
            c12 += a1 * a2;
            c22 += a2 * a2;
            x1 = { x: x1.x + a1 * rest.x, y: x1.y + a1 * rest.y };
            x2 = { x: x2.x + a2 * rest.x, y: x2.y + a2 * rest.y };
        });
        const det = c11 * c22 - c12 * c12;
        if (Math.abs(det) < 1e-9) return null;
        const c1 = { x: (x1.x * c22 - x2.x * c12) / det, y: (x1.y * c22 - x2.y * c12) / det };
        const c2 = { x: (c11 * x2.x - c12 * x1.x) / det, y: (c11 * x2.y - c12 * x1.y) / det };
        curve = [p0, c1, c2, p3];
        // One Newton step per point: move t to where the curve is closest to it.
        ts = ts.map((t, i) => {
            if (i === 0 || i === ts.length - 1) return t;
            const b = bezierAt(curve, t);
            const d1 = bezierD1(curve, t);
            const d2 = bezierD2(curve, t);
            const diff = { x: b.x - pts[i].x, y: b.y - pts[i].y };
            const num = diff.x * d1.x + diff.y * d1.y;
            const den = d1.x * d1.x + d1.y * d1.y + diff.x * d2.x + diff.y * d2.y;
            return den > 1e-9 ? Math.min(1, Math.max(0, t - num / den)) : t;
        });
    }
    return curve;
};

/** `count` + 1 points evenly spaced in t along the curve, for hit testing and placing the arrow and text. */
export const sampleCubic = (curve: Cubic, count = 32): Point[] =>
    Array.from({ length: count + 1 }, (_, i) => bezierAt(curve, i / count));

/** The curve as an SVG path. */
export const cubicPath = ([p0, c1, c2, p3]: Cubic) => {
    const f = (n: number) => Math.round(n * 10) / 10;
    return `M ${f(p0.x)} ${f(p0.y)} C ${f(c1.x)} ${f(c1.y)} ${f(c2.x)} ${f(c2.y)} ${f(p3.x)} ${f(p3.y)}`;
};
