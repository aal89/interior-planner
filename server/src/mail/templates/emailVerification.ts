import { type Locale, mailMessages } from '../../i18n/translations';
import { actionEmail } from './layout';
import type { MailTemplate } from './registration';

export type EmailVerificationTemplateData = {
    name: string;
    verifyUrl: string;
    expiresInHours: number;
};

export function emailVerificationTemplate(data: EmailVerificationTemplateData, locale: Locale): MailTemplate {
    const { name, verifyUrl, expiresInHours } = data;
    const m = mailMessages[locale].emailVerification;

    const { html, text } = actionEmail(
        {
            heading: m.heading,
            body: m.body.replace('{name}', name),
            expiresNotice: m.expiresNotice,
            expiresLabel: `${expiresInHours} ${expiresInHours === 1 ? m.hourSingular : m.hourPlural}`,
            cta: m.cta,
            url: verifyUrl,
            urlFallback: m.urlFallback,
            disclaimer: m.disclaimer,
        },
        locale,
    );

    return { subject: m.subject, html, text };
}
