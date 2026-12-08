import { useEffect, useState } from 'react';

import { storageKey } from '@/lib/app';

const STORAGE_KEY = storageKey('floor_plan_sketch');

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

const parse = (raw: string | null): SketchStyle => {
    // Before the settings existed only on/off was stored, as '1' or '0'.
    if (raw === '1' || raw === '0') return { ...DEFAULT_SKETCH, enabled: raw === '1' };
    try {
        const data = JSON.parse(raw ?? '') as Partial<Record<keyof SketchStyle, unknown>>;
        const style = { ...DEFAULT_SKETCH };
        if (typeof data.enabled === 'boolean') style.enabled = data.enabled;
        if (typeof data.walls === 'boolean') style.walls = data.walls;
        if ((SKETCH_COLORS as readonly unknown[]).includes(data.color)) style.color = data.color as SketchColor;
        for (const key of Object.keys(SKETCH_LIMITS) as (keyof typeof SKETCH_LIMITS)[]) {
            const n = data[key];
            const { min, max } = SKETCH_LIMITS[key];
            if (typeof n === 'number' && Number.isFinite(n)) style[key] = Math.min(max, Math.max(min, n));
        }
        return style;
    } catch {
        return DEFAULT_SKETCH;
    }
};

/**
 * The pencil-style settings. A way of looking at the plan, not part of it: out of undo history and
 * remembered per browser.
 */
export const useSketchStyle = () => {
    const [style, setStyle] = useState(() => parse(localStorage.getItem(STORAGE_KEY)));

    useEffect(() => {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(style));
    }, [style]);

    const update = (patch: Partial<SketchStyle>) => setStyle((s) => ({ ...s, ...patch }));
    // Resetting keeps the style switched on or off as it was.
    const reset = () => setStyle((s) => ({ ...DEFAULT_SKETCH, enabled: s.enabled }));

    return { style, update, reset };
};
