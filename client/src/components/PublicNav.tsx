import { Link } from 'react-router-dom';

import { AppLogo } from '@/components/AppLogo';
import { LanguageSelector } from '@/components/LanguageSelector';
import { ThemeSelector } from '@/components/ThemeSelector';
import { buttonVariants } from '@/components/ui/button';
import { useAuth } from '@/context/AuthContext';
import { useLanguage } from '@/context/LanguageContext';
import { cn } from '@/lib/utils';

/** `fluid` spans the full width, for app-like pages such as the editor. */
export const PublicNav = ({ fluid = false }: { fluid?: boolean }) => {
    const { t, homePath } = useLanguage();
    const { state } = useAuth();

    return (
        <header className="sticky top-0 z-50 border-b border-border bg-background/90 backdrop-blur-sm">
            <div className={cn('flex h-14 items-center justify-between px-4', !fluid && 'mx-auto max-w-6xl md:px-6')}>
                <div className="flex items-center gap-8">
                    <AppLogo />
                    {!fluid && (
                        <nav className="hidden items-center gap-6 text-sm text-muted-foreground md:flex">
                            {[
                                { href: `${homePath}#features`, label: t.nav.features },
                                { href: `${homePath}#view-3d`, label: t.nav.view3d },
                                { href: `${homePath}#ai`, label: t.nav.ai },
                            ].map((l) => (
                                <a key={l.href} href={l.href} className="transition-colors hover:text-foreground">
                                    {l.label}
                                </a>
                            ))}
                            <Link to="/editor" className="transition-colors hover:text-foreground">
                                {t.nav.demo}
                            </Link>
                        </nav>
                    )}
                </div>

                {/* Right nav */}
                <nav className="flex items-center gap-3">
                    {state === 'loggedin' ? (
                        <Link
                            to="/dashboard"
                            className="text-sm whitespace-nowrap text-muted-foreground transition-colors hover:text-foreground"
                        >
                            {t.nav.dashboard}
                        </Link>
                    ) : (
                        <>
                            <Link
                                to="/login"
                                className="text-sm whitespace-nowrap text-muted-foreground transition-colors hover:text-foreground"
                            >
                                {t.nav.login}
                            </Link>
                            <Link to="/signup" className={cn(buttonVariants({ size: 'sm' }), 'hidden sm:inline-flex')}>
                                {t.nav.signup}
                            </Link>
                        </>
                    )}
                    <div className="hidden sm:block">
                        <ThemeSelector />
                    </div>
                    <LanguageSelector />
                </nav>
            </div>
        </header>
    );
};
