import { type Locale, mailMessages } from '../../i18n/translations';
import { layout } from './layout';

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
    const lm = mailMessages[locale].layout;

    const subject = m.subject.replace('{name}', name);
    const heading = m.heading.replace('{name}', name);

    const hourLabel = expiresInHours === 1 ? m.hourSingular : m.hourPlural;
    const expiresLabel = `${expiresInHours} ${hourLabel}`;
    const expiresNotice = m.expiresNotice.replace(
        '{expiresLabel}',
        `<strong style="color:#f0f0f0;">${expiresLabel}</strong>`,
    );
    const expiresNoticePlain = m.expiresNotice.replace('{expiresLabel}', expiresLabel);

    const html = layout(
        `
      <h1 style="margin:0 0 8px;font-size:22px;font-weight:600;color:#f0f0f0;line-height:1.3;">
        ${heading}
      </h1>
      <p style="margin:0 0 8px;font-size:14px;line-height:1.7;color:#888888;">
        ${m.body}
      </p>
      <p style="margin:0 0 24px;font-size:14px;line-height:1.7;color:#888888;">
        ${expiresNotice}
      </p>

      <!-- CTA button -->
      <table role="presentation" cellpadding="0" cellspacing="0" style="margin-bottom:24px;">
        <tr>
          <td style="border-radius:8px;background-color:#2dd4bf;">
            <a href="${verifyUrl}"
               style="display:inline-block;padding:11px 24px;font-size:14px;font-weight:600;color:#0c0c0c;text-decoration:none;border-radius:8px;">
              ${m.cta}
            </a>
          </td>
        </tr>
      </table>

      <!-- URL fallback -->
      <p style="margin:0 0 24px;font-size:12px;line-height:1.6;color:#555555;">
        ${m.urlFallback}<br />
        <a href="${verifyUrl}" style="color:#2dd4bf;word-break:break-all;">${verifyUrl}</a>
      </p>

      <!-- Divider -->
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:24px;">
        <tr><td style="height:1px;background-color:#232323;"></td></tr>
      </table>

      <p style="margin:0;font-size:12px;line-height:1.6;color:#555555;">
        ${m.disclaimer}
      </p>
    `,
        locale,
    );

    const text = `${heading}

${m.body} ${expiresNoticePlain}

${m.cta}: ${verifyUrl}

${m.urlFallback}
${verifyUrl}

${m.disclaimer}

${lm.footer1}`;

    return { subject, html, text };
}
