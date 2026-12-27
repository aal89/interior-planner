import { APP_NAME } from '../../constants';
import { type Locale, mailMessages } from '../../i18n/translations';
import { MARK_CID } from './mark';

// The platform's light theme (client/src/index.css), written out as hex because mail clients know
// neither CSS variables nor oklch. Keep these in step with the app when its colours change.
export const MAIL_COLORS = {
    page: '#f6f6f7', // --muted: the grey the white card sits on
    card: '#ffffff',
    border: '#e7e7ea',
    ink: '#0a0a0b', // --foreground
    muted: '#62626b', // --muted-foreground
    brand: '#2446d8', // --primary / --brand-strong
} as const;

const c = MAIL_COLORS;

// Geist is the app's face; mail clients rarely have it, so fall back to each platform's own sans.
const FONT = "Geist,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

const escapeHtml = (s: string): string =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Shared HTML shell for all transactional emails: the logo, a white card, and a footer. */
export function layout(content: string, locale: Locale, preheader = ''): string {
    const m = mailMessages[locale].layout;

    return `<!DOCTYPE html>
<html lang="${locale}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1.0" />
  <meta name="color-scheme" content="light" />
  <meta name="supported-color-schemes" content="light" />
  <title>${APP_NAME}</title>
  <!--[if mso]><noscript><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml></noscript><![endif]-->
</head>
<body style="margin:0;padding:0;background-color:${c.page};font-family:${FONT};-webkit-text-size-adjust:100%;">
  <!-- Preheader: the line inboxes show after the subject -->
  <div style="display:none;max-height:0;overflow:hidden;mso-hide:all;font-size:1px;line-height:1px;color:${c.page};">${escapeHtml(preheader)}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:${c.page};">
    <tr>
      <td align="center" style="padding:48px 16px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;">

          <!-- Logo, above the card as on the sign-in pages -->
          <tr>
            <td align="center" style="padding:0 0 28px;">
              <table role="presentation" cellpadding="0" cellspacing="0">
                <tr>
                  <td style="vertical-align:middle;padding-right:10px;line-height:0;">
                    <img src="cid:${MARK_CID}" width="32" height="32" alt="" style="display:block;border:0;width:32px;height:32px;" />
                  </td>
                  <td style="vertical-align:middle;">
                    <span style="font-size:18px;font-weight:600;color:${c.ink};letter-spacing:-0.3px;">${APP_NAME}</span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Card -->
          <tr>
            <td style="background-color:${c.card};border:1px solid ${c.border};border-radius:8px;padding:36px 36px 32px;">
              ${content}
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td align="center" style="padding:24px 24px 0;">
              <p style="margin:0;font-size:12px;line-height:1.6;color:${c.muted};">
                ${m.footer2}<br />
                ${m.footer1}
              </p>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

/** The copy of an email that asks the reader to follow one link: a button, then the link spelled out. */
export type ActionEmail = {
    heading: string;
    body: string;
    /** For a link that expires. May hold {expiresLabel}, set in bold. */
    expiresNotice?: string;
    expiresLabel?: string;
    cta: string;
    url: string;
    urlFallback: string;
    disclaimer: string;
};

/** Renders an ActionEmail as HTML (in the layout) and as plain text. */
export function actionEmail(e: ActionEmail, locale: Locale): { html: string; text: string } {
    const lm = mailMessages[locale].layout;
    const expiresNotice = e.expiresNotice ?? '';
    const expiresLabel = e.expiresLabel ?? '';
    const expires = expiresNotice.replace(
        '{expiresLabel}',
        `<strong style="font-weight:600;color:${c.ink};">${expiresLabel}</strong>`,
    );
    const bodyPlain = `${e.body} ${expiresNotice.replace('{expiresLabel}', expiresLabel)}`.trim();

    const html = layout(
        `
      <h1 style="margin:0 0 8px;font-size:20px;font-weight:600;color:${c.ink};line-height:1.3;letter-spacing:-0.2px;">
        ${escapeHtml(e.heading)}
      </h1>
      <p style="margin:0 0 ${expires ? 8 : 28}px;font-size:14px;line-height:1.6;color:${c.muted};">
        ${escapeHtml(e.body)}
      </p>
      ${
          expires
              ? `<p style="margin:0 0 28px;font-size:14px;line-height:1.6;color:${c.muted};">
        ${expires}
      </p>`
              : ''
      }

      <!-- Button -->
      <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 28px;">
        <tr>
          <td style="border-radius:6px;background-color:${c.brand};">
            <a href="${e.url}"
               style="display:inline-block;padding:10px 20px;font-size:14px;font-weight:500;line-height:20px;color:#ffffff;text-decoration:none;border-radius:6px;">
              ${e.cta}
            </a>
          </td>
        </tr>
      </table>

      <!-- Link, for when the button does not work -->
      <p style="margin:0 0 24px;font-size:12px;line-height:1.6;color:${c.muted};">
        ${e.urlFallback}<br />
        <a href="${e.url}" style="color:${c.brand};text-decoration:underline;word-break:break-all;">${e.url}</a>
      </p>

      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 20px;">
        <tr><td style="height:1px;line-height:1px;font-size:1px;background-color:${c.border};">&nbsp;</td></tr>
      </table>

      <p style="margin:0;font-size:12px;line-height:1.6;color:${c.muted};">
        ${e.disclaimer}
      </p>
    `,
        locale,
        bodyPlain,
    );

    const text = `${e.heading}

${bodyPlain}

${e.cta}: ${e.url}

${e.urlFallback}
${e.url}

${e.disclaimer}

${lm.footer1}`;

    return { html, text };
}
