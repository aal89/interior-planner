import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { type FurnitureShape, SHAPE_HEIGHT } from '../../../shared/furniture';
import type { FurnitureModel, HqModelInfo } from '../../../shared/furniture-models';
import config from '../config';
import { getStudioFurniture, type StudioFurniture, setStudioHqModel } from '../db/data/studioFurniture';
import { findUserById } from '../db/data/users';
import { nowSec } from '../utils/time';
import { GlbError, readGlb } from './glb';

// High-quality ("3D HQ") models of Studio furniture: GLB files, usually built in code with Blender's
// Python (bpy) by the AI assistant that makes the piece, in its own sandbox. They come in two ways:
// - from the sandbox: the MCP tools hand out a one-time upload link, and the assistant's Python PUTs
//   the file there, so it never passes through the conversation;
// - from the Studio page: when the sandbox cannot reach this server, the assistant gives the user the
//   file and they upload it on the piece.
// Only a piece's maker or an admin may give it one. Files are kept in the models directory, named after
// the piece and their content, so a new upload is a new URL and browsers may cache each file for good.

/** Every plan with the piece downloads the file: keep it small enough for a room full of furniture. */
export const MAX_HQ_MODEL_BYTES = 15 * 1024 * 1024;
export const MAX_HQ_TRIANGLES = 300_000;
/** Larger textures can run a phone's or a laptop's graphics memory out on their own. */
export const MAX_TEXTURE_PX = 4096;
const TICKET_MINUTES = 60;

type Ticket = { pieceId: string; userId: string; expires: number };
const tickets = new Map<string, Ticket>();

/** Whether a user may give a piece a model (or take it away): its maker, or an admin. */
export const mayChangePiece = (userId: string, piece: Pick<StudioFurniture, 'user_id'>) => {
    const user = findUserById(userId);
    return !!user && !user.banned && (piece.user_id === userId || user.role === 'admin');
};

/** A one-time link for uploading a piece's high-quality model, valid for an hour. */
export const createUploadTicket = (pieceId: string, userId: string) => {
    const now = Date.now();
    for (const [token, t] of tickets) if (t.expires < now) tickets.delete(token);
    const token = randomBytes(24).toString('base64url');
    tickets.set(token, { pieceId, userId, expires: now + TICKET_MINUTES * 60_000 });
    return { token, expiresInMinutes: TICKET_MINUTES };
};

export const modelsDir = () => config.get('storage.modelsDir');

export const FILE_NAME = /^[0-9a-f-]{36}-[0-9a-f]{16}\.glb$/;

/** How tall a piece is: its own height, else the top of its model, else the usual height of its shape. */
export const studioPieceHeight = (p: { height: number | null; model: FurnitureModel | null; shape: string }) =>
    p.height ?? p.model?.height ?? SHAPE_HEIGHT[p.shape as FurnitureShape];

export type UploadResult =
    | { ok: true; info: HqModelInfo; warnings: string[]; piece: string }
    | { ok: false; status: number; message: string };

/** Size differences the fitting hides, but which mean the model or the piece's size is off. */
export const sizeWarnings = (
    info: Pick<HqModelInfo, 'width' | 'depth' | 'height'>,
    piece: { width: number; depth: number; height: number },
) => {
    const warnings: string[] = [];
    for (const [label, made, wanted] of [
        ['width (x)', info.width, piece.width],
        ['depth (front to back)', info.depth, piece.depth],
        ['height', info.height, piece.height],
    ] as const) {
        if (Math.abs(made - wanted) > Math.max(2, wanted * 0.08)) {
            warnings.push(
                `Its ${label} is ${made} cm where the piece is ${wanted} cm: it is stretched to fit. Check the model's scale (1 Blender unit = 1 m) and that its front faces -Y in Blender, or correct the piece's size.`,
            );
        }
    }
    return warnings;
};

/** Checks an uploaded GLB, keeps it and gives it to the piece, for a user who may change the piece. */
export const storeHqModel = (pieceId: string, userId: string, file: Uint8Array): UploadResult => {
    const piece = getStudioFurniture(pieceId);
    if (!piece || piece.deleted) return { ok: false, status: 404, message: 'The piece no longer exists.' };
    if (!mayChangePiece(userId, piece)) {
        return { ok: false, status: 403, message: 'Only the maker of this piece can give it a 3D model.' };
    }
    if (file.byteLength > MAX_HQ_MODEL_BYTES) {
        return {
            ok: false,
            status: 413,
            message: `The file is larger than ${MAX_HQ_MODEL_BYTES / 1024 / 1024} MB: decimate it or shrink its textures.`,
        };
    }

    let summary: ReturnType<typeof readGlb>;
    try {
        summary = readGlb(file);
    } catch (err) {
        if (err instanceof GlbError || err instanceof SyntaxError)
            return { ok: false, status: 400, message: err.message };
        throw err;
    }
    if (summary.triangleCount > MAX_HQ_TRIANGLES) {
        return {
            ok: false,
            status: 400,
            message: `It has ${summary.triangleCount} triangles; the most is ${MAX_HQ_TRIANGLES}. Decimate it (20 000 to 100 000 is plenty for furniture).`,
        };
    }
    const tooLarge = summary.images.find((i) => i && (i.width > MAX_TEXTURE_PX || i.height > MAX_TEXTURE_PX));
    if (tooLarge) {
        return {
            ok: false,
            status: 400,
            message: `A texture is ${tooLarge.width} × ${tooLarge.height} px; the most is ${MAX_TEXTURE_PX} px on a side. Scale it down (1024 px is usually plenty).`,
        };
    }

    const round = (v: number) => Math.round(v * 10) / 10;
    const info: HqModelInfo = {
        width: round(summary.max[0] - summary.min[0]),
        depth: round(summary.max[1] - summary.min[1]),
        height: round(summary.max[2] - summary.min[2]),
        triangles: summary.triangleCount,
        materials: summary.materials,
        textures: summary.textures,
        bytes: file.byteLength,
        uploaded_at: nowSec(),
        uploaded_by: findUserById(userId)?.name ?? null,
    };
    const warnings = sizeWarnings(info, { width: piece.width, depth: piece.depth, height: studioPieceHeight(piece) });
    if (Math.abs(summary.min[2]) > 2) {
        warnings.push(
            `Its bottom is ${round(summary.min[2])} cm from the floor (z = 0 in Blender): it is set on the floor.`,
        );
    }
    if (info.triangles > 100_000) {
        warnings.push(`${info.triangles} triangles is heavy for a plan full of furniture: aim for under 100 000.`);
    }
    if (summary.textured.length) {
        warnings.push(
            `${summary.textured.join(', ')} take their colour from an image texture. The 3D view shows it; get_furniture's flat picture cannot, and draws them hatched. Nothing to fix for that.`,
        );
    }
    if (summary.detailMaps.length) {
        warnings.push(
            `Detail maps: ${summary.detailMaps.map((d) => `${d.material} (${d.maps.join(', ')})`).join('; ')}. The 3D view shows them; get_furniture's flat picture cannot. Nothing to fix for that.`,
        );
    }
    if (summary.plainWhite.length) {
        warnings.push(
            `${summary.plainWhite.join(', ')} came out plain white. Procedural textures (noise, wave, …) are not exported to GLB: set the base colour directly, or bake the texture to an image. Ignore this if it really is white.`,
        );
    }

    const name = `${piece.id}-${createHash('sha256').update(file).digest('hex').slice(0, 16)}.glb`;
    const dir = modelsDir();
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, name), file);
    if (piece.hq_model && piece.hq_model !== name) rmSync(path.join(dir, piece.hq_model), { force: true });
    setStudioHqModel(piece.id, name, info);
    return { ok: true, info, warnings, piece: piece.name };
};

/** Takes an upload sent to a one-time link. */
export const receiveUpload = (token: string, file: Uint8Array): UploadResult => {
    const ticket = tickets.get(token);
    if (!ticket || ticket.expires < Date.now()) {
        return {
            ok: false,
            status: 404,
            message: 'This upload link is unknown or has expired: get a new one with get_model_upload_link.',
        };
    }
    const result = storeHqModel(ticket.pieceId, ticket.userId, file);
    // A link is spent once a model is in; after a rejected file it can be tried again.
    if (result.ok) tickets.delete(token);
    return result;
};

/** Takes a piece's high-quality model away (and its file). */
export const removeHqModel = (pieceId: string) => {
    const piece = getStudioFurniture(pieceId);
    if (piece?.hq_model) rmSync(path.join(modelsDir(), piece.hq_model), { force: true });
    setStudioHqModel(pieceId, null, null);
};
