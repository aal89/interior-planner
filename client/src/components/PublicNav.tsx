import { Link } from 'react-router-dom';

import { AppLogo } from '@/components/AppLogo';
import { LanguageSelector } from '@/components/LanguageSelector';
import { ThemeSelector } from '@/components/ThemeSelector';
import { useLanguage } from '@/context/LanguageContext';

export function PublicNav() {
    const { t } = useLanguage();

    return (
        <header className="sticky top-0 z-50 border-b border-border bg-background/80 backdrop-blur-sm">
            <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 md:px-6">
                <AppLogo />

                {/* Right nav */}
                <nav className="flex items-center gap-3">
                    <Link to="/login" className="text-sm text-muted-foreground transition-colors hover:text-foreground">
                        {t.nav.login}
                    </Link>
                    <ThemeSelector />
                    <LanguageSelector />
                </nav>
            </div>
        </header>
    );
}
