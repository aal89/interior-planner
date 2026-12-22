import type { NextFunction, Request, Response } from 'express';
import { isBlocking, noteBlocked, verdictFor } from '../services/ipAccess';
import { parseAddress } from '../utils/ipRanges';

/**
 * Paths left open while the site is limited to the Netherlands, besides the MCP endpoint and its
 * OAuth server (mounted before this middleware in app.ts): uploads of 3D HQ models and drawings through
 * a one-time link, which come from wherever the AI assistant runs its code.
 */
const OPEN_PATHS = [/^\/api\/studio\/hq-models\/[^/]+$/, /^\/api\/drawings\/[^/]+$/];

/**
 * Turns away visitors from outside the Netherlands with 403 Forbidden, while the admin has that on.
 * req.ip is the visitor's address as the one reverse proxy in front of the app reports it (app.ts
 * trusts exactly one hop, so a forged X-Forwarded-For does not count).
 */
export const ipAccessMiddleware = (req: Request, res: Response, next: NextFunction) => {
    if (!isBlocking() || OPEN_PATHS.some((p) => p.test(req.path))) return next();
    const address = req.ip ? parseAddress(req.ip) : null;
    if (address && verdictFor(address) !== 'blocked') return next();

    noteBlocked(req.ip ?? 'unknown', req.path);
    res.status(403);
    if (req.path.startsWith('/api/')) return res.json({ ok: false, message: 'Forbidden' });
    return res.type('text/plain').send('403 Forbidden');
};
