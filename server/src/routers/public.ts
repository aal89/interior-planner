import { Router } from 'express';
import { getAllSiteSettings } from '../db/data/siteSettings';

export const publicRouter = Router();

// GET /api/public/health
// Liveness probe for load balancers and uptime checks — no auth, no database work.
publicRouter.get('/public/health', (_req, res) => {
    return res.json({ ok: true, data: { status: 'ok' } });
});

// GET /api/public/features
// Returns the site feature flags the client shell needs before login — no auth required.
// The theme selector renders in the public navbar too, so it cannot sit behind /api/admin/settings.
publicRouter.get('/public/features', (_req, res) => {
    return res.json({ theme_toggle_enabled: getAllSiteSettings().theme_toggle_enabled });
});
