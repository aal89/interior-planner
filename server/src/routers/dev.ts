import { Router } from 'express';
import { type Locale } from '../i18n/translations';
import { send } from '../mail/mailer';
import { TEMPLATE_PREVIEWS, type TemplateName } from '../mail/templates';
import { inlineMarkForPreview } from '../mail/templates/mark';
import { runCronTasks } from './cron';
import { APP_NAME } from '../constants';

export const devRouter = Router();

const templateNames = Object.keys(TEMPLATE_PREVIEWS) as TemplateName[];
const LOCALES: Locale[] = ['en-US', 'nl-NL'];

function parseLocale(raw: unknown): Locale {
    return LOCALES.includes(raw as Locale) ? (raw as Locale) : 'en-US';
}

/** GET /dev/cron — UI to trigger cron tasks */
devRouter.get('/cron', (_, res) => {
    res.type('html').send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Cron — ${APP_NAME}</title>
  <style>
    *, *::before, *::after { box-sizing: border-box; }
    body { margin: 0; padding: 40px; background: #0c0c0c; color: #f0f0f0;
           font-family: Inter, ui-sans-serif, system-ui, sans-serif; }
    h1 { margin: 0 0 4px; font-size: 20px; color: #2dd4bf; }
    p  { margin: 0 0 28px; font-size: 13px; color: #666; }
    .box { max-width: 780px; background: #141414; border: 1px solid #232323;
           border-radius: 8px; padding: 20px 24px; }
    .box h2 { margin: 0 0 16px; font-size: 15px; color: #f0f0f0; }
    .run-btn { height: 36px; padding: 0 18px; background: #2dd4bf; color: #0c0c0c;
               border: none; border-radius: 6px; font-size: 13px; font-weight: 600;
               cursor: pointer; }
    .run-btn:disabled { opacity: 0.5; cursor: not-allowed; }
    #status { margin-top: 14px; font-size: 13px; }
    pre { margin: 10px 0 0; padding: 14px; background: #0c0c0c; border: 1px solid #232323;
          border-radius: 6px; font-size: 12px; color: #a3a3a3; overflow-x: auto; white-space: pre-wrap; }
  </style>
</head>
<body>
  <h1>${APP_NAME} · cron</h1>
  <p>Development only — not available in production.</p>
  <div class="box">
    <h2>Trigger cron run</h2>
    <button class="run-btn" id="run-btn" onclick="triggerCron()">Run now</button>
    <div id="status"></div>
  </div>
  <script>
    async function triggerCron() {
      const btn = document.getElementById('run-btn');
      const status = document.getElementById('status');
      btn.disabled = true;
      status.innerHTML = '<span style="color:#888">Running…</span>';
      try {
        const res = await fetch('/dev/cron/run', { method: 'POST' });
        const data = await res.json();
        if (res.ok) {
          status.innerHTML = '<span style="color:#4ade80">Done.</span><pre>' + JSON.stringify(data.results, null, 2) + '</pre>';
        } else {
          status.innerHTML = '<span style="color:#f87171">Error: ' + (data.message ?? res.statusText) + '</span>';
        }
      } catch (e) {
        status.innerHTML = '<span style="color:#f87171">Error: ' + e.message + '</span>';
      } finally {
        btn.disabled = false;
      }
    }
  </script>
</body>
</html>`);
});

/** POST /dev/cron/run — trigger cron tasks without auth (local only) */
devRouter.post('/cron/run', runCronTasks);

/** POST /dev/mail/send-test — send a template to an address */
devRouter.post('/mail/send-test', async (req, res) => {
    const { to, template, locale: rawLocale } = req.body ?? {};
    if (!to || !template) return res.status(400).json({ error: 'to and template are required' });
    const entry = TEMPLATE_PREVIEWS[template as TemplateName];
    if (!entry) return res.status(400).json({ error: 'Unknown template' });
    const locale = parseLocale(rawLocale);
    try {
        await send({ to, ...entry.render(locale) }, template as Parameters<typeof send>[1]);
        return res.json({ ok: true });
    } catch (err) {
        return res.status(500).json({ error: String(err) });
    }
});

/** GET /dev/mail — index listing all templates × locales */
devRouter.get('/mail', (_, res) => {
    const rows = templateNames
        .map((name) => {
            const localeLinks = LOCALES.flatMap((locale) => [
                `<a href="/dev/mail/${name}?locale=${locale}" style="color:#2446d8;text-decoration:none;margin-right:12px;">HTML ${locale} ↗</a>`,
                `<a href="/dev/mail/${name}/text?locale=${locale}" style="color:#2446d8;text-decoration:none;margin-right:12px;">text ${locale} ↗</a>`,
            ]).join('');

            return `
        <tr>
          <td style="padding:12px 16px;border-bottom:1px solid #e7e7ea;vertical-align:middle;">
            <strong style="color:#0a0a0b;font-weight:600;">${TEMPLATE_PREVIEWS[name].label}</strong>
            <code style="margin-left:8px;font-size:12px;color:#62626b;">${name}</code>
          </td>
          <td style="padding:12px 16px;border-bottom:1px solid #e7e7ea;white-space:nowrap;">
            ${localeLinks}
          </td>
        </tr>`;
        })
        .join('');

    const templateOptions = templateNames
        .map((n) => `<option value="${n}">${TEMPLATE_PREVIEWS[n].label}</option>`)
        .join('');

    const localeOptions = LOCALES.map((l) => `<option value="${l}">${l}</option>`).join('');

    res.type('html').send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Mail previews — ${APP_NAME}</title>
  <style>
    *, *::before, *::after { box-sizing: border-box; }
    body { margin: 0; padding: 40px; background: #f6f6f7; color: #0a0a0b;
           font-family: Geist, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; }
    h1 { margin: 0 0 4px; font-size: 20px; font-weight: 600; letter-spacing: -0.2px; }
    p  { margin: 0 0 28px; font-size: 13px; color: #62626b; }
    table { border-collapse: separate; border-spacing: 0; width: 100%; max-width: 780px;
            background: #fff; border: 1px solid #e7e7ea; border-radius: 8px;
            overflow: hidden; }
    td { font-size: 14px; }
    .send-box { margin-top: 32px; max-width: 780px; background: #fff;
                border: 1px solid #e7e7ea; border-radius: 8px; padding: 20px 24px; }
    .send-box h2 { margin: 0 0 16px; font-size: 15px; font-weight: 600; color: #0a0a0b; }
    .send-row { display: flex; gap: 10px; flex-wrap: wrap; align-items: flex-end; }
    .send-row label { display: flex; flex-direction: column; gap: 5px;
                      font-size: 12px; color: #62626b; }
    .send-row input, .send-row select {
      height: 36px; padding: 0 10px; background: #fff; border: 1px solid #dcdce0;
      border-radius: 6px; color: #0a0a0b; font-size: 13px; outline: none; }
    .send-row input { width: 240px; }
    .send-row input:focus, .send-row select:focus { border-color: #2446d8; }
    .send-btn { height: 36px; padding: 0 18px; background: #2446d8; color: #fff;
                border: none; border-radius: 6px; font-size: 13px; font-weight: 500;
                cursor: pointer; }
    .send-btn:disabled { opacity: 0.5; cursor: not-allowed; }
    #send-status { margin-top: 10px; font-size: 13px; }
  </style>
</head>
<body>
  <h1>${APP_NAME} · mail previews</h1>
  <p>Development only — not available in production.</p>
  <table>${rows}</table>

  <div class="send-box">
    <h2>Send test email</h2>
    <div class="send-row">
      <label>Recipient
        <input id="send-to" type="email" placeholder="you@example.com" />
      </label>
      <label>Template
        <select id="send-template">${templateOptions}</select>
      </label>
      <label>Locale
        <select id="send-locale">${localeOptions}</select>
      </label>
      <button class="send-btn" id="send-btn" onclick="sendTest()">Send</button>
    </div>
    <div id="send-status"></div>
  </div>

  <script>
    async function sendTest() {
      const to = document.getElementById('send-to').value.trim();
      const template = document.getElementById('send-template').value;
      const locale = document.getElementById('send-locale').value;
      const btn = document.getElementById('send-btn');
      const status = document.getElementById('send-status');
      if (!to) { status.style.color = '#dc2626'; status.textContent = 'Enter a recipient email.'; return; }
      btn.disabled = true;
      status.style.color = '#62626b';
      status.textContent = 'Sending…';
      try {
        const res = await fetch('/dev/mail/send-test', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ to, template, locale }),
        });
        const data = await res.json();
        if (res.ok) {
          status.style.color = '#15803d';
          status.textContent = 'Sent! Check ' + to;
        } else {
          status.style.color = '#dc2626';
          status.textContent = 'Error: ' + (data.error ?? res.statusText);
        }
      } catch (e) {
        status.style.color = '#dc2626';
        status.textContent = 'Error: ' + e.message;
      } finally {
        btn.disabled = false;
      }
    }
  </script>
</body>
</html>`);
});

/** GET /dev/mail/:name?locale=en-US — render a template's HTML with mock data */
devRouter.get('/mail/:name', (req, res) => {
    const name = req.params.name as TemplateName;
    const entry = TEMPLATE_PREVIEWS[name];
    if (!entry) return res.status(404).send('Template not found');
    const locale = parseLocale(req.query.locale);
    return res.type('html').send(inlineMarkForPreview(entry.render(locale).html));
});

/** GET /dev/mail/:name/text?locale=en-US — render a template's plain-text version */
devRouter.get('/mail/:name/text', (req, res) => {
    const name = req.params.name as TemplateName;
    const entry = TEMPLATE_PREVIEWS[name];
    if (!entry) return res.status(404).send('Template not found');
    const locale = parseLocale(req.query.locale);
    return res.type('text').send(entry.render(locale).text);
});
