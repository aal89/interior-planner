import type { NextFunction, Request, Response } from 'express';
import { isBlockedByRule, isDutchOnly, noteBlocked, noteVisit, verdictFor } from '../services/firewall';
import { parseAddress } from '../utils/ipRanges';

// req.ip is the visitor's address as the one reverse proxy in front of the app reports it (app.ts
// trusts exactly one hop, so a forged X-Forwarded-For does not count).
const addressOf = (req: Request) => (req.ip ? parseAddress(req.ip) : null);

const refuse = (req: Request, res: Response) => {
    noteBlocked(req.ip ?? 'unknown');
    res.status(403);
    if (req.path.startsWith('/api/')) return res.json({ ok: false, message: 'Forbidden' });
    return res.type('text/plain').send('403 Forbidden');
};

/**
 * Notes every visit for the admin's Firewall page, and turns away the addresses an admin blocked, from
 * everything: the MCP endpoint and one-time links too.
 */
export const firewallMiddleware = (req: Request, res: Response, next: NextFunction) => {
    noteVisit(req.ip ?? 'unknown', req.path);
    const address = addressOf(req);
    return address && isBlockedByRule(address) ? refuse(req, res) : next();
};

/**
 * Paths left open while the site is limited to the Netherlands, besides the MCP endpoint and its
 * OAuth server (mounted before this middleware in app.ts): uploads of 3D HQ models and drawings through
 * a one-time link, which come from wherever the AI assistant runs its code.
 */
const OPEN_PATHS = [/^\/api\/studio\/hq-models\/[^/]+$/, /^\/api\/drawings\/[^/]+$/];

/** Turns away visitors from outside the Netherlands with 403 Forbidden, while the admin has that on. */
export const dutchOnlyMiddleware = (req: Request, res: Response, next: NextFunction) => {
    if (!isDutchOnly() || OPEN_PATHS.some((p) => p.test(req.path))) return next();
    const address = addressOf(req);
    // Blocked addresses never get here: firewallMiddleware comes first.
    return address && verdictFor(address) !== 'abroad' ? next() : refuse(req, res);
};
