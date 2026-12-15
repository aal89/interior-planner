import { v4 as uuidv4 } from 'uuid';
import { type FurnitureModel, parseModel } from '../../../../shared/furniture-models';
import { nowSec } from '../../utils/time';
import { getDb } from '../sqlite';

// Studio furniture is shared: anyone logged in can list and place every piece. Only its maker (or an
// admin) can change or remove it, and removing only hides it from the library.

export type StudioFurnitureFields = {
    name: string;
    category: string;
    shape: string;
    width: number;
    depth: number;
    color: string | null;
    against_wall: boolean;
    material: string;
    /** A material sample cut from a photo (pieces made before the Studio moved to AI assistants). */
    swatch: string | null;
    /** A finish drawn in its colour (shared/materials.ts), or null. */
    finish: string | null;
    accent_color: string | null;
};

/**
 * A piece in 3D: its height (null for the usual height of its shape) and a model of its own (null to
 * draw its shape). Changed apart from the other fields: the Studio page edits those and leaves these.
 */
export type StudioModelFields = {
    height: number | null;
    model: FurnitureModel | null;
};

/** A piece as the library lists it: everything but the full photo. */
export type StudioFurniture = StudioFurnitureFields &
    StudioModelFields & {
        id: string;
        /** Null for pieces made without a photo (through MCP, from a description). */
        thumbnail: string | null;
        user_id: string | null;
        creator_name: string | null;
        created_at: number;
        deleted: boolean;
    };

type Row = Omit<StudioFurniture, 'against_wall' | 'deleted' | 'model'> & {
    against_wall: number;
    deleted_at: number | null;
    model: string | null;
};

const COLUMNS = `f.id, f.user_id, u.name AS creator_name, f.name, f.category, f.shape, f.width, f.depth, f.color,
    f.against_wall, f.material, f.swatch, f.finish, f.accent_color, f.height, f.model, f.thumbnail, f.created_at,
    f.deleted_at`;

const toPiece = ({ against_wall, deleted_at, model, ...row }: Row): StudioFurniture => ({
    ...row,
    against_wall: against_wall === 1,
    deleted: deleted_at !== null,
    model: model ? parseModel(model) : null,
});

/** Every piece, newest first, including removed ones: plans may still use those. */
export const listStudioFurniture = (): StudioFurniture[] =>
    (
        getDb()
            .prepare(
                `SELECT ${COLUMNS} FROM studio_furniture f LEFT JOIN users u ON u.id = f.user_id
                 ORDER BY f.created_at DESC`,
            )
            .all() as Row[]
    ).map(toPiece);

export const getStudioFurniture = (id: string): StudioFurniture | null => {
    const row = getDb()
        .prepare(`SELECT ${COLUMNS} FROM studio_furniture f LEFT JOIN users u ON u.id = f.user_id WHERE f.id = ?`)
        .get(id) as Row | null;
    return row ? toPiece(row) : null;
};

export const createStudioFurniture = (
    userId: string,
    fields: StudioFurnitureFields & StudioModelFields & { thumbnail: string | null; photo: string | null },
): StudioFurniture => {
    const id = uuidv4();
    getDb()
        .prepare(
            `INSERT INTO studio_furniture (id, user_id, name, category, shape, width, depth, color, against_wall,
                material, swatch, finish, accent_color, height, model, thumbnail, photo, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
            id,
            userId,
            fields.name,
            fields.category,
            fields.shape,
            fields.width,
            fields.depth,
            fields.color,
            fields.against_wall ? 1 : 0,
            fields.material,
            fields.swatch,
            fields.finish,
            fields.accent_color,
            fields.height,
            fields.model ? JSON.stringify(fields.model) : null,
            fields.thumbnail,
            fields.photo,
            nowSec(),
        );
    return getStudioFurniture(id) as StudioFurniture;
};

export const updateStudioFurniture = (id: string, fields: StudioFurnitureFields): void => {
    getDb()
        .prepare(
            `UPDATE studio_furniture SET name = ?, category = ?, shape = ?, width = ?, depth = ?, color = ?,
                against_wall = ?, material = ?, swatch = ?, finish = ?, accent_color = ? WHERE id = ?`,
        )
        .run(
            fields.name,
            fields.category,
            fields.shape,
            fields.width,
            fields.depth,
            fields.color,
            fields.against_wall ? 1 : 0,
            fields.material,
            fields.swatch,
            fields.finish,
            fields.accent_color,
            id,
        );
};

/** A new height and model for a piece, leaving everything else as it is. */
export const updateStudioModel = (id: string, fields: StudioModelFields): void => {
    getDb()
        .prepare('UPDATE studio_furniture SET height = ?, model = ? WHERE id = ?')
        .run(fields.height, fields.model ? JSON.stringify(fields.model) : null, id);
};

/** Out of the library; plans that use it still draw it. */
export const removeStudioFurniture = (id: string): void => {
    getDb().prepare('UPDATE studio_furniture SET deleted_at = ? WHERE id = ? AND deleted_at IS NULL').run(nowSec(), id);
};

type CatalogRow = Omit<StudioFurnitureFields, 'against_wall'> & {
    height: number | null;
    model: string | null;
    id: string;
    user_id: string | null;
    against_wall: number;
    deleted_at: number | null;
    creator_name: string | null;
};

export type StudioCatalogEntry = StudioFurnitureFields &
    StudioModelFields & {
        id: string;
        user_id: string | null;
        deleted: boolean;
        creator_name: string | null;
    };

/** Every piece without its images: what the server needs to place and describe furniture. */
export const listStudioCatalog = (): StudioCatalogEntry[] =>
    (
        getDb()
            .prepare(
                `SELECT f.id, f.name, f.category, f.shape, f.width, f.depth, f.color, f.against_wall, f.material,
                    NULL AS swatch, f.finish, f.accent_color, f.height, f.model, f.user_id, f.deleted_at,
                    u.name AS creator_name
                 FROM studio_furniture f LEFT JOIN users u ON u.id = f.user_id ORDER BY f.created_at DESC`,
            )
            .all() as CatalogRow[]
    ).map(({ against_wall, deleted_at, model, ...row }) => ({
        ...row,
        against_wall: against_wall === 1,
        deleted: deleted_at !== null,
        model: model ? parseModel(model) : null,
    }));
