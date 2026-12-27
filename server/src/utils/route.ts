import type { Request } from 'express';
import config from '../config';

// Where links in transactional mail point. PUBLIC_URL wins so mail sent from behind a proxy never
// links to an internal host; otherwise the request's own origin, which is right for local dev.
export const publicOrigin = (req: Request): string => config.get('publicUrl') || `${req.protocol}://${req.get('host')}`;

// The route template a request matched, e.g. '/api/admin/users/:id'.
//
// This is the cardinality boundary for every HTTP metric: attributing on req.url would put one
// timeseries per id and query string into the metrics backend. Anything that did not match
// a named route falls into a literal bucket instead — never the raw URL.
export const routeTemplate = (req: Request): string => {
    const path = req.route?.path;

    if (typeof path === 'string' && path) {
        return `${req.baseUrl}${path}`;
    }

    // The SPA catch-all matches on a RegExp rather than a path string, so every document load for
    // a client-side route lands here. Everything else never matched a route at all.
    return req.route ? 'spa' : 'unmatched';
};
