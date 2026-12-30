import { PRIVACY_PATHS } from '@shared/routes';
import { useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';

import { Button } from '@/components/ui/button';
import { useLanguage } from '@/context/LanguageContext';
import { loadAdTag, setAdChoice, useAdChoice } from '@/lib/ads';
import { translationsOfPath } from '@/lib/languages';

/**
 * Asks for permission for the cookies the site can do without: those of Google Ads, whose tag loads after a yes. Only on the landing page and
 * the content pages, where ads lead: the tag sends the address of the page, and elsewhere that can hold a
 * secret (a shared plan, a password reset).
 */
export const CookieConsent = () => {
    const { pathname } = useLocation();
    const { t, lang } = useLanguage();
    const choice = useAdChoice();
    const isPublicPage = translationsOfPath(pathname) !== null;

    useEffect(() => {
        if (isPublicPage && choice === 'granted') loadAdTag();
    }, [isPublicPage, choice]);

    if (!isPublicPage || choice) return null;

    return (
        <section
            aria-label={t.cookieConsent.title}
            className="fixed inset-x-4 bottom-4 z-50 rounded-xl border border-border bg-card p-5 text-sm shadow-lg sm:right-auto sm:max-w-sm"
        >
            <h2 className="font-medium text-foreground">{t.cookieConsent.title}</h2>
            <p className="mt-1.5 text-muted-foreground">
                {t.cookieConsent.body}{' '}
                <Link to={PRIVACY_PATHS[lang]} className="underline underline-offset-2 hover:text-foreground">
                    {t.cookieConsent.more}
                </Link>
            </p>
            {/* Equally prominent on purpose: refusing has to be as easy as agreeing. */}
            <div className="mt-4 grid grid-cols-2 gap-2">
                <Button variant="outline" onClick={() => setAdChoice('denied')}>
                    {t.cookieConsent.deny}
                </Button>
                <Button variant="outline" onClick={() => setAdChoice('granted')}>
                    {t.cookieConsent.accept}
                </Button>
            </div>
        </section>
    );
};
