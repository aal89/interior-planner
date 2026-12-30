import { GUIDE_IDS, GUIDE_PATHS, PRIVACY_PATHS } from '@shared/routes';
import { Link } from 'react-router-dom';

import { AppLogo } from '@/components/AppLogo';
import { useAuth } from '@/context/AuthContext';
import { useLanguage } from '@/context/LanguageContext';
import { GUIDES } from '@/i18n/guides';
import { PRIVACY } from '@/i18n/privacy';
import { setAdChoice } from '@/lib/ads';
import { APP_NAME } from '@/lib/app';

/** The foot of the public pages, with links to all of them. */
export const PublicFooter = () => {
    const { t, lang, homePath } = useLanguage();
    const { state } = useAuth();

    return (
        <footer className="border-t border-border bg-muted/40">
            <div className="mx-auto grid max-w-6xl gap-10 px-4 py-14 text-sm sm:grid-cols-2 md:grid-cols-[2fr_1fr_1fr_1fr] md:px-6">
                <div>
                    <AppLogo />
                    <p className="mt-3 text-muted-foreground">{t.landing.footer}</p>
                </div>
                <div>
                    <p className="font-medium text-foreground">{t.landing.footerProduct}</p>
                    <ul className="mt-3 space-y-2 text-muted-foreground">
                        <li>
                            <a href={`${homePath}#features`} className="hover:text-foreground">
                                {t.nav.features}
                            </a>
                        </li>
                        <li>
                            <a href={`${homePath}#view-3d`} className="hover:text-foreground">
                                {t.nav.view3d}
                            </a>
                        </li>
                        <li>
                            <a href={`${homePath}#ai`} className="hover:text-foreground">
                                {t.nav.ai}
                            </a>
                        </li>
                        <li>
                            <Link to="/editor" className="hover:text-foreground">
                                {t.nav.demo}
                            </Link>
                        </li>
                    </ul>
                </div>
                <div>
                    <p className="font-medium text-foreground">{t.landing.footerGuides}</p>
                    <ul className="mt-3 space-y-2 text-muted-foreground">
                        {GUIDE_IDS.map((id) => (
                            <li key={id}>
                                <Link to={GUIDE_PATHS[id][lang]} className="hover:text-foreground">
                                    {GUIDES[id][lang].link}
                                </Link>
                            </li>
                        ))}
                    </ul>
                </div>
                <div>
                    <p className="font-medium text-foreground">{t.landing.footerAccount}</p>
                    <ul className="mt-3 space-y-2 text-muted-foreground">
                        {state === 'loggedin' ? (
                            <li>
                                <Link to="/dashboard" className="hover:text-foreground">
                                    {t.landing.ctaProjects}
                                </Link>
                            </li>
                        ) : (
                            <>
                                <li>
                                    <Link to="/login" className="hover:text-foreground">
                                        {t.nav.login}
                                    </Link>
                                </li>
                                <li>
                                    <Link to="/signup" className="hover:text-foreground">
                                        {t.nav.signup}
                                    </Link>
                                </li>
                            </>
                        )}
                    </ul>
                </div>
            </div>
            <div className="mx-auto flex max-w-6xl justify-between gap-4 border-t border-border px-4 py-6 text-xs text-muted-foreground md:px-6">
                <span>
                    © {new Date().getFullYear()} {APP_NAME}
                </span>
                <span className="flex gap-4">
                    <Link to={PRIVACY_PATHS[lang]} className="hover:text-foreground">
                        {PRIVACY[lang].link}
                    </Link>
                    <button type="button" onClick={() => setAdChoice(null)} className="hover:text-foreground">
                        {t.cookieConsent.change}
                    </button>
                </span>
            </div>
        </footer>
    );
};
