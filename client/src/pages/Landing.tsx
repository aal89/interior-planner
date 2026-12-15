import {
    AiMagicIcon,
    ArmchairIcon,
    BrickWallIcon,
    Camera01Icon,
    ChatGptIcon,
    CheckmarkCircle02Icon,
    ClaudeIcon,
    DrawingModeIcon,
    ImageUpload01Icon,
    Presentation01Icon,
    ShoppingCart01Icon,
    ThreeDViewIcon,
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

/** A list of short selling points, each with a check. */
const Points = ({ items, className }: { items: string[]; className?: string }) => (
    <ul className={cn('space-y-2.5', className)}>
        {items.map((item) => (
            <li key={item} className="flex gap-2.5 text-sm text-foreground">
                <HugeiconsIcon
                    icon={CheckmarkCircle02Icon}
                    size={18}
                    className="mt-px shrink-0 text-[#0d9488] dark:text-[#2dd4bf]"
                />
                <span>{item}</span>
            </li>
        ))}
    </ul>
);

/** The assistants the connector works with, as chips with their marks. */
const Assistants = () => (
    <div className="flex flex-wrap gap-2">
        {[
            { icon: ClaudeIcon, name: 'Claude' },
            { icon: ChatGptIcon, name: 'ChatGPT' },
        ].map((a) => (
            <span
                key={a.name}
                className="inline-flex items-center gap-2 rounded-full border border-border bg-background px-3.5 py-1.5 text-sm font-medium text-foreground shadow-xs"
            >
                <HugeiconsIcon icon={a.icon} size={18} />
                {a.name}
            </span>
        ))}
    </div>
);

/** A made-up exchange with an assistant, to show what working from chat looks like. */
const ChatExample = () => {
    const { t } = useLanguage();
    return (
        <figure
            aria-label={t.landing.aiChatLabel}
            className="flex flex-col gap-3 rounded-3xl border border-border bg-background p-5 shadow-xl md:p-6"
        >
            <p className="ml-auto max-w-[85%] rounded-2xl rounded-br-md bg-muted px-4 py-3 text-sm text-foreground">
                {t.landing.aiChatUser}
            </p>
            <p className="inline-flex items-center gap-2 self-start rounded-full border border-[#2dd4bf]/40 bg-[#2dd4bf]/10 px-3 py-1 text-xs font-medium text-[#0d9488] dark:text-[#2dd4bf]">
                <HugeiconsIcon icon={CheckmarkCircle02Icon} size={14} />
                {t.landing.aiChatTool}
            </p>
            <p className="max-w-[92%] text-sm leading-relaxed text-foreground">{t.landing.aiChatAssistant}</p>
            <img
                src="/landing/plan.jpg"
                alt={t.landing.previewAlt}
                width={980}
                height={660}
                loading="lazy"
                className="mt-1 w-3/4 rounded-xl border border-border bg-white"
            />
        </figure>
    );
};

/** What the tool is, for visitors: the way in to an account, and to the demo. */
export const Landing = () => {
    const { t } = useLanguage();

    const features = [
        { icon: BrickWallIcon, title: t.landing.featureWallsTitle, body: t.landing.featureWallsBody },
        { icon: ArmchairIcon, title: t.landing.featureFurnitureTitle, body: t.landing.featureFurnitureBody },
        { icon: DrawingModeIcon, title: t.landing.featureStyleTitle, body: t.landing.featureStyleBody },
        { icon: ThreeDViewIcon, title: t.landing.feature3dTitle, body: t.landing.feature3dBody },
        { icon: ImageUpload01Icon, title: t.landing.featureImportTitle, body: t.landing.featureImportBody },
        { icon: ShoppingCart01Icon, title: t.landing.featureListTitle, body: t.landing.featureListBody },
        { icon: Presentation01Icon, title: t.landing.featureSheetTitle, body: t.landing.featureSheetBody },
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
                <section className="mx-auto grid max-w-6xl items-center gap-12 px-4 pt-16 pb-24 md:px-6 lg:grid-cols-[1fr_1.15fr] lg:pt-24">
                    <div>
                        <p className="mb-5 inline-flex flex-wrap items-center gap-x-2 gap-y-1 rounded-full border border-[#38bdf8]/40 bg-gradient-to-r from-[#2dd4bf]/10 to-[#38bdf8]/10 py-1 pr-3 pl-1 text-xs font-medium text-foreground">
                            <span className="inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-[#2dd4bf] to-[#38bdf8] px-2 py-0.5 font-semibold text-white">
                                <HugeiconsIcon icon={AiMagicIcon} size={13} />
                                {t.landing.badgeAi}
                            </span>
                            {t.landing.badgeWorksWith}
                        </p>
                        <h1 className="text-4xl font-semibold tracking-tight text-balance text-foreground md:text-5xl">
                            {t.landing.title}
                        </h1>
                        <p className="mt-5 max-w-xl text-lg text-pretty text-muted-foreground">{t.landing.subtitle}</p>
                        <Ctas className="mt-8" />
                    </div>
                    <figure className="relative pb-10 sm:pb-16">
                        <div
                            className="absolute -inset-4 -z-10 rounded-[2.5rem] bg-gradient-to-br from-[#2dd4bf]/25 to-[#38bdf8]/25 blur-2xl"
                            aria-hidden="true"
                        />
                        <img
                            src="/landing/plan.jpg"
                            alt={t.landing.previewAlt}
                            width={980}
                            height={660}
                            className="w-[88%] rounded-3xl border border-border bg-white shadow-2xl"
                        />
                        <div className="absolute right-0 bottom-0 w-[58%] overflow-hidden rounded-2xl border-4 border-background bg-[#f2f1ed] shadow-2xl">
                            <img
                                src="/landing/room-3d.jpg"
                                alt={t.landing.preview3dAlt}
                                width={1600}
                                height={1114}
                                className="w-full"
                            />
                            <span className="absolute top-2.5 left-2.5 inline-flex items-center gap-1 rounded-full bg-foreground px-2.5 py-0.5 text-xs font-semibold text-background">
                                <HugeiconsIcon icon={ThreeDViewIcon} size={13} />
                                {t.landing.preview3dLabel}
                            </span>
                        </div>
                    </figure>
                </section>

                {/* AI native */}
                <section className="border-t border-border bg-gradient-to-br from-[#2dd4bf]/10 via-background to-[#38bdf8]/12">
                    <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 py-20 md:px-6 lg:grid-cols-[1.05fr_1fr]">
                        <div>
                            <p className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-wide text-[#0284c7] uppercase dark:text-[#38bdf8]">
                                <HugeiconsIcon icon={AiMagicIcon} size={15} />
                                {t.landing.aiEyebrow}
                            </p>
                            <h2 className="mt-2 text-3xl font-semibold tracking-tight text-balance text-foreground md:text-4xl">
                                {t.landing.aiTitle}
                            </h2>
                            <p className="mt-4 max-w-xl text-pretty text-muted-foreground">{t.landing.aiBody}</p>
                            <Points
                                className="mt-6"
                                items={[
                                    t.landing.aiPoint1,
                                    t.landing.aiPoint2,
                                    t.landing.aiPoint3,
                                    t.landing.aiPoint4,
                                    t.landing.aiPoint5,
                                ]}
                            />
                            <div className="mt-8 flex flex-wrap items-center gap-3">
                                <span className="text-sm text-muted-foreground">{t.landing.aiWorksWith}</span>
                                <Assistants />
                            </div>
                            <p className="mt-4 max-w-xl text-sm text-muted-foreground">{t.landing.aiHowTo}</p>
                        </div>
                        <ChatExample />
                    </div>
                </section>

                {/* 3D */}
                <section className="mx-auto grid max-w-6xl items-center gap-12 px-4 py-20 md:px-6 lg:grid-cols-[1.2fr_1fr]">
                    <figure className="relative order-last lg:order-first">
                        <div
                            className="absolute -inset-4 -z-10 rounded-[2.5rem] bg-gradient-to-br from-[#38bdf8]/20 to-[#2dd4bf]/20 blur-2xl"
                            aria-hidden="true"
                        />
                        <img
                            src="/landing/room-3d.jpg"
                            alt={t.landing.preview3dAlt}
                            width={1600}
                            height={1114}
                            loading="lazy"
                            className="w-full rounded-3xl border border-border bg-[#f2f1ed] shadow-2xl"
                        />
                    </figure>
                    <div>
                        <p className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-wide text-[#0d9488] uppercase dark:text-[#2dd4bf]">
                            <HugeiconsIcon icon={ThreeDViewIcon} size={15} />
                            {t.landing.view3dEyebrow}
                        </p>
                        <h2 className="mt-2 text-3xl font-semibold tracking-tight text-balance text-foreground md:text-4xl">
                            {t.landing.view3dTitle}
                        </h2>
                        <p className="mt-4 text-pretty text-muted-foreground">{t.landing.view3dBody}</p>
                        <Points
                            className="mt-6"
                            items={[
                                t.landing.view3dPoint1,
                                t.landing.view3dPoint2,
                                t.landing.view3dPoint3,
                                t.landing.view3dPoint4,
                            ]}
                        />
                    </div>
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
