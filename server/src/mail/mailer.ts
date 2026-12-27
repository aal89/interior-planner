import nodemailer from 'nodemailer';
import config from '../config';
import { type Locale } from '../i18n/translations';
import { log } from '../log';
import { Cache } from '../cache';
import { TimeInMs } from '../TimeInMs';

import {
    emailVerificationTemplate,
    passwordResetTemplate,
    registrationTemplate,
    supportReplyTemplate,
} from './templates';
import type { EmailVerificationTemplateData, SupportReplyTemplateData } from './templates';
import { MARK_CID, MARK_PNG_BASE64 } from './templates/mark';
import SMTPTransport from 'nodemailer/lib/smtp-transport';

export interface MailMessage {
    to: string;
    subject: string;
    html: string;
    text: string;
}

// One entry per template. The per-type rate limit in send() keys on it.
type EmailType = 'registration' | 'passwordReset' | 'emailVerification';

let transport: nodemailer.Transporter<SMTPTransport.SentMessageInfo, SMTPTransport.Options> | null = null;
const perAddressCache = new Cache<true>(TimeInMs.Second * 30);
const perTypeCache = new Cache<true>((5 * TimeInMs.Minute) as TimeInMs);

function createTransport() {
    const host = config.get('smtp.host');
    if (!host) return null;

    if (transport) {
        return transport;
    }

    transport = nodemailer.createTransport({
        host,
        port: config.get('smtp.port'),
        secure: config.get('smtp.port') === 465,
        auth: {
            user: config.get('smtp.user'),
            pass: config.get('smtp.pass'),
        },
    });

    return transport;
}

export type SendResult = 'sent' | 'rate_limited' | 'smtp_unavailable';

async function sendViaProvider(message: MailMessage): Promise<boolean> {
    const transport = createTransport();
    if (!transport) {
        log().warn(
            { to: message.to, subject: message.subject, text: message.text },
            'SMTP not configured, skipping send',
        );
        return false;
    }

    await transport.sendMail({
        from: config.get('smtp.from'),
        to: message.to,
        subject: message.subject,
        html: message.html,
        text: message.text,
        // The logo in the layout's header, shown inline (see templates/mark.ts).
        attachments: [
            {
                filename: 'logo.png',
                content: MARK_PNG_BASE64,
                encoding: 'base64',
                contentType: 'image/png',
                cid: MARK_CID,
                contentDisposition: 'inline',
            },
        ],
    });
    return true;
}

export async function send(message: MailMessage, type: EmailType): Promise<SendResult> {
    const typeKey = `${message.to}:${type}`;

    if (perAddressCache.get(message.to) !== null) {
        log().warn({ to: message.to, type }, 'Mail suppressed: rate limit (1/30s per address)');
        return 'rate_limited';
    }
    if (perTypeCache.get(typeKey) !== null) {
        log().warn({ to: message.to, type }, 'Mail suppressed: rate limit (1/5min per type)');
        return 'rate_limited';
    }

    perAddressCache.set(message.to, true);
    perTypeCache.set(typeKey, true);

    log().info({ to: message.to, subject: message.subject }, 'mail queued');
    const sent = await sendViaProvider(message);
    return sent ? 'sent' : 'smtp_unavailable';
}

export async function sendRegistrationMail(
    to: string,
    name: string,
    verifyUrl: string,
    locale: Locale,
): Promise<SendResult> {
    return send({ to, ...registrationTemplate({ name, verifyUrl, expiresInHours: 24 }, locale) }, 'registration');
}

export async function sendPasswordResetMail(
    to: string,
    name: string,
    resetUrl: string,
    locale: Locale,
): Promise<SendResult> {
    return send({ to, ...passwordResetTemplate({ name, resetUrl, expiresInHours: 2 }, locale) }, 'passwordReset');
}

export async function sendEmailVerificationMail(
    to: string,
    data: EmailVerificationTemplateData,
    locale: Locale,
): Promise<SendResult> {
    return send({ to, ...emailVerificationTemplate(data, locale) }, 'emailVerification');
}

/**
 * Tells a user that an admin answered their ticket; false when no mail server is set up. Not through
 * send(): its limits are there for mail a visitor can trigger. An admin triggers this one, at most once per
 * answer the user has yet to open (see addAdminMessage), and it must not hold back a password reset either.
 */
export async function sendSupportReplyMail(
    to: string,
    data: SupportReplyTemplateData,
    locale: Locale,
): Promise<boolean> {
    return sendViaProvider({ to, ...supportReplyTemplate(data, locale) });
}
