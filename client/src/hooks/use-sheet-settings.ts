import { useEffect, useState } from 'react';

import { storageKey } from '@/lib/app';

const STORAGE_KEY = storageKey('floor_plan_sheet');

/** What goes in a presentation sheet's title block, and what else it shows. */
export type SheetSettings = {
    project: string;
    client: string;
    address: string;
    designer: string;
    /** As typed; empty means today's date. */
    date: string;
    /** General remarks printed beside the title block. */
    remarks: string;
    /** The designer's logo as a data URL, or null. */
    logo: string | null;
    /** Show wall lengths on the plan. */
    dimensions: boolean;
    /** Add a page with the item list. */
    itemList: boolean;
};

export const DEFAULT_SHEET: SheetSettings = {
    project: '',
    client: '',
    address: '',
    designer: '',
    date: '',
    remarks: '',
    logo: null,
    dimensions: false,
    itemList: true,
};

const TEXT_KEYS = ['project', 'client', 'address', 'designer', 'date', 'remarks'] as const;

const parse = (raw: string | null): SheetSettings => {
    try {
        const data = JSON.parse(raw ?? '') as Partial<Record<keyof SheetSettings, unknown>>;
        const settings = { ...DEFAULT_SHEET };
        for (const key of TEXT_KEYS) if (typeof data[key] === 'string') settings[key] = data[key] as string;
        if (typeof data.logo === 'string' && data.logo.startsWith('data:image/')) settings.logo = data.logo;
        if (typeof data.dimensions === 'boolean') settings.dimensions = data.dimensions;
        if (typeof data.itemList === 'boolean') settings.itemList = data.itemList;
        return settings;
    } catch {
        return DEFAULT_SHEET;
    }
};

/** Presentation sheet settings, kept in this browser like the plan itself. */
export const useSheetSettings = () => {
    const [settings, setSettings] = useState(() => parse(localStorage.getItem(STORAGE_KEY)));

    useEffect(() => {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
        } catch {
            // A logo too big for storage: keep it for this session only.
        }
    }, [settings]);

    const update = (patch: Partial<SheetSettings>) => setSettings((s) => ({ ...s, ...patch }));
    return { settings, update };
};

/** Read an image file and shrink it to at most `max` px on its longer side, as a PNG data URL. */
export const readLogo = (file: File, max = 600): Promise<string> =>
    new Promise((resolve, reject) => {
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => {
            const k = Math.min(1, max / Math.max(img.width, img.height));
            const canvas = document.createElement('canvas');
            canvas.width = Math.max(1, Math.round(img.width * k));
            canvas.height = Math.max(1, Math.round(img.height * k));
            canvas.getContext('2d')?.drawImage(img, 0, 0, canvas.width, canvas.height);
            URL.revokeObjectURL(url);
            resolve(canvas.toDataURL('image/png'));
        };
        img.onerror = () => {
            URL.revokeObjectURL(url);
            reject(new Error('Not an image'));
        };
        img.src = url;
    });
