import { cn } from '@/lib/utils';
import { useLocation } from 'react-router-dom';
import { useLanguage } from '@/context/LanguageContext';
import { useAuth } from '@/context/AuthContext';
import { http } from '@/lib/http';
import { type Locale, translationsOfPath } from '@/lib/languages';

const LOCALES: { value: Locale; label: string }[] = [
    { value: 'en-US', label: 'EN' },
    { value: 'nl-NL', label: 'NL' },
];

export function LanguageSelector() {
    const { lang, setLang } = useLanguage();
    const { state } = useAuth();
    const { pathname } = useLocation();
    // The landing page and content pages have an address per language: real links there, so search engines find both.
    const translations = translationsOfPath(pathname);

    function handleSelect(value: Locale) {
        setLang(value);
        if (state === 'loggedin') {
            http.patch('/api/settings', { lang: value });
        }
    }

    return (
        <div className="flex items-center rounded-lg border border-border bg-muted/30 p-0.5">
            {LOCALES.map(({ value, label }) => {
                const className = cn(
                    'rounded-md px-2 py-0.5 text-xs font-medium transition-colors',
                    lang === value
                        ? 'bg-background text-foreground shadow-sm'
                        : 'text-muted-foreground hover:text-foreground',
                );
                return translations ? (
                    <a
                        key={value}
                        href={translations[value]}
                        hrefLang={value.slice(0, 2)}
                        onClick={(e) => {
                            e.preventDefault();
                            handleSelect(value);
                        }}
                        className={className}
                    >
                        {label}
                    </a>
                ) : (
                    <button key={value} type="button" onClick={() => handleSelect(value)} className={className}>
                        {label}
                    </button>
                );
            })}
        </div>
    );
}
