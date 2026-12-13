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
    const { t } = useLanguage();
    const { state } = useAuth();

    return (
        <header className="sticky top-0 z-50 border-b border-border bg-background/80 backdrop-blur-sm">
            <div className={cn('flex h-14 items-center justify-between px-4', !fluid && 'mx-auto max-w-6xl md:px-6')}>
                <AppLogo />

                {/* Right nav */}
                <nav className="flex items-center gap-3">
                    {state === 'loggedin' ? (
                        <Link
                            to="/dashboard"
                            className="text-sm text-muted-foreground transition-colors hover:text-foreground"
                        >
                            {t.nav.dashboard}
                        </Link>
                    ) : (
                        <>
                            <Link
                                to="/login"
                                className="text-sm text-muted-foreground transition-colors hover:text-foreground"
                            >
                                {t.nav.login}
                            </Link>
                            <Link to="/signup" className={cn(buttonVariants({ size: 'sm' }), 'hidden sm:inline-flex')}>
                                {t.nav.signup}
                            </Link>
                        </>
                    )}
                    <ThemeSelector />
                    <LanguageSelector />
                </nav>
            </div>
        </header>
    );
};
