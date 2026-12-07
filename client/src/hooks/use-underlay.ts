import { useEffect, useState } from 'react';

import { storageKey } from '@/lib/app';

const STORAGE_KEY = storageKey('floor_plan_underlay');

/** A reference drawing placed under the plan, in world centimetres. */
export type Underlay = { src: string; x: number; y: number; width: number; height: number };

const parse = (raw: string | null): Underlay | null => {
    if (!raw) return null;
    try {
        const u = JSON.parse(raw) as Partial<Underlay>;
        const numbers = [u.x, u.y, u.width, u.height];
        if (typeof u.src !== 'string' || !u.src.startsWith('data:image/')) return null;
        if (!numbers.every((n) => typeof n === 'number' && Number.isFinite(n))) return null;
        return u as Underlay;
    } catch {
        return null;
    }
};

/**
 * The imported drawing shown faintly under the walls, for checking and tracing. Kept apart from the
 * plan: it is not part of undo history, and it is persisted separately so a large image never slows
 * down saving the plan.
 */
export const useUnderlay = () => {
    const [underlay, setUnderlay] = useState<Underlay | null>(() => parse(localStorage.getItem(STORAGE_KEY)));
    const [visible, setVisible] = useState(true);

    useEffect(() => {
        try {
            if (underlay) localStorage.setItem(STORAGE_KEY, JSON.stringify(underlay));
            else localStorage.removeItem(STORAGE_KEY);
        } catch {
            // Over the storage quota: keep it for this session only.
        }
    }, [underlay]);

    return { underlay, setUnderlay, visible, setVisible };
};
