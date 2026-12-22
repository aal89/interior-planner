// Areas enclosed by walls, for colour fills. Pure: no React, no DOM.
//
// The plan is rasterised on a fine grid, walls (including their doors and windows, so a fill stops
// at a doorway) block cells, and a flood fill from the clicked point finds the area. Its outline is
// traced back into a path in world centimetres. Being raster-based it handles any wall layout,
// angled walls included; edges are hidden under the walls they meet. Open edges close areas off too.

import {
    add,
    builtWalls,
    cross,
    type Point,
    projectOnSegment,
    scale,
    sub,
    type Wall,
    type WallSide,
    wallFrame,
    wallPolygons,
} from './floor-plan';

/** Grid resolution in cm. */
const CELL = 4;
/** Empty cells kept around the walls, so the outside is always connected around the plan. */
const MARGIN = 3;

export type Region = {
    /** Outline in world cm, as SVG path data with one closed loop per edge (draw with evenodd). */
    path: string;
    /** Which grid cells the area covers, to tell whether two clicks are in the same room. */
    contains: (p: Point) => boolean;
    /**
     * The area's north-west corner on the wall faces (cm): where floors laid to the room, such as
     * tatami, start from.
     */
    origin: Point;
};

type Grid = {
    x0: number;
    y0: number;
    w: number;
    h: number;
    blocked: Uint8Array;
    /** Per cell, the open edge that blocks it (its index in the walls) plus one; 0 when none does. */
    openAt: Uint16Array;
    /** Every x and every y a wall outline has a corner at, to snap the grid's cell edges onto. */
    cornerXs: number[];
    cornerYs: number[];
};

const insideConvex = (p: Point, poly: Point[]) => {
    let sign = 0;
    for (let i = 0; i < poly.length; i++) {
        const a = poly[i]!;
        const b = poly[(i + 1) % poly.length]!;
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
    const openAt = new Uint16Array(w * h);
    for (const [k, { points }] of polygons.entries()) {
        const open = walls[k]!.open;
        const xs = points.map((p) => p.x);
        const ys = points.map((p) => p.y);
        const i0 = Math.max(0, Math.floor((Math.min(...xs) - x0) / CELL));
        const i1 = Math.min(w - 1, Math.ceil((Math.max(...xs) - x0) / CELL));
        const j0 = Math.max(0, Math.floor((Math.min(...ys) - y0) / CELL));
        const j1 = Math.min(h - 1, Math.ceil((Math.max(...ys) - y0) / CELL));
        for (let j = j0; j <= j1; j++)
            for (let i = i0; i <= i1; i++) {
                const cell = j * w + i;
                if (blocked[cell] && (open || !openAt[cell])) continue;
                const c = { x: x0 + (i + 0.5) * CELL, y: y0 + (j + 0.5) * CELL };
                if (!insideConvex(c, points)) continue;
                blocked[cell] = 1;
                openAt[cell] = open ? k + 1 : 0;
            }
    }
    const cornerXs = polygons.flatMap(({ points }) => points.map((p) => p.x));
    const cornerYs = polygons.flatMap(({ points }) => points.map((p) => p.y));
    return { x0, y0, w, h, blocked, openAt, cornerXs, cornerYs };
};

/** `v` moved onto the nearest of `candidates` within a cell of it, if there is one. */
const snapTo = (v: number, candidates: number[]) => {
    let best = v;
    let bestDist = CELL;
    for (const c of candidates) {
        const dist = Math.abs(c - v);
        if (dist < bestDist) {
            best = c;
            bestDist = dist;
        }
    }
    return best;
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
                const a = pts[(idx - 1 + pts.length) % pts.length]!;
                const b = pts[(idx + 1) % pts.length]!;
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
        // The first cells inside start within half a cell of the wall faces; snap onto the faces.
        let minI = g.w;
        let minJ = g.h;
        for (let c = 0; c < inside.length; c++) {
            if (!inside[c]) continue;
            minI = Math.min(minI, c % g.w);
            minJ = Math.min(minJ, Math.floor(c / g.w));
        }
        return {
            path: traceOutline(g, grown),
            origin: {
                x: snapTo(g.x0 + minI * CELL, g.cornerXs),
                y: snapTo(g.y0 + minJ * CELL, g.cornerYs),
            },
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

/**
 * The floor (cm²) between `cells` and the lines of the open edges around them: an area runs up to the
 * line itself, not to the strip of cells the edge blocks. Taken along x for edges nearer vertical and
 * along y for the others, so an angled edge is not counted twice.
 */
const upToOpenEdges = (g: Grid, walls: Wall[], cells: number[]): number => {
    let extra = 0;
    for (const c of cells) {
        for (const step of [-1, 1, -g.w, g.w]) {
            const k = g.openAt[c + step];
            if (!k) continue;
            const { a, b } = walls[k - 1]!;
            const e = sub(b, a);
            const alongX = Math.abs(step) === 1;
            if (alongX !== Math.abs(e.y) > Math.abs(e.x)) continue;
            const sign = Math.sign(step);
            const i = c % g.w;
            const at = { x: g.x0 + (i + 0.5) * CELL, y: g.y0 + ((c - i) / g.w + 0.5) * CELL };
            // From the cell's middle to the line, less the half of the cell that is counted already.
            const toLine = cross(sub(a, at), e) / (alongX ? e.y : -e.x);
            extra += Math.max(0, toLine * sign - CELL / 2) * CELL;
        }
    }
    return extra;
};

/** How far (cm) from a wall face or open edge the grid is sure to tell which area a point is in. */
export const FLUSH = 3;

/**
 * `p` moved off the walls and open edges it lies close beside, square to them, to where the grid (its
 * cells, and open edges blocked as strips) is sure to tell which area it is in. A point inside a wall
 * stays there, and one past an open edge moves further out, so neither ends up in the room.
 */
export const clearOfWalls = (p: Point, walls: Wall[]): Point => {
    let out = p;
    for (const w of walls) {
        const { point, t } = projectOnSegment(p, w.a, w.b);
        if (t <= 0 || t >= 1) continue;
        const { n, half } = wallFrame(w);
        const off = sub(p, point);
        const signed = off.x * n.x + off.y * n.y;
        const away = Math.abs(signed);
        const clear = half + FLUSH;
        if (away < 0.01 || away >= clear || (!w.open && away < half)) continue;
        out = add(out, scale(n, Math.sign(signed) * (clear - away)));
    }
    return out;
};

/** Whether `p` is out of doors: not closed off by walls that are really there, whatever open edges say. */
export const isOutdoors = (walls: Wall[], p: Point): boolean => {
    const built = builtWalls(walls);
    // Without any walls (a pergola on its own) everywhere is.
    return built.length === 0 || roomAt(built, p) === 'open';
};

/** An enclosed area of a plan, as the MCP tools describe it. */
export type RoomInfo = {
    /** Floor area in m² (what the walls enclose, doorways closed off). */
    area: number;
    /** The area's extent, in cm. */
    min: Point;
    max: Point;
    /** A point inside the area, near its middle: hand it to roomAt to get the area back. */
    inside: Point;
    contains: (p: Point) => boolean;
};

/**
 * Every area closed off by walls (doors and windows count as closed), largest first. Not cached:
 * meant for describing a plan, not for drawing it.
 */
export const allRooms = (walls: Wall[]): RoomInfo[] => {
    const g = buildGrid(walls);
    if (!g) return [];
    const seen = new Uint8Array(g.w * g.h);
    const rooms: RoomInfo[] = [];
    for (let start = 0; start < seen.length; start++) {
        if (seen[start] || g.blocked[start]) continue;
        // Flood one area; it is a room unless it reaches the edge of the grid (the outside).
        const cells: number[] = [];
        let open = false;
        const stack = [start];
        seen[start] = 1;
        while (stack.length) {
            const c = stack.pop() as number;
            cells.push(c);
            const i = c % g.w;
            const j = (c - i) / g.w;
            if (i === 0 || j === 0 || i === g.w - 1 || j === g.h - 1) {
                open = true;
                continue;
            }
            for (const n of [c - 1, c + 1, c - g.w, c + g.w]) {
                if (!seen[n] && !g.blocked[n]) {
                    seen[n] = 1;
                    stack.push(n);
                }
            }
        }
        // Slivers (between doubled walls, say) are not rooms.
        if (open || cells.length * CELL * CELL < 0.5 * 10_000) continue;
        let minI = Infinity;
        let minJ = Infinity;
        let maxI = -Infinity;
        let maxJ = -Infinity;
        let sumI = 0;
        let sumJ = 0;
        for (const c of cells) {
            const i = c % g.w;
            const j = (c - i) / g.w;
            minI = Math.min(minI, i);
            maxI = Math.max(maxI, i);
            minJ = Math.min(minJ, j);
            maxJ = Math.max(maxJ, j);
            sumI += i;
            sumJ += j;
        }
        // The cell nearest the centroid that is in the area (an L-shaped room's centroid may not be).
        const ci = sumI / cells.length;
        const cj = sumJ / cells.length;
        let best = cells[0] as number;
        let bestD = Infinity;
        for (const c of cells) {
            const i = c % g.w;
            const d = (i - ci) ** 2 + ((c - i) / g.w - cj) ** 2;
            if (d < bestD) {
                bestD = d;
                best = c;
            }
        }
        const inArea = new Set(cells);
        const bi = best % g.w;
        const round = (v: number) => Math.round(v);
        rooms.push({
            area: Math.round((cells.length * CELL * CELL + upToOpenEdges(g, walls, cells)) / 1000) / 10,
            min: { x: round(g.x0 + minI * CELL), y: round(g.y0 + minJ * CELL) },
            max: { x: round(g.x0 + (maxI + 1) * CELL), y: round(g.y0 + (maxJ + 1) * CELL) },
            inside: { x: round(g.x0 + (bi + 0.5) * CELL), y: round(g.y0 + ((best - bi) / g.w + 0.5) * CELL) },
            contains: (p: Point) => inArea.has(cellOf(g, p)),
        });
    }
    return rooms.sort((a, b) => b.area - a.area);
};

const round1 = (v: number) => Math.round(v * 10) / 10;

/** Samples along a wall side are this many cm apart; a room met over less than this is ignored. */
const ALONG_STEP = 5;
const ALONG_MIN = 20;

/**
 * The rooms along one side of a wall (numbered as get_plan numbers them, from 1, in `rooms` order),
 * each with the stretch of the wall it lies along, in cm from the wall's first end. A long outside
 * wall can run along several rooms; the stretches meet halfway across the walls between them.
 */
export const roomsAlong = (
    wall: Wall,
    s: WallSide,
    rooms: RoomInfo[],
): { room: number; from: number; to: number }[] => {
    const { len, d, n, half } = wallFrame(wall);
    const out = s === 'left' ? n : scale(n, -1);
    const count = Math.max(1, Math.round(len / ALONG_STEP));
    const runs: { room: number; from: number; to: number }[] = [];
    for (let k = 0; k <= count; k++) {
        const t = (len * k) / count;
        const p = add(add(wall.a, scale(d, t)), scale(out, half + 15));
        const i = rooms.findIndex((room) => room.contains(p));
        if (i < 0) continue;
        const last = runs[runs.length - 1];
        if (last && last.room === i + 1) last.to = t;
        else runs.push({ room: i + 1, from: t, to: t });
    }
    // Drop slivers (a corner of a room around the end of the wall), then join what they split.
    const kept: typeof runs = [];
    for (const run of runs.filter((r) => r.to - r.from >= ALONG_MIN)) {
        const last = kept[kept.length - 1];
        if (last && last.room === run.room) last.to = run.to;
        else kept.push({ ...run });
    }
    return kept.map((run, i) => ({
        room: run.room,
        from: i === 0 ? 0 : round1((kept[i - 1]!.to + run.from) / 2),
        to: i === kept.length - 1 ? round1(len) : round1((run.to + kept[i + 1]!.from) / 2),
    }));
};
