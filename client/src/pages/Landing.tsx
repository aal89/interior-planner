import { DashboardSquare01Icon, FlashIcon, Settings01Icon, UserShield01Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { Link } from 'react-router-dom';

import { PublicNav } from '@/components/PublicNav';
import { buttonVariants } from '@/components/ui/button';
import { useAuth } from '@/context/AuthContext';
import { useLanguage } from '@/context/LanguageContext';
import { APP_NAME } from '@/lib/app';
import { cn } from '@/lib/utils';

// Placeholder marketing page. Replace the copy in i18n/translations.ts (t.landing) and the
// feature cards below with your own product.
const FEATURE_ICONS = [FlashIcon, UserShield01Icon, DashboardSquare01Icon, Settings01Icon];

export const Landing = () => {
    const { t } = useLanguage();
    const { state } = useAuth();

    const features = [
        { title: t.landing.feature1Title, body: t.landing.feature1Body },
        { title: t.landing.feature2Title, body: t.landing.feature2Body },
        { title: t.landing.feature3Title, body: t.landing.feature3Body },
        { title: t.landing.feature4Title, body: t.landing.feature4Body },
    ];

    return (
        <div className="min-h-screen bg-background">
            <PublicNav />

            {/* Hero */}
            <section className="mx-auto flex min-h-[calc(70vh-3.5rem)] max-w-3xl flex-col items-center justify-center gap-6 px-4 py-16 text-center md:px-6">
                <h1 className="text-4xl font-bold leading-tight tracking-tight text-foreground md:text-5xl">
                    {t.landing.headline1}{' '}
                    <span className="bg-gradient-to-r from-[#2dd4bf] to-[#38bdf8] bg-clip-text text-transparent">
                        {t.landing.headline2}
                    </span>
                </h1>
                <p className="max-w-xl text-lg text-muted-foreground">{t.landing.subheadline}</p>
                <div className="flex flex-wrap items-center justify-center gap-3">
                    {state === 'loggedin' ? (
                        <Link to="/dashboard" className={cn(buttonVariants({ size: 'lg' }))}>
                            {t.landing.ctaDashboard}
                        </Link>
                    ) : (
                        <>
                            <Link to="/signup" className={cn(buttonVariants({ size: 'lg' }))}>
                                {t.landing.ctaPrimary}
                            </Link>
                            <Link to="/login" className={cn(buttonVariants({ size: 'lg', variant: 'outline' }))}>
                                {t.landing.ctaSecondary}
                            </Link>
                        </>
                    )}
                </div>
            </section>

            {/* Features */}
            <section className="mx-auto max-w-6xl px-4 pb-20 md:px-6">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    {features.map((feature, i) => (
                        <div key={feature.title} className="rounded-xl border border-border bg-card p-5">
                            <div className="mb-3 flex size-9 items-center justify-center rounded-lg bg-[#2dd4bf]/10 text-[#2dd4bf]">
                                <HugeiconsIcon icon={FEATURE_ICONS[i] ?? FlashIcon} size={18} />
                            </div>
                            <h3 className="mb-1 text-sm font-semibold text-card-foreground">{feature.title}</h3>
                            <p className="text-sm text-muted-foreground">{feature.body}</p>
                        </div>
                    ))}
                </div>
            </section>

            {/* Footer */}
            <footer className="border-t border-border py-8 text-center text-sm text-muted-foreground">
                © {new Date().getFullYear()} {APP_NAME}
            </footer>
        </div>
    );
};
