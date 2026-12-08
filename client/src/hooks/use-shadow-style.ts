import { useEffect, useState } from 'react';

import { storageKey } from '@/lib/app';

const STORAGE_KEY = storageKey('floor_plan_shadow');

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

export const DEFAULT_SHADOW: ShadowStyle = {
    enabled: false,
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

/** The eight directions offered, in degrees. */
export const SHADOW_DIRECTIONS = [0, 45, 90, 135, 180, 225, 270, 315] as const;

const parse = (raw: string | null): ShadowStyle => {
    try {
        const data = JSON.parse(raw ?? '') as Partial<Record<keyof ShadowStyle, unknown>>;
        const style = { ...DEFAULT_SHADOW };
        if (typeof data.enabled === 'boolean') style.enabled = data.enabled;
        if (typeof data.walls === 'boolean') style.walls = data.walls;
        if ((SHADOW_DIRECTIONS as readonly unknown[]).includes(data.direction))
            style.direction = data.direction as number;
        for (const key of Object.keys(SHADOW_LIMITS) as (keyof typeof SHADOW_LIMITS)[]) {
            const n = data[key];
            const { min, max } = SHADOW_LIMITS[key];
            if (typeof n === 'number' && Number.isFinite(n)) style[key] = Math.min(max, Math.max(min, n));
        }
        return style;
    } catch {
        return DEFAULT_SHADOW;
    }
};

/** Shadow settings: a per-browser view preference, out of undo history, like the pencil style. */
export const useShadowStyle = () => {
    const [style, setStyle] = useState(() => parse(localStorage.getItem(STORAGE_KEY)));

    useEffect(() => {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(style));
    }, [style]);

    const update = (patch: Partial<ShadowStyle>) => setStyle((s) => ({ ...s, ...patch }));
    const reset = () => setStyle((s) => ({ ...DEFAULT_SHADOW, enabled: s.enabled }));

    return { style, update, reset };
};
