/**
 * Every page of the client, as react-router patterns. The one list behind three things: the client's
 * page view telemetry, the server's allowlist for it, and which addresses the server answers with the app
 * rather than a 404. A page added to client/src/App.tsx must be added here.
 */
export const PAGE_ROUTES = [
    '/',
    '/nl',
    '/en',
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

const segmentsOf = (path: string) => path.split('/').filter(Boolean);

const PATTERNS = PAGE_ROUTES.map(segmentsOf);

/** Whether a pathname is a page of the client; a trailing slash makes no difference, as in the client. */
export const isPagePath = (pathname: string): boolean => {
    const parts = segmentsOf(pathname);
    return PATTERNS.some(
        (pattern) =>
            pattern.length === parts.length &&
            pattern.every((segment, i) => segment.startsWith(':') || segment === parts[i]?.toLowerCase()),
    );
};
