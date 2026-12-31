import { z } from 'zod';
import {
    COMPASS,
    type Compass,
    DEFAULT_MARKER,
    DEFAULT_SHADOW,
    DEFAULT_SKETCH,
    DEFAULT_SUN,
    lightFrom,
    MARKER_LIMITS,
    type MarkerStyle,
    OVERHEAD_MODES,
    type OverheadMode,
    parseMarker,
    parseOverhead,
    parseRotation,
    parseShadow,
    parseSketch,
    parseSun,
    SHADOW_LIMITS,
    type ShadowStyle,
    SKETCH_COLORS,
    SKETCH_LIMITS,
    type SketchStyle,
    SUN_LIMITS,
    type SunStyle,
    screenDirection,
} from '../../../shared/drawing-styles';

// The drawing style of a plan for AI assistants: pencil, drop shadows, sunlight through the windows and
// marker floors, as the editor's style panel sets them. Stored in the plan's settings (beside the
// presentation sheet and view rotation, which are left alone), in the editor's own terms; this module
// speaks in compass directions and plain names, and turns them into those terms.

type Styles = { sketch: SketchStyle; shadow: ShadowStyle; sun: SunStyle; marker: MarkerStyle };

const between = (limits: { min: number; max: number }) => z.number().min(limits.min).max(limits.max);

const compass = z.enum(COMPASS);

/** Ready-made looks, each the whole of the four styles. */
export const DRAWING_PRESETS = {
    plain: {
        description: 'Clean lines as drawn on the computer: no pencil, shadows, sun or marker',
        styles: {},
    },
    pencil_sketch: {
        description:
            'A designer’s first sketch: graphite pencil for walls and furniture, a faint second pass, rugs drawn freehand; no colour effects',
        styles: { sketch: { enabled: true, walls: true } },
    },
    fineliner: {
        description:
            'Technical pen on paper: crisp charcoal lines with hardly any grain and no second pass, soft shadows under the furniture',
        styles: {
            sketch: {
                enabled: true,
                color: 'charcoal',
                thickness: 1.2,
                grain: 0.4,
                secondPass: 0,
                rugWander: 2,
                walls: true,
            },
            shadow: { enabled: true, strength: 0.2, softness: 6, distance: 6 },
        },
    },
    presentation: {
        description:
            'A hand-rendered presentation board for a client: pencil furniture, floors coloured in with markers, drop shadows and sunlight through the windows',
        styles: {
            sketch: { enabled: true },
            marker: { enabled: true },
            shadow: { enabled: true, strength: 0.3, softness: 10, distance: 12 },
            sun: { enabled: true },
        },
    },
    sepia_sketch: {
        description: 'Warm sepia pencil with marker floors: a softer, vintage hand-drawn look',
        styles: {
            sketch: { enabled: true, color: 'sepia', walls: true },
            marker: { enabled: true, paper: 0.5 },
        },
    },
} as const satisfies Record<string, { description: string; styles: { [K in keyof Styles]?: Partial<Styles[K]> } }>;

export type DrawingPreset = keyof typeof DRAWING_PRESETS;
const PRESET_NAMES = Object.keys(DRAWING_PRESETS) as [DrawingPreset, ...DrawingPreset[]];

/** set_drawing_style's input, beside plan_id. */
export const drawingStyleFields = {
    preset: z
        .enum(PRESET_NAMES)
        .optional()
        .describe(
            `A ready-made look, applied first (replacing all four styles); pencil, shadows, sun and marker then change it further. ${Object.entries(
                DRAWING_PRESETS,
            )
                .map(([k, v]) => `${k} = ${v.description}`)
                .join('; ')}`,
        ),
    pencil: z
        .object({
            enabled: z.boolean().optional(),
            color: z
                .enum(SKETCH_COLORS)
                .optional()
                .describe(
                    'graphite = grey pencil; charcoal = darker, near black; sepia = warm brown; blue = blue pencil',
                ),
            thickness: between(SKETCH_LIMITS.thickness).optional().describe('Line thickness, screen px'),
            grain: between(SKETCH_LIMITS.grain).optional().describe('How rough the graphite is; 0 for clean lines'),
            second_pass: between(SKETCH_LIMITS.secondPass)
                .optional()
                .describe('Strength of a fainter second line beside each line, as a hand retraces it; 0 for none'),
            second_pass_offset: between(SKETCH_LIMITS.offset)
                .optional()
                .describe('How far the second line lies from the first, px'),
            rug_wander: between(SKETCH_LIMITS.rugWander)
                .optional()
                .describe('How far rug outlines wander, as if drawn freehand, px; 0 for ruled rugs'),
            walls: z.boolean().optional().describe('Draw the walls in pencil too, not only the furniture'),
        })
        .optional()
        .describe('Lines drawn by hand with a pencil and a ruler'),
    shadows: z
        .object({
            enabled: z.boolean().optional(),
            strength: between(SHADOW_LIMITS.strength).optional().describe('Darkness'),
            softness_cm: between(SHADOW_LIMITS.softness).optional().describe('Blur of the edge, cm'),
            distance_cm: between(SHADOW_LIMITS.distance)
                .optional()
                .describe('How far the shadow falls from the piece, cm'),
            light_from: compass
                .optional()
                .describe(
                    'Where the light comes from; shadows fall the other way. Left out, they follow the sun when you set its direction',
                ),
            walls: z.boolean().optional().describe('Walls cast shadows too'),
        })
        .optional()
        .describe('Drop shadows under the furniture, for depth'),
    sun: z
        .object({
            enabled: z.boolean().optional(),
            from: compass
                .optional()
                .describe(
                    'Where the sun stands: its light falls into the rooms through windows in the walls facing it (south for a midday sun, west for an evening sun)',
                ),
            height_degrees: between(SUN_LIMITS.height)
                .optional()
                .describe('Height above the horizon: a low sun reaches further into the rooms'),
            strength: between(SUN_LIMITS.strength).optional().describe('Brightness of the light'),
            softness_cm: between(SUN_LIMITS.softness).optional().describe('Blur of its edges, cm'),
        })
        .optional()
        .describe('Patches of sunlight on the floor through the windows, with furniture shadows in them'),
    marker: z
        .object({
            enabled: z.boolean().optional(),
            streaks: between(MARKER_LIMITS.streaks).optional().describe('How much the strokes vary in tone'),
            paper: between(MARKER_LIMITS.paper).optional().describe('How much paper shows between the strokes'),
            edges: between(MARKER_LIMITS.edges)
                .optional()
                .describe('How much darker the colour gets along the edges, where strokes overlap'),
        })
        .optional()
        .describe('Floors coloured in with felt-tip markers instead of flat colour'),
};

/** How items above head height are drawn, for set_drawing_style (kept) and get_plan_picture (once). */
export const overheadField = z
    .enum(OVERHEAD_MODES)
    .optional()
    .describe(
        'How furniture hanging 200 cm or more above the floor (a canopy’s roof, beams) is drawn from above, so it does not hide the floor under it: outline = only its outline, dashed; translucent = see-through; hidden = left out',
    );

const fieldsSchema = z.object({ ...drawingStyleFields, overhead: overheadField });
export type DrawingStyleInput = z.infer<typeof fieldsSchema>;

/** Settings as stored, or an empty object for none (or something unreadable). */
const readSettings = (text: string | null): Record<string, unknown> => {
    if (!text) return {};
    try {
        const parsed: unknown = JSON.parse(text);
        return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
            ? (parsed as Record<string, unknown>)
            : {};
    } catch {
        return {};
    }
};

const stylesOf = (settings: Record<string, unknown>): Styles => ({
    sketch: parseSketch(settings.sketch),
    shadow: parseShadow(settings.shadow),
    sun: parseSun(settings.sun),
    marker: parseMarker(settings.marker),
});

/** Drops the keys whose value is undefined, so a spread leaves those settings as they were. */
const defined = <T extends object>(o: T) =>
    Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as {
        [K in keyof T]?: Exclude<T[K], undefined>;
    };

/**
 * The stored settings with `input` applied, as JSON text for the plan, or null when nothing changes.
 * Directions are compass directions in the plan; the settings keep them as directions on screen, so
 * they are turned with the view's rotation.
 */
export const applyDrawingStyle = (stored: string | null, input: DrawingStyleInput): string | null => {
    const settings = readSettings(stored);
    const rotation = parseRotation(settings.rotation);
    let styles = stylesOf(settings);

    if (input.preset) {
        const preset: { [K in keyof Styles]?: Partial<Styles[K]> } = DRAWING_PRESETS[input.preset].styles;
        // Only what the preset names is on, whatever a new plan starts with.
        styles = {
            sketch: { ...DEFAULT_SKETCH, enabled: false, ...preset.sketch },
            shadow: { ...DEFAULT_SHADOW, enabled: false, direction: styles.shadow.direction, ...preset.shadow },
            sun: { ...DEFAULT_SUN, enabled: false, direction: styles.sun.direction, ...preset.sun },
            marker: { ...DEFAULT_MARKER, enabled: false, ...preset.marker },
        };
    }

    const { pencil, shadows, sun, marker } = input;
    if (pencil) {
        styles.sketch = {
            ...styles.sketch,
            ...defined({
                enabled: pencil.enabled,
                color: pencil.color,
                thickness: pencil.thickness,
                grain: pencil.grain,
                secondPass: pencil.second_pass,
                offset: pencil.second_pass_offset,
                rugWander: pencil.rug_wander,
                walls: pencil.walls,
            }),
        };
    }
    if (sun) {
        styles.sun = {
            ...styles.sun,
            ...defined({
                enabled: sun.enabled,
                direction: sun.from && screenDirection(sun.from, rotation),
                height: sun.height_degrees,
                strength: sun.strength,
                softness: sun.softness_cm,
            }),
        };
    }
    const shadowFrom: Compass | undefined = shadows?.light_from ?? sun?.from;
    styles.shadow = {
        ...styles.shadow,
        ...defined({
            enabled: shadows?.enabled,
            strength: shadows?.strength,
            softness: shadows?.softness_cm,
            distance: shadows?.distance_cm,
            direction: shadowFrom && screenDirection(shadowFrom, rotation),
            walls: shadows?.walls,
        }),
    };
    if (marker) styles.marker = { ...styles.marker, ...defined(marker) };

    const before = { ...stylesOf(settings), overhead: parseOverhead(settings.overhead) };
    const after = { ...styles, overhead: input.overhead ?? before.overhead };
    if (JSON.stringify(before) === JSON.stringify(after)) return null;
    return JSON.stringify({ ...settings, ...after });
};

/** The drawing style to draw the plan picture in, from the stored settings. */
export const pictureLook = (stored: string | null) => {
    const settings = readSettings(stored);
    return { ...stylesOf(settings), rotation: parseRotation(settings.rotation) };
};

/** How the plan draws items above head height, from the stored settings. */
export const pictureOverhead = (stored: string | null): OverheadMode => parseOverhead(readSettings(stored).overhead);

/** The plan's drawing style in the tool's own terms, for get_plan and set_drawing_style's result. */
export const describeDrawingStyle = (stored: string | null) => {
    const settings = readSettings(stored);
    const rotation = parseRotation(settings.rotation);
    const { sketch, shadow, sun, marker } = stylesOf(settings);
    return {
        pencil: sketch.enabled
            ? {
                  enabled: true,
                  color: sketch.color,
                  thickness: sketch.thickness,
                  grain: sketch.grain,
                  second_pass: sketch.secondPass,
                  second_pass_offset: sketch.offset,
                  rug_wander: sketch.rugWander,
                  walls: sketch.walls,
              }
            : { enabled: false },
        shadows: shadow.enabled
            ? {
                  enabled: true,
                  strength: shadow.strength,
                  softness_cm: shadow.softness,
                  distance_cm: shadow.distance,
                  light_from: lightFrom(shadow.direction, rotation),
                  walls: shadow.walls,
              }
            : { enabled: false },
        sun: sun.enabled
            ? {
                  enabled: true,
                  from: lightFrom(sun.direction, rotation),
                  height_degrees: sun.height,
                  strength: sun.strength,
                  softness_cm: sun.softness,
              }
            : { enabled: false },
        marker: marker.enabled
            ? { enabled: true, streaks: marker.streaks, paper: marker.paper, edges: marker.edges }
            : { enabled: false },
        overhead: parseOverhead(settings.overhead),
    };
};
