import {
    ArmchairIcon,
    BrickWallIcon,
    Camera01Icon,
    ChatGptIcon,
    ClaudeIcon,
    DrawingModeIcon,
    ImageUpload01Icon,
    Presentation01Icon,
    ShoppingCart01Icon,
    SparklesIcon,
    ThreeDViewIcon,
    Tick02Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { Link } from 'react-router-dom';

import { AppLogo } from '@/components/AppLogo';
import { PublicNav } from '@/components/PublicNav';
import { buttonVariants } from '@/components/ui/button';
import { useAuth } from '@/context/AuthContext';
import { useLanguage } from '@/context/LanguageContext';
import { APP_NAME } from '@/lib/app';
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

/** The assistants the connector works with, by name and mark. */
const ASSISTANTS = [
    { icon: ClaudeIcon, name: 'Claude' },
    { icon: ChatGptIcon, name: 'ChatGPT' },
];

/** Short selling points, with a plain tick each. */
const Points = ({ items }: { items: string[] }) => (
    <ul className="mt-6 space-y-2.5">
        {items.map((item) => (
            <li key={item} className="flex gap-2.5 text-sm text-foreground">
                <HugeiconsIcon icon={Tick02Icon} size={18} className="mt-px shrink-0 text-brand-strong" />
                <span>{item}</span>
            </li>
        ))}
    </ul>
);

/** The "✦ AI-native" pill: a soft violet-to-blue tint, the colours people know from AI features. */
const AiBadge = () => {
    const { t } = useLanguage();
    return (
        <span className="inline-flex items-center gap-1 rounded-full bg-linear-to-r from-violet-100 to-blue-100 px-2.5 py-1 text-xs font-semibold text-violet-700 ring-1 ring-violet-200 ring-inset dark:from-violet-500/15 dark:to-blue-500/15 dark:text-violet-200 dark:ring-violet-400/25">
            <HugeiconsIcon icon={SparklesIcon} size={14} strokeWidth={2} />
            {t.landing.aiNative}
        </span>
    );
};

/** A product section: what it does on one side, what it looks like on the other. */
const Row = ({
    id,
    eyebrow,
    title,
    body,
    points,
    flip = false,
    children,
}: {
    id: string;
    eyebrow: React.ReactNode;
    title: string;
    body: string;
    points: string[];
    flip?: boolean;
    children: React.ReactNode;
}) => (
    <section id={id} className="scroll-mt-20 border-t border-border">
        <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 py-20 md:px-6 lg:grid-cols-2 lg:gap-16 lg:py-28">
            <div className={cn(flip && 'lg:order-last')}>
                <div className="text-sm font-medium text-brand-strong">{eyebrow}</div>
                <h2 className="mt-3 font-display text-4xl text-balance text-foreground md:text-5xl">{title}</h2>
                <p className="mt-5 max-w-lg text-pretty text-muted-foreground">{body}</p>
                <Points items={points} />
            </div>
            <div>{children}</div>
        </div>
    </section>
);

/** A picture of the product, in a plain frame. */
const Shot = ({ className, children }: { className?: string; children: React.ReactNode }) => (
    <div className={cn('overflow-hidden rounded-lg border border-border bg-card shadow-sm', className)}>{children}</div>
);

/** A made-up exchange with an assistant, to show what working from chat looks like. */
const ChatExample = () => {
    const { t } = useLanguage();
    return (
        <figure aria-label={t.landing.aiChatLabel} className="flex flex-col gap-4 p-5 md:p-6">
            <p className="ml-auto max-w-[85%] rounded-lg bg-muted px-4 py-3 text-sm text-foreground">
                {t.landing.aiChatUser}
            </p>
            <p className="flex items-center gap-2 text-xs text-muted-foreground">
                <HugeiconsIcon icon={Tick02Icon} size={14} className="text-brand-strong" />
                {t.landing.aiChatTool}
            </p>
            <p className="max-w-[92%] text-sm leading-relaxed text-foreground">{t.landing.aiChatAssistant}</p>
            <img
                src="/landing/plan.jpg"
                alt={t.landing.previewAlt}
                width={980}
                height={448}
                loading="lazy"
                className="w-3/4 rounded-md border border-border bg-white"
            />
        </figure>
    );
};

/** What the tool is, for visitors: the way in to an account, and to the demo. */
export const Landing = () => {
    const { t } = useLanguage();
    const { state } = useAuth();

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
                <section className="mx-auto max-w-6xl px-4 pt-20 pb-16 text-center md:px-6 lg:pt-28">
                    <a
                        href="#ai"
                        className="inline-flex items-center gap-2.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
                    >
                        <AiBadge />
                        {ASSISTANTS.map((a) => (
                            <span key={a.name} className="inline-flex items-center gap-1.5 font-medium text-foreground">
                                <HugeiconsIcon icon={a.icon} size={16} />
                                {a.name}
                            </span>
                        ))}
                    </a>
                    <h1 className="mx-auto mt-6 max-w-4xl font-display text-5xl text-balance text-foreground md:text-7xl">
                        {t.landing.title}
                    </h1>
                    <p className="mx-auto mt-6 max-w-2xl text-lg text-pretty text-muted-foreground">
                        {t.landing.subtitle}
                    </p>
                    <Ctas className="mt-9 justify-center" />

                    <Shot className="mt-16 text-left">
                        <div className="flex h-9 items-center gap-1.5 border-b border-border bg-muted/60 px-4">
                            {[0, 1, 2].map((i) => (
                                <span key={i} className="size-2.5 rounded-full bg-foreground/15" />
                            ))}
                        </div>
                        <img
                            src="/landing/editor.jpg"
                            alt={t.landing.previewAlt}
                            width={2000}
                            height={1180}
                            className="w-full"
                        />
                    </Shot>
                </section>

                <Row
                    id="features"
                    eyebrow={t.landing.drawEyebrow}
                    title={t.landing.drawTitle}
                    body={t.landing.drawBody}
                    points={[t.landing.drawPoint1, t.landing.drawPoint2, t.landing.drawPoint3]}
                >
                    <Shot>
                        <img
                            src="/landing/plan.jpg"
                            alt={t.landing.previewAlt}
                            width={980}
                            height={448}
                            loading="lazy"
                            className="w-full bg-white"
                        />
                    </Shot>
                </Row>

                <Row
                    id="view-3d"
                    flip
                    eyebrow={t.landing.view3dEyebrow}
                    title={t.landing.view3dTitle}
                    body={t.landing.view3dBody}
                    points={[
                        t.landing.view3dPoint1,
                        t.landing.view3dPoint2,
                        t.landing.view3dPoint3,
                        t.landing.view3dPoint4,
                    ]}
                >
                    <Shot className="bg-[#f2f1ed]">
                        <img
                            src="/landing/room-3d.jpg"
                            alt={t.landing.preview3dAlt}
                            width={1600}
                            height={1074}
                            loading="lazy"
                            className="w-full"
                        />
                    </Shot>
                </Row>

                <Row
                    id="ai"
                    eyebrow={<AiBadge />}
                    title={t.landing.aiTitle}
                    body={t.landing.aiBody}
                    points={[
                        t.landing.aiPoint1,
                        t.landing.aiPoint2,
                        t.landing.aiPoint3,
                        t.landing.aiPoint4,
                        t.landing.aiPoint5,
                    ]}
                >
                    <Shot>
                        <ChatExample />
                    </Shot>
                    <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-muted-foreground">
                        <span>{t.landing.aiWorksWith}</span>
                        {ASSISTANTS.map((a) => (
                            <span key={a.name} className="inline-flex items-center gap-1.5 font-medium text-foreground">
                                <HugeiconsIcon icon={a.icon} size={18} />
                                {a.name}
                            </span>
                        ))}
                    </div>
                    <p className="mt-2 text-sm text-muted-foreground">{t.landing.aiHowTo}</p>
                </Row>

                {/* Everything else, as a plain list */}
                <section className="border-t border-border bg-muted/40">
                    <div className="mx-auto max-w-6xl px-4 py-20 md:px-6 lg:py-28">
                        <h2 className="max-w-2xl font-display text-4xl text-balance text-foreground md:text-5xl">
                            {t.landing.featuresTitle}
                        </h2>
                        <p className="mt-4 text-muted-foreground">{t.landing.featuresBody}</p>
                        <ul className="mt-14 grid gap-x-10 gap-y-12 sm:grid-cols-2 lg:grid-cols-4">
                            {features.map((f) => (
                                <li key={f.title} className="border-t border-border pt-5">
                                    <HugeiconsIcon icon={f.icon} size={20} className="text-foreground" />
                                    <h3 className="mt-4 font-medium text-foreground">{f.title}</h3>
                                    <p className="mt-1.5 text-sm text-muted-foreground">{f.body}</p>
                                </li>
                            ))}
                        </ul>
                    </div>
                </section>

                {/* How it works */}
                <section className="border-t border-border">
                    <div className="mx-auto max-w-6xl px-4 py-20 md:px-6 lg:py-28">
                        <h2 className="font-display text-4xl text-foreground md:text-5xl">{t.landing.stepsTitle}</h2>
                        <ol className="mt-14 grid gap-10 md:grid-cols-3">
                            {steps.map((s, i) => (
                                <li key={s.title}>
                                    <span className="font-display text-3xl text-muted-foreground">0{i + 1}</span>
                                    <h3 className="mt-3 font-medium text-foreground">{s.title}</h3>
                                    <p className="mt-1.5 text-sm text-muted-foreground">{s.body}</p>
                                </li>
                            ))}
                        </ol>
                    </div>
                </section>

                {/* Closing call to action */}
                <section className="border-t border-border">
                    <div className="mx-auto max-w-6xl px-4 py-20 text-center md:px-6 lg:py-28">
                        <h2 className="mx-auto max-w-2xl font-display text-4xl text-balance text-foreground md:text-5xl">
                            {t.landing.finalTitle}
                        </h2>
                        <p className="mx-auto mt-4 max-w-xl text-pretty text-muted-foreground">{t.landing.finalBody}</p>
                        <Ctas className="mt-9 justify-center" />
                    </div>
                </section>
            </main>

            <footer className="border-t border-border bg-muted/40">
                <div className="mx-auto grid max-w-6xl gap-10 px-4 py-14 text-sm md:grid-cols-[2fr_1fr_1fr] md:px-6">
                    <div>
                        <AppLogo />
                        <p className="mt-3 text-muted-foreground">{t.landing.footer}</p>
                    </div>
                    <div>
                        <p className="font-medium text-foreground">{t.landing.footerProduct}</p>
                        <ul className="mt-3 space-y-2 text-muted-foreground">
                            <li>
                                <a href="#features" className="hover:text-foreground">
                                    {t.nav.features}
                                </a>
                            </li>
                            <li>
                                <a href="#view-3d" className="hover:text-foreground">
                                    {t.nav.view3d}
                                </a>
                            </li>
                            <li>
                                <a href="#ai" className="hover:text-foreground">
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
                {/* On phones the browser's bottom bar lies over the end of the page: room to scroll it clear. */}
                <div className="mx-auto max-w-6xl border-t border-border px-4 pt-6 pb-24 text-xs text-muted-foreground md:px-6 md:pb-6">
                    © {new Date().getFullYear()} {APP_NAME}
                </div>
            </footer>
        </div>
    );
};
