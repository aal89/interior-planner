import { Router } from 'express';
import { log } from '../log';
import { recordPageView, recordSessionEnd, recordSessionHeartbeat } from '../metrics';
import { isUUID } from '../utils/string';
import { TimeInMs } from '../TimeInMs';
import { ALLOWED_LANGS } from '../constants';

// The client is a SPA, so a route change never reaches the server: without this endpoint the only
// page view we can see is the initial document load. client/src/lib/telemetry.ts posts here on
// every navigation, on a heartbeat while the tab is visible, and once via sendBeacon when the tab
// goes away.
//
// Both routes are deliberately unauthenticated — the marketing pages are the ones we most want to
// count — which makes every field below attacker-chosen. Nothing is stored and no session state is
// kept server-side; the duration is computed in the browser and we only record what arrives.
export const telemetryRouter = Router();

// Mirror of ROUTE_PATTERNS in client/src/lib/telemetry.ts — keep both in sync.
//
// This allowlist is the security boundary of an open endpoint, not a convenience. `route` becomes
// a metric attribute, so an unbounded value would let anyone create timeseries at will.
// A page missing from this list reports nothing rather than reporting something unbounded.
const ALLOWED_ROUTES = new Set([
    '/',
    '/editor',
    '/login',
    '/signup',
    '/forgot-password',
    '/reset-password',
    '/verified/success',
    '/verified/fail',
    '/dashboard',
    '/dashboard/projects/:id',
    '/dashboard/studio',
    '/dashboard/settings',
    '/dashboard/admin',
    '/plans/:id',
    '/view/:token',
    '/oauth/consent',
]);

const SESSION_EVENTS = ['heartbeat', 'end'];

// A tab genuinely left open for days is real, but the value is client-supplied and a forged one
// would drag the histogram's average out by orders of magnitude. Anything longer is capped rather
// than dropped, so a long visit still lands in the top bucket.
const MAX_SESSION_SECONDS = TimeInMs.Day / TimeInMs.Second;

// Page views are frequent and dull, so this is debug-only. The session id is here and nowhere
// else: it is enough to follow one visit through the logs while investigating, and it must never
// become a metric attribute — it is per-visitor, and metrics are anonymous.
const logTelemetry = (sessionId: string, fields: Record<string, unknown>, message: string): void =>
    log().debug({ sessionId, ...fields }, message);

telemetryRouter.post('/telemetry/page-view', (req, res) => {
    const { sessionId, route, authenticated, lang } = req.body ?? {};

    if (typeof sessionId !== 'string' || !isUUID(sessionId)) {
        return res.status(400).json({ ok: false, message: 'sessionId must be a UUID' });
    }
    if (typeof route !== 'string' || !ALLOWED_ROUTES.has(route)) {
        return res.status(400).json({ ok: false, message: 'route is not a known route pattern' });
    }
    if (typeof authenticated !== 'boolean') {
        return res.status(400).json({ ok: false, message: 'authenticated must be a boolean' });
    }
    if (typeof lang !== 'string' || !(ALLOWED_LANGS as readonly string[]).includes(lang)) {
        return res.status(400).json({ ok: false, message: 'lang is not a supported locale' });
    }

    recordPageView(route, authenticated, lang);
    logTelemetry(sessionId, { route, authenticated, lang }, 'Page view reported');

    return res.status(202).json({ ok: true, data: null });
});

telemetryRouter.post('/telemetry/session', (req, res) => {
    const { sessionId, event, authenticated, durationSeconds, pageViews } = req.body ?? {};

    if (typeof sessionId !== 'string' || !isUUID(sessionId)) {
        return res.status(400).json({ ok: false, message: 'sessionId must be a UUID' });
    }
    if (typeof event !== 'string' || !SESSION_EVENTS.includes(event)) {
        return res.status(400).json({ ok: false, message: 'event must be heartbeat or end' });
    }
    if (typeof authenticated !== 'boolean') {
        return res.status(400).json({ ok: false, message: 'authenticated must be a boolean' });
    }

    if (event === 'heartbeat') {
        recordSessionHeartbeat(authenticated);
        return res.status(202).json({ ok: true, data: null });
    }

    if (typeof durationSeconds !== 'number' || !Number.isFinite(durationSeconds) || durationSeconds < 0) {
        return res.status(400).json({ ok: false, message: 'durationSeconds must be a non-negative number' });
    }
    if (typeof pageViews !== 'number' || !Number.isInteger(pageViews) || pageViews < 1) {
        return res.status(400).json({ ok: false, message: 'pageViews must be a positive integer' });
    }

    const duration = Math.min(durationSeconds, MAX_SESSION_SECONDS);
    recordSessionEnd(duration, authenticated, pageViews === 1);
    logTelemetry(sessionId, { duration, pageViews, authenticated }, 'Session ended');

    return res.status(202).json({ ok: true, data: null });
});
