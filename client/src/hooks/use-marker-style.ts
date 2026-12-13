import type { Slot } from '@/hooks/use-editor-settings';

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
    try {
        const data = (raw ?? {}) as Partial<Record<keyof MarkerStyle, unknown>>;
        const style = { ...DEFAULT_MARKER };
        if (typeof data.enabled === 'boolean') style.enabled = data.enabled;
        for (const key of Object.keys(MARKER_LIMITS) as (keyof typeof MARKER_LIMITS)[]) {
            const n = data[key];
            const { min, max } = MARKER_LIMITS[key];
            if (typeof n === 'number' && Number.isFinite(n)) style[key] = Math.min(max, Math.max(min, n));
        }
        return style;
    } catch {
        return DEFAULT_MARKER;
    }
};

/** Marker settings: a way of viewing the plan, saved with it, like the pencil style. */
export const useMarkerStyle = (slot: Slot<MarkerStyle>) => {
    const [style, setStyle] = slot;

    const update = (patch: Partial<MarkerStyle>) => setStyle((s) => ({ ...s, ...patch }));
    const reset = () => setStyle((s) => ({ ...DEFAULT_MARKER, enabled: s.enabled }));

    return { style, update, reset };
};
