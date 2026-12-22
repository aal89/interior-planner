// Railings (balustrades) and stairwell openings: a railing is a straight run of posts, a handrail and a
// filling; a stairwell is an opening in the floor, square or round, with a railing along the sides that
// have one. Both are placed like furniture, and the plan, the 3D view and the checks all use the
// shapes from here. Pure: no React, no DOM.

import { CANOPY_MATERIALS, type CanopyMaterial } from './canopy';

type Point = { x: number; y: number };

export const RAILING_FILLINGS = ['bars', 'glass', 'cables', 'solid'] as const;
export type RailingFilling = (typeof RAILING_FILLINGS)[number];

export type RailingSpec = {
    /** What is between the posts: upright bars, glass, steel cables or a closed panel. */
    filling: RailingFilling;
    /** Posts, handrail and bars. */
    material: CanopyMaterial;
};
export const DEFAULT_RAILING: RailingSpec = { filling: 'bars', material: 'black' };

/** Sides of a stairwell in its own frame, seen on the plan while it is not turned: front is the lower side. */
export const STAIRWELL_SIDES = ['back', 'right', 'front', 'left'] as const;
export type StairwellSide = (typeof STAIRWELL_SIDES)[number];

export type StairwellSpec = {
    round: boolean;
    /** The sides (of a round one, the quarters) with a railing. Where the stair comes up has none. */
    railed: StairwellSide[];
    railing: RailingSpec;
};
export const DEFAULT_STAIRWELL: StairwellSpec = {
    round: false,
    railed: ['back', 'right', 'left'],
    railing: DEFAULT_RAILING,
};

export const RAILING_HEIGHT = 100;
/** How thick a railing is across, and its posts are square, in cm. */
export const RAILING_THICKNESS = 5;
/** Posts stand at most this far apart. */
const POST_REACH = 130;
/** Upright bars have at most 10 cm between them, as building rules ask. */
const BAR_STEP = 11;
const BAR = 1.6;
const HANDRAIL = 4;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

/** A railing's choices as stored, with anything unknown taken back to the default; undefined when there are none. */
export const parseRailing = (raw: unknown): RailingSpec | undefined => {
    if (!isObject(raw)) return undefined;
    return {
        filling: RAILING_FILLINGS.find((f) => f === raw.filling) ?? DEFAULT_RAILING.filling,
        material: CANOPY_MATERIALS.find((m) => m === raw.material) ?? DEFAULT_RAILING.material,
    };
};

export const parseStairwell = (raw: unknown): StairwellSpec | undefined => {
    if (!isObject(raw)) return undefined;
    const railed = raw.railed;
    return {
        round: raw.round === true,
        railed: Array.isArray(railed) ? STAIRWELL_SIDES.filter((s) => railed.includes(s)) : DEFAULT_STAIRWELL.railed,
        railing: parseRailing(raw.railing) ?? DEFAULT_RAILING,
    };
};

/** Points along one side of a stairwell, clockwise on the plan, `out` cm outside its edge. */
const sidePoints = (spec: StairwellSpec, side: StairwellSide, width: number, depth: number, out: number): Point[] => {
    const [w, d] = [width / 2 + out, depth / 2 + out];
    const k = STAIRWELL_SIDES.indexOf(side);
    if (spec.round)
        // The quarter around the middle of that side.
        return Array.from({ length: 13 }, (_, i) => {
            const a = ((k - 1.5 + i / 12) * Math.PI) / 2;
            return { x: Math.cos(a) * w, y: Math.sin(a) * d };
        });
    const corners: Point[] = [
        { x: -w, y: -d },
        { x: w, y: -d },
        { x: w, y: d },
        { x: -w, y: d },
    ];
    return [corners[k]!, corners[(k + 1) % 4]!];
};

/** The opening itself, in the stairwell's frame (x across, y from its back to its front). */
export const stairwellOutline = (spec: StairwellSpec, width: number, depth: number): Point[] =>
    STAIRWELL_SIDES.flatMap((side) => sidePoints(spec, side, width, depth, 0).slice(0, -1));

/** The railings of a stairwell as lines just outside its edge, in its frame; sides that meet are one line. */
export const stairwellRails = (spec: StairwellSpec, width: number, depth: number): Point[][] => {
    const has = (k: number) => spec.railed.includes(STAIRWELL_SIDES[k % 4]!);
    const line = (from: number, count: number) =>
        Array.from({ length: count }, (_, i) =>
            sidePoints(spec, STAIRWELL_SIDES[(from + i) % 4]!, width, depth, RAILING_THICKNESS / 2),
        ).flatMap((points, i) => (i === 0 ? points : points.slice(1)));
    if (spec.railed.length === 4) return [line(0, 4)];
    const out: Point[][] = [];
    for (let k = 0; k < 4; k++) {
        // Each run starts at a side with none before it.
        if (!has(k) || has(k + 3)) continue;
        let count = 1;
        while (has(k + count)) count++;
        out.push(line(k, count));
    }
    return out;
};

/** The line a loose railing follows, in its own frame. */
export const railingLine = (width: number): Point[] => {
    const half = Math.max(width / 2 - RAILING_THICKNESS / 2, 0.5);
    return [
        { x: -half, y: 0 },
        { x: half, y: 0 },
    ];
};

export type RailingParts = {
    /** Square posts and thin bars, standing on a point. */
    posts: { at: Point; size: number; bottom: number; top: number }[];
    /** Handrails, cables and panels between two points. */
    spans: { kind: 'rail' | 'panel'; a: Point; b: Point; bottom: number; top: number; thick: number }[];
};

/** Everything a railing along `line` is made of, `height` cm high to the top of its handrail. */
export const railingParts = (spec: RailingSpec, line: Point[], height: number): RailingParts => {
    const posts: RailingParts['posts'] = [];
    const spans: RailingParts['spans'] = [];
    const under = Math.max(1, height - HANDRAIL);
    const post = (at: Point) => posts.push({ at, size: RAILING_THICKNESS - 1, bottom: 0, top: under });
    let sincePost = 0;
    line.slice(1).forEach((b, i) => {
        const a = line[i]!;
        const length = Math.hypot(b.x - a.x, b.y - a.y);
        if (length < 0.01) return;
        const along = (t: number): Point => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
        const corner = i === 0 || turns(line[i - 1]!, a, b);
        // Around a bend of short pieces the posts keep their distance too.
        if (corner || sincePost + length / 2 >= POST_REACH) {
            post(a);
            sincePost = 0;
        }
        const bays = Math.max(1, Math.ceil(length / POST_REACH));
        for (let k = 1; k < bays; k++) post(along(k / bays));
        sincePost += length;

        const span = (kind: 'rail' | 'panel', bottom: number, top: number, thick: number) => {
            if (top - bottom > 0.1) spans.push({ kind, a, b, bottom, top, thick });
        };
        span('rail', under, height, RAILING_THICKNESS);
        if (spec.filling === 'glass') span('panel', 6, under - 4, 1.2);
        else if (spec.filling === 'solid') span('panel', 0, under, 3);
        else if (spec.filling === 'cables') {
            const count = Math.max(1, Math.round(under / BAR_STEP) - 1);
            for (let k = 1; k <= count; k++) {
                const z = (under * k) / (count + 1);
                span('rail', z - 0.4, z + 0.4, 0.8);
            }
        } else {
            span('rail', 8, 10.5, 2.5);
            const count = Math.max(1, Math.round(length / BAR_STEP));
            for (let k = 0; k < count; k++)
                posts.push({ at: along((k + 0.5) / count), size: BAR, bottom: 8, top: under });
        }
    });
    const [first, last] = [line[0], line[line.length - 1]];
    if (first && last && Math.hypot(first.x - last.x, first.y - last.y) > 0.01) post(last);
    return { posts, spans };
};

/** Whether a line bends enough at `b` to be a corner rather than part of a curve. */
const turns = (a: Point, b: Point, c: Point) => {
    const [ux, uy, vx, vy] = [b.x - a.x, b.y - a.y, c.x - b.x, c.y - b.y];
    return ux * vx + uy * vy < Math.cos(Math.PI / 6) * Math.hypot(ux, uy) * Math.hypot(vx, vy);
};
