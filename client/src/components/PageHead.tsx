import { PRIVACY_PATHS } from '@shared/routes';
import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

import { useLanguage } from '@/context/LanguageContext';
import { APP_NAME } from '@/lib/app';
import { GUIDES } from '@/i18n/guides';
import { PRIVACY } from '@/i18n/privacy';
import { guideOfPath, localeOfPath } from '@/lib/languages';

// Renders nothing: keeps the tab's title and the document's language right while someone moves through the
// app. What search engines read is already in the HTML the server sends (scripts/prerender.tsx).
export const PageHead = () => {
    const { pathname } = useLocation();
    const { t, lang } = useLanguage();

    useEffect(() => {
        document.documentElement.lang = lang.slice(0, 2);
    }, [lang]);

    useEffect(() => {
        const path = pathname.replace(/\/+$/, '');
        // A shared plan has its own name as title (pages/SharedPlan.tsx).
        if (path.startsWith('/view/')) return;
        const titles: Record<string, string> = {
            '/editor': t.seo.editorTitle,
            '/login': t.seo.loginTitle,
            '/signup': t.seo.signupTitle,
            [PRIVACY_PATHS[lang]]: PRIVACY[lang].seoTitle,
        };
        const guide = guideOfPath(pathname);
        if (guide) {
            document.title = GUIDES[guide][lang].seoTitle;
            return;
        }
        document.title = titles[path] ?? (localeOfPath(pathname) ? t.seo.homeTitle : APP_NAME);
    }, [pathname, lang, t]);

    return null;
};
