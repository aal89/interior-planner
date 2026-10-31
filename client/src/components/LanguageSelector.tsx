import { cn } from '@/lib/utils';
import { type Locale, useLanguage } from '@/context/LanguageContext';
import { useAuth } from '@/context/AuthContext';
import { http } from '@/lib/http';

const LOCALES: { value: Locale; label: string }[] = [
    { value: 'en-US', label: 'EN' },
    { value: 'nl-NL', label: 'NL' },
];

export function LanguageSelector() {
    const { lang, setLang } = useLanguage();
    const { state } = useAuth();

    function handleSelect(value: Locale) {
        setLang(value);
        if (state === 'loggedin') {
            http.patch('/api/settings', { lang: value });
        }
    }

    return (
        <div className="flex items-center rounded-lg border border-border bg-muted/30 p-0.5">
            {LOCALES.map(({ value, label }) => (
                <button
                    key={value}
                    type="button"
                    onClick={() => handleSelect(value)}
                    className={cn(
                        'rounded-md px-2 py-0.5 text-xs font-medium transition-colors',
                        lang === value
                            ? 'bg-background text-foreground shadow-sm'
                            : 'text-muted-foreground hover:text-foreground',
                    )}
                >
                    {label}
                </button>
            ))}
        </div>
    );
}
