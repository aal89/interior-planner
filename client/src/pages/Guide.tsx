import { Tick02Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { type GuideId } from '@shared/routes';
import { useEffect } from 'react';
import { Link, useNavigationType } from 'react-router-dom';

import { PublicFooter } from '@/components/PublicFooter';
import { PublicNav } from '@/components/PublicNav';
import { Ctas, Shot } from '@/components/PublicParts';
import { useLanguage } from '@/context/LanguageContext';
import { type GuideContent, GUIDES } from '@/i18n/guides';
import { APP_NAME } from '@/lib/app';

const Figure = ({ image, lazy = true }: { image: GuideContent['hero']; lazy?: boolean }) => (
    <figure>
        <Shot>
            <img
                src={image.src}
                alt={image.alt}
                width={image.width}
                height={image.height}
                loading={lazy ? 'lazy' : undefined}
                className="h-auto w-full bg-white"
            />
        </Shot>
        {image.caption && <figcaption className="mt-3 text-sm text-muted-foreground">{image.caption}</figcaption>}
    </figure>
);

const Chat = ({ chat }: { chat: NonNullable<GuideContent['steps'][number]['chat']> }) => {
    const { t } = useLanguage();
    return (
        <Shot className="max-w-2xl">
            <figure aria-label={t.landing.aiChatLabel} className="flex flex-col gap-4 p-5 md:p-6">
                <p className="ml-auto max-w-[85%] rounded-lg bg-muted px-4 py-3 text-sm text-foreground">{chat.user}</p>
                <p className="flex items-center gap-2 text-xs text-muted-foreground">
                    <HugeiconsIcon icon={Tick02Icon} size={14} className="shrink-0 text-brand-strong" />
                    {APP_NAME} · {chat.tool}
                </p>
                <p className="max-w-[92%] text-sm leading-relaxed text-foreground">{chat.assistant}</p>
            </figure>
        </Shot>
    );
};

/** A content page, for people who search for what the tool does. What it says is in i18n/guides.ts. */
export const Guide = ({ id }: { id: GuideId }) => {
    const { lang, homePath } = useLanguage();
    const navigation = useNavigationType();
    const guide = GUIDES[id][lang];

    // Links to these pages are often far down another one; the back button keeps its own position.
    useEffect(() => {
        if (id && navigation !== 'POP') window.scrollTo(0, 0);
    }, [id, navigation]);

    return (
        <div className="min-h-dvh bg-background">
            <PublicNav />

            <main>
                <article>
                    <header className="mx-auto max-w-5xl px-4 pt-10 pb-16 md:px-6">
                        <nav className="text-sm text-muted-foreground">
                            <Link to={homePath} className="hover:text-foreground">
                                {APP_NAME}
                            </Link>
                            <span aria-hidden="true"> / </span>
                            <span aria-current="page">{guide.link}</span>
                        </nav>
                        <h1 className="mt-8 max-w-3xl font-display text-4xl text-balance wrap-break-word hyphens-auto text-foreground sm:text-5xl md:text-6xl">
                            {guide.title}
                        </h1>
                        <p className="mt-6 max-w-2xl text-lg text-pretty text-muted-foreground">{guide.intro}</p>
                        <Ctas className="mt-8 mb-12" />
                        <Figure image={guide.hero} lazy={false} />
                    </header>

                    <section className="border-t border-border">
                        <div className="mx-auto max-w-5xl px-4 py-16 md:px-6 lg:py-24">
                            <h2 className="font-display text-4xl text-balance text-foreground md:text-5xl">
                                {guide.stepsTitle}
                            </h2>
                            <ol className="mt-12 space-y-16">
                                {guide.steps.map((step, i) => (
                                    <li key={step.title}>
                                        <h3 className="text-xl font-medium text-foreground">
                                            {i + 1}. {step.title}
                                        </h3>
                                        <div className="mt-3 max-w-2xl space-y-3 text-pretty wrap-break-word text-muted-foreground">
                                            {step.body.map((paragraph) => (
                                                <p key={paragraph}>{paragraph}</p>
                                            ))}
                                        </div>
                                        {step.chat && (
                                            <div className="mt-7">
                                                <Chat chat={step.chat} />
                                            </div>
                                        )}
                                        {step.image && (
                                            <div className="mt-7">
                                                <Figure image={step.image} />
                                            </div>
                                        )}
                                    </li>
                                ))}
                            </ol>
                        </div>
                    </section>

                    <section className="border-t border-border bg-muted/40">
                        <div className="mx-auto max-w-5xl px-4 py-16 md:px-6 lg:py-24">
                            <h2 className="font-display text-4xl text-balance text-foreground md:text-5xl">
                                {guide.tipsTitle}
                            </h2>
                            <p className="mt-4 max-w-2xl text-muted-foreground">{guide.tipsIntro}</p>
                            <ul className="mt-12 grid gap-x-10 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
                                {guide.tips.map((tip) => (
                                    <li key={tip.title} className="border-t border-border pt-5">
                                        <h3 className="font-medium text-foreground">{tip.title}</h3>
                                        <p className="mt-1.5 text-sm text-muted-foreground">{tip.body}</p>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    </section>

                    <section className="border-t border-border">
                        <div className="mx-auto max-w-5xl px-4 py-16 md:px-6 lg:py-24">
                            <h2 className="font-display text-4xl text-balance text-foreground md:text-5xl">
                                {guide.faqTitle}
                            </h2>
                            <dl className="mt-10 max-w-3xl divide-y divide-border">
                                {guide.faq.map((item) => (
                                    <div key={item.question} className="py-6">
                                        <dt className="font-medium text-foreground">{item.question}</dt>
                                        <dd className="mt-2 text-pretty text-muted-foreground">{item.answer}</dd>
                                    </div>
                                ))}
                            </dl>
                        </div>
                    </section>
                </article>

                <section className="border-t border-border">
                    <div className="mx-auto max-w-5xl px-4 py-16 text-center md:px-6 lg:py-24">
                        <h2 className="mx-auto max-w-2xl font-display text-4xl text-balance text-foreground md:text-5xl">
                            {guide.finalTitle}
                        </h2>
                        <p className="mx-auto mt-4 max-w-xl text-pretty text-muted-foreground">{guide.finalBody}</p>
                        <Ctas className="mt-9 justify-center" />
                    </div>
                </section>
            </main>

            <PublicFooter />
        </div>
    );
};
