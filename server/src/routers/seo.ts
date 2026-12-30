import { Router } from 'express';
import { GUIDE_PAGES, PRIVACY_PATHS } from '../../../shared/routes';
import config from '../config';

/** What search engines and other crawlers read first: /robots.txt and /sitemap.xml. Mounted at the root. */
export const seoRouter = Router();

/**
 * The crawlers let in: search engines, AI assistants (their search, their training and pages they open
 * for someone), and the ones that fetch a page to preview a link to it. Every other one is kept out.
 * The search engines and AI assistants also get through the Dutch-only IP check, by the addresses they
 * publish (services/firewall.ts).
 */
const CRAWLERS = [
    'Googlebot',
    'Bingbot',
    'DuckDuckBot',
    'OAI-SearchBot',
    'ChatGPT-User',
    'GPTBot',
    'Claude-SearchBot',
    'Claude-User',
    'ClaudeBot',
    'facebookexternalhit',
    'Twitterbot',
    'LinkedInBot',
    'Slackbot',
    'Discordbot',
    'TelegramBot',
    'WhatsApp',
    'Pinterestbot',
];

/** Private or per user, so of no use in search results. */
const PRIVATE_PATHS = [
    '/api/',
    '/dashboard',
    '/plans/',
    '/view/',
    '/oauth/',
    '/verified/',
    '/forgot-password',
    '/reset-password',
];

/** The pages to be found by. */
const SITEMAP_PATHS = [
    '/',
    '/en/',
    '/editor',
    ...GUIDE_PAGES.map((page) => page.path),
    ...Object.values(PRIVACY_PATHS),
];

/** Both files need full addresses; empty without PUBLIC_URL, which only happens in development. */
const siteUrl = () => config.get('publicUrl');

seoRouter.get('/robots.txt', (_req, res) => {
    const lines = [
        ...CRAWLERS.map((name) => `User-agent: ${name}`),
        ...PRIVATE_PATHS.map((path) => `Disallow: ${path}`),
        '',
        'User-agent: *',
        'Disallow: /',
        '',
        `Sitemap: ${siteUrl()}/sitemap.xml`,
        '',
    ];
    return res.type('text/plain').send(lines.join('\n'));
});

seoRouter.get('/sitemap.xml', (_req, res) => {
    const urls = SITEMAP_PATHS.map((path) => `  <url><loc>${siteUrl()}${path}</loc></url>`);
    return res
        .type('application/xml')
        .send(
            `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`,
        );
});
