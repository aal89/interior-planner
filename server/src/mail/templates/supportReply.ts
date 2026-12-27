import { type Locale, mailMessages } from '../../i18n/translations';
import { actionEmail } from './layout';
import type { MailTemplate } from './registration';

export type SupportReplyTemplateData = {
    name: string;
    /** The ticket's subject, as the user wrote it. */
    subject: string;
    ticketUrl: string;
};

// Says that there is an answer, not what it is: the conversation is on the site, where they can reply.
export function supportReplyTemplate(data: SupportReplyTemplateData, locale: Locale): MailTemplate {
    const { name, subject, ticketUrl } = data;
    const m = mailMessages[locale].supportReply;

    const { html, text } = actionEmail(
        {
            heading: m.heading,
            // Functions, so a `$&` in what the user typed is not taken for a replacement pattern.
            body: m.body.replace('{subject}', () => subject).replace('{name}', () => name),
            cta: m.cta,
            url: ticketUrl,
            urlFallback: m.urlFallback,
            disclaimer: m.disclaimer,
        },
        locale,
    );

    return { subject: m.subject.replace('{subject}', () => subject), html, text };
}
