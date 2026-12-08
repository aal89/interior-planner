// Areas enclosed by walls, for colour fills. Pure: no React, no DOM.
//
// The plan is rasterised on a fine grid, walls (including their doors and windows, so a fill stops
// at a doorway) block cells, and a flood fill from the clicked point finds the area. Its outline is
// traced back into a path in world centimetres. Being raster-based it handles any wall layout,
// angled walls included; edges are hidden under the walls they meet.

import { type Point, type Wall, wallPolygons } from '@/lib/floor-plan';

/** Grid resolution in cm. */
const CELL = 4;
/** Empty cells kept around the walls, so the outside is always connected around the plan. */
const MARGIN = 3;

export type Region = {
    /** Outline in world cm, as SVG path data with one closed loop per edge (draw with evenodd). */
    path: string;
    /** Which grid cells the area covers, to tell whether two clicks are in the same room. */
    contains: (p: Point) => boolean;
};

type Grid = {
    x0: number;
    y0: number;
    w: number;
    h: number;
    blocked: Uint8Array;
};

const insideConvex = (p: Point, poly: Point[]) => {
    let sign = 0;
    for (let i = 0; i < poly.length; i++) {
        const a = poly[i];
        const b = poly[(i + 1) % poly.length];
        const c = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
        if (Math.abs(c) < 1e-9) continue;
        const s = Math.sign(c);
        if (sign === 0) sign = s;
        else if (s !== sign) return false;
    }
    return true;
};

const buildGrid = (walls: Wall[]): Grid | null => {
    const polygons = wallPolygons(walls);
    if (polygons.length === 0) return null;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const { points } of polygons)
        for (const p of points) {
            minX = Math.min(minX, p.x);
            minY = Math.min(minY, p.y);
            maxX = Math.max(maxX, p.x);
            maxY = Math.max(maxY, p.y);
        }
    const x0 = Math.floor(minX / CELL) * CELL - MARGIN * CELL;
    const y0 = Math.floor(minY / CELL) * CELL - MARGIN * CELL;
    const w = Math.ceil((maxX - x0) / CELL) + MARGIN;
    const h = Math.ceil((maxY - y0) / CELL) + MARGIN;
    if (w * h > 4_000_000) return null; // absurdly large plan
    const blocked = new Uint8Array(w * h);
    for (const { points } of polygons) {
        const xs = points.map((p) => p.x);
        const ys = points.map((p) => p.y);
        const i0 = Math.max(0, Math.floor((Math.min(...xs) - x0) / CELL));
        const i1 = Math.min(w - 1, Math.ceil((Math.max(...xs) - x0) / CELL));
        const j0 = Math.max(0, Math.floor((Math.min(...ys) - y0) / CELL));
        const j1 = Math.min(h - 1, Math.ceil((Math.max(...ys) - y0) / CELL));
        for (let j = j0; j <= j1; j++)
            for (let i = i0; i <= i1; i++) {
                if (blocked[j * w + i]) continue;
                const c = { x: x0 + (i + 0.5) * CELL, y: y0 + (j + 0.5) * CELL };
                if (insideConvex(c, points)) blocked[j * w + i] = 1;
            }
    }
    return { x0, y0, w, h, blocked };
};

const cellOf = (g: Grid, p: Point) => {
    const i = Math.floor((p.x - g.x0) / CELL);
    const j = Math.floor((p.y - g.y0) / CELL);
    return i < 0 || j < 0 || i >= g.w || j >= g.h ? -1 : j * g.w + i;
};

/** Trace the outline of a set of cells into closed loops (clockwise on screen around the area). */
const traceOutline = (g: Grid, inside: Uint8Array): string => {
    const W = g.w + 1;
    const next = new Map<number, number[]>();
    const addEdge = (ax: number, ay: number, bx: number, by: number) => {
        const from = ay * W + ax;
        const list = next.get(from);
        if (list) list.push(by * W + bx);
        else next.set(from, [by * W + bx]);
    };
    const isIn = (i: number, j: number) => i >= 0 && j >= 0 && i < g.w && j < g.h && inside[j * g.w + i] === 1;
    for (let j = 0; j < g.h; j++)
        for (let i = 0; i < g.w; i++) {
            if (!isIn(i, j)) continue;
            if (!isIn(i, j - 1)) addEdge(i, j, i + 1, j);
            if (!isIn(i + 1, j)) addEdge(i + 1, j, i + 1, j + 1);
            if (!isIn(i, j + 1)) addEdge(i + 1, j + 1, i, j + 1);
            if (!isIn(i - 1, j)) addEdge(i, j + 1, i, j);
        }
    const loops: string[] = [];
    for (const [start] of next) {
        while (next.get(start)?.length) {
            const corners: number[] = [start];
            let at = start;
            for (;;) {
                const outs = next.get(at);
                const to = outs?.pop();
                if (to === undefined) break;
                if (to === start) break;
                corners.push(to);
                at = to;
            }
            // Keep only the corners where the outline turns.
            const pts = corners.map((k) => ({ x: k % W, y: Math.floor(k / W) }));
            const kept = pts.filter((p, idx) => {
                const a = pts[(idx - 1 + pts.length) % pts.length];
                const b = pts[(idx + 1) % pts.length];
                return (p.x - a.x) * (b.y - p.y) - (p.y - a.y) * (b.x - p.x) !== 0;
            });
            if (kept.length < 3) continue;
            const world = (p: { x: number; y: number }) => `${g.x0 + p.x * CELL} ${g.y0 + p.y * CELL}`;
            loops.push(`M ${kept.map(world).join(' L ')} Z`);
        }
    }
    return loops.join(' ');
};

const cache = new WeakMap<Wall[], { grid: Grid | null; regions: Map<string, Region | 'open' | null> }>();

/**
 * The area enclosed by walls around `seed`: null when the seed is on a wall (or there are no
 * walls), 'open' when the area is not closed off (it reaches the outside of the plan).
 * Cached per walls array (unless `remember` is false), so re-rendering an unchanged plan costs nothing.
 */
export const roomAt = (walls: Wall[], seed: Point, remember = true): Region | 'open' | null => {
    let entry = cache.get(walls);
    if (!entry) {
        entry = { grid: buildGrid(walls), regions: new Map() };
        cache.set(walls, entry);
    }
    const key = `${seed.x},${seed.y}`;
    const known = entry.regions.get(key);
    if (known !== undefined) return known;

    const g = entry.grid;
    const result = ((): Region | 'open' | null => {
        if (!g) return null;
        const start = cellOf(g, seed);
        if (start < 0) return 'open';
        if (g.blocked[start]) return null;
        const inside = new Uint8Array(g.w * g.h);
        const stack = [start];
        inside[start] = 1;
        while (stack.length) {
            const c = stack.pop() as number;
            const i = c % g.w;
            const j = (c - i) / g.w;
            if (i === 0 || j === 0 || i === g.w - 1 || j === g.h - 1) return 'open';
            for (const n of [c - 1, c + 1, c - g.w, c + g.w]) {
                if (!inside[n] && !g.blocked[n]) {
                    inside[n] = 1;
                    stack.push(n);
                }
            }
        }
        // Grow one cell into the walls, so the colour runs under their edges instead of stopping short.
        const grown = inside.slice();
        for (let c = 0; c < inside.length; c++) {
            if (!inside[c]) continue;
            for (const n of [c - 1, c + 1, c - g.w, c + g.w]) if (g.blocked[n]) grown[n] = 1;
        }
        return {
            path: traceOutline(g, grown),
            contains: (p: Point) => {
                const c = cellOf(g, p);
                return c >= 0 && inside[c] === 1;
            },
        };
    })();
    // Hover lookups pass `remember = false`: every cursor position is a new seed.
    if (remember) entry.regions.set(key, result);
    return result;
};
