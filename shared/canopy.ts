// A canopy, veranda or pergola: one piece of furniture whose posts, beams and roof are worked out from
// its size and a few choices, so changing a dimension adjusts every part. The plan, the 3D view and the
// checks all use the parts from here. Pure: no React, no DOM.

export const CANOPY_ROOFS = ['glass', 'solid', 'slats'] as const;
export type CanopyRoof = (typeof CANOPY_ROOFS)[number];

export const CANOPY_MATERIALS = [
    'oak',
    'douglas',
    'darkWood',
    'white',
    'anthracite',
    'black',
    'aluminium',
    'zinc',
    'terracotta',
    'bitumen',
] as const;
export type CanopyMaterial = (typeof CANOPY_MATERIALS)[number];

/** How each material looks. */
export const CANOPY_MATERIAL_LOOK: Record<CanopyMaterial, { color: string; roughness: number; metalness: number }> = {
    oak: { color: '#b98d5c', roughness: 0.75, metalness: 0 },
    douglas: { color: '#c8875a', roughness: 0.8, metalness: 0 },
    darkWood: { color: '#5b4030', roughness: 0.7, metalness: 0 },
    white: { color: '#f3f1ec', roughness: 0.55, metalness: 0 },
    anthracite: { color: '#3d4145', roughness: 0.5, metalness: 0.2 },
    black: { color: '#1f1f1f', roughness: 0.5, metalness: 0.2 },
    aluminium: { color: '#b9bcbe', roughness: 0.35, metalness: 0.6 },
    zinc: { color: '#8d969b', roughness: 0.45, metalness: 0.5 },
    terracotta: { color: '#b0603f', roughness: 0.85, metalness: 0 },
    bitumen: { color: '#4a4a48', roughness: 0.95, metalness: 0 },
};

export type CanopySpec = {
    roof: CanopyRoof;
    /** How far the roof falls from its back to its front, in degrees; 0 is flat. */
    slope: number;
    /** Posts along the front (and the back, when freestanding); undefined: as many as its width needs. */
    posts?: number;
    /** Beams from back to front, under the roof; undefined: as many as its width needs. */
    beams?: number;
    /** Stands on posts at the back too, instead of against a wall. */
    freestanding: boolean;
    /** Posts and beams. */
    frame: CanopyMaterial;
    /** The roof, when solid or slatted. */
    roofing: CanopyMaterial;
};

export const DEFAULT_CANOPY: CanopySpec = {
    roof: 'glass',
    slope: 6,
    freestanding: false,
    frame: 'anthracite',
    roofing: 'anthracite',
};

export const MAX_CANOPY_SLOPE = 45;
export const MIN_CANOPY_POSTS = 2;
export const MAX_CANOPY_POSTS = 12;
export const MIN_CANOPY_BEAMS = 2;
export const MAX_CANOPY_BEAMS = 40;
export const MIN_CANOPY_HEIGHT = 150;

/** A stored canopy, defensively: anything unknown falls back to the default. */
export const parseCanopy = (raw: unknown): CanopySpec | undefined => {
    if (typeof raw !== 'object' || raw === null) return undefined;
    const c = raw as Record<string, unknown>;
    const oneOf = <T extends string>(options: readonly T[], v: unknown, fallback: T) =>
        (options as readonly unknown[]).includes(v) ? (v as T) : fallback;
    const count = (v: unknown, min: number, max: number) =>
        typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? v : undefined;
    const spec: CanopySpec = {
        roof: oneOf(CANOPY_ROOFS, c.roof, DEFAULT_CANOPY.roof),
        slope:
            typeof c.slope === 'number' && Number.isFinite(c.slope)
                ? Math.min(MAX_CANOPY_SLOPE, Math.max(0, c.slope))
                : DEFAULT_CANOPY.slope,
        freestanding: c.freestanding === true,
        frame: oneOf(CANOPY_MATERIALS, c.frame, DEFAULT_CANOPY.frame),
        roofing: oneOf(CANOPY_MATERIALS, c.roofing, DEFAULT_CANOPY.roofing),
    };
    const posts = count(c.posts, MIN_CANOPY_POSTS, MAX_CANOPY_POSTS);
    if (posts !== undefined) spec.posts = posts;
    const beams = count(c.beams, MIN_CANOPY_BEAMS, MAX_CANOPY_BEAMS);
    if (beams !== undefined) spec.beams = beams;
    return spec;
};

/** At most this far (cm) between posts and between beams when their number is not given. */
const POST_SPAN = 350;
const BEAM_SPAN = 90;
export const canopyPosts = (spec: CanopySpec, width: number) =>
    spec.posts ?? Math.min(MAX_CANOPY_POSTS, Math.max(MIN_CANOPY_POSTS, Math.ceil(width / POST_SPAN) + 1));
export const canopyBeams = (spec: CanopySpec, width: number) =>
    spec.beams ?? Math.min(MAX_CANOPY_BEAMS, Math.max(MIN_CANOPY_BEAMS, Math.ceil(width / BEAM_SPAN) + 1));

/** Timber sizes (cm): square posts, the beams along the back and front, and those under the roof. */
const POST = 12;
const PURLIN_HEIGHT = 15;
const RAFTER = { width: 6, height: 12 };
const SLAT = { width: 4, height: 8, every: 12 };
const ROOF_THICKNESS: Record<CanopyRoof, number> = { glass: 1.5, solid: 7, slats: SLAT.height };
/** The front edge of the roof never comes lower than this (cm), however steep and deep the canopy. */
const LOWEST_FRONT = 100;

/** How much lower (cm) the front of the roof is than its back. */
export const canopyFall = (spec: CanopySpec, depth: number, height: number) =>
    Math.min(Math.tan((spec.slope * Math.PI) / 180) * depth, Math.max(0, height - LOWEST_FRONT));

/**
 * One part, in the canopy's own frame (cm): x across, y from back (−) to front (+), z up from the floor.
 * Its top and bottom may slope from its back to its front: each has a height at y0 and at y1.
 */
export type CanopyPart = {
    kind: 'post' | 'purlin' | 'rafter' | 'roof';
    x0: number;
    x1: number;
    y0: number;
    y1: number;
    top: [number, number];
    bottom: [number, number];
};

/** Everything a canopy of this size is made of. `height` is the top of its roof, at the back. */
export const canopyParts = (spec: CanopySpec, width: number, depth: number, height: number): CanopyPart[] => {
    const hw = width / 2;
    const hd = depth / 2;
    const fall = canopyFall(spec, depth, height);
    /** A height under the roof's top, following its slope. */
    const under = (y: number, below: number) => height - (fall * (y + hd)) / depth - below;
    const parts: CanopyPart[] = [];
    const sloped = (
        kind: CanopyPart['kind'],
        x0: number,
        x1: number,
        y0: number,
        y1: number,
        from: number,
        to: number,
    ) =>
        parts.push({
            kind,
            x0,
            x1,
            y0,
            y1,
            top: [under(y0, from), under(y1, from)],
            bottom: [under(y0, to), under(y1, to)],
        });
    const roof = ROOF_THICKNESS[spec.roof];
    /** The middles of `count` things of `size`, spread from one side to the other. */
    const spread = (count: number, size: number) =>
        Array.from({ length: count }, (_, i) => -hw + size / 2 + ((width - size) * i) / Math.max(1, count - 1));

    // Beams along the front, and along the back (on the wall, or on posts), the posts under them.
    const post = Math.min(POST, width / 3, depth / 3);
    const below = roof + RAFTER.height;
    for (const [y0, y1, posts] of [
        [-hd, -hd + post, spec.freestanding],
        [hd - post, hd, true],
    ] as const) {
        const foot = under(y1, below) - PURLIN_HEIGHT;
        parts.push({
            kind: 'purlin',
            x0: -hw,
            x1: hw,
            y0,
            y1,
            top: [under(y0, below), under(y1, below)],
            bottom: [foot, foot],
        });
        if (!posts) continue;
        for (const x of spread(canopyPosts(spec, width), post))
            parts.push({ kind: 'post', x0: x - post / 2, x1: x + post / 2, y0, y1, top: [foot, foot], bottom: [0, 0] });
    }
    const rafter = Math.min(RAFTER.width, width / 3);
    for (const x of spread(canopyBeams(spec, width), rafter))
        sloped('rafter', x - rafter / 2, x + rafter / 2, -hd, hd, roof, below);
    if (spec.roof === 'slats') {
        const count = Math.max(1, Math.floor((depth - SLAT.width) / SLAT.every) + 1);
        const every = count > 1 ? (depth - SLAT.width) / (count - 1) : 0;
        for (let i = 0; i < count; i++) sloped('roof', -hw, hw, -hd + i * every, -hd + i * every + SLAT.width, 0, roof);
    } else sloped('roof', -hw, hw, -hd, hd, 0, roof);
    return parts;
};

/** How high (cm) one can stand under the beams along the front and the back. */
export const canopyClearance = (spec: CanopySpec, width: number, depth: number, height: number) => {
    const [back, front] = canopyParts(spec, width, depth, height).filter((p) => p.kind === 'purlin');
    return { front: front?.bottom[1] ?? 0, back: back?.bottom[0] ?? 0 };
};
