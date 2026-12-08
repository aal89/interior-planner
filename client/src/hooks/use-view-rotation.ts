import { useEffect, useState } from 'react';

import { storageKey } from '@/lib/app';

const STORAGE_KEY = storageKey('floor_plan_rotation');

const parse = (raw: string | null) => {
    const n = Number(raw);
    return Number.isInteger(n) ? ((n % 4) + 4) % 4 : 0;
};

/**
 * How far the editor's view is turned, in quarter turns clockwise (0–3). Drawings are often upright
 * while a screen is landscape; this turns only what you see, never the plan itself, so it stays out of
 * undo history and is remembered per browser.
 */
export const useViewRotation = () => {
    const [rotation, setRotation] = useState(() => parse(localStorage.getItem(STORAGE_KEY)));

    useEffect(() => {
        localStorage.setItem(STORAGE_KEY, String(rotation));
    }, [rotation]);

    return [rotation, (quarters: number) => setRotation(((quarters % 4) + 4) % 4)] as const;
};
