import { type Locale, mailMessages } from '../../i18n/translations';
import { actionEmail } from './layout';

export type RegistrationTemplateData = {
    name: string;
    verifyUrl: string;
    expiresInHours: number;
};

export type MailTemplate = {
    subject: string;
    html: string;
    text: string;
};

export function registrationTemplate(data: RegistrationTemplateData, locale: Locale): MailTemplate {
    const { name, verifyUrl, expiresInHours } = data;
    const m = mailMessages[locale].registration;

    const { html, text } = actionEmail(
        {
            heading: m.heading.replace('{name}', name),
            body: m.body,
            expiresNotice: m.expiresNotice,
            expiresLabel: `${expiresInHours} ${expiresInHours === 1 ? m.hourSingular : m.hourPlural}`,
            cta: m.cta,
            url: verifyUrl,
            urlFallback: m.urlFallback,
            disclaimer: m.disclaimer,
        },
        locale,
    );

    return { subject: m.subject.replace('{name}', name), html, text };
}
