import type { Slot } from '@/hooks/use-editor-settings';

type Vec3 = [number, number, number];

/**
 * Where the 3D page's picture is taken from, as chosen in the 3D view: looking around the plan
 * (camera and the point it looks at, in metres, and whether the walls were low), or walking through
 * it (where the walker stands in plan centimetres, which way it faces and how far up it looks, rad).
 */
export type SheetCamera =
    | { kind: 'orbit'; position: Vec3; target: Vec3; lowWalls: boolean }
    | { kind: 'walk'; x: number; y: number; yaw: number; pitch: number };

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
    /** Add a page with the plan in 3D. */
    view3d: boolean;
    /** The 3D page's view, or null for the overview the 3D view opens with. */
    camera3d: SheetCamera | null;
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
    view3d: true,
    camera3d: null,
};

const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isVec3 = (v: unknown): v is Vec3 => Array.isArray(v) && v.length === 3 && v.every(isNumber);

const parseCamera = (raw: unknown): SheetCamera | null => {
    const c = (raw ?? {}) as Record<string, unknown>;
    if (c.kind === 'orbit' && isVec3(c.position) && isVec3(c.target))
        return { kind: 'orbit', position: c.position, target: c.target, lowWalls: c.lowWalls === true };
    if (c.kind === 'walk' && isNumber(c.x) && isNumber(c.y) && isNumber(c.yaw) && isNumber(c.pitch))
        return { kind: 'walk', x: c.x, y: c.y, yaw: c.yaw, pitch: c.pitch };
    return null;
};

const TEXT_KEYS = ['project', 'client', 'address', 'designer', 'date', 'remarks'] as const;

export const parseSheet = (raw: unknown): SheetSettings => {
    try {
        const data = (raw ?? {}) as Partial<Record<keyof SheetSettings, unknown>>;
        const settings = { ...DEFAULT_SHEET };
        for (const key of TEXT_KEYS) if (typeof data[key] === 'string') settings[key] = data[key] as string;
        if (typeof data.logo === 'string' && data.logo.startsWith('data:image/')) settings.logo = data.logo;
        if (typeof data.dimensions === 'boolean') settings.dimensions = data.dimensions;
        if (typeof data.itemList === 'boolean') settings.itemList = data.itemList;
        if (typeof data.view3d === 'boolean') settings.view3d = data.view3d;
        settings.camera3d = parseCamera(data.camera3d);
        return settings;
    } catch {
        return DEFAULT_SHEET;
    }
};

/** Presentation sheet settings, saved with the plan. */
export const useSheetSettings = (slot: Slot<SheetSettings>) => {
    const [settings, setSettings] = slot;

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
