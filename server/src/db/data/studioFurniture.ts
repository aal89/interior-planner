import { v4 as uuidv4 } from 'uuid';
import { type FurnitureModel, type HqModelInfo, parseModel } from '../../../../shared/furniture-models';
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
    /** What it was made from, to find the original again: a product URL or words (shop, article number); null when not known. */
    source: string | null;
};

/**
 * A piece in 3D: its height (null for the usual height of its shape) and a model of its own (null to
 * draw its shape). Changed apart from the other fields: the Studio page edits those and leaves these.
 */
export type StudioModelFields = {
    height: number | null;
    model: FurnitureModel | null;
};

/** Its high-quality model, when an admin made one: the file (in the models directory) and what it measured. */
export type StudioHqFields = {
    hq_model: string | null;
    hq_model_info: HqModelInfo | null;
};

const parseInfo = (json: string | null): HqModelInfo | null => {
    if (!json) return null;
    try {
        return JSON.parse(json) as HqModelInfo;
    } catch {
        return null;
    }
};

/** A piece as the library lists it: everything but the full photo. */
export type StudioFurniture = StudioFurnitureFields &
    StudioModelFields &
    StudioHqFields & {
        id: string;
        /** Null for pieces made without a photo (through MCP, from a description). */
        thumbnail: string | null;
        user_id: string | null;
        creator_name: string | null;
        created_at: number;
        deleted: boolean;
    };

type Row = Omit<StudioFurniture, 'against_wall' | 'deleted' | 'model' | 'hq_model_info'> & {
    against_wall: number;
    deleted_at: number | null;
    model: string | null;
    hq_model_info: string | null;
};

const COLUMNS = `f.id, f.user_id, u.name AS creator_name, f.name, f.category, f.shape, f.width, f.depth, f.color,
    f.against_wall, f.material, f.swatch, f.finish, f.accent_color, f.source, f.height, f.model, f.hq_model, f.hq_model_info, f.thumbnail, f.created_at,
    f.deleted_at`;

const toPiece = ({ against_wall, deleted_at, model, hq_model_info, ...row }: Row): StudioFurniture => ({
    ...row,
    against_wall: against_wall === 1,
    deleted: deleted_at !== null,
    model: model ? parseModel(model) : null,
    hq_model_info: parseInfo(hq_model_info),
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
                material, swatch, finish, accent_color, source, height, model, thumbnail, photo, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
            fields.source,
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
                against_wall = ?, material = ?, swatch = ?, finish = ?, accent_color = ?, source = ? WHERE id = ?`,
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
            fields.source,
            id,
        );
};

/** A new height and model for a piece, leaving everything else as it is. */
export const updateStudioModel = (id: string, fields: StudioModelFields): void => {
    getDb()
        .prepare('UPDATE studio_furniture SET height = ?, model = ? WHERE id = ?')
        .run(fields.height, fields.model ? JSON.stringify(fields.model) : null, id);
};

/** A new high-quality model for a piece (null to take it away); everything else stays. */
export const setStudioHqModel = (id: string, file: string | null, info: HqModelInfo | null): void => {
    getDb()
        .prepare('UPDATE studio_furniture SET hq_model = ?, hq_model_info = ? WHERE id = ?')
        .run(file, info ? JSON.stringify(info) : null, id);
};

/** The photo a piece was made from (pieces from before the Studio moved to AI assistants), or null. */
export const getStudioPhoto = (id: string): string | null =>
    (getDb().prepare('SELECT photo FROM studio_furniture WHERE id = ?').get(id) as { photo: string | null } | null)
        ?.photo || null;

/** How many plans (of anyone) place a piece of this furniture type. */
export const countPlansUsing = (type: string): number =>
    (
        getDb().prepare('SELECT COUNT(*) AS n FROM plans WHERE instr(data, ?) > 0').get(`"type":"${type}"`) as {
            n: number;
        }
    ).n;

/** Out of the library; plans that use it still draw it. */
export const removeStudioFurniture = (id: string): void => {
    getDb().prepare('UPDATE studio_furniture SET deleted_at = ? WHERE id = ? AND deleted_at IS NULL').run(nowSec(), id);
};

type CatalogRow = Omit<StudioFurnitureFields, 'against_wall'> & {
    height: number | null;
    model: string | null;
    hq_model: string | null;
    hq_model_info: string | null;
    id: string;
    user_id: string | null;
    against_wall: number;
    deleted_at: number | null;
    creator_name: string | null;
};

export type StudioCatalogEntry = StudioFurnitureFields &
    StudioModelFields &
    StudioHqFields & {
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
                    NULL AS swatch, f.finish, f.accent_color, f.source, f.height, f.model, f.hq_model, f.hq_model_info, f.user_id,
                    f.deleted_at,
                    u.name AS creator_name
                 FROM studio_furniture f LEFT JOIN users u ON u.id = f.user_id ORDER BY f.created_at DESC`,
            )
            .all() as CatalogRow[]
    ).map(({ against_wall, deleted_at, model, hq_model_info, ...row }) => ({
        ...row,
        against_wall: against_wall === 1,
        deleted: deleted_at !== null,
        model: model ? parseModel(model) : null,
        hq_model_info: parseInfo(hq_model_info),
    }));
