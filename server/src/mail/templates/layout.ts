import { APP_NAME } from '../../constants';
import { type Locale, mailMessages } from '../../i18n/translations';

/** Shared HTML shell for all transactional emails. */
export function layout(content: string, locale: Locale): string {
    const m = mailMessages[locale].layout;

    return `<!DOCTYPE html>
<html lang="${locale}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1.0" />
  <meta name="color-scheme" content="dark" />
  <!--[if mso]><noscript><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml></noscript><![endif]-->
</head>
<body style="margin:0;padding:0;background-color:#0c0c0c;font-family:Inter,ui-sans-serif,system-ui,sans-serif;-webkit-text-size-adjust:100%;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#0c0c0c;">
    <tr>
      <td align="center" style="padding:48px 16px;">
        <!-- Card -->
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background-color:#141414;border:1px solid #232323;border-radius:12px;overflow:hidden;">

          <!-- Logo header -->
          <tr>
            <td style="padding:28px 40px;border-bottom:1px solid #232323;">
              <table role="presentation" cellpadding="0" cellspacing="0">
                <tr>
                  <td style="vertical-align:middle;padding-right:8px;line-height:0;">
                    <svg width="28" height="28" viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg">
                      <rect x="3" y="3" width="26" height="26" rx="7" stroke="#2dd4bf" stroke-width="2.5"/>
                      <circle cx="16" cy="16" r="4.5" fill="#2dd4bf"/>
                    </svg>
                  </td>
                  <td style="vertical-align:middle;">
                    <span style="font-size:18px;font-weight:600;color:#2dd4bf;letter-spacing:-0.3px;">${APP_NAME}</span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Content -->
          <tr>
            <td style="padding:36px 40px;">
              ${content}
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="padding:20px 40px 28px;border-top:1px solid #232323;">
              <p style="margin:0;font-size:11px;line-height:1.6;color:#555555;">
                ${m.footer1}<br />
                ${m.footer2}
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
