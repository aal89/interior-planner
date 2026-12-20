import { type Locale, mailMessages } from '../../i18n/translations';
import { actionEmail } from './layout';
import type { MailTemplate } from './registration';

export type PasswordResetTemplateData = {
    name: string;
    resetUrl: string;
    expiresInHours: number;
};

export function passwordResetTemplate(data: PasswordResetTemplateData, locale: Locale): MailTemplate {
    const { name, resetUrl, expiresInHours } = data;
    const m = mailMessages[locale].passwordReset;

    const { html, text } = actionEmail(
        {
            heading: m.heading,
            body: m.body.replace('{name}', name),
            expiresNotice: m.expiresNotice,
            expiresLabel: `${expiresInHours} ${expiresInHours === 1 ? m.hourSingular : m.hourPlural}`,
            cta: m.cta,
            url: resetUrl,
            urlFallback: m.urlFallback,
            disclaimer: m.disclaimer,
        },
        locale,
    );

    return { subject: m.subject, html, text };
}
