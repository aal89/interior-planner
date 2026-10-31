import { ComputerIcon, Moon02Icon, Sun03Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';

import { cn } from '@/lib/utils';
import { type Theme, useTheme } from '@/context/ThemeContext';
import { useLanguage } from '@/context/LanguageContext';

const THEMES: { value: Theme; icon: typeof Sun03Icon }[] = [
    { value: 'light', icon: Sun03Icon },
    { value: 'dark', icon: Moon02Icon },
    { value: 'system', icon: ComputerIcon },
];

export function ThemeSelector() {
    const { theme, setTheme, enabled } = useTheme();
    const { t } = useLanguage();

    if (!enabled) return null;

    return (
        <div className="flex items-center rounded-lg border border-border bg-muted/30 p-0.5" aria-label={t.theme.label}>
            {THEMES.map(({ value, icon }) => (
                <button
                    key={value}
                    type="button"
                    onClick={() => setTheme(value)}
                    aria-label={t.theme[value]}
                    aria-pressed={theme === value}
                    title={t.theme[value]}
                    className={cn(
                        'rounded-md px-2 py-0.5 transition-colors',
                        theme === value
                            ? 'bg-background text-foreground shadow-sm'
                            : 'text-muted-foreground hover:text-foreground',
                    )}
                >
                    <HugeiconsIcon icon={icon} size={16} />
                </button>
            ))}
        </div>
    );
}
