// Furniture made in the Studio: the server's shape of a piece and how it becomes a catalogue entry.

import { type CatalogItem, type FurnitureCategory, type FurnitureShape, STUDIO_TYPE_PREFIX } from '@shared/furniture';
import { type Finish, finishSwatch } from '@shared/materials';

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
    /** A material sample cut from a photo, from before the Studio moved to AI assistants. */
    swatch: string | null;
    /** The texture it is drawn with, in its colour and accent colour; null for a plain colour. */
    finish: Finish | null;
    accent_color: string | null;
    /** Pieces from before the Studio moved to AI assistants have one; new pieces have none. */
    thumbnail: string | null;
    creator_name: string | null;
    created_at: number;
    /** Taken out of the library by its maker; plans that use it still draw it. */
    deleted: boolean;
    mine: boolean;
    can_edit: boolean;
};

/** Rugs lie flat: drawn under everything and picked last. */
const FLAT_SHAPES: FurnitureShape[] = ['rug', 'roundRug', 'organicRug'];

export const studioType = (id: string) => `${STUDIO_TYPE_PREFIX}${id}`;

/** What a piece's body is filled with: its finish, else its photo sample, else nothing (its colour). */
export const pieceSwatch = (p: Pick<StudioPiece, 'finish' | 'color' | 'accent_color' | 'swatch'>) =>
    p.finish ? finishSwatch(p.finish, p.color ?? '#c8b8a4', p.accent_color) : (p.swatch ?? undefined);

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
    swatch: pieceSwatch(p),
    retired: p.deleted,
});

/** How many cm of the plan one tile of a swatch covers. */
export const SWATCH_TILE_CM = 45;
