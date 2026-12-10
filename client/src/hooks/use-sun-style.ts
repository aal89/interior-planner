import { useEffect, useState } from 'react';

import { SHADOW_DIRECTIONS } from '@/hooks/use-shadow-style';
import { storageKey } from '@/lib/app';

const STORAGE_KEY = storageKey('floor_plan_sun');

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
    enabled: false,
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

const parse = (raw: string | null): SunStyle => {
    try {
        const data = JSON.parse(raw ?? '') as Partial<Record<keyof SunStyle, unknown>>;
        const style = { ...DEFAULT_SUN };
        if (typeof data.enabled === 'boolean') style.enabled = data.enabled;
        if ((SHADOW_DIRECTIONS as readonly unknown[]).includes(data.direction))
            style.direction = data.direction as number;
        for (const key of Object.keys(SUN_LIMITS) as (keyof typeof SUN_LIMITS)[]) {
            const n = data[key];
            const { min, max } = SUN_LIMITS[key];
            if (typeof n === 'number' && Number.isFinite(n)) style[key] = Math.min(max, Math.max(min, n));
        }
        return style;
    } catch {
        return DEFAULT_SUN;
    }
};

/** Sun settings: a per-browser view preference, out of undo history, like the shadows. */
export const useSunStyle = () => {
    const [style, setStyle] = useState(() => parse(localStorage.getItem(STORAGE_KEY)));

    useEffect(() => {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(style));
    }, [style]);

    const update = (patch: Partial<SunStyle>) => setStyle((s) => ({ ...s, ...patch }));
    const reset = () => setStyle((s) => ({ ...DEFAULT_SUN, enabled: s.enabled }));

    return { style, update, reset };
};
