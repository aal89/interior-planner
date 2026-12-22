// Sunlight falling through windows onto the floor. Pure: no React, no DOM.
//
// Each window on an outside wall lets in a band of light: the window's width, thrown into the room
// along the sun's direction as far as the top of the window (see openingHeights) reaches at the sun's height. Furniture
// standing in it throws a sun shadow of its own.

import {
    builtWalls,
    add,
    type FloorPlan,
    furnitureCorners,
    openingHeights,
    openingSpan,
    type Point,
    planHeights,
    scale,
    wallFrame,
} from './floor-plan';
import { catalogItem, furnitureSpan, hangsOnWall, isOverhead, isRailing, isStairwell, railingOf } from './furniture';
import { roomAt } from './rooms';

/** How far past a wall face to look for the room (or the outside) on that side, in cm. */
const PROBE = 12;

export type SunPatch = {
    /** The lit area on the floor, in world cm. */
    polygon: Point[];
    /** Outline of the room it falls in (SVG path, evenodd), to keep the light off the walls; null in an open plan. */
    room: string | null;
    /** Whether a point lies in that room; null in an open plan. */
    inRoom: ((p: Point) => boolean) | null;
};

export type Sunlight = {
    patches: SunPatch[];
    /** Sun shadows of furniture, in world cm: cut out of the light. */
    shadows: Point[][];
};

/** Convex hull (monotone chain), counter-clockwise. */
const hull = (points: Point[]): Point[] => {
    const pts = [...points].sort((p, q) => p.x - q.x || p.y - q.y);
    if (pts.length < 3) return pts;
    const turn = (o: Point, a: Point, b: Point) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
    const lower: Point[] = [];
    for (const p of pts) {
        while (lower.length >= 2 && turn(lower[lower.length - 2]!, lower[lower.length - 1]!, p) <= 0) lower.pop();
        lower.push(p);
    }
    const upper: Point[] = [];
    for (let i = pts.length - 1; i >= 0; i--) {
        const p = pts[i]!;
        while (upper.length >= 2 && turn(upper[upper.length - 2]!, upper[upper.length - 1]!, p) <= 0) upper.pop();
        upper.push(p);
    }
    return [...lower.slice(0, -1), ...upper.slice(0, -1)];
};

/**
 * Where the sun falls, for light travelling along `direction` (a unit vector in world cm, the way
 * shadows fall) with the sun `elevation` degrees above the horizon.
 */
export const sunlight = (plan: FloorPlan, direction: Point, elevation: number): Sunlight => {
    const reach = 1 / Math.tan((Math.max(5, Math.min(85, elevation)) * Math.PI) / 180);
    const throwOf = (height: number) => scale(direction, height * reach);
    const patches: SunPatch[] = [];
    // Light passes over open edges, and the open side of a canopy is still outside.
    const walls = builtWalls(plan.walls);
    const heights = planHeights(plan);

    for (const o of plan.openings) {
        if (o.kind !== 'window') continue;
        const wall = walls.find((w) => w.id === o.wallId);
        const span = wall && openingSpan(o, wall);
        if (!wall || !span) continue;
        const { d, n, half } = wallFrame(wall);
        const across = direction.x * n.x + direction.y * n.y;
        // Sun grazing along the wall lets almost nothing in.
        if (Math.abs(across) < 0.08) continue;
        const side = Math.sign(across);
        const at = (t: number, off: number) => add(add(wall.a, scale(d, t)), scale(n, side * off));
        const mid = (span.t0 + span.t1) / 2;
        // The sun has to come from outside, and fall into a room or open space.
        if (roomAt(walls, at(mid, -(half + PROBE))) !== 'open') continue;
        const room = roomAt(walls, at(mid, half + PROBE));
        if (room === null) continue;
        const a = at(span.t0, half);
        const b = at(span.t1, half);
        const t = throwOf(openingHeights(o, wall, heights).top);
        patches.push({
            polygon: [a, b, add(b, t), add(a, t)],
            room: room === 'open' ? null : room.path,
            inRoom: room === 'open' ? null : room.contains,
        });
    }

    const shadows: Point[][] = [];
    if (patches.length > 0) {
        for (const item of plan.furniture) {
            const { top } = furnitureSpan(item);
            // The light comes in below what hangs overhead.
            if (!top || hangsOnWall(catalogItem(item.type).shape) || isOverhead(item)) continue;
            // It shines through a railing, unless that is closed.
            if (isStairwell(item) || (isRailing(item) && railingOf(item).filling !== 'solid')) continue;
            const foot = furnitureCorners(item);
            const t = throwOf(top);
            shadows.push(hull([...foot, ...foot.map((p) => add(p, t))]));
        }
    }
    return { patches, shadows };
};
