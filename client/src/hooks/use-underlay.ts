import { useEffect, useRef, useState } from 'react';

/** A reference drawing placed under the plan, in world centimetres. */
export type Underlay = { src: string; x: number; y: number; width: number; height: number };

export type UnderlaySource = { initial: Underlay | null; onChange: (underlay: Underlay | null) => void };

/** An underlay as stored, or null when it is missing or malformed. */
export const parseUnderlay = (raw: unknown): Underlay | null => {
    if (typeof raw !== 'object' || raw === null) return null;
    const u = raw as Partial<Underlay>;
    if (typeof u.src !== 'string' || !u.src.startsWith('data:image/')) return null;
    if (![u.x, u.y, u.width, u.height].every((n) => typeof n === 'number' && Number.isFinite(n))) return null;
    return u as Underlay;
};

/**
 * The imported drawing shown faintly under the walls, for checking and tracing. Kept apart from the
 * plan: it is not part of undo history, and it is saved separately so a large image never slows
 * down saving the plan.
 */
export const useUnderlay = (source: UnderlaySource) => {
    const [underlay, setUnderlay] = useState<Underlay | null>(source.initial);
    const [visible, setVisible] = useState(true);

    const onChange = useRef(source.onChange);
    useEffect(() => {
        onChange.current = source.onChange;
    });
    const loaded = useRef(underlay);

    useEffect(() => {
        if (underlay !== loaded.current) onChange.current(underlay);
    }, [underlay]);

    return { underlay, setUnderlay, visible, setVisible };
};
