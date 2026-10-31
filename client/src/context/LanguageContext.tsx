import { createContext, useContext, useState } from 'react';

import { en, nl } from '@/i18n/translations';
import { storageKey } from '@/lib/app';

export type Locale = 'en-US' | 'nl-NL';

const STORAGE_KEY = storageKey('lang');

type LanguageContextValue = {
    lang: Locale;
    setLang: (lang: Locale) => void;
    t: typeof en;
};

const LanguageContext = createContext<LanguageContextValue | null>(null);

export function LanguageProvider({ children }: { children: React.ReactNode }) {
    const [lang, setLangState] = useState<Locale>(() => {
        const stored = localStorage.getItem(STORAGE_KEY);
        return stored === 'nl-NL' ? 'nl-NL' : 'en-US';
    });

    function setLang(next: Locale) {
        localStorage.setItem(STORAGE_KEY, next);
        setLangState(next);
    }

    const t = lang === 'nl-NL' ? nl : en;

    return <LanguageContext value={{ lang, setLang, t }}>{children}</LanguageContext>;
}

export function useLanguage(): LanguageContextValue {
    const ctx = useContext(LanguageContext);
    if (!ctx) throw new Error('useLanguage must be used within LanguageProvider');
    return ctx;
}
