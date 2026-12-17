// Walking through a plan in the 3D view: what stands in the way, and how a walker slides along it.
// All in plan centimetres, seen from above (no three.js here). The walker is a circle on the floor;
// walls, window sills, furniture and stairs are polygons it cannot enter. Doorways and rugs are open.

import {
    type FloorPlan,
    openingCorners,
    openingSpan,
    type Point,
    planBounds,
    stairSteps,
    wallPieces,
    wallPolygons,
} from '@shared/floor-plan';
import { type CatalogItem, catalogItem, hangsOnWall } from '@shared/furniture';
import { allRooms } from '@shared/rooms';

/** Eye height of the walker (cm). */
export const EYE_HEIGHT = 160;
/** How far the walker keeps from anything (cm): about half a person's shoulder width. */
export const WALKER_RADIUS = 22;

/** A polygon the walker cannot enter, with its extent to skip it quickly. */
export type Collider = { points: Point[]; min: Point; max: Point };

const collider = (points: Point[]): Collider => {
    const xs = points.map((p) => p.x);
    const ys = points.map((p) => p.y);
    return {
        points,
        min: { x: Math.min(...xs), y: Math.min(...ys) },
        max: { x: Math.max(...xs), y: Math.max(...ys) },
    };
};

/** The corners of a furniture item's rectangle, turned as on the plan (clockwise on screen). */
const itemCorners = (item: { x: number; y: number; width: number; depth: number; angle: number }): Point[] => {
    const a = (item.angle * Math.PI) / 180;
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    const w = item.width / 2;
    const d = item.depth / 2;
    return [
        { x: -w, y: -d },
        { x: w, y: -d },
        { x: w, y: d },
        { x: -w, y: d },
    ].map((p) => ({ x: item.x + p.x * cos - p.y * sin, y: item.y + p.x * sin + p.y * cos }));
};

/**
 * Everything that blocks the walker: walls (doorways left open), the wall under each window,
 * furniture that stands on the floor (rugs are walked over) and stairs.
 */
export const walkColliders = (plan: FloorPlan, entryOf: (type: string) => CatalogItem = catalogItem): Collider[] => {
    const out: Collider[] = [];
    for (const { id, points } of wallPolygons(plan.walls)) {
        const wall = plan.walls.find((w) => w.id === id);
        if (!wall) continue;
        for (const piece of wallPieces(wall, points, plan.openings)) out.push(collider(piece));
        for (const o of plan.openings) {
            if (o.wallId !== wall.id || o.kind === 'door') continue;
            const span = openingSpan(o, wall);
            if (span) out.push(collider(openingCorners(wall, span)));
        }
    }
    for (const item of plan.furniture) {
        const entry = entryOf(item.type);
        if (entry.flat || hangsOnWall(entry.shape)) continue;
        if (item.width > 0 && item.depth > 0) out.push(collider(itemCorners(item)));
    }
    for (const stair of plan.stairs) for (const step of stairSteps(stair)) out.push(collider(step));
    return out;
};

const closestOnSegment = (p: Point, a: Point, b: Point): Point => {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len2 = dx * dx + dy * dy;
    const t = len2 > 0 ? Math.min(Math.max(((p.x - a.x) * dx + (p.y - a.y) * dy) / len2, 0), 1) : 0;
    return { x: a.x + t * dx, y: a.y + t * dy };
};

const inside = (p: Point, poly: Point[]) => {
    let hit = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const a = poly[i] as Point;
        const b = poly[j] as Point;
        if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) hit = !hit;
    }
    return hit;
};

/** Pushes a circle at `p` out of one polygon; returns where it ends up (p itself when clear). */
const pushOut = (p: Point, c: Collider, radius: number): Point => {
    if (p.x < c.min.x - radius || p.x > c.max.x + radius || p.y < c.min.y - radius || p.y > c.max.y + radius) return p;
    let best: Point | null = null;
    let bestDist = Number.POSITIVE_INFINITY;
    const n = c.points.length;
    for (let i = 0; i < n; i++) {
        const q = closestOnSegment(p, c.points[i] as Point, c.points[(i + 1) % n] as Point);
        const d = Math.hypot(p.x - q.x, p.y - q.y);
        if (d < bestDist) {
            bestDist = d;
            best = q;
        }
    }
    if (!best) return p;
    const isInside = inside(p, c.points);
    if (!isInside && bestDist >= radius) return p;
    if (bestDist < 1e-6) return p;
    // Outside: away from the nearest edge. Inside: through it, then a radius beyond.
    const ux = (p.x - best.x) / bestDist;
    const uy = (p.y - best.y) / bestDist;
    const sign = isInside ? -1 : 1;
    return { x: best.x + sign * ux * radius, y: best.y + sign * uy * radius };
};

/** True when a walker standing at `p` touches nothing. */
export const isFree = (p: Point, colliders: Collider[], radius = WALKER_RADIUS) =>
    colliders.every((c) => pushOut(p, c, radius) === p);

/**
 * Moves the walker from `from` by `delta`, sliding along whatever is in the way. Taken in short
 * steps, so a fast walker cannot pass through a thin wall.
 */
export const moveWalker = (from: Point, delta: Point, colliders: Collider[], radius = WALKER_RADIUS): Point => {
    const length = Math.hypot(delta.x, delta.y);
    if (length === 0) return from;
    const steps = Math.max(1, Math.ceil(length / (radius / 3)));
    let p = from;
    for (let s = 0; s < steps; s++) {
        p = { x: p.x + delta.x / steps, y: p.y + delta.y / steps };
        // A few rounds, for corners where pushing out of one thing pushes into another.
        for (let round = 0; round < 4; round++) {
            let moved = false;
            for (const c of colliders) {
                const q = pushOut(p, c, radius);
                if (q !== p) {
                    p = q;
                    moved = true;
                }
            }
            if (!moved) break;
        }
    }
    return p;
};

/**
 * Where to start walking, and which way to look (a unit direction on the plan): a free spot near
 * the middle of the largest room, facing across it; else near the middle of the plan.
 */
export const walkStart = (
    plan: FloorPlan,
    colliders: Collider[],
    radius = WALKER_RADIUS,
): { position: Point; facing: Point } => {
    const room = allRooms(plan.walls)[0];
    const bounds = planBounds({ ...plan, notes: [] });
    const centre = room
        ? room.inside
        : bounds
          ? { x: (bounds.min.x + bounds.max.x) / 2, y: (bounds.min.y + bounds.max.y) / 2 }
          : { x: 0, y: 0 };
    const ok = (p: Point) => isFree(p, colliders, radius) && (!room || room.contains(p));
    let position = centre;
    if (!ok(centre)) {
        // Rings of candidates around the middle, nearest first.
        search: for (let r = 20; r <= 1500; r += 20) {
            const count = Math.ceil((2 * Math.PI * r) / 20);
            for (let i = 0; i < count; i++) {
                const a = (i / count) * 2 * Math.PI;
                const p = { x: centre.x + r * Math.cos(a), y: centre.y + r * Math.sin(a) };
                if (ok(p)) {
                    position = p;
                    break search;
                }
            }
        }
    }
    // Look along the room's longer side, towards the far end from where we stand.
    const box = room ?? bounds;
    let facing = { x: 0, y: -1 };
    if (box) {
        const mid = { x: (box.min.x + box.max.x) / 2, y: (box.min.y + box.max.y) / 2 };
        facing =
            box.max.x - box.min.x >= box.max.y - box.min.y
                ? { x: position.x <= mid.x ? 1 : -1, y: 0 }
                : { x: 0, y: position.y <= mid.y ? 1 : -1 };
    }
    return { position, facing };
};
