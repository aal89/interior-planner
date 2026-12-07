// Floor plan model and geometry. Everything here is pure: no React, no DOM.
//
// World units are centimetres. +x is right, +y is down (screen orientation), so the plan can be
// drawn in SVG without flipping.

export type Point = { x: number; y: number };

export type Wall = {
    id: string;
    /** Centre-line start. */
    a: Point;
    /** Centre-line end. */
    b: Point;
    /** Total thickness in cm, centred on the a→b line. */
    thickness: number;
};

export type FloorPlan = {
    version: 1;
    walls: Wall[];
};

export type WallEnd = 'a' | 'b';

export const EMPTY_PLAN: FloorPlan = { version: 1, walls: [] };

export const DEFAULT_WALL_THICKNESS = 10;
export const MIN_WALL_THICKNESS = 1;
export const MAX_WALL_THICKNESS = 100;
export const GRID_SNAP = 10;

/** Two endpoints closer than this (cm) are treated as the same joint. */
const JOINT_EPSILON = 0.5;
/** A miter longer than this many half-thicknesses is replaced by a square end (very sharp angles). */
const MITER_LIMIT = 4;

export const newId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

// ---------- vector helpers ----------

export const add = (p: Point, q: Point): Point => ({ x: p.x + q.x, y: p.y + q.y });
export const sub = (p: Point, q: Point): Point => ({ x: p.x - q.x, y: p.y - q.y });
export const scale = (p: Point, s: number): Point => ({ x: p.x * s, y: p.y * s });
export const dist = (p: Point, q: Point) => Math.hypot(p.x - q.x, p.y - q.y);
export const samePoint = (p: Point, q: Point) => dist(p, q) < JOINT_EPSILON;
const cross = (p: Point, q: Point) => p.x * q.y - p.y * q.x;
const normalize = (p: Point): Point => {
    const len = Math.hypot(p.x, p.y);
    return len === 0 ? { x: 0, y: 0 } : { x: p.x / len, y: p.y / len };
};
/** Left-hand normal of a direction (in y-down screen space this points "left" when looking along d). */
const leftNormal = (d: Point): Point => ({ x: -d.y, y: d.x });

export const wallLength = (w: Wall) => dist(w.a, w.b);

/** Closest point on segment ab to p, and the parameter t ∈ [0, 1] along it. */
export const projectOnSegment = (p: Point, a: Point, b: Point): { point: Point; t: number } => {
    const ab = sub(b, a);
    const lenSq = ab.x * ab.x + ab.y * ab.y;
    if (lenSq === 0) return { point: a, t: 0 };
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * ab.x + (p.y - a.y) * ab.y) / lenSq));
    return { point: add(a, scale(ab, t)), t };
};

const lineIntersection = (p: Point, d: Point, q: Point, e: Point): Point | null => {
    const denom = cross(d, e);
    if (Math.abs(denom) < 1e-9) return null;
    const t = cross(sub(q, p), e) / denom;
    return add(p, scale(d, t));
};

// ---------- snapping ----------

export type SnapKind = 'endpoint' | 'wall' | 'grid' | 'none';
export type SnapResult = { point: Point; kind: SnapKind };

export const snapToGrid = (p: Point, step = GRID_SNAP): Point => ({
    x: Math.round(p.x / step) * step,
    y: Math.round(p.y / step) * step,
});

/** Constrain p to the nearest 45° ray from origin, keeping its distance. */
export const constrainAngle = (origin: Point, p: Point): Point => {
    const d = sub(p, origin);
    const len = Math.hypot(d.x, d.y);
    const step = Math.PI / 4;
    const angle = Math.round(Math.atan2(d.y, d.x) / step) * step;
    return { x: origin.x + Math.cos(angle) * len, y: origin.y + Math.sin(angle) * len };
};

/**
 * Snap a raw world point for drawing or dragging. Priority: wall endpoints, then wall centre-lines,
 * then the grid. `tolerance` is in world units (callers convert from screen pixels).
 * `origin` enables the 45° angle lock; `exclude` skips walls being dragged.
 */
export const snapPoint = (
    raw: Point,
    walls: Wall[],
    opts: { tolerance: number; grid: boolean; origin?: Point | null; lockAngle?: boolean; exclude?: Set<string> },
): SnapResult => {
    const candidates = opts.exclude ? walls.filter((w) => !opts.exclude?.has(w.id)) : walls;

    // With the angle lock on, an endpoint only wins if it already lies on the locked ray.
    const target = opts.origin && opts.lockAngle ? constrainAngle(opts.origin, raw) : raw;

    let best: Point | null = null;
    let bestDist = opts.tolerance;
    for (const w of candidates) {
        for (const p of [w.a, w.b]) {
            const d = dist(p, target);
            if (d < bestDist) {
                best = p;
                bestDist = d;
            }
        }
    }
    if (best) return { point: best, kind: 'endpoint' };

    if (!opts.lockAngle) {
        let onWall: Point | null = null;
        bestDist = opts.tolerance;
        for (const w of candidates) {
            const { point } = projectOnSegment(raw, w.a, w.b);
            const d = dist(point, raw);
            if (d < bestDist) {
                onWall = point;
                bestDist = d;
            }
        }
        if (onWall) return { point: onWall, kind: 'wall' };
    }

    if (opts.grid) {
        if (opts.origin && opts.lockAngle) {
            // Round the length along the locked ray rather than x/y, so the point stays on the ray.
            const d = sub(target, opts.origin);
            const len = Math.hypot(d.x, d.y);
            const snapped = Math.round(len / GRID_SNAP) * GRID_SNAP;
            return { point: add(opts.origin, scale(normalize(d), snapped)), kind: 'grid' };
        }
        return { point: snapToGrid(target), kind: 'grid' };
    }
    return { point: target, kind: 'none' };
};

// ---------- hit testing ----------

/** Topmost wall whose body (thickness plus tolerance) contains p. */
export const hitWall = (p: Point, walls: Wall[], tolerance: number): Wall | null => {
    for (let i = walls.length - 1; i >= 0; i--) {
        const w = walls[i];
        const { point } = projectOnSegment(p, w.a, w.b);
        if (dist(point, p) <= w.thickness / 2 + tolerance) return w;
    }
    return null;
};

// ---------- edits ----------

/** Every (wall, end) pair sitting on the given point. */
export const endpointsAt = (walls: Wall[], p: Point): { id: string; end: WallEnd }[] => {
    const out: { id: string; end: WallEnd }[] = [];
    for (const w of walls) {
        if (samePoint(w.a, p)) out.push({ id: w.id, end: 'a' });
        if (samePoint(w.b, p)) out.push({ id: w.id, end: 'b' });
    }
    return out;
};

/** Move a set of endpoints to one target point. */
export const setEndpoints = (walls: Wall[], ends: { id: string; end: WallEnd }[], to: Point): Wall[] => {
    if (ends.length === 0) return walls;
    return walls.map((w) => {
        const hits = ends.filter((e) => e.id === w.id);
        if (hits.length === 0) return w;
        let next = w;
        for (const h of hits) next = { ...next, [h.end]: to };
        return next;
    });
};

/** Translate a set of endpoints by an offset, each from its own original position. */
export const offsetEndpoints = (original: Wall[], ends: { id: string; end: WallEnd }[], delta: Point): Wall[] =>
    original.map((w) => {
        const hits = ends.filter((e) => e.id === w.id);
        if (hits.length === 0) return w;
        let next = w;
        for (const h of hits) next = { ...next, [h.end]: add(w[h.end], delta) };
        return next;
    });

/** Drop walls shorter than a millimetre, which only arise from degenerate drags. */
export const pruneWalls = (walls: Wall[]): Wall[] => walls.filter((w) => wallLength(w) >= 0.1);

// ---------- rendering ----------

/**
 * Outline polygon of every wall, with clean miter joints where exactly two walls meet end to end.
 * Free ends are cut square at the centre-line point; ends at a 3+ way joint are extended by half
 * the thickness so the joint is filled.
 */
export const wallPolygons = (walls: Wall[]): { id: string; points: Point[] }[] => {
    // Group endpoints into joints.
    const joints: { p: Point; members: { wall: Wall; end: WallEnd }[] }[] = [];
    for (const w of walls) {
        for (const end of ['a', 'b'] as const) {
            const p = w[end];
            const joint = joints.find((j) => samePoint(j.p, p));
            if (joint) joint.members.push({ wall: w, end });
            else joints.push({ p, members: [{ wall: w, end }] });
        }
    }
    const jointOf = (w: Wall, end: WallEnd) =>
        joints.find((j) => j.members.some((m) => m.wall.id === w.id && m.end === end));

    return walls.map((w) => {
        const half = w.thickness / 2;
        const corners = (end: WallEnd): [Point, Point] => {
            // Direction pointing away from this end, into the wall.
            const p = w[end];
            const d = normalize(sub(end === 'a' ? w.b : w.a, p));
            const n = leftNormal(d);
            const left = add(p, scale(n, half));
            const right = sub(p, scale(n, half));

            const joint = jointOf(w, end);
            const others = joint?.members.filter((m) => m.wall.id !== w.id) ?? [];
            if (others.length === 1) {
                const o = others[0].wall;
                const op = o[others[0].end];
                const od = normalize(sub(others[0].end === 'a' ? o.b : o.a, op));
                const on = leftNormal(od);
                const oh = o.thickness / 2;
                // This wall's left edge meets the other wall's right edge, and vice versa.
                const l = lineIntersection(left, d, sub(op, scale(on, oh)), od);
                const r = lineIntersection(right, d, add(op, scale(on, oh)), od);
                const limit = MITER_LIMIT * Math.max(half, oh);
                if (l && r && dist(l, p) < limit && dist(r, p) < limit) return [l, r];
                return [left, right];
            }
            if (others.length > 1) {
                const back = scale(d, -half);
                return [add(left, back), add(right, back)];
            }
            return [left, right];
        };

        const [al, ar] = corners('a');
        const [bl, br] = corners('b');
        // a's left is b's right (the normals flip with the direction), so walk a-left → b-right → b-left → a-right.
        return { id: w.id, points: [al, br, bl, ar] };
    });
};

export const planBounds = (walls: Wall[]): { min: Point; max: Point } | null => {
    if (walls.length === 0) return null;
    const min = { x: Infinity, y: Infinity };
    const max = { x: -Infinity, y: -Infinity };
    for (const w of walls) {
        for (const p of [w.a, w.b]) {
            min.x = Math.min(min.x, p.x - w.thickness);
            min.y = Math.min(min.y, p.y - w.thickness);
            max.x = Math.max(max.x, p.x + w.thickness);
            max.y = Math.max(max.y, p.y + w.thickness);
        }
    }
    return { min, max };
};

/** "3.45 m" for lengths of a metre or more, "85 cm" below. */
export const formatLength = (cm: number) => (cm >= 100 ? `${(cm / 100).toFixed(2)} m` : `${Math.round(cm)} cm`);

// ---------- persistence ----------

const isPoint = (v: unknown): v is Point =>
    typeof v === 'object' && v !== null && Number.isFinite((v as Point).x) && Number.isFinite((v as Point).y);

/** Parse a stored plan, discarding anything malformed rather than throwing. */
export const parsePlan = (raw: string | null): FloorPlan => {
    if (!raw) return EMPTY_PLAN;
    try {
        const data = JSON.parse(raw) as { version?: unknown; walls?: unknown };
        if (data.version !== 1 || !Array.isArray(data.walls)) return EMPTY_PLAN;
        const walls = data.walls.filter(
            (w): w is Wall =>
                typeof w === 'object' &&
                w !== null &&
                typeof w.id === 'string' &&
                isPoint(w.a) &&
                isPoint(w.b) &&
                Number.isFinite(w.thickness) &&
                w.thickness > 0,
        );
        return { version: 1, walls };
    } catch {
        return EMPTY_PLAN;
    }
};
