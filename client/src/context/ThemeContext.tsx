import { createContext, useContext, useEffect, useState } from 'react';

import { storageKey } from '@/lib/app';
import { http } from '@/lib/http';

export type Theme = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';

// Both keys are also read by the inline bootstrap script in index.html — keep them in sync.
const STORAGE_KEY = storageKey('theme');
// Last known value of the theme_toggle_enabled site setting. Cached so the bootstrap script can
// paint the right theme before the /api/public/features call resolves; it is never authoritative.
const ENABLED_KEY = storageKey('theme_toggle');
const DARK_QUERY = '(prefers-color-scheme: dark)';

type ThemeContextValue = {
    theme: Theme;
    resolvedTheme: ResolvedTheme;
    setTheme: (theme: Theme) => void;
    enabled: boolean;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

/** Null also while pre-rendering (scripts/prerender.tsx), where there is no browser. */
const stored = (key: string) => (typeof window === 'undefined' ? null : localStorage.getItem(key));

function systemTheme(): ResolvedTheme {
    return typeof window !== 'undefined' && window.matchMedia(DARK_QUERY).matches ? 'dark' : 'light';
}

function applyTheme(resolved: ResolvedTheme) {
    document.documentElement.classList.toggle('dark', resolved === 'dark');
    // Keeps native widgets (scrollbars, date pickers, form controls) in step with the theme.
    document.documentElement.style.colorScheme = resolved;
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
    // Only a cached '0' disables the toggle; unknown assumes on, matching the seeded site setting.
    const [enabled, setEnabled] = useState(() => stored(ENABLED_KEY) !== '0');
    const [theme, setThemeState] = useState<Theme>(() => {
        const chosen = stored(STORAGE_KEY);
        return chosen === 'light' || chosen === 'dark' ? chosen : 'system';
    });
    const [resolvedTheme, setResolvedTheme] = useState<ResolvedTheme>(() =>
        !enabled ? 'light' : theme === 'system' ? systemTheme() : theme,
    );

    useEffect(() => {
        http.get<{ theme_toggle_enabled: boolean }>('/api/public/features').then((res) => {
            if (!res.ok) return;
            localStorage.setItem(ENABLED_KEY, res.data.theme_toggle_enabled ? '1' : '0');
            setEnabled(res.data.theme_toggle_enabled);
        });
    }, []);

    useEffect(() => {
        // With the flag off the site is light-only, whatever the user picked or their system prefers.
        // Their stored choice is kept, and comes back if an admin turns the switch on again.
        if (!enabled) {
            setResolvedTheme('light');
            applyTheme('light');
            return;
        }

        if (theme !== 'system') {
            setResolvedTheme(theme);
            applyTheme(theme);
            return;
        }

        const mql = window.matchMedia(DARK_QUERY);
        const onChange = () => {
            const next = systemTheme();
            setResolvedTheme(next);
            applyTheme(next);
        };
        mql.addEventListener('change', onChange);
        onChange();
        return () => mql.removeEventListener('change', onChange);
    }, [theme, enabled]);

    function setTheme(next: Theme) {
        if (next === 'system') {
            localStorage.removeItem(STORAGE_KEY);
        } else {
            localStorage.setItem(STORAGE_KEY, next);
        }
        setThemeState(next);
    }

    return <ThemeContext value={{ theme, resolvedTheme, setTheme, enabled }}>{children}</ThemeContext>;
}

export function useTheme(): ThemeContextValue {
    const ctx = useContext(ThemeContext);
    if (!ctx) throw new Error('useTheme must be used within ThemeProvider');
    return ctx;
}
