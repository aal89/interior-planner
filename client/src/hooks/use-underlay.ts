import { useEffect, useRef, useState } from 'react';

import { storageKey } from '@/lib/app';

const STORAGE_KEY = storageKey('floor_plan_underlay');

/** A reference drawing placed under the plan, in world centimetres. */
export type Underlay = { src: string; x: number; y: number; width: number; height: number };

export type UnderlaySource = { initial: Underlay | null; onChange: (underlay: Underlay | null) => void };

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

/** The drawing an anonymous visitor imported in this browser. */
export const loadLocalUnderlay = (): Underlay | null => parse(localStorage.getItem(STORAGE_KEY));

/**
 * The imported drawing shown faintly under the walls, for checking and tracing. Kept apart from the
 * plan: it is not part of undo history, and it is persisted separately so a large image never slows
 * down saving the plan.
 */
export const useUnderlay = (source?: UnderlaySource) => {
    const [underlay, setUnderlay] = useState<Underlay | null>(() => (source ? source.initial : loadLocalUnderlay()));
    const [visible, setVisible] = useState(true);

    const onChange = useRef(source?.onChange);
    useEffect(() => {
        onChange.current = source?.onChange;
    });
    const loaded = useRef(underlay);

    useEffect(() => {
        if (onChange.current) {
            if (underlay !== loaded.current) onChange.current(underlay);
            return;
        }
        try {
            if (underlay) localStorage.setItem(STORAGE_KEY, JSON.stringify(underlay));
            else localStorage.removeItem(STORAGE_KEY);
        } catch {
            // Over the storage quota: keep it for this session only.
        }
    }, [underlay]);

    return { underlay, setUnderlay, visible, setVisible };
};
