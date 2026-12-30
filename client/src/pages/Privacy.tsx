import { useEffect } from 'react';
import { Link, useNavigationType } from 'react-router-dom';

import { PublicFooter } from '@/components/PublicFooter';
import { PublicNav } from '@/components/PublicNav';
import { useLanguage } from '@/context/LanguageContext';
import { PRIVACY } from '@/i18n/privacy';
import { PRIVACY_CONTACT } from '@/lib/app';

const LINK = 'font-medium text-brand-strong hover:underline dark:text-brand';

/** The privacy and cookie statement. What it says is in i18n/privacy.ts. */
export const Privacy = () => {
    const { lang } = useLanguage();
    const navigation = useNavigationType();
    const page = PRIVACY[lang];

    // The link here is in the footer; the back button keeps its own position.
    useEffect(() => {
        if (navigation !== 'POP') window.scrollTo(0, 0);
    }, [navigation]);

    return (
        <div className="min-h-dvh bg-background">
            <PublicNav />
            <main className="mx-auto max-w-3xl px-4 py-16 md:px-6 lg:py-20">
                <h1 className="font-display text-4xl text-balance text-foreground md:text-5xl">{page.title}</h1>
                <p className="mt-3 text-sm text-muted-foreground">{page.updated}</p>
                <p className="mt-6 text-lg text-pretty text-muted-foreground">{page.intro}</p>

                {page.sections.map((section) => (
                    <section key={section.title} className="mt-12">
                        <h2 className="text-xl font-medium text-foreground">{section.title}</h2>
                        {section.body?.map((paragraph) => (
                            <p key={paragraph} className="mt-3 text-pretty text-muted-foreground">
                                {paragraph}
                            </p>
                        ))}
                        {section.points && (
                            <dl className="mt-2 divide-y divide-border">
                                {section.points.map((point) => (
                                    <div key={point.term} className="py-4">
                                        <dt className="font-medium text-foreground">{point.term}</dt>
                                        <dd className="mt-1 text-pretty text-muted-foreground">{point.text}</dd>
                                    </div>
                                ))}
                            </dl>
                        )}
                    </section>
                ))}

                <section className="mt-12 text-muted-foreground">
                    <h2 className="text-xl font-medium text-foreground">{page.contactTitle}</h2>
                    <p className="mt-3">{page.contactBody}</p>
                    {PRIVACY_CONTACT.name && <p className="mt-3">{PRIVACY_CONTACT.name}</p>}
                    {PRIVACY_CONTACT.email && (
                        <p>
                            <a href={`mailto:${PRIVACY_CONTACT.email}`} className={LINK}>
                                {PRIVACY_CONTACT.email}
                            </a>
                        </p>
                    )}
                    <p className="mt-3">
                        <Link to="/dashboard/support" className={LINK}>
                            {page.contactSupport}
                        </Link>
                    </p>
                    <ul className="mt-6 space-y-2 text-sm">
                        <li>
                            <a
                                href="https://business.safety.google/privacy/"
                                target="_blank"
                                rel="noreferrer"
                                className={LINK}
                            >
                                {page.googleLink}
                            </a>
                        </li>
                        <li>
                            <a
                                href="https://www.autoriteitpersoonsgegevens.nl/"
                                target="_blank"
                                rel="noreferrer"
                                className={LINK}
                            >
                                {page.authorityLink}
                            </a>
                        </li>
                    </ul>
                </section>
            </main>
            <PublicFooter />
        </div>
    );
};
