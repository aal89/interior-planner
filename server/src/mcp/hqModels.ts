import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { type FurnitureShape, SHAPE_HEIGHT } from '../../../shared/furniture';
import type { FurnitureModel, HqModelInfo } from '../../../shared/furniture-models';
import config from '../config';
import { getStudioFurniture, setStudioHqModel } from '../db/data/studioFurniture';
import { findUserById } from '../db/data/users';
import { nowSec } from '../utils/time';
import { GlbError, readGlb } from './glb';

// High-quality models of Studio furniture: GLB files an admin makes in Blender (with an AI assistant
// driving it) and uploads. The assistant asks for an upload link with the MCP tool prepare_hq_model;
// Blender's Python then PUTs the exported file there, so the file never passes through the assistant.
// Files are kept in the models directory, named after the piece and their content, so a new upload is
// a new URL and browsers may cache each file for good.

/** Large enough for a well-textured piece; a browser has to download it for every plan it is in. */
export const MAX_HQ_MODEL_BYTES = 40 * 1024 * 1024;
const TICKET_MINUTES = 60;

type Ticket = { pieceId: string; userId: string; expires: number };
const tickets = new Map<string, Ticket>();

/** A one-time link for uploading a piece's high-quality model, valid for an hour. */
export const createUploadTicket = (pieceId: string, userId: string) => {
    const now = Date.now();
    for (const [token, t] of tickets) if (t.expires < now) tickets.delete(token);
    const token = randomBytes(24).toString('base64url');
    tickets.set(token, { pieceId, userId, expires: now + TICKET_MINUTES * 60_000 });
    return { token, expiresInMinutes: TICKET_MINUTES };
};

/** How tall a piece is: its own height, else the top of its model, else the usual height of its shape. */
export const studioPieceHeight = (p: { height: number | null; model: FurnitureModel | null; shape: string }) =>
    p.height ?? p.model?.height ?? SHAPE_HEIGHT[p.shape as FurnitureShape];

export const modelsDir = () => config.get('storage.modelsDir');

export const FILE_NAME = /^[0-9a-f-]{36}-[0-9a-f]{16}\.glb$/;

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
                `Its ${label} is ${made} cm where the piece is ${wanted} cm: it is stretched to fit. Check the model's scale (1 Blender unit = 1 m) and that it faces -Y in Blender, or correct the piece's size.`,
            );
        }
    }
    return warnings;
};

/** Takes an uploaded GLB for the ticket: checks it, keeps it and gives it to the piece. */
export const receiveUpload = (token: string, file: Uint8Array): UploadResult => {
    const ticket = tickets.get(token);
    if (!ticket || ticket.expires < Date.now()) {
        return {
            ok: false,
            status: 404,
            message: 'This upload link is unknown or has expired: ask for a new one with prepare_hq_model.',
        };
    }
    const user = findUserById(ticket.userId);
    if (!user || user.banned || user.role !== 'admin')
        return { ok: false, status: 403, message: 'Only admins can upload models.' };
    const piece = getStudioFurniture(ticket.pieceId);
    if (!piece) return { ok: false, status: 404, message: 'The piece no longer exists.' };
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
        uploaded_by: user.name,
    };
    const warnings = sizeWarnings(info, { width: piece.width, depth: piece.depth, height: studioPieceHeight(piece) });
    if (Math.abs(summary.min[2]) > 2) {
        warnings.push(
            `Its bottom is ${round(summary.min[2])} cm from the floor (z = 0 in Blender): it is set on the floor.`,
        );
    }
    if (info.triangles > 300_000) {
        warnings.push(
            `${info.triangles} triangles is heavy for a plan full of furniture: aim for under 100 000 (Decimate).`,
        );
    }
    if (file.byteLength > 15 * 1024 * 1024) {
        warnings.push(
            'Over 15 MB: plans with it load slowly. Shrink its textures (1024 px is plenty) or use JPEG/WebP.',
        );
    }

    const name = `${piece.id}-${createHash('sha256').update(file).digest('hex').slice(0, 16)}.glb`;
    const dir = modelsDir();
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, name), file);
    if (piece.hq_model && piece.hq_model !== name) rmSync(path.join(dir, piece.hq_model), { force: true });
    setStudioHqModel(piece.id, name, info);
    tickets.delete(token);
    return { ok: true, info, warnings, piece: piece.name };
};

/** Takes a piece's high-quality model away (and its file). */
export const removeHqModel = (pieceId: string) => {
    const piece = getStudioFurniture(pieceId);
    if (piece?.hq_model) rmSync(path.join(modelsDir(), piece.hq_model), { force: true });
    setStudioHqModel(pieceId, null, null);
};
