/**
 * The content pages, for search engines: what each is called in the code and its address per language. The one
 * list behind their routes, language switch, pre-rendered HTML and place in the sitemap. What they say is in
 * client/src/i18n/guides.ts.
 */
export const GUIDE_PATHS = {
    drawFloorPlan: { 'nl-NL': '/plattegrond-tekenen', 'en-US': '/en/draw-floor-plan' },
    importFloorPlan: { 'nl-NL': '/plattegrond-importeren', 'en-US': '/en/import-floor-plan' },
    roomIn3d: { 'nl-NL': '/kamer-inrichten-in-3d', 'en-US': '/en/design-room-in-3d' },
    aiFloorPlan: { 'nl-NL': '/plattegrond-maken-met-ai', 'en-US': '/en/ai-floor-plan' },
    clientPresentation: { 'nl-NL': '/interieurontwerp-presenteren', 'en-US': '/en/interior-design-presentation' },
} as const;

export type GuideId = keyof typeof GUIDE_PATHS;

export const GUIDE_IDS = Object.keys(GUIDE_PATHS) as GuideId[];

/** Every content page in each language, with the file in dist/pages its HTML is in. */
export const GUIDE_PAGES = GUIDE_IDS.flatMap((id) =>
    (['nl-NL', 'en-US'] as const).map((lang) => ({
        id,
        lang,
        path: GUIDE_PATHS[id][lang] as string,
        file: `${id}.${lang.slice(0, 2)}.html`,
    })),
);

/** The privacy and cookie statement (client/src/i18n/privacy.ts), per language. */
export const PRIVACY_PATHS = { 'nl-NL': '/privacy', 'en-US': '/en/privacy' } as const;

/**
 * Every page of the client, as react-router patterns. The one list behind three things: the client's
 * page view telemetry, the server's allowlist for it, and which addresses the server answers with the app
 * rather than a 404. A page added to client/src/App.tsx must be added here.
 */
export const PAGE_ROUTES: string[] = [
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
    '/dashboard/get-started',
    '/dashboard/support',
    '/dashboard/support/:id',
    '/dashboard/settings',
    '/dashboard/admin',
    '/dashboard/admin/support',
    '/dashboard/admin/support/:id',
    '/dashboard/admin/users',
    '/dashboard/admin/settings',
    '/dashboard/admin/firewall',
    '/dashboard/admin/feedback',
    '/dashboard/admin/database',
    '/plans/:id',
    '/view/:token',
    '/oauth/consent',
    ...GUIDE_PAGES.map((page) => page.path),
    ...Object.values(PRIVACY_PATHS),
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
