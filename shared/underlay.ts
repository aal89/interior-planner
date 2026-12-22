// The drawing under a plan: an architect's drawing or a photo of one, placed to scale to trace or check
// against. It is stored beside the plan, not in it. Pure: no React, no DOM.

import type { Point } from './floor-plan';

export type Underlay = {
    /** The picture, as a data URL. */
    src: string;
    /** Its top-left corner and size on the plan before it is turned, in cm. */
    x: number;
    y: number;
    width: number;
    height: number;
    /** Turned around its middle, in degrees clockwise. */
    angle?: number;
    /** How strongly it shows, 0 to 1; missing: DEFAULT_UNDERLAY_OPACITY. */
    opacity?: number;
    /** Width of the sheet it was drawn on, in cm, when known (a PDF): 1:50 makes it 50 times that. */
    paper?: number;
};

export const DEFAULT_UNDERLAY_OPACITY = 0.4;
export const MIN_UNDERLAY_OPACITY = 0.1;
/** How large or small a drawing can be on the plan, in cm. */
export const MIN_UNDERLAY_SIZE = 10;
export const MAX_UNDERLAY_SIZE = 100_000;
/** Drawing scales (1 to this many) to choose from. */
export const DRAWING_SCALES = [20, 25, 50, 75, 100, 200] as const;

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** An underlay as stored, or null when it is missing or malformed. */
export const parseUnderlay = (raw: unknown): Underlay | null => {
    if (typeof raw !== 'object' || raw === null) return null;
    const u = raw as Record<string, unknown>;
    if (typeof u.src !== 'string' || !u.src.startsWith('data:image/')) return null;
    if (!isNum(u.x) || !isNum(u.y) || !isNum(u.width) || !isNum(u.height)) return null;
    return {
        src: u.src,
        x: u.x,
        y: u.y,
        width: u.width,
        height: u.height,
        ...(isNum(u.angle) && u.angle !== 0 ? { angle: u.angle } : {}),
        ...(isNum(u.opacity) ? { opacity: Math.min(1, Math.max(MIN_UNDERLAY_OPACITY, u.opacity)) } : {}),
        ...(isNum(u.paper) && u.paper > 0 ? { paper: u.paper } : {}),
    };
};

type Placement = Pick<Underlay, 'x' | 'y' | 'width' | 'height' | 'angle'>;

export const underlayCentre = (u: Placement): Point => ({ x: u.x + u.width / 2, y: u.y + u.height / 2 });

const turned = (p: Point, degrees: number): Point => {
    const a = (degrees * Math.PI) / 180;
    return { x: p.x * Math.cos(a) - p.y * Math.sin(a), y: p.x * Math.sin(a) + p.y * Math.cos(a) };
};

/** Where a spot of the drawing lies on the plan; `u` and `v` run from 0 to 1 across and down it. */
export const underlayToPlan = (at: Placement, u: number, v: number): Point => {
    const c = underlayCentre(at);
    const p = turned({ x: (u - 0.5) * at.width, y: (v - 0.5) * at.height }, at.angle ?? 0);
    return { x: c.x + p.x, y: c.y + p.y };
};

/** The spot of the drawing (0 to 1 across and down) that lies under a point of the plan. */
export const planToUnderlay = (at: Placement, p: Point): { u: number; v: number } => {
    const c = underlayCentre(at);
    const q = turned({ x: p.x - c.x, y: p.y - c.y }, -(at.angle ?? 0));
    return { u: q.x / at.width + 0.5, v: q.y / at.height + 0.5 };
};

export const underlayCorners = (at: Placement): Point[] => [
    underlayToPlan(at, 0, 0),
    underlayToPlan(at, 1, 0),
    underlayToPlan(at, 1, 1),
    underlayToPlan(at, 0, 1),
];

/** The drawing made `width` cm wide, keeping the spot (u, v) of it at the plan point `anchor`. */
export const underlaySized = <T extends Placement>(at: T, width: number, u = 0.5, v = 0.5, anchor?: Point): T => {
    const spot = anchor ?? underlayToPlan(at, u, v);
    const height = (at.height * width) / at.width;
    const from = turned({ x: (u - 0.5) * width, y: (v - 0.5) * height }, at.angle ?? 0);
    return { ...at, width, height, x: spot.x - from.x - width / 2, y: spot.y - from.y - height / 2 };
};

/**
 * The drawing placed by two spots of it (in pixels of its picture, `size` large) that belong on two
 * points of the plan: that settles its scale, its turn and its position.
 */
export const underlayByPoints = <T extends Placement>(
    at: T,
    size: { width: number; height: number },
    image: [Point, Point],
    plan: [Point, Point],
): T => {
    const from = { x: image[1].x - image[0].x, y: image[1].y - image[0].y };
    const to = { x: plan[1].x - plan[0].x, y: plan[1].y - plan[0].y };
    const perPixel = Math.hypot(to.x, to.y) / Math.hypot(from.x, from.y);
    const angle = ((Math.atan2(to.y, to.x) - Math.atan2(from.y, from.x)) * 180) / Math.PI;
    const next = { ...at, angle: ((angle % 360) + 360) % 360, height: size.height * perPixel };
    next.width = size.width * perPixel;
    return underlaySized(next, next.width, image[0].x / size.width, image[0].y / size.height, plan[0]);
};
