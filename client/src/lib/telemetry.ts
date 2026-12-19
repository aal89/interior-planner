import { matchRoutes } from 'react-router-dom';
import { storageKey } from '@/lib/app';
import { http } from '@/lib/http';

// Anonymous, per-tab usage telemetry.
//
// The server keeps no session state — elapsed time is computed here and reported — so everything
// below lives in sessionStorage, which dies with the tab. That is the point: this measures a
// visit, not a person. The correlation id in localStorage is explicitly not reused for it; that
// one survives until logout and is effectively a permanent device id.

const SESSION_ID_KEY = storageKey('session_id');
const STARTED_AT_KEY = storageKey('session_started_at');
const PAGE_VIEWS_KEY = storageKey('session_page_views');
const ENDED_KEY = storageKey('session_ended');

// One heartbeat per visible minute. They sum to engaged time even when the end beacon never
// arrives, which happens routinely on mobile where the tab is killed without firing anything.
export const SESSION_HEARTBEAT_MS = 60_000;

// Mirror of ALLOWED_ROUTES in server/src/routers/telemetry.ts — keep both in sync. Anything not on
// this list is rejected there, so a page added to App.tsx without being added here reports nothing.
const ROUTE_PATTERNS = [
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
];

const routeObjects = ROUTE_PATTERNS.map((path) => ({ path }));

// The pattern a pathname belongs to, or null when it is not a page we count.
//
// The concrete pathname is never what gets reported: '/dashboard/users/42' would
// become one metric timeseries per user id. matchRoutes ranks the patterns
// itself, so the most specific one wins regardless of the order they are listed in above.
export const routePatternOf = (pathname: string): string | null =>
    matchRoutes(routeObjects, pathname)?.[0]?.route.path ?? null;

const sessionId = (): string => {
    const existing = sessionStorage.getItem(SESSION_ID_KEY);
    if (existing) {
        return existing;
    }

    const id = crypto.randomUUID();
    sessionStorage.setItem(SESSION_ID_KEY, id);
    sessionStorage.setItem(STARTED_AT_KEY, String(Date.now()));
    sessionStorage.setItem(PAGE_VIEWS_KEY, '0');
    return id;
};

// An end has already been reported for this tab — a reload fires pagehide too, and so does
// switching away and coming back. The next page view starts a fresh session rather than continuing
// one whose duration is already in the histogram, so the segments never overlap and still add up
// to the whole visit.
const rollSessionIfEnded = (): void => {
    if (sessionStorage.getItem(ENDED_KEY) !== '1') {
        return;
    }

    sessionStorage.removeItem(SESSION_ID_KEY);
    sessionStorage.removeItem(ENDED_KEY);
};

const elapsedSeconds = (): number => {
    const startedAt = Number(sessionStorage.getItem(STARTED_AT_KEY));
    return startedAt > 0 ? Math.round((Date.now() - startedAt) / 1000) : 0;
};

const countPageView = (): number => {
    const current = Number(sessionStorage.getItem(PAGE_VIEWS_KEY));
    const next = Number.isInteger(current) && current > 0 ? current + 1 : 1;
    sessionStorage.setItem(PAGE_VIEWS_KEY, String(next));
    return next;
};

// Telemetry never surfaces to the user: an offline tab or a blocking extension is not an error
// worth a toast, and the response carries nothing anyone is waiting for.
const send = (url: string, body: unknown): void => {
    http.post(url, body).catch(() => undefined);
};

export const reportPageView = (route: string, authenticated: boolean, lang: string): void => {
    rollSessionIfEnded();

    const id = sessionId();
    countPageView();
    send('/api/telemetry/page-view', { sessionId: id, route, authenticated, lang });
};

export const reportSessionHeartbeat = (authenticated: boolean): void =>
    send('/api/telemetry/session', { sessionId: sessionId(), event: 'heartbeat', authenticated });

export const reportSessionEnd = (authenticated: boolean): void => {
    // pagehide and visibilitychange both fire more than once per visit — switching tabs is not
    // leaving. Reporting each one would put several observations in the duration histogram for a
    // single session, so the end is sent once; a later navigation rolls a fresh session and until
    // then the heartbeat is what keeps counting.
    if (sessionStorage.getItem(ENDED_KEY) === '1') {
        return;
    }

    const pageViews = Number(sessionStorage.getItem(PAGE_VIEWS_KEY));
    if (!pageViews) {
        return; // nothing was ever reported for this tab, so there is no session to end
    }

    // Built before the tab is marked ended, so it still reports the session that is closing.
    const body = JSON.stringify({
        sessionId: sessionId(),
        event: 'end',
        authenticated,
        durationSeconds: elapsedSeconds(),
        pageViews,
    });

    sessionStorage.setItem(ENDED_KEY, '1');

    // The one call in the client that does not go through lib/http.ts. A fetch started from a
    // pagehide handler is cancelled when the document goes away; sendBeacon is the only request
    // the browser promises to flush. It cannot carry the auth, language or correlation headers the
    // wrapper adds — this endpoint is unauthenticated and needs none of them.
    navigator.sendBeacon('/api/telemetry/session', new Blob([body], { type: 'application/json' }));
};
