import { useSyncExternalStore } from 'react';

import { storageKey } from '@/lib/app';

// The Google Ads tag. Nothing is requested from Google until the visitor agrees in the banner
// (components/CookieConsent.tsx), and that choice can be withdrawn from the footer.

const TAG_ID = 'AW-880680543';

export type AdChoice = 'granted' | 'denied';

const CHOICE_KEY = storageKey('cookie_consent');

const listeners = new Set<() => void>();

const readChoice = (): AdChoice | null => {
    const stored = localStorage.getItem(CHOICE_KEY);
    return stored === 'granted' || stored === 'denied' ? stored : null;
};

const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
};

/** What the visitor chose, or null while they have not. */
export const useAdChoice = () => useSyncExternalStore(subscribe, readChoice, () => null);

type TagWindow = Window & { dataLayer?: unknown[] };

// Google's script only understands the `arguments` object itself, not an array of the same values.
function gtag(..._args: unknown[]) {
    const w = window as TagWindow;
    w.dataLayer ??= [];
    w.dataLayer.push(arguments);
}

/** Ads are measured, not personalised: this site keeps no advertising audiences. */
const consentFor = (granted: boolean) => ({
    ad_storage: granted ? 'granted' : 'denied',
    ad_user_data: granted ? 'granted' : 'denied',
    ad_personalization: 'denied',
    analytics_storage: 'denied',
});

let loaded = false;

/** Loads the tag, once. Only for visitors who agreed, and only on the live build. */
export const loadAdTag = () => {
    if (loaded || !import.meta.env.PROD || readChoice() !== 'granted') return;
    loaded = true;
    gtag('consent', 'default', consentFor(true));
    gtag('js', new Date());
    gtag('config', TAG_ID);
    const script = document.createElement('script');
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${TAG_ID}`;
    document.head.append(script);
};

/** Google's cookies are set on the widest domain that takes them, so they are cleared on each. */
const clearAdCookies = () => {
    const names = document.cookie
        .split('; ')
        .map((cookie) => cookie.split('=')[0]!)
        .filter((name) => name.startsWith('_gcl_'));
    const labels = location.hostname.split('.');
    for (const name of names) {
        document.cookie = `${name}=; path=/; max-age=0`;
        for (let i = 0; i < labels.length - 1; i++) {
            document.cookie = `${name}=; path=/; domain=${labels.slice(i).join('.')}; max-age=0`;
        }
    }
};

/** Stores the choice; null withdraws it, which brings the banner back. */
export const setAdChoice = (choice: AdChoice | null) => {
    if (choice) localStorage.setItem(CHOICE_KEY, choice);
    else localStorage.removeItem(CHOICE_KEY);
    if (loaded) gtag('consent', 'update', consentFor(choice === 'granted'));
    if (choice !== 'granted') clearAdCookies();
    for (const listener of listeners) listener();
};
