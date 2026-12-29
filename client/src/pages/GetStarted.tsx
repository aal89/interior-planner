import { Route01Icon, SparklesIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { Link } from 'react-router-dom';

import { ConnectorAddress, PromptList } from '@/components/CopyParts';
import { Shot } from '@/components/PublicParts';
import { buttonVariants } from '@/components/ui/button';
import { useLanguage } from '@/context/LanguageContext';
import { TOUR_PATH } from '@/hooks/use-editor-tour';
import { useHashScroll } from '@/hooks/use-hash-scroll';
import { GET_STARTED } from '@/i18n/get-started';

type Section = (typeof GET_STARTED)['en-US']['sections'][number];

/** One subject: what to do in order, a picture, and what else there is to know. `children` go below the steps. */
const SectionBlock = ({
    section,
    enlarge,
    children,
}: {
    section: Section;
    enlarge: string;
    children?: React.ReactNode;
}) => (
    <section id={section.id} className="scroll-mt-4 space-y-5 border-t border-border pt-8">
        <div className="max-w-2xl space-y-2">
            <h2 className="text-lg font-semibold text-foreground">{section.title}</h2>
            <p className="text-sm text-pretty text-muted-foreground">{section.intro}</p>
        </div>
        {section.steps && (
            <ol className="max-w-2xl space-y-2.5">
                {section.steps.map((step, i) => (
                    <li key={step} className="flex gap-3 text-sm text-foreground">
                        <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-brand/12 text-xs font-semibold text-brand-strong tabular-nums dark:text-brand">
                            {i + 1}
                        </span>
                        <span className="pt-0.5 text-pretty">{step}</span>
                    </li>
                ))}
            </ol>
        )}
        {children}
        {section.image && (
            <Shot>
                <a href={section.image.src} target="_blank" rel="noreferrer" title={enlarge}>
                    <img
                        src={section.image.src}
                        alt={section.image.alt}
                        width={section.image.width}
                        height={section.image.height}
                        loading="lazy"
                        className="h-auto w-full bg-white"
                    />
                </a>
            </Shot>
        )}
        {section.points && (
            <dl className="grid gap-x-8 gap-y-5 sm:grid-cols-2">
                {section.points.map((point) => (
                    <div key={point.title}>
                        <dt className="text-sm font-medium text-foreground">{point.title}</dt>
                        <dd className="mt-1 text-sm text-pretty text-muted-foreground">{point.body}</dd>
                    </div>
                ))}
            </dl>
        )}
    </section>
);

/** What the planner can do and how, with pictures, to come back to after the tour of the editor. */
export const GetStarted = () => {
    const { lang } = useLanguage();
    const content = GET_STARTED[lang];
    const { ai, shortcuts } = content;
    useHashScroll();

    const contents = [
        ...content.sections.map(({ id, title }) => ({ id, title })),
        { id: ai.id, title: ai.title },
        { id: 'shortcuts', title: shortcuts.title },
    ];

    return (
        <div className="mx-auto grid max-w-5xl gap-10 lg:grid-cols-[minmax(0,1fr)_13rem]">
            <div className="min-w-0 space-y-10">
                <div>
                    <h1 className="text-xl font-semibold text-foreground">{content.title}</h1>
                    <p className="mt-1 max-w-2xl text-sm text-pretty text-muted-foreground">{content.intro}</p>
                    <div className="mt-6 grid gap-4 sm:grid-cols-2">
                        {/* The tour points at the editor's toolbar, which a phone does not show. */}
                        <div className="hidden flex-col items-start gap-3 rounded-2xl border border-border bg-card p-4 md:flex">
                            <div className="flex size-9 items-center justify-center rounded-xl bg-brand/12 text-brand-strong dark:text-brand">
                                <HugeiconsIcon icon={Route01Icon} size={18} />
                            </div>
                            <div className="flex-1">
                                <h2 className="font-medium text-foreground">{content.tourTitle}</h2>
                                <p className="mt-1 text-sm text-muted-foreground">{content.tourBody}</p>
                            </div>
                            <Link to={TOUR_PATH} className={buttonVariants({ size: 'sm' })}>
                                {content.tourAction}
                            </Link>
                        </div>
                        <div className="flex flex-col items-start gap-3 rounded-2xl border border-brand/50 bg-brand/8 p-4">
                            <div className="flex size-9 items-center justify-center rounded-xl bg-brand/12 text-brand-strong dark:text-brand">
                                <HugeiconsIcon icon={SparklesIcon} size={18} />
                            </div>
                            <div className="flex-1">
                                <h2 className="font-medium text-foreground">{content.aiTitle}</h2>
                                <p className="mt-1 text-sm text-muted-foreground">{content.aiBody}</p>
                            </div>
                            <a href={`#${ai.id}`} className={buttonVariants({ size: 'sm', variant: 'outline' })}>
                                {content.aiAction}
                            </a>
                        </div>
                    </div>
                </div>

                {content.sections.map((section) => (
                    <SectionBlock key={section.id} section={section} enlarge={content.enlarge} />
                ))}

                <SectionBlock section={ai} enlarge={content.enlarge}>
                    <div className="max-w-2xl space-y-1.5">
                        <p className="text-sm font-medium text-foreground">{ai.addressLabel}</p>
                        <ConnectorAddress />
                        <Link
                            to="/dashboard/settings#ai-assistants"
                            className="inline-block text-sm text-muted-foreground underline underline-offset-3 hover:text-foreground"
                        >
                            {ai.settingsLink}
                        </Link>
                    </div>
                    <div className="max-w-2xl space-y-2">
                        <h3 className="text-sm font-medium text-foreground">{ai.promptsTitle}</h3>
                        <PromptList prompts={ai.prompts} />
                    </div>
                </SectionBlock>

                <section id="shortcuts" className="scroll-mt-4 space-y-5 border-t border-border pt-8">
                    <div className="space-y-2">
                        <h2 className="text-lg font-semibold text-foreground">{shortcuts.title}</h2>
                        <p className="text-sm text-muted-foreground">{shortcuts.intro}</p>
                    </div>
                    <dl className="grid gap-x-8 gap-y-2 sm:grid-cols-2">
                        {shortcuts.keys.map(({ keys, does }) => (
                            <div key={keys} className="flex items-center gap-3 text-sm">
                                <dt className="w-16 shrink-0">
                                    <kbd className="rounded-md border border-border bg-muted px-1.5 py-0.5 font-sans text-xs text-foreground">
                                        {keys}
                                    </kbd>
                                </dt>
                                <dd className="text-muted-foreground">{does}</dd>
                            </div>
                        ))}
                    </dl>
                </section>

                <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border bg-card p-4">
                    <div>
                        <h2 className="font-medium text-foreground">{content.helpTitle}</h2>
                        <p className="mt-0.5 text-sm text-muted-foreground">{content.helpBody}</p>
                    </div>
                    <Link to="/dashboard/support" className={buttonVariants({ size: 'sm', variant: 'outline' })}>
                        {content.helpAction}
                    </Link>
                </section>
            </div>

            <nav aria-label={content.contents} className="hidden lg:block">
                <div className="sticky top-0">
                    <p className="text-sm font-medium text-foreground">{content.contents}</p>
                    <ul className="mt-3 space-y-2 border-l border-border text-sm text-muted-foreground">
                        {contents.map(({ id, title }) => (
                            <li key={id}>
                                <a href={`#${id}`} className="block pl-3 hover:text-foreground">
                                    {title}
                                </a>
                            </li>
                        ))}
                    </ul>
                </div>
            </nav>
        </div>
    );
};
