// Callouts: notes whose arrow is pinned to a piece of furniture or a wall, and the specification
// text an item's callout shows. Pure: no React, no DOM.

import {
    add,
    dist,
    type FloorPlan,
    type FurnitureItem,
    furnitureCorners,
    furnitureFrame,
    hitWall,
    newId,
    type Note,
    type NoteAnchor,
    onFurniture,
    type Point,
    scale,
    sub,
    wallFrame,
} from '@shared/floor-plan';
import { catalogItem } from '@shared/furniture';

const dot = (p: Point, q: Point) => p.x * q.x + p.y * q.y;

/** What an arrow tip at `p` points at: standing furniture first, then rugs, then a wall. */
export const anchorAt = (p: Point, plan: FloorPlan, tolerance: number): NoteAnchor | undefined => {
    const items = [...plan.furniture].reverse();
    const item =
        items.find((f) => !catalogItem(f.type).flat && onFurniture(p, f, tolerance)) ??
        items.find((f) => catalogItem(f.type).flat && onFurniture(p, f, tolerance));
    if (item) {
        const { d, f } = furnitureFrame(item);
        const rel = sub(p, item);
        return { kind: 'furniture', id: item.id, u: dot(rel, d) / item.width, v: dot(rel, f) / item.depth };
    }
    const wall = hitWall(p, plan.walls, tolerance);
    if (wall) {
        const { len, d, n } = wallFrame(wall);
        const rel = sub(p, wall.a);
        return { kind: 'wall', id: wall.id, u: len ? dot(rel, d) / len : 0, v: dot(rel, n) };
    }
    return undefined;
};

/** Where an anchor is now, or null when what it points at is gone. */
export const anchorPoint = (anchor: NoteAnchor, plan: FloorPlan): Point | null => {
    if (anchor.kind === 'furniture') {
        const item = plan.furniture.find((f) => f.id === anchor.id);
        if (!item) return null;
        const { d, f } = furnitureFrame(item);
        return add(add(item, scale(d, anchor.u * item.width)), scale(f, anchor.v * item.depth));
    }
    const wall = plan.walls.find((w) => w.id === anchor.id);
    if (!wall) return null;
    const { len, d, n } = wallFrame(wall);
    return add(add(wall.a, scale(d, anchor.u * len)), scale(n, anchor.v));
};

/**
 * A note's line as it should be drawn: with the tip on its anchor. The text end stays put and the
 * points between move less the further along the line they are, so the line bends smoothly.
 */
export const notePoints = (note: Note, plan: FloorPlan): Point[] => {
    const pts = note.points;
    if (!note.anchor || pts.length < 2) return pts;
    const tip = anchorPoint(note.anchor, plan);
    if (!tip) return pts;
    const delta = sub(tip, pts[0]);
    if (Math.abs(delta.x) < 1e-6 && Math.abs(delta.y) < 1e-6) return pts;
    const along = [0];
    for (let i = 1; i < pts.length; i++) along.push(along[i - 1] + dist(pts[i - 1], pts[i]));
    const total = along[along.length - 1] || 1;
    return pts.map((p, i) => add(p, scale(delta, 1 - along[i] / total)));
};

/** The lines of an item's specification: its name, brand and model, colour, size and notes. */
export const specLines = (item: FurnitureItem, typeName: string): string[] => {
    const spec = item.spec ?? {};
    return [
        spec.name?.trim() || typeName,
        [spec.brand, spec.model]
            .map((s) => s?.trim())
            .filter(Boolean)
            .join(' '),
        spec.colour?.trim() ?? '',
        `${Math.round(item.width)} × ${Math.round(item.depth)} cm`,
        ...(spec.notes?.trim().split('\n') ?? []),
    ].filter(Boolean);
};

/** A note's text as shown: a callout's is its item's specification, kept up to date. */
export const noteText = (note: Note, plan: FloorPlan, nameOf: (type: string) => string): string => {
    if (!note.fromSpec || note.anchor?.kind !== 'furniture') return note.text;
    const id = note.anchor.id;
    const item = plan.furniture.find((f) => f.id === id);
    return item ? specLines(item, nameOf(item.type)).join('\n') : note.text;
};

/** How far outside the plan a new callout's text goes, and how far apart two may sit, in cm. */
const CALLOUT_MARGIN = 90;
const CALLOUT_SPACING = 70;

/**
 * A callout for `item`: a line from its centre out to the nearest edge of the plan, where its
 * specification is written. Moved along that edge if another note's text is already there.
 */
export const calloutFor = (item: FurnitureItem, plan: FloorPlan): Note => {
    // The plan's extent without its notes, so callouts do not push each other ever further out.
    const pts = [...plan.walls.flatMap((w) => [w.a, w.b]), ...plan.furniture.flatMap(furnitureCorners)];
    const min = { x: Math.min(...pts.map((p) => p.x)), y: Math.min(...pts.map((p) => p.y)) };
    const max = { x: Math.max(...pts.map((p) => p.x)), y: Math.max(...pts.map((p) => p.y)) };
    const sides = [
        { gap: item.x - min.x, out: { x: -1, y: 0 } },
        { gap: max.x - item.x, out: { x: 1, y: 0 } },
        { gap: item.y - min.y, out: { x: 0, y: -1 } },
        { gap: max.y - item.y, out: { x: 0, y: 1 } },
    ];
    const side = sides.reduce((best, s) => (s.gap < best.gap ? s : best));
    const horizontal = side.out.x !== 0;
    const edge = horizontal
        ? (side.out.x < 0 ? min.x : max.x) + side.out.x * CALLOUT_MARGIN
        : (side.out.y < 0 ? min.y : max.y) + side.out.y * CALLOUT_MARGIN;
    const textEnds = plan.notes.map((n) => n.points[n.points.length - 1]);
    const taken = (p: Point) => textEnds.some((q) => dist(p, q) < CALLOUT_SPACING);
    const at = (shift: number) => (horizontal ? { x: edge, y: item.y + shift } : { x: item.x + shift, y: edge });
    let end = at(0);
    for (let k = 1; taken(end) && k < 40; k++) {
        // Try one step to one side, then the other, then two steps, and so on.
        end = at(Math.ceil(k / 2) * CALLOUT_SPACING * (k % 2 ? 1 : -1));
    }
    return {
        id: newId(),
        points: [{ x: item.x, y: item.y }, end],
        text: '',
        color: 'pencil',
        smooth: false,
        anchor: { kind: 'furniture', id: item.id, u: 0, v: 0 },
        fromSpec: true,
    };
};
