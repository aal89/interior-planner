// Wall finishes drawn on the plan: a thin band of colour along a wall face, with marks for what it
// is. Pure: no React, no DOM. The editor draws them, and so does the MCP server's plan picture.

import {
    add,
    builtWalls,
    dist,
    finishRuns,
    type Opening,
    openingSpan,
    type Point,
    scale,
    sub,
    type Wall,
    type WallFinishKind,
    type WallSide,
    wallFrame,
    wallPolygons,
} from './floor-plan';

/** How far the band reaches out from the wall face, in cm. */
const BAND = 6;
/** Panelling: a joint every this many cm; tiles: a joint every this many cm; wallpaper: a dot. */
const PANEL_STEP = 30;
const TILE_STEP = 15;
const DOT_STEP = 10;

export type FinishBand = {
    key: string;
    kind: WallFinishKind;
    color: string;
    /** The band, in world cm. */
    polygon: Point[];
    /** Thin marks across the band: panel or tile joints. */
    marks: [Point, Point][];
    /** Small dots along the band: wallpaper. */
    dots: Point[];
};

/** Whether `p` lies inside a convex polygon. */
const insideConvex = (p: Point, poly: Point[]) => {
    let sign = 0;
    for (let i = 0; i < poly.length; i++) {
        const a = poly[i]!;
        const b = poly[(i + 1) % poly.length]!;
        const c = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
        if (Math.abs(c) < 1e-9) continue;
        if (sign === 0) sign = Math.sign(c);
        else if (Math.sign(c) !== sign) return false;
    }
    return true;
};

/** Bands are checked against other walls at steps of this many cm. */
const SAMPLE = 2;

/**
 * The bands for every finished wall face, split where doors and windows cut through and where
 * another wall stands against the face (a wall meeting it in a T, or one it runs into).
 */
export const finishBands = (allWalls: Wall[], openings: Opening[]): FinishBand[] => {
    const walls = builtWalls(allWalls);
    const bands: FinishBand[] = [];
    const polygons = new Map(wallPolygons(walls).map((p) => [p.id, p.points]));
    for (const w of walls) {
        if (!w.finishes && !w.finishParts) continue;
        const pts = polygons.get(w.id);
        if (!pts) continue;
        const { d, n } = wallFrame(w);
        const along = (p: Point) => {
            const r = sub(p, w.a);
            return r.x * d.x + r.y * d.y;
        };
        const gaps = openings
            .filter((o) => o.wallId === w.id)
            .map((o) => openingSpan(o, w))
            .filter((s): s is { t0: number; t1: number } => s !== null)
            .sort((p, q) => p.t0 - q.t0);
        for (const side of ['left', 'right'] as WallSide[]) {
            const stretches = finishRuns(w, side);
            if (stretches.length === 0) continue;
            // The face runs from a's corner to b's on this side (see wallPolygons' point order).
            const [f0, f1] = (side === 'left' ? [pts[0], pts[1]] : [pts[3], pts[2]]) as [Point, Point];
            const out = scale(n, side === 'left' ? 1 : -1);
            const t0 = along(f0);
            const t1 = along(f1);
            if (t1 - t0 < 1) continue;
            const on = (t: number) => add(f0, scale(sub(f1, f0), (t - t0) / (t1 - t0)));
            // The stretches of face between openings.
            const runs: [number, number][] = [];
            let from = t0;
            for (const g of gaps) {
                if (g.t0 > from) runs.push([from, Math.min(g.t0, t1)]);
                from = Math.max(from, g.t1);
            }
            if (from < t1) runs.push([from, t1]);
            // Cut out where the band would lie inside another wall.
            const others = [...polygons].filter(([id]) => id !== w.id).map(([, poly]) => poly);
            const free = (t: number) => {
                const mid = add(on(t), scale(out, BAND / 2));
                return !others.some((poly) => insideConvex(mid, poly));
            };
            const pieces: [number, number][] = [];
            for (const [rs, re] of runs) {
                let start: number | null = null;
                const steps = Math.max(1, Math.ceil((re - rs) / SAMPLE));
                for (let k = 0; k <= steps; k++) {
                    const t = rs + ((re - rs) * k) / steps;
                    if (free(t)) start ??= t;
                    else if (start !== null) {
                        pieces.push([start, t]);
                        start = null;
                    }
                }
                if (start !== null) pieces.push([start, re]);
            }
            // Each free piece of face, cut where the finish changes (a part finished differently).
            const finished = pieces.flatMap(([s, e]) =>
                stretches
                    .map((r) => ({ s: Math.max(s, r.from), e: Math.min(e, r.to), finish: r.finish }))
                    .filter((p) => p.e - p.s >= 1),
            );
            finished.forEach(({ s, e, finish }, i) => {
                const p0 = on(s);
                const p1 = on(e);
                const band: FinishBand = {
                    key: `${w.id}-${side}-${i}`,
                    kind: finish.kind,
                    color: finish.color,
                    polygon: [p0, p1, add(p1, scale(out, BAND)), add(p0, scale(out, BAND))],
                    marks: [],
                    dots: [],
                };
                const len = dist(p0, p1);
                const dir = scale(sub(p1, p0), 1 / len);
                const step = finish.kind === 'panelling' ? PANEL_STEP : finish.kind === 'tiles' ? TILE_STEP : 0;
                if (step) {
                    for (let x = step; x < len - 1; x += step) {
                        const p = add(p0, scale(dir, x));
                        band.marks.push([p, add(p, scale(out, BAND))]);
                    }
                }
                if (finish.kind === 'wallpaper') {
                    for (let x = DOT_STEP / 2; x < len; x += DOT_STEP) {
                        band.dots.push(add(add(p0, scale(dir, x)), scale(out, BAND / 2)));
                    }
                }
                bands.push(band);
            });
        }
    }
    return bands;
};
