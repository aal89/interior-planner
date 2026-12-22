// Floor plan model and geometry. Everything here is pure: no React, no DOM.
//
// World units are centimetres. +x is right, +y is down (screen orientation), so the plan can be
// drawn in SVG without flipping.

import { type CanopySpec, parseCanopy } from './canopy';
import { parseRailing, parseStairwell, type RailingSpec, type StairwellSpec } from './railing';

export type Point = { x: number; y: number };

export type Wall = {
    id: string;
    /** Centre-line start. */
    a: Point;
    /** Centre-line end. */
    b: Point;
    /** Total thickness in cm, centred on the a→b line. */
    thickness: number;
    /** What its faces are finished with: `left` is the face on the left looking from a to b. */
    finishes?: Partial<Record<WallSide, WallFinish>>;
    /** Finishes on part of a face (tiles in the bathroom part of a long wall), drawn over `finishes`. */
    finishParts?: WallFinishPart[];
    /** Its own height in cm (a half wall, a kitchen bar), instead of the plan's wall height. */
    height?: number;
    /**
     * An open edge: the boundary of an area with nothing built on it (the open side of a canopy or
     * veranda, or between a kitchen and a living room). It closes off areas like a wall does, so they
     * can have a floor and a name, but has no height, doors, windows or finishes, and its thickness is
     * always OPEN_EDGE_THICKNESS.
     */
    open?: true;
};

export type WallSide = 'left' | 'right';
export const WALL_FINISH_KINDS = ['paint', 'wallpaper', 'panelling', 'tiles'] as const;
export type WallFinishKind = (typeof WALL_FINISH_KINDS)[number];
/** A wall face's finish: what it is, and its colour (`#rrggbb`). */
export type WallFinish = { kind: WallFinishKind; color: string };
/** A finish on part of one face: `from` and `to` are cm along the wall from its `a` end. */
export type WallFinishPart = WallFinish & { side: WallSide; from: number; to: number };

/**
 * A side's part finishes with `finish` laid over `from`–`to` (or, for null, that stretch cleared):
 * parts it covers are trimmed or dropped.
 */
export const withFinishPart = (
    parts: WallFinishPart[],
    side: WallSide,
    from: number,
    to: number,
    finish: WallFinish | null,
): WallFinishPart[] => {
    const next = parts.flatMap((p) => {
        if (p.side !== side || p.to <= from || p.from >= to) return [p];
        return [...(from - p.from >= 1 ? [{ ...p, to: from }] : []), ...(p.to - to >= 1 ? [{ ...p, from: to }] : [])];
    });
    return finish ? [...next, { side, from, to, ...finish }] : next;
};

/**
 * The finish along one face, as stretches in cm from the wall's `a` end: the whole face's finish
 * (from −∞ to ∞) with the parts laid over it, later parts over earlier ones. Unfinished stretches
 * are left out.
 */
export const finishRuns = (wall: Wall, side: WallSide): { from: number; to: number; finish: WallFinish }[] => {
    const base = wall.finishes?.[side];
    const parts = (wall.finishParts ?? []).filter((p) => p.side === side && p.to > p.from);
    if (parts.length === 0) return base ? [{ from: -Infinity, to: Infinity, finish: base }] : [];
    const cuts = [...new Set([-Infinity, Infinity, ...parts.flatMap((p) => [p.from, p.to])])].sort((x, y) => x - y);
    const runs: { from: number; to: number; finish: WallFinish }[] = [];
    for (let i = 0; i + 1 < cuts.length; i++) {
        const from = cuts[i]!;
        const to = cuts[i + 1]!;
        const at = Number.isFinite(from) ? (Number.isFinite(to) ? (from + to) / 2 : from + 1) : to - 1;
        const part = parts.findLast((p) => p.from <= at && at <= p.to);
        const finish = part ? { kind: part.kind, color: part.color } : base;
        if (!finish) continue;
        const last = runs[runs.length - 1];
        if (last && last.to === from && last.finish.kind === finish.kind && last.finish.color === finish.color)
            last.to = to;
        else runs.push({ from, to, finish });
    }
    return runs;
};

export type OpeningKind = 'door' | 'window';

/** How a door opens: one hinged leaf, two leaves meeting in the middle, a panel sliding along the wall, or a leaf turning on a pivot. */
export const DOOR_STYLES = ['swing', 'double', 'sliding', 'pivot'] as const;
export type DoorStyle = (typeof DOOR_STYLES)[number];

/**
 * What a door leaf looks like: one smooth slab, raised panels, glass in a timber frame, or a shoji
 * (a light wooden lattice over paper).
 */
export const DOOR_DESIGNS = ['flush', 'panelled', 'glazed', 'shoji'] as const;
export type DoorDesign = (typeof DOOR_DESIGNS)[number];

/** What hangs in front of a window, on its `flip` side: shoji are two sliding lattice-and-paper panels. */
export const WINDOW_COVERINGS = ['none', 'curtain', 'blinds', 'shoji'] as const;
export type WindowCovering = (typeof WINDOW_COVERINGS)[number];

/** A door or window cut into a wall. It lives on the wall, so it moves and is deleted with it. */
export type Opening = {
    id: string;
    kind: OpeningKind;
    wallId: string;
    /** Distance in cm from the wall's `a` end to the opening's centre. */
    offset: number;
    width: number;
    /**
     * Doors: open towards the wall's right-hand side (looking from a to b) instead of its left.
     * Sliding doors hang on that side, and window coverings hang there.
     */
    flip: boolean;
    /** Doors: hinge at the end nearer `b` instead of the end nearer `a`; sliding doors open towards `b`. */
    hingeEnd: boolean;
    /** Doors: how they open. Missing means `swing`, as in plans saved before there was a choice. */
    style?: DoorStyle;
    /** Doors: what the leaf looks like (in 3D). Missing means `flush`. */
    design?: DoorDesign;
    /** Windows: curtain, blinds or shoji panels. Missing means none. */
    covering?: WindowCovering;
    /** Windows: height of the sill above the floor in cm, instead of the plan's. */
    sill?: number;
    /** Height of the top of the opening above the floor in cm, instead of the plan's door or window head. */
    head?: number;
};

/** Which way a stair turns at one of its ends, seen by someone walking up. */
export type StairTurn = 'none' | 'left' | 'right';

/**
 * A flight of stairs in a rectangular footprint, going up in the direction of `angle`. Either end
 * can turn a quarter to the left or right through winders, which occupy a square at that end:
 * a turn at the bottom means you step on from the side, at the top that you step off to the side.
 */
export type Stair = {
    id: string;
    /** Centre. */
    x: number;
    y: number;
    /** Across the flight, in cm. */
    width: number;
    /** Along the flight (its run), in cm. */
    length: number;
    /** Direction of travel going up, in degrees: 0 is +x, 90 is +y (down the screen). */
    angle: number;
    steps: number;
    bottomTurn: StairTurn;
    topTurn: StairTurn;
    /** An open stair: treads only, with nothing between them. Missing means closed (with risers). */
    open?: boolean;
    /**
     * A spiral stair around a pole: `width` and `length` are both its diameter, `angle` is the way you
     * walk stepping onto its first tread, and it has no turns at its ends.
     */
    spiral?: StairSpiral;
};

export type StairSpiral = {
    /** The way it winds, seen by someone walking up. */
    winds: 'left' | 'right';
    /** How far it winds from the first tread to the last, in degrees. */
    sweep: number;
};
export const DEFAULT_SPIRAL: StairSpiral = { winds: 'right', sweep: 360 };
export const DEFAULT_SPIRAL_DIAMETER = 160;
export const MIN_SPIRAL_DIAMETER = 80;
export const MAX_SPIRAL_DIAMETER = 600;
export const MIN_SPIRAL_SWEEP = 90;
export const MAX_SPIRAL_SWEEP = 720;

/**
 * A piece of furniture (or a rug, plant, appliance…) from the catalogue, as a rectangle seen from
 * above. In its own frame `width` runs along x and `depth` along y, with the back at −y and the front
 * at +y; `angle` turns that frame clockwise on screen, so at 0° the item faces down the screen.
 */
export type FurnitureItem = {
    id: string;
    /** Catalogue type, e.g. `sofa3`. Unknown types still load and draw as a plain box. */
    type: string;
    /** Centre. */
    x: number;
    y: number;
    width: number;
    depth: number;
    angle: number;
    /** Paint for its body (CSS colour), or undefined for the plain look. */
    color?: string;
    /** Fitted storage: drawn with a cross per unit instead of its own details. */
    builtIn?: boolean;
    /** What it actually is, for the customer: shown in its callout. */
    spec?: FurnitureSpec;
    /** Its height in cm, instead of the usual height of its kind (see furnitureHeight). */
    height?: number;
    /**
     * How high its bottom is above the floor, in cm: standing on something (a vase on a platform),
     * or for a painting where its lower edge hangs. Undefined: on the floor, a painting at eye level.
     */
    elevation?: number;
    /** A canopy's roof, slope, posts, beams and materials (see canopy.ts); missing: as its type comes. */
    canopy?: CanopySpec;
    /** A railing's filling and material (see railing.ts); missing: as its type comes. */
    railing?: RailingSpec;
    /** A stairwell opening's shape and the sides with a railing; its height is that railing's. */
    stairwell?: StairwellSpec;
};

/** Product details of a piece of furniture. Every field is optional; empty ones are left out. */
export const SPEC_FIELDS = ['name', 'brand', 'model', 'colour', 'notes'] as const;
export type FurnitureSpec = Partial<Record<(typeof SPEC_FIELDS)[number], string>>;

/**
 * What a note's arrow points at, so the tip follows it when it moves. On furniture `u` and `v`
 * are fractions of its width and depth from its centre (so it also follows a resize); on a wall
 * `u` is the fraction of its length from `a` and `v` the distance in cm from its centre line.
 */
export type NoteAnchor = { kind: 'furniture' | 'wall'; id: string; u: number; v: number };

export const NOTE_COLORS = ['pencil', 'teal', 'blue', 'red'] as const;
export type NoteColor = (typeof NOTE_COLORS)[number];

/**
 * A hand-drawn pointer with a remark, for showing a customer what they are looking at. The line
 * starts at the thing pointed at (where the arrowhead goes) and the text sits at its last point.
 * A note with a single point is just text.
 */
export type Note = {
    id: string;
    /** The stroke as drawn, simplified; drawn smoothed. */
    points: Point[];
    text: string;
    color: NoteColor;
    /** Draw the stroke as one clean curve through its general shape instead of as drawn. */
    smooth: boolean;
    /** The arrow's tip is pinned to this; the text stays where it is and the line bends to follow. */
    anchor?: NoteAnchor;
    /** The text is the anchored item's specification, kept up to date, instead of `text`. */
    fromSpec?: boolean;
};

/**
 * A colour filling the area enclosed by walls around `seed`. The area is worked out from the walls
 * each time, so the colour follows when walls move.
 */
export const FLOOR_PATTERNS = [
    'solid',
    'planks',
    'parquet',
    'herringbone',
    'chevron',
    'tiles',
    'smallTiles',
    'checker',
    'terrazzo',
    'tatami',
] as const;
export type FloorPatternKind = (typeof FLOOR_PATTERNS)[number];

export type Fill = {
    id: string;
    seed: Point;
    /** Base colour, `#rrggbb`; patterns are drawn in shades of it. */
    color: string;
    pattern: FloorPatternKind;
    /** Pattern direction: 0, or 90 to turn planks, parquet and tatami a quarter. */
    patternAngle: number;
};

/**
 * A room's name (living room, bedroom 1), written on the plan at `at`. It names the room that point
 * lies in; the room itself is worked out from the walls, like a floor fill's.
 */
export type RoomName = { id: string; at: Point; name: string };
export const MAX_ROOM_NAME = 60;

/**
 * How high things are, in cm above the floor: what the 3D view builds the plan up to. Each one can be
 * overridden per wall, door, window or piece of furniture.
 */
export type PlanHeights = {
    /** Walls, floor to ceiling. */
    wall: number;
    /** The top of doorways. */
    door: number;
    /** The bottom of windows. */
    windowSill: number;
    /** The top of windows. */
    windowHead: number;
};

export const DEFAULT_HEIGHTS: PlanHeights = { wall: 240, door: 210, windowSill: 90, windowHead: 210 };
export const MIN_HEIGHT = 0;
export const MAX_WALL_HEIGHT = 1000;

export type FloorPlan = {
    version: 1;
    /** Heights that differ from DEFAULT_HEIGHTS; missing means all defaults. */
    heights?: Partial<PlanHeights>;
    walls: Wall[];
    openings: Opening[];
    stairs: Stair[];
    furniture: FurnitureItem[];
    notes: Note[];
    fills: Fill[];
    roomNames: RoomName[];
};

export type WallEnd = 'a' | 'b';

export const EMPTY_PLAN: FloorPlan = {
    version: 1,
    walls: [],
    openings: [],
    stairs: [],
    furniture: [],
    notes: [],
    fills: [],
    roomNames: [],
};

export const DEFAULT_WALL_THICKNESS = 10;
export const MIN_WALL_THICKNESS = 1;
export const MAX_WALL_THICKNESS = 100;
/**
 * How wide an open edge counts (cm) where areas are worked out: wide enough to close them off on the
 * grid in rooms.ts, narrow enough for the floors on both sides to meet under it.
 */
export const OPEN_EDGE_THICKNESS = 5;
export const GRID_SNAP = 10;
export const DEFAULT_DOOR_WIDTH = 85;
export const DEFAULT_WINDOW_WIDTH = 120;
export const MIN_OPENING_WIDTH = 20;
export const DEFAULT_STAIR_WIDTH = 90;
export const DEFAULT_STAIR_LENGTH = 300;
/** Typical going (tread depth) used to derive a step count from a stair's length. */
export const STAIR_TREAD = 25;
/** Winder treads in each quarter turn. */
export const WINDERS_PER_TURN = 4;
/** Openings and stairs move in steps of this many cm when snapping is on. */
export const ITEM_SNAP = 5;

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
export const cross = (p: Point, q: Point) => p.x * q.y - p.y * q.x;
const normalize = (p: Point): Point => {
    const len = Math.hypot(p.x, p.y);
    return len === 0 ? { x: 0, y: 0 } : { x: p.x / len, y: p.y / len };
};
/** Left-hand normal of a direction (in y-down screen space this points "left" when looking along d). */
const leftNormal = (d: Point): Point => ({ x: -d.y, y: d.x });

export const wallLength = (w: Wall) => dist(w.a, w.b);

/** `wall` as an open edge: without the height and finishes only something built can have. */
export const asOpenEdge = ({ id, a, b }: Wall): Wall => ({ id, a, b, thickness: OPEN_EDGE_THICKNESS, open: true });

/** `wall` built, `thickness` cm thick, if it was an open edge. */
export const asBuiltWall = (wall: Wall, thickness: number): Wall =>
    wall.open ? { id: wall.id, a: wall.a, b: wall.b, thickness } : wall;

const builtCache = new WeakMap<Wall[], Wall[]>();

/**
 * The walls that are really there, without the open edges. The same array for the same plan, so what
 * is cached per walls array (rooms.ts) stays cached.
 */
export const builtWalls = (walls: Wall[]): Wall[] => {
    let built = builtCache.get(walls);
    if (!built) {
        built = walls.some((w) => w.open) ? walls.filter((w) => !w.open) : walls;
        builtCache.set(walls, built);
    }
    return built;
};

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

// ---------- measuring ----------

/** Below this many cm a gap is too narrow to walk through. */
export const PASSAGE_MIN = 60;
/** From this many cm a gap is a comfortable walkway. */
export const PASSAGE_COMFORT = 90;

/** Whether a gap of `cm` is too narrow, tight or comfortable to walk through. */
export const passageFit = (cm: number): 'narrow' | 'tight' | 'comfortable' =>
    cm < PASSAGE_MIN ? 'narrow' : cm < PASSAGE_COMFORT ? 'tight' : 'comfortable';

/** What an end of a measurement snapped to: a corner, an edge, square onto an edge, the grid, or nothing. */
export type MeasureSnapKind = 'corner' | 'edge' | 'square' | 'grid' | 'none';

/**
 * Snap an end of a measurement to the outlines in the plan (closed polygons: wall faces, furniture,
 * stairs, door and window jambs). Corners win, then edges. With `from` set, a point near an edge goes
 * to the foot of the perpendicular from `from` when that lies close by, so the line measures the
 * shortest gap to that face. `lockAngle` keeps the line on a 45° ray from `from` and snaps to where
 * that ray crosses an outline. `tolerance` is in world units.
 */
export const snapMeasurePoint = (
    raw: Point,
    outlines: Point[][],
    opts: { tolerance: number; grid: boolean; from?: Point | null; lockAngle?: boolean },
): { point: Point; kind: MeasureSnapKind } => {
    const from = opts.from ?? null;
    const edges = outlines.flatMap((poly) => poly.map((p, i) => [p, poly[(i + 1) % poly.length] ?? p] as const));

    if (from && opts.lockAngle) {
        const target = constrainAngle(from, raw);
        const d = sub(target, from);
        let best: Point | null = null;
        let bestDist = opts.tolerance;
        for (const [a, b] of edges) {
            const hit = lineIntersection(from, d, a, sub(b, a));
            // Only where the ray, going forward, actually crosses the edge.
            if (!hit || dist(projectOnSegment(hit, a, b).point, hit) > 1e-6) continue;
            if ((hit.x - from.x) * d.x + (hit.y - from.y) * d.y <= 0) continue;
            const dd = dist(hit, target);
            if (dd < bestDist) {
                best = hit;
                bestDist = dd;
            }
        }
        if (best) return { point: best, kind: 'edge' };
        if (opts.grid) {
            const len = Math.round(Math.hypot(d.x, d.y) / GRID_SNAP) * GRID_SNAP;
            return { point: add(from, scale(normalize(d), len)), kind: 'grid' };
        }
        return { point: target, kind: 'none' };
    }

    let corner: Point | null = null;
    let bestDist = opts.tolerance;
    for (const poly of outlines)
        for (const p of poly) {
            const d = dist(p, raw);
            if (d < bestDist) {
                corner = p;
                bestDist = d;
            }
        }
    if (corner) return { point: corner, kind: 'corner' };

    let edge: { point: Point; kind: MeasureSnapKind } | null = null;
    bestDist = opts.tolerance;
    for (const [a, b] of edges) {
        const { point } = projectOnSegment(raw, a, b);
        const d = dist(point, raw);
        if (d >= bestDist) continue;
        bestDist = d;
        edge = { point, kind: 'edge' };
        if (from) {
            const foot = projectOnSegment(from, a, b);
            if (foot.t > 0 && foot.t < 1 && dist(foot.point, raw) < opts.tolerance * 3 && !samePoint(foot.point, from))
                edge = { point: foot.point, kind: 'square' };
        }
    }
    if (edge) return edge;

    if (opts.grid) return { point: snapToGrid(raw), kind: 'grid' };
    return { point: raw, kind: 'none' };
};

// ---------- scale ----------

/** The scale plans are printed at (1:50), and the coarser ones a sheet falls back to when a plan is too big. */
export const PAPER_SCALES = [50, 100, 200] as const;
/** CSS pixels per centimetre of the plan at paper scale 1:`denominator` (96 CSS px to the inch). */
export const pxPerCmAt = (denominator: number) => 960 / 25.4 / denominator;

/**
 * The plan made `factor` times as big around `origin`, for a plan drawn or imported at the wrong
 * scale: walls, doors, windows, stairs, notes and floor fills follow, while furniture keeps its real
 * size and only moves. Wall thickness scales too unless `thickness` is false. A stair keeps its
 * step count unless that was the one worked out from its length.
 */
export const rescalePlan = (
    plan: FloorPlan,
    factor: number,
    origin: Point,
    opts: { thickness: boolean } = { thickness: true },
): FloorPlan => {
    const at = (p: Point): Point => add(origin, scale(sub(p, origin), factor));
    return {
        ...plan,
        walls: plan.walls.map((w) => ({
            ...w,
            a: at(w.a),
            b: at(w.b),
            ...(w.finishParts && {
                finishParts: w.finishParts.map((p) => ({ ...p, from: p.from * factor, to: p.to * factor })),
            }),
            thickness:
                opts.thickness && !w.open
                    ? Math.min(MAX_WALL_THICKNESS, Math.max(MIN_WALL_THICKNESS, Math.round(w.thickness * factor)))
                    : w.thickness,
        })),
        openings: plan.openings.map((o) => ({
            ...o,
            offset: o.offset * factor,
            width: Math.max(MIN_OPENING_WIDTH, Math.round(o.width * factor)),
        })),
        stairs: plan.stairs.map((s) => {
            const next = { ...s, ...at(s), width: Math.round(s.width * factor), length: Math.round(s.length * factor) };
            return s.steps === stepsFor(s) ? { ...next, steps: stepsFor(next) } : next;
        }),
        furniture: plan.furniture.map((f) => ({ ...f, ...at(f) })),
        notes: plan.notes.map((n) => ({
            ...n,
            points: n.points.map(at),
            ...(n.anchor?.kind === 'wall' && { anchor: { ...n.anchor, v: n.anchor.v * factor } }),
        })),
        fills: plan.fills.map((f) => ({ ...f, seed: at(f.seed) })),
        roomNames: plan.roomNames.map((r) => ({ ...r, at: at(r.at) })),
    };
};

// ---------- notes ----------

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
    const delta = sub(tip, pts[0]!);
    if (Math.abs(delta.x) < 1e-6 && Math.abs(delta.y) < 1e-6) return pts;
    const along = [0];
    for (let i = 1; i < pts.length; i++) along.push(along[i - 1]! + dist(pts[i - 1]!, pts[i]!));
    const total = along[along.length - 1]! || 1;
    return pts.map((p, i) => add(p, scale(delta, 1 - along[i]! / total)));
};

// ---------- hit testing ----------

/** Topmost wall whose body (thickness plus tolerance) contains p. */
export const hitWall = (p: Point, walls: Wall[], tolerance: number): Wall | null => {
    for (let i = walls.length - 1; i >= 0; i--) {
        const w = walls[i]!;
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
 * the thickness so the joint is filled. Open edges leave the walls they meet as they are, and run a
 * little into them.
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
            const others = joint?.members.filter((m) => m.wall.id !== w.id && (w.open || !m.wall.open)) ?? [];
            if (others.length === 1 && !(w.open && !others[0]!.wall.open)) {
                const other = others[0]!;
                const o = other.wall;
                const op = o[other.end];
                const od = normalize(sub(other.end === 'a' ? o.b : o.a, op));
                const on = leftNormal(od);
                const oh = o.thickness / 2;
                // This wall's left edge meets the other wall's right edge, and vice versa.
                const l = lineIntersection(left, d, sub(op, scale(on, oh)), od);
                const r = lineIntersection(right, d, add(op, scale(on, oh)), od);
                const limit = MITER_LIMIT * Math.max(half, oh);
                if (l && r && dist(l, p) < limit && dist(r, p) < limit) return [l, r];
                return [left, right];
            }
            if (others.length > 0) {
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

export const planBounds = (plan: FloorPlan): { min: Point; max: Point } | null => {
    const points: { p: Point; pad: number }[] = [];
    for (const w of plan.walls) points.push({ p: w.a, pad: w.thickness }, { p: w.b, pad: w.thickness });
    for (const st of plan.stairs) for (const p of stairCorners(st)) points.push({ p, pad: 0 });
    for (const f of plan.furniture) for (const p of furnitureCorners(f)) points.push({ p, pad: 0 });
    for (const n of plan.notes) for (const p of n.points) points.push({ p, pad: 0 });
    if (points.length === 0) return null;
    const min = { x: Infinity, y: Infinity };
    const max = { x: -Infinity, y: -Infinity };
    for (const { p, pad } of points) {
        min.x = Math.min(min.x, p.x - pad);
        min.y = Math.min(min.y, p.y - pad);
        max.x = Math.max(max.x, p.x + pad);
        max.y = Math.max(max.y, p.y + pad);
    }
    return { min, max };
};

/** "3.45 m" for lengths of a metre or more, "85 cm" below. */
export const formatLength = (cm: number) => (cm >= 100 ? `${(cm / 100).toFixed(2)} m` : `${Math.round(cm)} cm`);

// ---------- measurements ----------

/**
 * The part of segment p→q inside a convex polygon, as parameters [t0, t1] ⊂ [0, 1], or null.
 * Points on the polygon's boundary count as outside, so faces that merely touch are not trimmed.
 */
const clipToConvex = (p: Point, q: Point, poly: Point[]): [number, number] | null => {
    let area = 0;
    for (let i = 0; i < poly.length; i++) area += cross(poly[i]!, poly[(i + 1) % poly.length]!);
    const d = sub(q, p);
    let t0 = 0;
    let t1 = 1;
    for (let i = 0; i < poly.length; i++) {
        const a = poly[i]!;
        const e = sub(poly[(i + 1) % poly.length]!, a);
        const inward = area > 0 ? { x: -e.y, y: e.x } : { x: e.y, y: -e.x };
        const num = inward.x * (p.x - a.x) + inward.y * (p.y - a.y);
        const den = inward.x * d.x + inward.y * d.y;
        if (Math.abs(den) < 1e-9) {
            if (num <= 1e-6) return null;
            continue;
        }
        const t = -num / den;
        if (den > 0) t0 = Math.max(t0, t);
        else t1 = Math.min(t1, t);
        if (t1 - t0 <= 1e-6) return null;
    }
    return [t0, t1];
};

/** One measurable stretch of a wall face: what you would put a tape measure against. */
export type FaceRun = {
    wallId: string;
    /** +1: the face on the wall's left-normal side; −1: the other face. */
    side: 1 | -1;
    a: Point;
    b: Point;
    length: number;
    /** Unit normal pointing away from the wall, into the room (or outside). */
    outward: Point;
    /** Nothing lies beyond this face: it is the outside of the building. */
    exterior: boolean;
    /** Another wall is right in front of this face: a cavity or duct, not a room. */
    cavity: boolean;
};

/** How far (cm) to look past a face for another wall before calling it the outside. */
const EXTERIOR_REACH = 100_000;
/** A face closer than this (cm) to the next wall looks at a cavity, not into a room. */
const CAVITY_DEPTH = 25;

/**
 * Inner lengths: each wall face, trimmed where other walls cover it and split where a wall joins
 * it, so a long wall shared by two rooms gives one length per room. `labelled` holds the runs worth
 * showing: the faces with something beyond them, or (for a wall that has none, such as a lone wall
 * or a room still being drawn) its shortest face, which is the inside of its corners. An open edge is
 * measured as a line, and labelled on one side; `runs` leaves it out, as nothing stands against it.
 */
export const wallMeasurements = (walls: Wall[]): { runs: FaceRun[]; labelled: FaceRun[] } => {
    const solid = wallPolygons(walls);
    // Lengths are taken up to an open edge's line, not to the strip it takes up in working out areas.
    const polygons = walls.some((w) => w.open)
        ? wallPolygons(walls.map((w) => (w.open ? { ...w, thickness: 0.02 } : w)))
        : solid;
    const runs: FaceRun[] = [];
    for (const { id, points } of polygons) {
        const wall = walls.find((w) => w.id === id);
        if (!wall || wallLength(wall) === 0) continue;
        const n = leftNormal(normalize(sub(wall.b, wall.a)));
        const others = polygons.filter((p) => p.id !== id);
        const beyond = solid.filter((p) => p.id !== id);
        // Polygon order is [a-left, b-left, b-right, a-right]; both faces run from a to b.
        for (const [side, p, q] of [
            [1, points[0]!, points[1]!],
            [-1, points[3]!, points[2]!],
        ] as const) {
            const covered = others
                .map((o) => clipToConvex(p, q, o.points))
                .filter((x): x is [number, number] => x !== null)
                .sort((x, y) => x[0] - y[0]);
            const outward = scale(n, side);
            let t = 0;
            const free: [number, number][] = [];
            for (const [c0, c1] of covered) {
                if (c0 > t) free.push([t, c0]);
                t = Math.max(t, c1);
            }
            if (t < 1) free.push([t, 1]);
            for (const [f0, f1] of free) {
                const a = add(p, scale(sub(q, p), f0));
                const b = add(p, scale(sub(q, p), f1));
                const length = dist(a, b);
                if (length < 1) continue;
                const mid = scale(add(a, b), 0.5);
                const probe = add(mid, scale(outward, 0.5));
                const far = add(mid, scale(outward, EXTERIOR_REACH));
                const hits = beyond
                    .map((o) => clipToConvex(probe, far, o.points))
                    .filter((x): x is [number, number] => x !== null);
                const nearest = Math.min(...hits.map(([t0]) => t0 * EXTERIOR_REACH));
                runs.push({
                    wallId: id,
                    side,
                    a,
                    b,
                    length,
                    outward,
                    exterior: hits.length === 0,
                    cavity: nearest < CAVITY_DEPTH,
                });
            }
        }
    }
    const labelled: FaceRun[] = [];
    for (const wall of walls) {
        const own = runs.filter((r) => r.wallId === wall.id && !r.cavity);
        let inner = own.filter((r) => !r.exterior);
        if (wall.open) inner = inner.filter((r) => r.side === inner[0]!.side);
        if (inner.length > 0) labelled.push(...inner);
        else if (own.length > 0) labelled.push(own.reduce((m, r) => (r.length < m.length ? r : m)));
    }
    const open = new Set(walls.filter((w) => w.open).map((w) => w.id));
    return { runs: open.size > 0 ? runs.filter((r) => !open.has(r.wallId)) : runs, labelled };
};

/** A wall's inner length: its longest labelled face run, or the centre-line if it has none. */
export const innerLength = (wall: Wall, labelled: FaceRun[]) =>
    labelled.filter((r) => r.wallId === wall.id).reduce((m, r) => Math.max(m, r.length), 0) || wallLength(wall);

// ---------- openings ----------

/** A wall's length, direction, left normal and half thickness. */
export const wallFrame = (w: Wall) => {
    const len = wallLength(w);
    const d = normalize(sub(w.b, w.a));
    return { len, d, n: leftNormal(d), half: w.thickness / 2 };
};

/** The plan's heights, defaults filled in. */
export const planHeights = (plan: Pick<FloorPlan, 'heights'>): PlanHeights => ({ ...DEFAULT_HEIGHTS, ...plan.heights });

/** How tall a wall stands, in cm. */
export const wallHeight = (w: Wall, heights: PlanHeights) => w.height ?? heights.wall;

/**
 * The bottom and top of the hole an opening cuts, in cm above the floor: a door from the floor, a
 * window from its sill. Kept inside the wall, and at least a centimetre tall.
 */
export const openingHeights = (o: Opening, w: Wall, heights: PlanHeights): { bottom: number; top: number } => {
    const wallTop = wallHeight(w, heights);
    const door = o.kind === 'door';
    const bottom = door ? 0 : Math.min(Math.max(o.sill ?? heights.windowSill, 0), Math.max(wallTop - 1, 0));
    const top = Math.min(Math.max(o.head ?? (door ? heights.door : heights.windowHead), bottom + 1), wallTop);
    return { bottom, top };
};

/** Where an opening actually sits on its wall: clamped inside it, or null when it no longer fits. */
export const openingSpan = (o: Opening, w: Wall): { t0: number; t1: number } | null => {
    const len = wallLength(w);
    if (o.width > len) return null;
    const c = Math.min(Math.max(o.offset, o.width / 2), len - o.width / 2);
    return { t0: c - o.width / 2, t1: c + o.width / 2 };
};

/** The four corners of the hole an opening cuts: left face t0, left face t1, right face t1, right face t0. */
export const openingCorners = (w: Wall, span: { t0: number; t1: number }): [Point, Point, Point, Point] => {
    const { d, n, half } = wallFrame(w);
    const at = (t: number, side: number) => add(add(w.a, scale(d, t)), scale(n, side * half));
    return [at(span.t0, 1), at(span.t1, 1), at(span.t1, -1), at(span.t0, -1)];
};

/** Split a wall's outline polygon ([a-left, b-left, b-right, a-right]) into the pieces between its openings. */
export const wallPieces = (w: Wall, polygon: Point[], openings: Opening[]): Point[][] => {
    const spans = openings
        .filter((o) => o.wallId === w.id)
        .map((o) => openingSpan(o, w))
        .filter((sp): sp is { t0: number; t1: number } => sp !== null)
        .sort((p, q) => p.t0 - q.t0);
    if (spans.length === 0) return [polygon];
    const [al, bl, br, ar] = polygon as [Point, Point, Point, Point];
    const pieces: Point[][] = [];
    let left = al;
    let right = ar;
    for (const sp of spans) {
        const [l0, l1, r1, r0] = openingCorners(w, sp);
        pieces.push([left, l0, r0, right]);
        left = l1;
        right = r1;
    }
    pieces.push([left, bl, br, right]);
    return pieces;
};

/** True if an opening would overlap another one on the same wall. */
export const openingOverlaps = (candidate: Opening, openings: Opening[], w: Wall): boolean => {
    const span = openingSpan(candidate, w);
    if (!span) return true;
    return openings.some((o) => {
        if (o.id === candidate.id || o.wallId !== candidate.wallId) return false;
        const other = openingSpan(o, w);
        return other !== null && span.t0 < other.t1 && other.t0 < span.t1;
    });
};

/**
 * Where an opening would go for a cursor at `p`: on the nearest wall (not an open edge) within reach, centred on the
 * cursor's projection, and for doors opening towards the side the cursor is on.
 */
export const placeOpening = (
    p: Point,
    walls: Wall[],
    tolerance: number,
    base: Pick<Opening, 'id' | 'kind' | 'width'> & Partial<Pick<Opening, 'hingeEnd'>>,
    snapStep: number | null,
): Opening | null => {
    const wall = hitWall(p, builtWalls(walls), tolerance);
    if (!wall) return null;
    const { len, d, n } = wallFrame(wall);
    if (base.width > len) return null;
    const rel = sub(p, wall.a);
    let t = rel.x * d.x + rel.y * d.y;
    if (snapStep) t = Math.round(t / snapStep) * snapStep;
    const offset = Math.min(Math.max(t, base.width / 2), len - base.width / 2);
    const side = rel.x * n.x + rel.y * n.y;
    return { hingeEnd: false, ...base, wallId: wall.id, offset, flip: side < 0 };
};

export const hitOpening = (p: Point, plan: FloorPlan, tolerance: number): Opening | null => {
    for (let i = plan.openings.length - 1; i >= 0; i--) {
        const o = plan.openings[i]!;
        const w = plan.walls.find((x) => x.id === o.wallId);
        const span = w ? openingSpan(o, w) : null;
        if (!w || !span) continue;
        const { d, half } = wallFrame(w);
        const rel = sub(p, w.a);
        const t = rel.x * d.x + rel.y * d.y;
        const off = Math.abs(cross(d, rel));
        if (t >= span.t0 - tolerance && t <= span.t1 + tolerance && off <= half + tolerance) return o;
    }
    return null;
};

// ---------- stairs ----------

const stairFrame = (s: Stair) => {
    const rad = (s.angle * Math.PI) / 180;
    const d = { x: Math.cos(rad), y: Math.sin(rad) };
    return { d, n: leftNormal(d), c: { x: s.x, y: s.y } };
};

/** Corners in order: bottom-left, top-left, top-right, bottom-right ("bottom" being where you start climbing). */
export const stairCorners = (s: Stair): Point[] => {
    const { d, n, c } = stairFrame(s);
    const at = (along: number, across: number) => add(add(c, scale(d, along)), scale(n, across));
    const l = s.length / 2;
    const w = s.width / 2;
    return [at(-l, w), at(l, w), at(l, -w), at(-l, -w)];
};

/** The radius (cm) of the pole in the middle of a spiral stair. */
export const spiralPole = (s: Pick<Stair, 'width'>) => Math.min(5, s.width * 0.05);
/** People walk a spiral stair about this far out from its middle, as a part of its radius. */
const SPIRAL_WALK = 2 / 3;
/** The depth of a tread there. */
const SPIRAL_GOING = 22;

/** Points around a spiral stair: `at(t, radius)` with t from 0 at its first tread's front to 1 at its last one's end. */
export const spiralFrame = (s: Stair, spiral: StairSpiral) => {
    // Clockwise on screen is to the walker's right. The first step goes along the circle, towards `angle`.
    const sign = spiral.winds === 'right' ? 1 : -1;
    const start = ((s.angle - sign * 90) * Math.PI) / 180;
    const sweep = (sign * spiral.sweep * Math.PI) / 180;
    return {
        radius: s.width / 2,
        at: (t: number, radius: number): Point => {
            const a = start + sweep * t;
            return { x: s.x + Math.cos(a) * radius, y: s.y + Math.sin(a) * radius };
        },
    };
};

/** A spiral stair's outline from above: a circle, or the part of it that it winds through. */
export const stairOutline = (s: Stair): Point[] => {
    if (!s.spiral) return stairCorners(s);
    const { at, radius } = spiralFrame(s, s.spiral);
    const whole = s.spiral.sweep >= 360;
    const part = whole ? 360 / s.spiral.sweep : 1;
    const count = Math.max(8, Math.ceil((Math.min(360, s.spiral.sweep) / 360) * 48));
    const arc = Array.from({ length: count + (whole ? 0 : 1) }, (_, i) => at((i / count) * part, radius));
    return whole ? arc : [{ x: s.x, y: s.y }, ...arc];
};

const spiralTreads = (s: Stair, spiral: StairSpiral): StairTread[] => {
    const { at, radius } = spiralFrame(s, spiral);
    const pole = spiralPole(s);
    // Fine enough that the outer edge looks round.
    const parts = Math.max(1, Math.ceil(spiral.sweep / s.steps / 6));
    return Array.from({ length: s.steps }, (_, i) => {
        const along = (k: number) => (i + k / parts) / s.steps;
        return {
            outline: [
                at(along(0), pole),
                ...Array.from({ length: parts + 1 }, (_, k) => at(along(k), radius)),
                at(along(parts), pole),
            ],
            nosing: [at(along(0), pole), at(along(0), radius)],
        };
    });
};

const turnCount = (s: Pick<Stair, 'bottomTurn' | 'topTurn'>) =>
    (s.bottomTurn !== 'none' ? 1 : 0) + (s.topTurn !== 'none' ? 1 : 0);

/**
 * Everything needed to draw a stair: tread lines (straight treads and winders), and the walking
 * line from the first step to the last as a polyline, with an arrowhead at the top.
 */
export const stairGeometry = (s: Stair) => {
    if (s.spiral) {
        const { at, radius } = spiralFrame(s, s.spiral);
        const treads = spiralTreads(s, s.spiral).map((t) => t.nosing);
        // Along the middle of the treads, from the first to the last; past a full turn, only the last turn.
        const from = Math.max(0.5 / s.steps, 1 - 340 / s.spiral.sweep);
        const to = 1 - 0.5 / s.steps;
        const walk = Array.from({ length: 41 }, (_, i) => at(from + ((to - from) * i) / 40, radius * SPIRAL_WALK));
        return { treads, walk, arrowHead: arrowAt(walk, radius / 2) };
    }
    const { d, n, c } = stairFrame(s);
    const at = (along: number, across: number) => add(add(c, scale(d, along)), scale(n, across));
    const l = s.length / 2;
    const w = s.width / 2;
    // In screen space (y down) the walker's left is −n.
    const sideOf = (turn: StairTurn) => (turn === 'left' ? -1 : 1);

    // The straight part between the turn squares (collapsed if the turns do not fit).
    let a0 = -l + (s.bottomTurn !== 'none' ? s.width : 0);
    let a1 = l - (s.topTurn !== 'none' ? s.width : 0);
    if (a1 < a0) a0 = a1 = (a0 + a1) / 2;
    const straightSteps = Math.max(1, s.steps - WINDERS_PER_TURN * turnCount(s));
    const going = (a1 - a0) / straightSteps;

    const treads: [Point, Point][] = [];
    const first = s.bottomTurn !== 'none' ? 0 : 1;
    const last = s.topTurn !== 'none' ? straightSteps : straightSteps - 1;
    if (a1 > a0) for (let i = first; i <= last; i++) treads.push([at(a0 + i * going, w), at(a0 + i * going, -w)]);

    /** A quarter turn's square: newel post `newel`, `u` along the side edge, `v` across the flight. */
    const turnSquare = (newel: Point, u: Point, v: Point) => {
        const point = (theta: number, radius: number) =>
            add(newel, scale(add(scale(u, Math.cos(theta)), scale(v, Math.sin(theta))), radius));
        for (let i = 1; i < WINDERS_PER_TURN; i++) {
            const theta = ((i / WINDERS_PER_TURN) * Math.PI) / 2;
            // Rays from the newel to the square's far edges.
            treads.push([newel, point(theta, s.width / Math.max(Math.cos(theta), Math.sin(theta)))]);
        }
        return point;
    };

    const walk: Point[] = [];
    const arcSteps = 10;
    if (s.bottomTurn !== 'none') {
        const side = sideOf(s.bottomTurn);
        const point = turnSquare(at(a0, side * w), scale(d, -1), scale(n, -side));
        for (let i = 0; i <= arcSteps; i++) walk.push(point(((i / arcSteps) * Math.PI) / 2, s.width / 2));
    } else {
        walk.push(at(-l + Math.min(going / 2, 10), 0));
    }
    walk.push(at(a0, 0), at(a1, 0));
    if (s.topTurn !== 'none') {
        const side = sideOf(s.topTurn);
        const point = turnSquare(at(a1, side * w), d, scale(n, -side));
        for (let i = arcSteps; i >= 0; i--) walk.push(point(((i / arcSteps) * Math.PI) / 2, s.width / 2));
    } else {
        walk.push(at(l - Math.min(going / 2, 10), 0));
    }
    const path = walk.filter((p, i) => i === 0 || dist(p, walk[i - 1]!) > 0.01);

    return { treads, walk: path, arrowHead: arrowAt(path, w) };
};

/** An arrowhead at the end of a walking line, to suit a flight `half` cm to either side of it. */
const arrowAt = (path: Point[], half: number): Point[] => {
    const tip = path[path.length - 1]!;
    const dir = normalize(sub(tip, path[path.length - 2]!));
    const side = leftNormal(dir);
    const head = Math.min(half * 0.6, 20);
    return [
        add(add(tip, scale(dir, -head)), scale(side, head * 0.6)),
        tip,
        add(add(tip, scale(dir, -head)), scale(side, -head * 0.6)),
    ];
};

/** One tread of a stair: its outline on the floor, and its front edge (where the riser below it stands). */
export type StairTread = { outline: Point[]; nosing: [Point, Point] };

/**
 * The treads of a stair as floor outlines, from the bottom step to the top one: winders in the turn
 * squares, straight treads between. Each one stands a step higher than the one before.
 */
export const stairSteps = (s: Stair): Point[][] => stairTreads(s).map((t) => t.outline);

/** The treads of a stair (see stairSteps), each with its front edge. */
export const stairTreads = (s: Stair): StairTread[] => {
    if (s.spiral) return spiralTreads(s, s.spiral);
    const { d, n, c } = stairFrame(s);
    const at = (along: number, across: number) => add(add(c, scale(d, along)), scale(n, across));
    const l = s.length / 2;
    const w = s.width / 2;
    let a0 = -l + (s.bottomTurn !== 'none' ? s.width : 0);
    let a1 = l - (s.topTurn !== 'none' ? s.width : 0);
    if (a1 < a0) a0 = a1 = (a0 + a1) / 2;
    const straightSteps = Math.max(1, s.steps - WINDERS_PER_TURN * turnCount(s));
    const going = (a1 - a0) / straightSteps;

    /**
     * The winders of a quarter turn: wedges around the newel, from angle 0 to a quarter turn. Walked
     * from angle 0 up (`reversed`: from the quarter turn down), so each one's front is its lower edge.
     */
    const winders = (newel: Point, u: Point, v: Point, reversed = false): StairTread[] => {
        const edge = (theta: number) =>
            add(
                newel,
                scale(
                    add(scale(u, Math.cos(theta)), scale(v, Math.sin(theta))),
                    s.width / Math.max(Math.cos(theta), Math.sin(theta)),
                ),
            );
        const corner = add(newel, scale(add(u, v), s.width));
        const out: StairTread[] = [];
        for (let i = 0; i < WINDERS_PER_TURN; i++) {
            const from = ((i / WINDERS_PER_TURN) * Math.PI) / 2;
            const to = (((i + 1) / WINDERS_PER_TURN) * Math.PI) / 2;
            const wedge = [newel, edge(from)];
            if (from < Math.PI / 4 - 1e-9 && to > Math.PI / 4 + 1e-9) wedge.push(corner);
            wedge.push(edge(to));
            out.push({ outline: wedge, nosing: [newel, edge(reversed ? to : from)] });
        }
        return reversed ? out.reverse() : out;
    };

    const steps: StairTread[] = [];
    // The walker enters the bottom square from its side and leaves the top one to its side: see stairGeometry.
    if (s.bottomTurn !== 'none') {
        const side = s.bottomTurn === 'left' ? -1 : 1;
        steps.push(...winders(at(a0, side * w), scale(d, -1), scale(n, -side)));
    }
    if (a1 > a0) {
        for (let i = 0; i < straightSteps; i++) {
            const p = a0 + i * going;
            const q = p + going;
            steps.push({ outline: [at(p, w), at(q, w), at(q, -w), at(p, -w)], nosing: [at(p, w), at(p, -w)] });
        }
    }
    if (s.topTurn !== 'none') {
        const side = s.topTurn === 'left' ? -1 : 1;
        steps.push(...winders(at(a1, side * w), d, scale(n, -side), true));
    }
    return steps;
};

export const hitStair = (p: Point, stairs: Stair[], tolerance: number): Stair | null => {
    for (let i = stairs.length - 1; i >= 0; i--) {
        const s = stairs[i]!;
        const { d, n, c } = stairFrame(s);
        const rel = sub(p, c);
        if (s.spiral) {
            if (Math.hypot(rel.x, rel.y) <= s.width / 2 + tolerance) return s;
            continue;
        }
        const along = rel.x * d.x + rel.y * d.y;
        const across = rel.x * n.x + rel.y * n.y;
        if (Math.abs(along) <= s.length / 2 + tolerance && Math.abs(across) <= s.width / 2 + tolerance) return s;
    }
    return null;
};

/** A stair spanning the rectangle between two corners, climbing along its longer side in the drag direction. */
export const stairFromDrag = (from: Point, to: Point, id: string): Stair => {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const alongX = Math.abs(dx) >= Math.abs(dy);
    const length = alongX ? Math.abs(dx) : Math.abs(dy);
    return {
        id,
        x: (from.x + to.x) / 2,
        y: (from.y + to.y) / 2,
        width: alongX ? Math.abs(dy) : Math.abs(dx),
        length,
        angle: alongX ? (dx >= 0 ? 0 : 180) : dy >= 0 ? 90 : 270,
        steps: stepsFor({ length, width: alongX ? Math.abs(dy) : Math.abs(dx), bottomTurn: 'none', topTurn: 'none' }),
        bottomTurn: 'none',
        topTurn: 'none',
    };
};

/** A stair made a spiral one, `diameter` cm across, keeping its number of steps. */
export const asSpiral = (s: Stair, spiral: StairSpiral, diameter: number): Stair => ({
    ...s,
    width: diameter,
    length: diameter,
    bottomTurn: 'none',
    topTurn: 'none',
    spiral,
});

/** A sensible step count: winders for each turn, plus the straight part at a typical going. */
export const stepsFor = (s: Pick<Stair, 'length' | 'width' | 'bottomTurn' | 'topTurn' | 'spiral'>) => {
    if (s.spiral) {
        const walked = ((s.spiral.sweep * Math.PI) / 180) * (s.width / 2) * SPIRAL_WALK;
        return Math.min(60, Math.max(3, Math.round(walked / SPIRAL_GOING)));
    }
    const turns = turnCount(s);
    const straight = Math.max(0, s.length - turns * s.width);
    return turns * WINDERS_PER_TURN + Math.max(turns > 0 ? 1 : 2, Math.round(straight / STAIR_TREAD));
};

// ---------- furniture ----------

/** The item's own axes in world space: `d` along its width, `f` towards its front. */
export const furnitureFrame = (item: Pick<FurnitureItem, 'angle'>) => {
    const rad = (item.angle * Math.PI) / 180;
    const d = { x: Math.cos(rad), y: Math.sin(rad) };
    return { d, f: leftNormal(d) };
};

/** Corners in order: back-left, back-right, front-right, front-left (left and right as seen from the front). */
export const furnitureCorners = (item: FurnitureItem): Point[] => {
    const { d, f } = furnitureFrame(item);
    const c = { x: item.x, y: item.y };
    const at = (along: number, front: number) => add(add(c, scale(d, along)), scale(f, front));
    const w = item.width / 2;
    const h = item.depth / 2;
    return [at(-w, -h), at(w, -h), at(w, h), at(-w, h)];
};

/** Whether p lies on the item, within `tolerance` cm. */
export const onFurniture = (p: Point, item: FurnitureItem, tolerance: number) => {
    const { d, f } = furnitureFrame(item);
    const rel = sub(p, { x: item.x, y: item.y });
    const along = rel.x * d.x + rel.y * d.y;
    const front = rel.x * f.x + rel.y * f.y;
    return Math.abs(along) <= item.width / 2 + tolerance && Math.abs(front) <= item.depth / 2 + tolerance;
};

/** Angle (degrees, 0–360) that makes an item face `front`. */
export const angleFacing = (front: Point) => {
    // f = (−sin θ, cos θ)
    const deg = (Math.atan2(-front.x, front.y) * 180) / Math.PI;
    return Math.round((((deg % 360) + 360) % 360) * 1000) / 1000;
};

// ---------- plan integrity ----------

/**
 * Drop openings whose wall is gone (or became an open edge), and callouts whose item is gone; other notes pointing at
 * something deleted keep their line where it was. Run on every commit so deleting a wall takes
 * its doors with it.
 */
export const withoutOrphans = (plan: FloorPlan): FloorPlan => {
    const ids = new Set(plan.walls.map((w) => w.id));
    const built = new Set(builtWalls(plan.walls).map((w) => w.id));
    const openings = plan.openings.filter((o) => built.has(o.wallId));
    const itemIds = new Set(plan.furniture.map((f) => f.id));
    const exists = (a: NoteAnchor) => (a.kind === 'wall' ? ids.has(a.id) : itemIds.has(a.id));
    let notesChanged = false;
    const notes: Note[] = [];
    for (const n of plan.notes) {
        if (!n.anchor || exists(n.anchor)) {
            notes.push(n);
            continue;
        }
        notesChanged = true;
        if (n.fromSpec) continue;
        const { anchor: _gone, ...rest } = n;
        notes.push(rest);
    }
    if (openings.length === plan.openings.length && !notesChanged) return plan;
    return { ...plan, openings, notes };
};

// ---------- persistence ----------

const isPoint = (v: unknown): v is Point =>
    typeof v === 'object' && v !== null && Number.isFinite((v as Point).x) && Number.isFinite((v as Point).y);

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isHeight = (v: unknown): v is number => isNum(v) && v >= MIN_HEIGHT && v <= MAX_WALL_HEIGHT;

/** Parse a stored plan, discarding anything malformed rather than throwing. */
export const parsePlan = (raw: string | null): FloorPlan => {
    if (!raw) return EMPTY_PLAN;
    try {
        const data = JSON.parse(raw) as {
            version?: unknown;
            walls?: unknown;
            openings?: unknown;
            stairs?: unknown;
            furniture?: unknown;
            notes?: unknown;
            fills?: unknown;
            roomNames?: unknown;
            heights?: unknown;
        };
        if (data.version !== 1 || !Array.isArray(data.walls)) return EMPTY_PLAN;
        const isFinish = (f: unknown): f is WallFinish =>
            isObject(f) &&
            (WALL_FINISH_KINDS as readonly unknown[]).includes(f.kind) &&
            typeof f.color === 'string' &&
            /^#[0-9a-f]{6}$/i.test(f.color);
        const walls = data.walls
            .filter(
                (w): w is Wall =>
                    isObject(w) &&
                    typeof w.id === 'string' &&
                    isPoint(w.a) &&
                    isPoint(w.b) &&
                    isNum(w.thickness) &&
                    w.thickness > 0,
            )
            .map((w) => {
                if (w.open === true) return asOpenEdge(w);
                // Keep only well-formed finishes, and leave the field out when there are none.
                const { finishes, open: _notOpen, ...rest } = w;
                const kept: Partial<Record<WallSide, WallFinish>> = {};
                for (const side of ['left', 'right'] as const) {
                    const f = isObject(finishes) ? finishes[side] : undefined;
                    if (isFinish(f)) kept[side] = { kind: f.kind, color: f.color };
                }
                const { height, finishParts, ...base } = rest;
                const wall: Wall = Object.keys(kept).length > 0 ? { ...base, finishes: kept } : base;
                if (isHeight(height) && height > 0) wall.height = height;
                const parts = (Array.isArray(finishParts) ? (finishParts as unknown[]) : []).flatMap(
                    (p): WallFinishPart[] => {
                        if (!isObject(p) || !isFinish(p)) return [];
                        const { side, from, to } = p as Record<string, unknown>;
                        if ((side !== 'left' && side !== 'right') || !isNum(from) || !isNum(to) || to <= from)
                            return [];
                        return [{ side, from, to, kind: p.kind, color: p.color }];
                    },
                );
                if (parts.length > 0) wall.finishParts = parts;
                return wall;
            });
        // Plans saved before openings and stairs existed simply have none.
        const openings = (Array.isArray(data.openings) ? data.openings : [])
            .filter(
                (o): o is Opening =>
                    isObject(o) &&
                    typeof o.id === 'string' &&
                    (o.kind === 'door' || o.kind === 'window') &&
                    typeof o.wallId === 'string' &&
                    isNum(o.offset) &&
                    isNum(o.width) &&
                    o.width > 0,
            )
            .map((o) => {
                // Keep a door style or window covering only when it is a known one and not the default.
                const { style, design, covering, sill, head, ...rest } = o;
                const opening: Opening = { ...rest, flip: o.flip === true, hingeEnd: o.hingeEnd === true };
                if (o.kind === 'window' && isHeight(sill)) opening.sill = sill;
                if (isHeight(head)) opening.head = head;
                if (o.kind === 'door' && style !== 'swing' && DOOR_STYLES.includes(style as DoorStyle))
                    opening.style = style as DoorStyle;
                if (o.kind === 'door' && design !== 'flush' && DOOR_DESIGNS.includes(design as DoorDesign))
                    opening.design = design as DoorDesign;
                if (o.kind === 'window' && covering !== 'none' && WINDOW_COVERINGS.includes(covering as WindowCovering))
                    opening.covering = covering as WindowCovering;
                return opening;
            });
        const isTurn = (v: unknown): v is StairTurn => v === 'none' || v === 'left' || v === 'right';
        const stairs = (Array.isArray(data.stairs) ? data.stairs : [])
            .filter(
                (st): st is Stair =>
                    isObject(st) &&
                    typeof st.id === 'string' &&
                    [st.x, st.y, st.width, st.length, st.angle, st.steps].every(isNum) &&
                    (st.width as number) > 0 &&
                    (st.length as number) > 0 &&
                    (st.steps as number) >= 1,
            )
            // Stairs saved before turns existed are straight, and those saved before there was a choice closed.
            .map(({ open, spiral, ...st }): Stair => {
                const stair: Stair = {
                    ...st,
                    bottomTurn: isTurn(st.bottomTurn) ? st.bottomTurn : 'none',
                    topTurn: isTurn(st.topTurn) ? st.topTurn : 'none',
                    ...(open === true ? { open: true } : {}),
                };
                if (!isObject(spiral) || !isNum(spiral.sweep)) return stair;
                const sweep = Math.min(MAX_SPIRAL_SWEEP, Math.max(MIN_SPIRAL_SWEEP, spiral.sweep));
                return asSpiral(stair, { winds: spiral.winds === 'left' ? 'left' : 'right', sweep }, stair.width);
            });
        const furniture = (Array.isArray(data.furniture) ? data.furniture : [])
            .filter(
                (f): f is FurnitureItem =>
                    isObject(f) &&
                    typeof f.id === 'string' &&
                    typeof f.type === 'string' &&
                    [f.x, f.y, f.width, f.depth, f.angle].every(isNum) &&
                    (f.width as number) > 0 &&
                    (f.depth as number) > 0,
            )
            .map((f) => {
                // Drop a colour that is not a plain hex colour, and a built-in mark that is not `true`.
                const { color, builtIn, spec, height, elevation, canopy, railing, stairwell, ...rest } = f;
                const item: FurnitureItem = builtIn === true ? { ...rest, builtIn } : rest;
                if (isHeight(height)) item.height = height;
                if (isHeight(elevation)) item.elevation = elevation;
                const parsedCanopy = parseCanopy(canopy);
                if (parsedCanopy) item.canopy = parsedCanopy;
                const parsedRailing = parseRailing(railing);
                if (parsedRailing) item.railing = parsedRailing;
                const parsedStairwell = parseStairwell(stairwell);
                if (parsedStairwell) item.stairwell = parsedStairwell;
                // Keep only the known spec fields that hold text.
                if (isObject(spec)) {
                    const kept: FurnitureSpec = {};
                    for (const key of SPEC_FIELDS) {
                        const value = spec[key];
                        if (typeof value === 'string' && value.trim()) kept[key] = value;
                    }
                    if (Object.keys(kept).length > 0) item.spec = kept;
                }
                return typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color) ? { ...item, color } : item;
            });
        const notes = (Array.isArray(data.notes) ? data.notes : [])
            .filter(
                (n): n is Note =>
                    isObject(n) &&
                    typeof n.id === 'string' &&
                    Array.isArray(n.points) &&
                    n.points.length > 0 &&
                    n.points.every(isPoint) &&
                    typeof n.text === 'string',
            )
            .map((n) => {
                const { anchor, fromSpec, ...rest } = n;
                const note: Note = {
                    ...rest,
                    color: (NOTE_COLORS as readonly unknown[]).includes(n.color) ? n.color : 'pencil',
                    smooth: n.smooth === true,
                };
                const a = anchor as Partial<NoteAnchor> | undefined;
                if (
                    n.points.length > 1 &&
                    isObject(a) &&
                    (a.kind === 'furniture' || a.kind === 'wall') &&
                    typeof a.id === 'string' &&
                    isNum(a.u) &&
                    isNum(a.v)
                ) {
                    note.anchor = { kind: a.kind, id: a.id, u: a.u, v: a.v };
                    if (fromSpec === true && a.kind === 'furniture') note.fromSpec = true;
                }
                return note;
            });
        const isHex = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
        const fills = (Array.isArray(data.fills) ? data.fills : [])
            .filter((f): f is Fill => isObject(f) && typeof f.id === 'string' && isPoint(f.seed) && isHex(f.color))
            // Fills saved before patterns existed are solid.
            .map((f) => ({
                ...f,
                pattern: (FLOOR_PATTERNS as readonly unknown[]).includes(f.pattern) ? f.pattern : 'solid',
                patternAngle: f.patternAngle === 90 ? 90 : 0,
            }));
        // Keep only the plan heights that are set to something sensible.
        const heights: Partial<PlanHeights> = {};
        if (isObject(data.heights)) {
            for (const key of Object.keys(DEFAULT_HEIGHTS) as (keyof PlanHeights)[]) {
                const value = data.heights[key];
                if (isHeight(value) && (key !== 'wall' || value > 0)) heights[key] = value;
            }
        }
        // Plans saved before rooms had names have none.
        const roomNames = (Array.isArray(data.roomNames) ? (data.roomNames as unknown[]) : []).flatMap(
            (r): RoomName[] =>
                isObject(r) && typeof r.id === 'string' && isPoint(r.at) && typeof r.name === 'string' && r.name.trim()
                    ? [{ id: r.id, at: { x: r.at.x, y: r.at.y }, name: r.name.trim().slice(0, MAX_ROOM_NAME) }]
                    : [],
        );
        const plan: FloorPlan = { version: 1, walls, openings, stairs, furniture, notes, fills, roomNames };
        if (Object.keys(heights).length > 0) plan.heights = heights;
        return withoutOrphans(plan);
    } catch {
        return EMPTY_PLAN;
    }
};
