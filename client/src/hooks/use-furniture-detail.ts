import { useEffect, useState } from 'react';

import { storageKey } from '@/lib/app';

const STORAGE_KEY = storageKey('floor_plan_detail');

/** Whether furniture is drawn with its finer details (cushions, wood grain, fringes): a per-browser view preference. */
export const useFurnitureDetail = () => {
    const [detail, setDetail] = useState(() => localStorage.getItem(STORAGE_KEY) !== 'false');

    useEffect(() => {
        localStorage.setItem(STORAGE_KEY, String(detail));
    }, [detail]);

    return { detail, setDetail };
};
