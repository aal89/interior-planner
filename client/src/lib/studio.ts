// Furniture made in the Studio: the server's shape of a piece, how it becomes a catalogue entry,
// and the image work done in the browser (downscaling the photo, cutting out the material swatch).

import { type CatalogItem, type FurnitureCategory, type FurnitureShape, STUDIO_TYPE_PREFIX } from '@shared/furniture';

export type StudioPiece = {
    id: string;
    name: string;
    category: FurnitureCategory;
    shape: FurnitureShape;
    width: number;
    depth: number;
    color: string | null;
    against_wall: boolean;
    material: string;
    swatch: string | null;
    /** Null for pieces made without a photo (through MCP, from a description). */
    thumbnail: string | null;
    creator_name: string | null;
    created_at: number;
    /** Taken out of the library by its maker; plans that use it still draw it. */
    deleted: boolean;
    mine: boolean;
    can_edit: boolean;
};

/** What Claude made of a photo; every field can be corrected before saving. */
export type StudioSuggestion = Pick<
    StudioPiece,
    'name' | 'category' | 'shape' | 'width' | 'depth' | 'against_wall' | 'material'
> & { color: string; swatch: SwatchBox };

/** A square on the photo: centre as fractions of its width and height, side as a fraction of the shorter side. */
export type SwatchBox = { x: number; y: number; size: number };

export const DEFAULT_SWATCH: SwatchBox = { x: 0.5, y: 0.5, size: 0.2 };

/** Rugs lie flat: drawn under everything and picked last. */
const FLAT_SHAPES: FurnitureShape[] = ['rug', 'roundRug', 'organicRug'];

export const studioType = (id: string) => `${STUDIO_TYPE_PREFIX}${id}`;

export const toCatalogItem = (p: StudioPiece): CatalogItem => ({
    type: studioType(p.id),
    category: p.category,
    shape: p.shape,
    width: p.width,
    depth: p.depth,
    againstWall: p.against_wall,
    flat: FLAT_SHAPES.includes(p.shape),
    name: p.name,
    color: p.color ?? undefined,
    swatch: p.swatch ?? undefined,
    retired: p.deleted,
});

/** How many cm of the plan one tile of a swatch covers. */
export const SWATCH_TILE_CM = 45;

const loadImage = (src: string) =>
    new Promise<HTMLImageElement>((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error('Could not read the image'));
        img.src = src;
    });

const canvasOf = (w: number, h: number) => {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    return { canvas, ctx: canvas.getContext('2d') as CanvasRenderingContext2D };
};

/** The image scaled to fit `max` pixels on its longer side, as a JPEG data: URL. */
const scaled = (img: HTMLImageElement, max: number, quality: number) => {
    const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * k));
    const h = Math.max(1, Math.round(img.naturalHeight * k));
    const { canvas, ctx } = canvasOf(w, h);
    // JPEG has no transparency: put PNG cut-outs on white, as a product photo would be.
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    return canvas.toDataURL('image/jpeg', quality);
};

/** A picked file as the photo to analyse and keep (1024 px) and a thumbnail for the library (240 px). */
export const preparePhoto = async (file: File): Promise<{ photo: string; thumbnail: string }> => {
    const url = URL.createObjectURL(file);
    try {
        const img = await loadImage(url);
        return { photo: scaled(img, 1024, 0.82), thumbnail: scaled(img, 240, 0.75) };
    } finally {
        URL.revokeObjectURL(url);
    }
};

/** The swatch box cut out of the photo as a 160 px JPEG square, to tile as the piece's fill. */
export const cutSwatch = async (photo: string, box: SwatchBox): Promise<string> => {
    const img = await loadImage(photo);
    const w = img.naturalWidth;
    const h = img.naturalHeight;
    const side = Math.max(8, Math.min(w, h, box.size * Math.min(w, h)));
    const sx = Math.min(w - side, Math.max(0, box.x * w - side / 2));
    const sy = Math.min(h - side, Math.max(0, box.y * h - side / 2));
    const { canvas, ctx } = canvasOf(160, 160);
    ctx.drawImage(img, sx, sy, side, side, 0, 0, 160, 160);
    return canvas.toDataURL('image/jpeg', 0.8);
};
