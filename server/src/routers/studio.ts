import { ok } from 'node:assert';
import path from 'node:path';
import express, { Router } from 'express';
import {
    getStudioFurniture,
    type StudioFurniture,
    listStudioFurniture,
    removeStudioFurniture,
    type StudioFurnitureFields,
    updateStudioFurniture,
    updateStudioModel,
} from '../db/data/studioFurniture';
import { authMiddleware, type AuthUser } from '../middlewares/auth';
import { FURNITURE_CATEGORIES, FURNITURE_SHAPES } from '../../../shared/furniture';
import { hqModelUrl } from '../../../shared/furniture-models';
import { isFinish } from '../../../shared/materials';
import {
    FILE_NAME,
    MAX_HQ_MODEL_BYTES,
    mayChangePiece,
    modelsDir,
    receiveUpload,
    removeHqModel,
    storeHqModel,
} from '../mcp/hqModels';

export const studioRouter = Router();

const MAX_NAME = 80;
const MAX_MATERIAL = 80;
const MAX_SOURCE = 500;
// The size of a swatch's base64 data: URL, with room to spare.
const MAX_SWATCH_CHARS = 60_000;

const isJpeg = (v: unknown, max: number): v is string =>
    typeof v === 'string' && v.startsWith('data:image/jpeg;base64,') && v.length <= max;

/** The editable fields of a piece, checked, or a message saying what is wrong. */
const checkFields = (body: Record<string, unknown>): StudioFurnitureFields | { message: string } => {
    const { name, category, shape, width, depth, color, against_wall, material, swatch, finish, accent_color, source } =
        body;
    if (typeof name !== 'string' || !name.trim()) return { message: 'name is required' };
    if (name.trim().length > MAX_NAME) return { message: `name must be ${MAX_NAME} characters or fewer` };
    if (!(FURNITURE_CATEGORIES as readonly unknown[]).includes(category)) return { message: 'category is not known' };
    if (!(FURNITURE_SHAPES as unknown[]).includes(shape)) return { message: 'shape is not known' };
    for (const [key, v] of [
        ['width', width],
        ['depth', depth],
    ] as const) {
        if (typeof v !== 'number' || !Number.isInteger(v) || v < 10 || v > 1000) {
            return { message: `${key} must be a whole number of cm from 10 to 1000` };
        }
    }
    if (color !== null && !(typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color))) {
        return { message: 'color must be #rrggbb or null' };
    }
    if (typeof against_wall !== 'boolean') return { message: 'against_wall must be true or false' };
    if (typeof material !== 'string' || material.trim().length > MAX_MATERIAL) {
        return { message: `material must be ${MAX_MATERIAL} characters or fewer` };
    }
    if (swatch !== null && !isJpeg(swatch, MAX_SWATCH_CHARS)) return { message: 'swatch must be a small JPEG or null' };
    if (finish != null && !isFinish(finish)) return { message: 'finish is not known' };
    if (accent_color != null && !(typeof accent_color === 'string' && /^#[0-9a-f]{6}$/i.test(accent_color))) {
        return { message: 'accent_color must be #rrggbb or null' };
    }
    if (source !== null && !(typeof source === 'string' && source.trim().length <= MAX_SOURCE)) {
        return { message: `source must be ${MAX_SOURCE} characters or fewer, or null` };
    }
    return {
        name: name.trim(),
        category: category as string,
        shape: shape as string,
        width: width as number,
        depth: depth as number,
        color: color as string | null,
        against_wall,
        material: material.trim(),
        // A piece is drawn in a finish or in its photo sample, not both: the finish wins.
        swatch: finish != null ? null : (swatch as string | null),
        finish: finish ?? null,
        accent_color: finish != null && typeof accent_color === 'string' ? accent_color.toLowerCase() : null,
        source: typeof source === 'string' && source.trim() ? source.trim() : null,
    };
};

const mayChange = (user: AuthUser, ownerId: string | null) => user.role === 'admin' || ownerId === user.sub;

/** A piece as the client gets it: its high-quality model as a URL, and what the user may do with it. */
const forClient = ({ user_id, hq_model, ...piece }: StudioFurniture, user: AuthUser) => ({
    ...piece,
    hq_model_url: hq_model ? hqModelUrl(hq_model) : null,
    mine: user_id === user.sub,
    can_edit: mayChange(user, user_id),
});

// GET /api/studio/furniture: every piece anyone made, newest first, with its maker. Removed pieces are
// included (marked deleted) because plans may still use them; the library leaves them out.
studioRouter.get('/studio/furniture', authMiddleware, (_req, res) => {
    const user = res.locals.user as AuthUser;
    const data = listStudioFurniture().map((piece) => forClient(piece, user));
    return res.json({ ok: true, data });
});

// New pieces are made by the user's AI assistant, through the MCP tool create_furniture.

// PATCH /api/studio/furniture/:id: all of its editable fields (the photo stays as it is, and its source
// when `source` is not sent), and its height when `height` is sent (cm, or null for the usual height of
// its shape). Its 3D model stays as it is: AI assistants make and change those, through MCP.
studioRouter.patch('/studio/furniture/:id', authMiddleware, (req, res) => {
    ok(req.params.id && typeof req.params.id === 'string');
    const user = res.locals.user as AuthUser;
    const existing = getStudioFurniture(req.params.id);
    if (!existing || existing.deleted) return res.status(404).json({ ok: false, message: 'Furniture not found' });
    if (!mayChange(user, existing.user_id)) {
        return res.status(403).json({ ok: false, message: 'Only its maker can change this piece' });
    }
    const fields = checkFields({ source: existing.source, ...(req.body ?? {}) });
    if ('message' in fields) return res.status(400).json({ ok: false, message: fields.message });
    const { height } = req.body ?? {};
    if (height !== undefined && height !== null && !(Number.isInteger(height) && height >= 1 && height <= 400)) {
        return res
            .status(400)
            .json({ ok: false, message: 'height must be a whole number of cm from 1 to 400, or null' });
    }
    updateStudioFurniture(req.params.id, fields);
    if (height !== undefined) updateStudioModel(req.params.id, { height, model: existing.model });
    return res.json({ ok: true, data: forClient(getStudioFurniture(req.params.id)!, user) });
});

// DELETE /api/studio/furniture/:id: takes it out of the library. Plans that use it keep drawing it.
studioRouter.delete('/studio/furniture/:id', authMiddleware, (req, res) => {
    ok(req.params.id && typeof req.params.id === 'string');
    const user = res.locals.user as AuthUser;
    const existing = getStudioFurniture(req.params.id);
    if (!existing || existing.deleted) return res.status(404).json({ ok: false, message: 'Furniture not found' });
    if (!mayChange(user, existing.user_id)) {
        return res.status(403).json({ ok: false, message: 'Only its maker can remove this piece' });
    }
    removeStudioFurniture(req.params.id);
    return res.status(204).send();
});

/** Both upload routes take the GLB as the raw body (not JSON), up to the size limit plus a margin to say so. */
const rawGlb = express.raw({ type: () => true, limit: MAX_HQ_MODEL_BYTES + 1024 * 1024 });

const glbBody = (body: unknown) => (body instanceof Uint8Array && body.byteLength > 0 ? body : null);

// PUT /api/studio/hq-models/:token: a 3D HQ model (GLB) for a piece, sent by Python in the AI
// assistant's sandbox with the one-time link the MCP tools gave it. The token is the authorisation:
// the sandbox has no login. Answers with what the server measured and anything that looks off.
studioRouter.put('/studio/hq-models/:token', rawGlb, (req, res) => {
    ok(typeof req.params.token === 'string');
    const file = glbBody(req.body);
    if (!file) return res.status(400).json({ ok: false, message: 'Send the GLB file as the request body.' });
    const result = receiveUpload(req.params.token, file);
    if (!result.ok) return res.status(result.status).json({ ok: false, message: result.message });
    return res.json({
        ok: true,
        data: {
            piece: result.piece,
            measured: result.info,
            warnings: result.warnings,
            next: 'Call get_furniture to see it as the 3D view draws it.',
        },
    });
});

// POST /api/studio/furniture/:id/hq-model: the same from the Studio page, for when the assistant's
// sandbox could not reach this server and gave the user the file instead. Maker or admin only.
studioRouter.post('/studio/furniture/:id/hq-model', authMiddleware, rawGlb, (req, res) => {
    ok(req.params.id && typeof req.params.id === 'string');
    const user = res.locals.user as AuthUser;
    const file = glbBody(req.body);
    if (!file) return res.status(400).json({ ok: false, message: 'Send the GLB file as the request body.' });
    const result = storeHqModel(req.params.id, user.sub, file);
    if (!result.ok) return res.status(result.status).json({ ok: false, message: result.message });
    return res.json({
        ok: true,
        data: { piece: forClient(getStudioFurniture(req.params.id)!, user), warnings: result.warnings },
    });
});

// DELETE /api/studio/furniture/:id/hq-model: back to the quick model of parts.
studioRouter.delete('/studio/furniture/:id/hq-model', authMiddleware, (req, res) => {
    ok(req.params.id && typeof req.params.id === 'string');
    const user = res.locals.user as AuthUser;
    const existing = getStudioFurniture(req.params.id);
    if (!existing || existing.deleted) return res.status(404).json({ ok: false, message: 'Furniture not found' });
    if (!mayChangePiece(user.sub, existing)) {
        return res.status(403).json({ ok: false, message: 'Only its maker can change this piece' });
    }
    removeHqModel(existing.id);
    return res.json({ ok: true, data: forClient(getStudioFurniture(existing.id)!, user) });
});

// GET /api/studio/models/:file: a high-quality model file. Not behind a login: the 3D view's loader
// fetches it like an image, Studio furniture is shared with everyone anyway, and the name holds a hash
// of the content, so it never changes and may be cached for good.
studioRouter.get('/studio/models/:file', (req, res) => {
    const file = req.params.file;
    if (typeof file !== 'string' || !FILE_NAME.test(file))
        return res.status(404).json({ ok: false, message: 'Not found' });
    res.type('model/gltf-binary');
    res.set('Cache-Control', 'public, max-age=31536000, immutable');
    res.set('X-Content-Type-Options', 'nosniff');
    return res.sendFile(path.resolve(modelsDir(), file), (err) => {
        if (err && !res.headersSent) res.status(404).json({ ok: false, message: 'Not found' });
    });
});
