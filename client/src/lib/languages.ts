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

/** The language an address is in, or null for the pages that follow the visitor's own choice. */
export const localeOfPath = (pathname: string): Locale | null => {
    const path = pathname.toLowerCase().replace(/\/+$/, '');
    if (path === '' || path === '/nl') return 'nl-NL';
    return path === '/en' ? 'en-US' : null;
};
