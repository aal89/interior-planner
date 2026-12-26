import { createContext, useContext, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import { en, nl } from '@/i18n/translations';
import {
    DEFAULT_LOCALE,
    HOME_PATHS,
    type Locale,
    localeOfPath,
    storedLocale,
    storeLocale,
    translationsOfPath,
} from '@/lib/languages';

type LanguageContextValue = {
    lang: Locale;
    setLang: (lang: Locale) => void;
    /** The landing page in the current language. */
    homePath: string;
    t: typeof en;
};

const LanguageContext = createContext<LanguageContextValue | null>(null);

/**
 * The landing page and the content pages are in the language of their address; every other page in the one the visitor chose, or
 * came in with. Needs the router around it.
 */
export function LanguageProvider({ children }: { children: React.ReactNode }) {
    const { pathname } = useLocation();
    const navigate = useNavigate();
    const pageLang = localeOfPath(pathname);
    const [appLang, setAppLang] = useState<Locale>(() => pageLang ?? storedLocale() ?? DEFAULT_LOCALE);
    const lang = pageLang ?? appLang;

    useEffect(() => {
        if (!pageLang) return;
        // Going on into the app from here keeps the language, but only a first visit is remembered: opening
        // a link to the other language does not undo an earlier choice.
        setAppLang(pageLang);
        if (!storedLocale() && pathname !== '/') storeLocale(pageLang);
    }, [pageLang, pathname]);

    function setLang(next: Locale) {
        storeLocale(next);
        setAppLang(next);
        const translations = translationsOfPath(pathname);
        if (translations && pageLang !== next) navigate(translations[next]);
    }

    const t = lang === 'nl-NL' ? nl : en;

    return <LanguageContext value={{ lang, setLang, homePath: HOME_PATHS[lang], t }}>{children}</LanguageContext>;
}

export function useLanguage(): LanguageContextValue {
    const ctx = useContext(LanguageContext);
    if (!ctx) throw new Error('useLanguage must be used within LanguageProvider');
    return ctx;
}
