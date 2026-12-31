// The drawing styles a plan can be shown in: pencil, drop shadows, sunlight and marker floors. A way
// of looking at the plan, not part of it: kept in the plan's settings, out of its undo history. The
// editor draws them; the MCP server sets them for AI assistants, checked against the same limits.

/** The eight directions offered for shadows and sunlight, in degrees clockwise from screen right. */
export const LIGHT_DIRECTIONS = [0, 45, 90, 135, 180, 225, 270, 315] as const;

type Limits = Record<string, { min: number; max: number; step: number }>;

/** Copies every number in `data` named in `limits` onto `style`, clamped to its range. */
const clampNumbers = <S extends object>(style: S, data: Record<string, unknown>, limits: Limits) => {
    for (const [key, { min, max }] of Object.entries(limits)) {
        const n = data[key];
        if (typeof n === 'number' && Number.isFinite(n))
            (style as Record<string, unknown>)[key] = Math.min(max, Math.max(min, n));
    }
};

const record = (raw: unknown): Record<string, unknown> =>
    typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};

const direction = (raw: unknown, fallback: number) =>
    (LIGHT_DIRECTIONS as readonly unknown[]).includes(raw) ? (raw as number) : fallback;

// ---- Pencil ----------------------------------------------------------------------------------------

export const SKETCH_COLORS = ['graphite', 'charcoal', 'sepia', 'blue'] as const;
export type SketchColor = (typeof SKETCH_COLORS)[number];

/** How the plan looks when drawn "by hand": a pencil and a ruler for furniture, freehand for rugs. */
export type SketchStyle = {
    enabled: boolean;
    /** Line thickness in screen pixels. */
    thickness: number;
    /** How rough the graphite is: displacement in pixels, 0 for clean lines. */
    grain: number;
    /** Strength of the second, fainter pass beside each line (0–1, 0 for none). */
    secondPass: number;
    /** How far (px) the second pass lies from the first. */
    offset: number;
    color: SketchColor;
    /** How far (px) rug outlines wander, as if drawn freehand. */
    rugWander: number;
    /** Draw walls in pencil too, not just the furniture. */
    walls: boolean;
};

export const DEFAULT_SKETCH: SketchStyle = {
    enabled: false,
    thickness: 1.4,
    grain: 2,
    secondPass: 0.55,
    offset: 1.1,
    color: 'graphite',
    rugWander: 6,
    walls: false,
};

/** Slider ranges, shared by the panel and by parsing so stored values stay sensible. */
export const SKETCH_LIMITS = {
    thickness: { min: 0.5, max: 4, step: 0.1 },
    grain: { min: 0, max: 5, step: 0.1 },
    secondPass: { min: 0, max: 1, step: 0.05 },
    offset: { min: 0, max: 4, step: 0.1 },
    rugWander: { min: 0, max: 15, step: 0.5 },
} as const;

export const parseSketch = (raw: unknown): SketchStyle => {
    const data = record(raw);
    const style = { ...DEFAULT_SKETCH };
    if (typeof data.enabled === 'boolean') style.enabled = data.enabled;
    if (typeof data.walls === 'boolean') style.walls = data.walls;
    if ((SKETCH_COLORS as readonly unknown[]).includes(data.color)) style.color = data.color as SketchColor;
    clampNumbers(style, data, SKETCH_LIMITS);
    return style;
};

// ---- Drop shadows ----------------------------------------------------------------------------------

/** Drop shadows under furniture (and optionally walls), for a sense of depth. */
export type ShadowStyle = {
    enabled: boolean;
    /** Darkness of the shadow, 0–1. */
    strength: number;
    /** Blur radius in cm, so it scales with the plan. */
    softness: number;
    /** How far the shadow falls, in cm. */
    distance: number;
    /** Where the shadow falls, in degrees clockwise from screen right: 45 is down and to the right. */
    direction: number;
    /** Walls cast shadows too. */
    walls: boolean;
};

/** On by default: a plan nobody styled yet gets shadows and sunlight, for depth. */
export const DEFAULT_SHADOW: ShadowStyle = {
    enabled: true,
    strength: 0.25,
    softness: 8,
    distance: 10,
    direction: 45,
    walls: false,
};

export const SHADOW_LIMITS = {
    strength: { min: 0.05, max: 0.8, step: 0.05 },
    softness: { min: 0, max: 30, step: 1 },
    distance: { min: 0, max: 40, step: 1 },
} as const;

export const parseShadow = (raw: unknown): ShadowStyle => {
    const data = record(raw);
    const style = { ...DEFAULT_SHADOW };
    if (typeof data.enabled === 'boolean') style.enabled = data.enabled;
    if (typeof data.walls === 'boolean') style.walls = data.walls;
    style.direction = direction(data.direction, style.direction);
    clampNumbers(style, data, SHADOW_LIMITS);
    return style;
};

// ---- Sunlight --------------------------------------------------------------------------------------

/** Sunlight through the windows, lightening the floor where it falls. */
export type SunStyle = {
    enabled: boolean;
    /** Which way the light travels, in degrees clockwise from screen right, like shadow direction. */
    direction: number;
    /** Height of the sun above the horizon in degrees: lower sun reaches further into the room. */
    height: number;
    /** How bright the light is, 0–1. */
    strength: number;
    /** Blur of its edges in cm, so it scales with the plan. */
    softness: number;
};

export const DEFAULT_SUN: SunStyle = {
    enabled: true,
    direction: 45,
    height: 35,
    strength: 0.45,
    softness: 12,
};

export const SUN_LIMITS = {
    height: { min: 15, max: 65, step: 5 },
    strength: { min: 0.1, max: 0.8, step: 0.05 },
    softness: { min: 0, max: 40, step: 1 },
} as const;

export const parseSun = (raw: unknown): SunStyle => {
    const data = record(raw);
    const style = { ...DEFAULT_SUN };
    if (typeof data.enabled === 'boolean') style.enabled = data.enabled;
    style.direction = direction(data.direction, style.direction);
    clampNumbers(style, data, SUN_LIMITS);
    return style;
};

// ---- Marker floors ---------------------------------------------------------------------------------

/** Floors coloured in as if with felt-tip markers, like a hand-drawn presentation plan. */
export type MarkerStyle = {
    enabled: boolean;
    /** How much the strokes vary in tone, 0–1. */
    streaks: number;
    /** How much paper shows between strokes, 0–1. */
    paper: number;
    /** How much darker the colour gets along the edges, where strokes overlap, 0–1. */
    edges: number;
};

export const DEFAULT_MARKER: MarkerStyle = { enabled: false, streaks: 0.5, paper: 0.35, edges: 0.5 };

export const MARKER_LIMITS = {
    streaks: { min: 0, max: 1, step: 0.05 },
    paper: { min: 0, max: 1, step: 0.05 },
    edges: { min: 0, max: 1, step: 0.05 },
} as const;

export const parseMarker = (raw: unknown): MarkerStyle => {
    const data = record(raw);
    const style = { ...DEFAULT_MARKER };
    if (typeof data.enabled === 'boolean') style.enabled = data.enabled;
    clampNumbers(style, data, MARKER_LIMITS);
    return style;
};

// ---- Overhead items --------------------------------------------------------------------------------

/**
 * How furniture that hangs above head height (a canopy's roof and beams) is drawn on the plan, where it
 * would otherwise hide the floor under it: its outline dashed, as architects draw what is overhead,
 * see-through, or not at all.
 */
export const OVERHEAD_MODES = ['outline', 'translucent', 'hidden'] as const;
export type OverheadMode = (typeof OVERHEAD_MODES)[number];
export const DEFAULT_OVERHEAD: OverheadMode = 'outline';
/** How solid see-through overhead items are, 0–1. */
export const OVERHEAD_OPACITY = 0.3;

export const parseOverhead = (raw: unknown): OverheadMode =>
    (OVERHEAD_MODES as readonly unknown[]).includes(raw) ? (raw as OverheadMode) : DEFAULT_OVERHEAD;

// ---- View rotation ---------------------------------------------------------------------------------

/** How far the editor's view is turned, in quarter turns clockwise (0–3). */
export const parseRotation = (raw: unknown) => {
    const n = Number(raw);
    return Number.isInteger(n) ? ((n % 4) + 4) % 4 : 0;
};

// ---- Compass directions ----------------------------------------------------------------------------

export const COMPASS = [
    'east',
    'south-east',
    'south',
    'south-west',
    'west',
    'north-west',
    'north',
    'north-east',
] as const;
export type Compass = (typeof COMPASS)[number];

/**
 * The light's direction on screen (degrees clockwise from screen right, which way it travels) for
 * light coming from `from` in the plan, with the view turned `rotation` quarter turns clockwise.
 * Light from the south-west travels to the north-east.
 */
export const screenDirection = (from: Compass, rotation: number) => {
    const travels = COMPASS.indexOf(from) * 45 + 180;
    return (((travels + parseRotation(rotation) * 90) % 360) + 360) % 360;
};

/** Where the light comes from in the plan, for a direction on screen: the inverse of screenDirection. */
export const lightFrom = (direction: number, rotation: number): Compass => {
    const travels = direction - parseRotation(rotation) * 90;
    const index = Math.round(((((travels + 180) % 360) + 360) % 360) / 45) % 8;
    return COMPASS[index] ?? 'south-west';
};
