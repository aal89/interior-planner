// Runs after `vite build`. Writes the public pages to dist/pages/ as HTML that is complete before any
// script runs, for search engines, AI crawlers and link previews: the landing page in each language with
// its text, and the demo, login and signup with their own title and description. The server sends them for
// their addresses (server/src/app.ts), and index.html, the empty shell, for the rest of the app. In the
// browser the app then renders over them as usual (createRoot, no hydration).
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { renderToString } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom';

import { TooltipProvider } from '@/components/ui/tooltip';
import { AuthProvider } from '@/context/AuthContext';
import { LanguageProvider } from '@/context/LanguageContext';
import { ThemeProvider } from '@/context/ThemeContext';
import { en, nl } from '@/i18n/translations';
import { APP_NAME, SITE_URL } from '@/lib/app';
import { HOME_PATHS, type Locale } from '@/lib/languages';
import { Landing } from '@/pages/Landing';

const DIST = path.resolve(import.meta.dirname, process.argv[2] ?? '../dist');

const escapeHtml = (text: string) =>
    text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

const shell = readFileSync(path.join(DIST, 'index.html'), 'utf8');

/** Replaces a piece of the shell, and fails the build when it is no longer there. */
const swap = (html: string, from: string, to: string) => {
    if (html.split(from).length !== 2) throw new Error(`index.html should contain ${from} exactly once`);
    return html.replace(from, () => to);
};

type Page = {
    file: string;
    lang: Locale;
    path: string;
    title: string;
    description: string;
    /** Extra tags for the head. */
    head?: string[];
    body?: string;
};

const writePage = ({ file, lang, path: pagePath, title, description, head = [], body = '' }: Page) => {
    const url = `${SITE_URL}${pagePath}`;
    const tags = [
        `<title>${escapeHtml(title)}</title>`,
        `<meta name="description" content="${escapeHtml(description)}" />`,
        `<link rel="canonical" href="${url}" />`,
        '<meta property="og:type" content="website" />',
        `<meta property="og:site_name" content="${APP_NAME}" />`,
        `<meta property="og:title" content="${escapeHtml(title)}" />`,
        `<meta property="og:description" content="${escapeHtml(description)}" />`,
        `<meta property="og:url" content="${url}" />`,
        `<meta property="og:locale" content="${lang.replace('-', '_')}" />`,
        `<meta property="og:image" content="${SITE_URL}/landing/preview.jpg" />`,
        '<meta property="og:image:width" content="1200" />',
        '<meta property="og:image:height" content="630" />',
        '<meta name="twitter:card" content="summary_large_image" />',
        ...head,
    ];
    let html = swap(shell, '<html lang="nl">', `<html lang="${lang.slice(0, 2)}">`);
    html = swap(html, `<title>${APP_NAME}</title>`, tags.join('\n    '));
    html = swap(html, '<div id="root"></div>', `<div id="root">${body}</div>`);
    writeFileSync(path.join(DIST, 'pages', file), html);
};

const renderLanding = (location: string) =>
    renderToString(
        <StaticRouter location={location}>
            <ThemeProvider>
                <LanguageProvider>
                    <TooltipProvider>
                        <AuthProvider>
                            <Landing />
                        </AuthProvider>
                    </TooltipProvider>
                </LanguageProvider>
            </ThemeProvider>
        </StaticRouter>,
    );

/** What the site is, in schema.org terms. No ratings: those need genuine reviews. */
const structuredData = (lang: Locale, description: string) => {
    const data = {
        '@context': 'https://schema.org',
        '@graph': [
            { '@type': 'WebSite', name: APP_NAME, url: `${SITE_URL}/` },
            {
                '@type': 'WebApplication',
                name: APP_NAME,
                url: `${SITE_URL}${HOME_PATHS[lang]}`,
                description,
                inLanguage: lang,
                applicationCategory: 'DesignApplication',
                operatingSystem: 'Web',
                image: `${SITE_URL}/landing/preview.jpg`,
                offers: { '@type': 'Offer', price: 0, priceCurrency: 'EUR' },
            },
        ],
    };
    return `<script type="application/ld+json">${JSON.stringify(data).replaceAll('<', '\\u003c')}</script>`;
};

const ALTERNATES = [
    `<link rel="alternate" hreflang="nl" href="${SITE_URL}${HOME_PATHS['nl-NL']}" />`,
    `<link rel="alternate" hreflang="en" href="${SITE_URL}${HOME_PATHS['en-US']}" />`,
    `<link rel="alternate" hreflang="x-default" href="${SITE_URL}${HOME_PATHS['en-US']}" />`,
];

// Someone who chose English goes from / to /en/ before the Dutch page shows. App.tsx does the same for
// whoever gets to / within the app. The key is storageKey('lang').
const TO_CHOSEN_LANGUAGE = `<script>try{if(location.pathname==='/'&&localStorage.getItem('app_lang')==='en-US')location.replace('${HOME_PATHS['en-US']}'+location.hash)}catch(e){}</script>`;

mkdirSync(path.join(DIST, 'pages'), { recursive: true });

for (const [lang, t] of [
    ['nl-NL', nl],
    ['en-US', en],
] as const) {
    writePage({
        file: `${lang.slice(0, 2)}.html`,
        lang,
        path: HOME_PATHS[lang],
        title: t.seo.homeTitle,
        description: t.seo.homeDescription,
        head: [
            ...ALTERNATES,
            structuredData(lang, t.seo.homeDescription),
            ...(lang === 'nl-NL' ? [TO_CHOSEN_LANGUAGE] : []),
        ],
        body: renderLanding(HOME_PATHS[lang]),
    });
}

// These have one address for both languages, so what is written into them is Dutch, the default.
const dutch = { lang: 'nl-NL' } as const;
writePage({
    ...dutch,
    file: 'editor.html',
    path: '/editor',
    title: nl.seo.editorTitle,
    description: nl.seo.editorDescription,
});
writePage({
    ...dutch,
    file: 'login.html',
    path: '/login',
    title: nl.seo.loginTitle,
    description: nl.seo.loginDescription,
});
writePage({
    ...dutch,
    file: 'signup.html',
    path: '/signup',
    title: nl.seo.signupTitle,
    description: nl.seo.signupDescription,
});

console.log('Pre-rendered the public pages into dist/pages');
