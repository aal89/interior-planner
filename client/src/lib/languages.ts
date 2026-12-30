import { GUIDE_IDS, GUIDE_PATHS, type GuideId, PRIVACY_PATHS } from '@shared/routes';

import { storageKey } from '@/lib/app';

export type Locale = 'en-US' | 'nl-NL';

/** For whoever has not chosen a language: the primary market is the Netherlands. */
export const DEFAULT_LOCALE: Locale = 'nl-NL';

/** Where the landing page is in each language. Dutch is at /nl/ too, which names / as its canonical address. */
export const HOME_PATHS: Record<Locale, string> = { 'nl-NL': '/', 'en-US': '/en/' };

const LANG_KEY = storageKey('lang');

/** The language someone chose before, or null; also null while pre-rendering (scripts/prerender.tsx). */
export const storedLocale = (): Locale | null => {
    if (typeof window === 'undefined') return null;
    const stored = localStorage.getItem(LANG_KEY);
    return stored === 'nl-NL' || stored === 'en-US' ? stored : null;
};

export const storeLocale = (lang: Locale) => localStorage.setItem(LANG_KEY, lang);

const normalized = (pathname: string) => pathname.toLowerCase().replace(/\/+$/, '');

/** The content page at an address, or null. */
export const guideOfPath = (pathname: string): GuideId | null => {
    const path = normalized(pathname);
    return GUIDE_IDS.find((id) => Object.values(GUIDE_PATHS[id]).some((p) => p === path)) ?? null;
};

/** The addresses, per language, of the page an address is of; null for pages with one address for both. */
export const translationsOfPath = (pathname: string): Record<Locale, string> | null => {
    const guide = guideOfPath(pathname);
    if (guide) return GUIDE_PATHS[guide];
    const path = normalized(pathname);
    if (Object.values(PRIVACY_PATHS).some((p) => p === path)) return PRIVACY_PATHS;
    return ['', '/nl', '/en'].includes(path) ? HOME_PATHS : null;
};

/** The language an address is in, or null for the pages that follow the visitor's own choice. */
export const localeOfPath = (pathname: string): Locale | null => {
    if (!translationsOfPath(pathname)) return null;
    const path = normalized(pathname);
    return path === '/en' || path.startsWith('/en/') ? 'en-US' : 'nl-NL';
};
