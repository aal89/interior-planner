import {
    AiChat02Icon,
    ArmchairIcon,
    Camera01Icon,
    DrawingModeIcon,
    ImageUpload01Icon,
    Presentation01Icon,
    ShoppingCart01Icon,
    BrickWallIcon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { Link } from 'react-router-dom';

import { AppMark, AppName } from '@/components/AppLogo';
import { PublicNav } from '@/components/PublicNav';
import { buttonVariants } from '@/components/ui/button';
import { useAuth } from '@/context/AuthContext';
import { useLanguage } from '@/context/LanguageContext';
import { cn } from '@/lib/utils';

/** The two calls to action: an account (or, logged in, the projects) and the demo. */
const Ctas = ({ className }: { className?: string }) => {
    const { t } = useLanguage();
    const { state } = useAuth();
    return (
        <div className={cn('flex flex-wrap items-center gap-3', className)}>
            {state === 'loggedin' ? (
                <Link to="/dashboard" className={buttonVariants({ size: 'lg' })}>
                    {t.landing.ctaProjects}
                </Link>
            ) : (
                <Link to="/signup" className={buttonVariants({ size: 'lg' })}>
                    {t.landing.ctaSignup}
                </Link>
            )}
            <Link to="/editor" className={buttonVariants({ variant: 'outline', size: 'lg' })}>
                {t.landing.ctaDemo}
            </Link>
        </div>
    );
};

/** What the tool is, for visitors: the way in to an account, and to the demo. */
export const Landing = () => {
    const { t } = useLanguage();

    const features = [
        { icon: BrickWallIcon, title: t.landing.featureWallsTitle, body: t.landing.featureWallsBody },
        { icon: ArmchairIcon, title: t.landing.featureFurnitureTitle, body: t.landing.featureFurnitureBody },
        { icon: DrawingModeIcon, title: t.landing.featureStyleTitle, body: t.landing.featureStyleBody },
        { icon: ImageUpload01Icon, title: t.landing.featureImportTitle, body: t.landing.featureImportBody },
        { icon: ShoppingCart01Icon, title: t.landing.featureListTitle, body: t.landing.featureListBody },
        { icon: Presentation01Icon, title: t.landing.featureSheetTitle, body: t.landing.featureSheetBody },
        { icon: AiChat02Icon, title: t.landing.featureAiTitle, body: t.landing.featureAiBody },
        { icon: Camera01Icon, title: t.landing.featureStudioTitle, body: t.landing.featureStudioBody },
    ];
    const steps = [
        { title: t.landing.step1Title, body: t.landing.step1Body },
        { title: t.landing.step2Title, body: t.landing.step2Body },
        { title: t.landing.step3Title, body: t.landing.step3Body },
    ];

    return (
        <div className="min-h-dvh bg-background">
            <PublicNav />

            <main>
                {/* Hero */}
                <section className="mx-auto grid max-w-6xl items-center gap-12 px-4 pt-16 pb-20 md:px-6 lg:grid-cols-[1fr_1.15fr] lg:pt-24">
                    <div>
                        <p className="mb-5 inline-flex rounded-full border border-[#2dd4bf]/40 bg-[#2dd4bf]/10 px-3 py-1 text-xs font-medium text-[#0d9488] dark:text-[#2dd4bf]">
                            {t.landing.badge}
                        </p>
                        <h1 className="text-4xl font-semibold tracking-tight text-balance text-foreground md:text-5xl">
                            {t.landing.title}
                        </h1>
                        <p className="mt-5 max-w-xl text-lg text-pretty text-muted-foreground">{t.landing.subtitle}</p>
                        <Ctas className="mt-8" />
                    </div>
                    <figure className="relative">
                        <div
                            className="absolute -inset-4 -z-10 rounded-[2.5rem] bg-gradient-to-br from-[#2dd4bf]/25 to-[#38bdf8]/25 blur-2xl"
                            aria-hidden="true"
                        />
                        <img
                            src="/landing/plan.jpg"
                            alt={t.landing.previewAlt}
                            width={980}
                            height={660}
                            className="w-full rounded-3xl border border-border bg-white shadow-2xl"
                        />
                    </figure>
                </section>

                {/* Features */}
                <section className="border-t border-border bg-muted/30">
                    <div className="mx-auto max-w-6xl px-4 py-20 md:px-6">
                        <h2 className="text-2xl font-semibold tracking-tight text-foreground md:text-3xl">
                            {t.landing.featuresTitle}
                        </h2>
                        <p className="mt-2 text-muted-foreground">{t.landing.featuresBody}</p>
                        <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                            {features.map((f) => (
                                <li key={f.title} className="rounded-2xl border border-border bg-card p-5">
                                    <div className="flex size-10 items-center justify-center rounded-xl bg-[#2dd4bf]/12 text-[#0d9488] dark:text-[#2dd4bf]">
                                        <HugeiconsIcon icon={f.icon} size={20} />
                                    </div>
                                    <h3 className="mt-4 font-medium text-foreground">{f.title}</h3>
                                    <p className="mt-1.5 text-sm text-muted-foreground">{f.body}</p>
                                </li>
                            ))}
                        </ul>
                    </div>
                </section>

                {/* How it works */}
                <section className="mx-auto max-w-6xl px-4 py-20 md:px-6">
                    <h2 className="text-2xl font-semibold tracking-tight text-foreground md:text-3xl">
                        {t.landing.stepsTitle}
                    </h2>
                    <ol className="mt-10 grid gap-8 md:grid-cols-3">
                        {steps.map((s, i) => (
                            <li key={s.title} className="flex gap-4">
                                <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#2dd4bf] to-[#38bdf8] text-sm font-semibold text-white">
                                    {i + 1}
                                </span>
                                <div>
                                    <h3 className="font-medium text-foreground">{s.title}</h3>
                                    <p className="mt-1.5 text-sm text-muted-foreground">{s.body}</p>
                                </div>
                            </li>
                        ))}
                    </ol>
                </section>

                {/* AI assistant */}
                <section className="mx-auto max-w-6xl px-4 pb-20 md:px-6">
                    <div className="flex flex-col gap-6 rounded-3xl border border-[#38bdf8]/30 bg-gradient-to-br from-[#2dd4bf]/10 to-[#38bdf8]/10 p-8 md:flex-row md:items-center md:p-10">
                        <div className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-background text-[#0284c7] shadow-sm dark:text-[#38bdf8]">
                            <HugeiconsIcon icon={AiChat02Icon} size={28} />
                        </div>
                        <div>
                            <p className="text-xs font-semibold tracking-wide text-[#0284c7] uppercase dark:text-[#38bdf8]">
                                {t.landing.aiBadge}
                            </p>
                            <h2 className="mt-1 text-xl font-semibold text-foreground">{t.landing.aiTitle}</h2>
                            <p className="mt-2 max-w-3xl text-muted-foreground">{t.landing.aiBody}</p>
                        </div>
                    </div>
                </section>

                {/* Closing call to action */}
                <section className="border-t border-border">
                    <div className="mx-auto flex max-w-6xl flex-col items-start gap-6 px-4 py-20 md:flex-row md:items-center md:justify-between md:px-6">
                        <div>
                            <h2 className="text-2xl font-semibold tracking-tight text-foreground">
                                {t.landing.finalTitle}
                            </h2>
                            <p className="mt-2 max-w-2xl text-muted-foreground">{t.landing.finalBody}</p>
                        </div>
                        <Ctas className="shrink-0" />
                    </div>
                </section>
            </main>

            <footer className="border-t border-border">
                <div className="mx-auto flex max-w-6xl items-center gap-2.5 px-4 py-8 text-sm text-muted-foreground md:px-6">
                    <AppMark className="size-5" />
                    <AppName className="text-sm" />
                    <span>· {t.landing.footer}</span>
                </div>
            </footer>
        </div>
    );
};
