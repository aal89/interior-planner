import { ok } from 'node:assert';
import { Router } from 'express';
import { STUDIO_TYPE_PREFIX } from '../../../shared/furniture';
import { hqModelUrl } from '../../../shared/furniture-models';
import { getSharedPlan, getSharedPlanRevision, sharePlan, type SharedPlan, unsharePlan } from '../db/data/projects';
import { getStudioFurniture } from '../db/data/studioFurniture';
import { authMiddleware, type AuthUser } from '../middlewares/auth';

// View-only links: a plan's owner turns one on (or off) for a plan, and whoever has the link sees the
// plan in 2D and 3D at /view/:token, without an account and without being able to change it. Meant for
// clients, and for looking at a plan on a phone, where the editor does not fit.

export const sharingRouter = Router();

/** Tokens are 32 base64url characters (24 random bytes); anything else is not worth a query. */
const TOKEN = /^[A-Za-z0-9_-]{32}$/;

const parseJson = (text: string | null): unknown => {
    if (text === null) return null;
    try {
        return JSON.parse(text);
    } catch {
        return null;
    }
};

/**
 * The plan's view settings without its presentation sheet: the sheet holds the designer's logo and
 * texts for print, which the view-only page does not show.
 */
const viewSettings = (settings: string | null) => {
    const parsed = parseJson(settings);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null;
    const { sheet: _sheet, ...rest } = parsed as Record<string, unknown>;
    return rest;
};

/**
 * The Studio pieces the plan uses, as the client's catalogue needs them to draw them. Without who made
 * them or their photo: the viewer may be anyone.
 */
const studioPiecesOf = (data: unknown) => {
    const furniture = (data as { furniture?: unknown } | null)?.furniture;
    const ids = new Set<string>();
    if (Array.isArray(furniture)) {
        for (const item of furniture) {
            const type = (item as { type?: unknown } | null)?.type;
            if (typeof type === 'string' && type.startsWith(STUDIO_TYPE_PREFIX)) {
                ids.add(type.slice(STUDIO_TYPE_PREFIX.length));
            }
        }
    }
    return [...ids].flatMap((id) => {
        const piece = getStudioFurniture(id);
        if (!piece) return [];
        const { user_id: _user, hq_model, thumbnail: _thumbnail, creator_name: _creator, ...rest } = piece;
        return [
            {
                ...rest,
                hq_model_url: hq_model ? hqModelUrl(hq_model) : null,
                thumbnail: null,
                creator_name: null,
                mine: false,
                can_edit: false,
            },
        ];
    });
};

const forViewer = (plan: SharedPlan) => {
    const data = parseJson(plan.data);
    return {
        name: plan.name,
        project_name: plan.project_name,
        data,
        revision: plan.revision,
        settings: viewSettings(plan.settings),
        settings_revision: plan.settings_revision,
        updated_at: plan.updated_at,
        studio: studioPiecesOf(data),
    };
};

// POST /api/plans/:id/share: turns the plan's view-only link on (or keeps the one it has) and returns
// its token. The link itself is /view/<token> on the app's own origin.
sharingRouter.post('/plans/:id/share', authMiddleware, (req, res) => {
    ok(req.params.id && typeof req.params.id === 'string');
    const user = res.locals.user as AuthUser;
    const token = sharePlan(req.params.id, user.sub);
    if (!token) return res.status(404).json({ ok: false, message: 'Plan not found' });
    return res.json({ ok: true, data: { share_token: token } });
});

// DELETE /api/plans/:id/share: turns the link off; whoever has it can no longer open the plan.
sharingRouter.delete('/plans/:id/share', authMiddleware, (req, res) => {
    ok(req.params.id && typeof req.params.id === 'string');
    const user = res.locals.user as AuthUser;
    if (!unsharePlan(req.params.id, user.sub)) return res.status(404).json({ ok: false, message: 'Plan not found' });
    return res.status(204).send();
});

// GET /api/shared/:token: a shared plan, for anyone with its link. No login: the token is the
// permission. Its reference drawing and presentation sheet are left out.
sharingRouter.get('/shared/:token', (req, res) => {
    const token = req.params.token;
    const plan = typeof token === 'string' && TOKEN.test(token) ? getSharedPlan(token) : null;
    res.set('Cache-Control', 'no-store');
    res.set('X-Robots-Tag', 'noindex');
    if (!plan) return res.status(404).json({ ok: false, message: 'This link does not work (anymore)' });
    return res.json({ ok: true, data: forViewer(plan) });
});

// GET /api/shared/:token/revision: cheap enough for an open view-only page to poll, so it shows the
// designer's changes as they make them.
sharingRouter.get('/shared/:token/revision', (req, res) => {
    const token = req.params.token;
    const revisions = typeof token === 'string' && TOKEN.test(token) ? getSharedPlanRevision(token) : null;
    res.set('Cache-Control', 'no-store');
    if (revisions === null) return res.status(404).json({ ok: false, message: 'This link does not work (anymore)' });
    return res.json({ ok: true, data: revisions });
});
