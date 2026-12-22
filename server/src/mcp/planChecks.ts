import {
    add,
    type FloorPlan,
    type FurnitureItem,
    type Opening,
    onFurniture,
    openingHeights,
    openingSpan,
    planHeights,
    type Point,
    scale,
    type Wall,
    wallFrame,
} from '../../../shared/floor-plan';
import {
    canopyPostItems,
    catalogItem,
    furnitureSpan,
    hangsOnWall,
    isCanopy,
    isRailing,
    isStairwell,
    stairwellRailItems,
} from '../../../shared/furniture';
import { furnitureLabel } from './planSummary';

// Things a plan drawn from above hides, worth telling the AI assistant that drew it: a window whose
// sill is below the furniture standing in front of it (a floor-to-ceiling window behind a kitchen
// counter), and a door that cannot swing open because furniture stands in its way.

/** Furniture that stands in the room: not flat (rugs) and not hung on a wall (paintings); of a canopy, its posts, of a stairwell, its railing. */
const standing = (plan: FloorPlan) =>
    plan.furniture.flatMap((f) => {
        const entry = catalogItem(f.type);
        if (isStairwell(f)) return stairwellRailItems(f);
        if (entry.flat || hangsOnWall(entry.shape)) return [];
        return isCanopy(f) ? canopyPostItems(f) : [f];
    });

/** A point `t` cm along a wall from its `a` end, `off` cm out from its centre line (+ to its left). */
const pointOn = (w: Wall, t: number, off: number): Point => {
    const { d, n } = wallFrame(w);
    return add(add(w.a, scale(d, t)), scale(n, off));
};

const name = (f: FurnitureItem) => `${f.id} (${furnitureLabel(f.type)})`;

/** Windows with furniture in front that stands higher than their sill. */
const windowChecks = (plan: FloorPlan, items: FurnitureItem[]): string[] => {
    const heights = planHeights(plan);
    const out: string[] = [];
    for (const o of plan.openings) {
        if (o.kind !== 'window') continue;
        const wall = plan.walls.find((w) => w.id === o.wallId);
        const span = wall && openingSpan(o, wall);
        if (!wall || !span) continue;
        const { bottom, top: head } = openingHeights(o, wall, heights);
        const half = wall.thickness / 2;
        // Just off either face of the wall, along the window.
        const samples: Point[] = [];
        for (let t = span.t0 + 2; t <= span.t1 - 2; t += 5)
            for (const side of [1, -1]) samples.push(pointOn(wall, t, side * (half + 3)));
        const hit = items.filter((f) => {
            const span = furnitureSpan(f);
            return span.top > bottom + 2 && span.bottom < head && samples.some((p) => onFurniture(p, f, 1));
        });
        if (hit.length === 0) continue;
        const top = Math.round(Math.max(...hit.map((f) => furnitureSpan(f).top)));
        const these = hit.length === 1 ? 'it' : 'them';
        out.push(
            `Window ${o.id} in wall ${wall.id} has its sill at ${Math.round(bottom)} cm, but ${hit.map(name).join(', ')} ${hit.length === 1 ? 'stands' : 'stand'} in front of it, up to ${top} cm high. Raise the sill to at least ${top} cm (update_opening with sill), or move the window or ${these}.`,
        );
    }
    return out;
};

/** Swing paths of a door: each leaf's hinge, the direction it opens towards, the way it closes, and its reach. */
const leaves = (o: Opening, w: Wall) => {
    const span = openingSpan(o, w);
    if (!span) return [];
    const { half } = wallFrame(w);
    const side = o.flip ? -1 : 1;
    const { t0, t1 } = span;
    const hingeT = o.hingeEnd ? t1 : t0;
    const closedT = o.hingeEnd ? t0 : t1;
    const leaf = (hT: number, cT: number) => ({ hT, cT, off: side * half, r: Math.abs(cT - hT) });
    switch (o.style ?? 'swing') {
        case 'swing':
            return [leaf(hingeT, closedT)];
        case 'double': {
            const mid = (t0 + t1) / 2;
            return [leaf(t0, mid), leaf(t1, mid)];
        }
        case 'pivot':
            // The long part of the leaf sweeps nearly the whole width; close enough to check.
            return [{ hT: hingeT, cT: closedT, off: 0, r: Math.abs(closedT - hingeT) * 0.82 }];
        default:
            return [];
    }
};

/** Doors whose leaf would hit furniture as it opens. What hangs above the leaf (a canopy's roof) is clear of it. */
const doorChecks = (plan: FloorPlan, items: FurnitureItem[]): string[] => {
    const heights = planHeights(plan);
    const out: string[] = [];
    for (const o of plan.openings) {
        if (o.kind !== 'door') continue;
        const wall = plan.walls.find((w) => w.id === o.wallId);
        if (!wall) continue;
        const { top: head } = openingHeights(o, wall, heights);
        const inReach = items.filter((f) => furnitureSpan(f).bottom < head);
        const side = o.flip ? -1 : 1;
        const hit = new Set<FurnitureItem>();
        for (const { hT, cT, off, r } of leaves(o, wall)) {
            const toward = Math.sign(cT - hT);
            // The quarter circle the leaf sweeps: from straight out of the wall to closed along it.
            for (let a = 0; a <= 90; a += 7.5) {
                const rad = (a * Math.PI) / 180;
                for (const k of [0.35, 0.6, 0.85, 0.98]) {
                    const along = hT + toward * Math.sin(rad) * r * k;
                    const out = off + side * Math.cos(rad) * r * k;
                    const p = pointOn(wall, along, out);
                    for (const f of inReach) if (onFurniture(p, f, -1)) hit.add(f);
                }
            }
        }
        if (hit.size > 0) {
            out.push(
                `Door ${o.id} in wall ${wall.id} cannot open fully: its leaf would hit ${[...hit].map(name).join(', ')}. Move ${hit.size === 1 ? 'it' : 'them'}, or change which way the door opens (update_opening with opens_to or hinge).`,
            );
        }
    }
    return out;
};

/** What looks wrong in a plan beyond what a picture from above shows. */
export const planChecks = (plan: FloorPlan): string[] => {
    const items = standing(plan);
    // A railing in front of a low window is what belongs there.
    const blocking = items.filter((f) => !isRailing(f) && !isStairwell(f));
    return [...windowChecks(plan, blocking), ...doorChecks(plan, items)];
};
