import { ok } from 'node:assert';
import { Router } from 'express';
import {
    createStudioFurniture,
    getStudioFurniture,
    listStudioFurniture,
    removeStudioFurniture,
    type StudioFurnitureFields,
    updateStudioFurniture,
} from '../db/data/studioFurniture';
import { log } from '../log';
import { authMiddleware, type AuthUser } from '../middlewares/auth';
import { FURNITURE_CATEGORIES, FURNITURE_SHAPES } from '../../../shared/furniture';
import { suggestFurniture, VisionError } from '../services/furnitureVision';

export const studioRouter = Router();

const MAX_NAME = 80;
const MAX_MATERIAL = 80;
// Sizes of the base64 data: URLs the client makes (see lib/studio.ts there), with room to spare.
const MAX_PHOTO_CHARS = 700_000;
const MAX_THUMBNAIL_CHARS = 80_000;
const MAX_SWATCH_CHARS = 60_000;

/** Photo analyses per user per hour: each one is a paid call to Claude. */
const ANALYSES_PER_HOUR = 30;
const analyses = new Map<string, number[]>();
const allowAnalysis = (userId: string) => {
    const hourAgo = Date.now() - 3_600_000;
    const recent = (analyses.get(userId) ?? []).filter((t) => t > hourAgo);
    if (recent.length >= ANALYSES_PER_HOUR) {
        analyses.set(userId, recent);
        return false;
    }
    analyses.set(userId, [...recent, Date.now()]);
    return true;
};

const isJpeg = (v: unknown, max: number): v is string =>
    typeof v === 'string' && v.startsWith('data:image/jpeg;base64,') && v.length <= max;

/** The editable fields of a piece, checked, or a message saying what is wrong. */
const checkFields = (body: Record<string, unknown>): StudioFurnitureFields | { message: string } => {
    const { name, category, shape, width, depth, color, against_wall, material, swatch } = body;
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
    return {
        name: name.trim(),
        category: category as string,
        shape: shape as string,
        width: width as number,
        depth: depth as number,
        color: color as string | null,
        against_wall,
        material: material.trim(),
        swatch: swatch as string | null,
    };
};

const mayChange = (user: AuthUser, ownerId: string | null) => user.role === 'admin' || ownerId === user.sub;

// GET /api/studio/furniture: every piece anyone made, newest first, with its maker. Removed pieces are
// included (marked deleted) because plans may still use them; the library leaves them out.
studioRouter.get('/studio/furniture', authMiddleware, (_req, res) => {
    const user = res.locals.user as AuthUser;
    const data = listStudioFurniture().map(({ user_id, ...piece }) => ({
        ...piece,
        mine: user_id === user.sub,
        can_edit: mayChange(user, user_id),
    }));
    return res.json({ ok: true, data });
});

// POST /api/studio/analyze: Claude reads a photo and suggests a name, shape, size, colour and the
// patch that shows its material. The client lets the user correct it all before saving.
studioRouter.post('/studio/analyze', authMiddleware, async (req, res, next) => {
    const user = res.locals.user as AuthUser;
    const { image } = req.body ?? {};
    if (!isJpeg(image, MAX_PHOTO_CHARS)) return res.status(400).json({ ok: false, message: 'image must be a JPEG' });
    if (!allowAnalysis(user.sub)) {
        return res.status(429).json({ ok: false, message: 'Too many photos this hour. Try again later.' });
    }
    const language = String(req.headers['accept-language'] ?? '').startsWith('nl') ? 'nl' : 'en';
    try {
        const suggestion = await suggestFurniture(image.slice('data:image/jpeg;base64,'.length), language);
        return res.json({ ok: true, data: suggestion });
    } catch (err) {
        if (!(err instanceof VisionError)) return next(err);
        log().warn({ err: err.message, reason: err.reason }, 'Furniture photo analysis gave no suggestion');
        const [status, message] = {
            unavailable: [503, 'Photo analysis is not available right now'],
            busy: [429, 'Photo analysis is busy. Try again in a minute.'],
            failed: [502, 'The photo could not be analysed'],
            'not-furniture': [422, 'No furniture was found in this photo'],
        }[err.reason] as [number, string];
        return res.status(status).json({ ok: false, message, reason: err.reason });
    }
});

studioRouter.post('/studio/furniture', authMiddleware, (req, res) => {
    const user = res.locals.user as AuthUser;
    const body = req.body ?? {};
    const fields = checkFields(body);
    if ('message' in fields) return res.status(400).json({ ok: false, message: fields.message });
    if (!isJpeg(body.photo, MAX_PHOTO_CHARS))
        return res.status(400).json({ ok: false, message: 'photo must be a JPEG' });
    if (!isJpeg(body.thumbnail, MAX_THUMBNAIL_CHARS)) {
        return res.status(400).json({ ok: false, message: 'thumbnail must be a small JPEG' });
    }
    const { user_id, ...piece } = createStudioFurniture(user.sub, {
        ...fields,
        photo: body.photo,
        thumbnail: body.thumbnail,
    });
    return res.status(201).json({ ok: true, data: { ...piece, mine: user_id === user.sub, can_edit: true } });
});

// PATCH /api/studio/furniture/:id: all of its editable fields (the photo stays as it is).
studioRouter.patch('/studio/furniture/:id', authMiddleware, (req, res) => {
    ok(req.params.id && typeof req.params.id === 'string');
    const user = res.locals.user as AuthUser;
    const existing = getStudioFurniture(req.params.id);
    if (!existing || existing.deleted) return res.status(404).json({ ok: false, message: 'Furniture not found' });
    if (!mayChange(user, existing.user_id)) {
        return res.status(403).json({ ok: false, message: 'Only its maker can change this piece' });
    }
    const fields = checkFields(req.body ?? {});
    if ('message' in fields) return res.status(400).json({ ok: false, message: fields.message });
    updateStudioFurniture(req.params.id, fields);
    const { user_id, ...piece } = getStudioFurniture(req.params.id)!;
    return res.json({ ok: true, data: { ...piece, mine: user_id === user.sub, can_edit: true } });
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
