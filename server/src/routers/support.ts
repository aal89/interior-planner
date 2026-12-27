import { ok } from 'node:assert';
import { Router } from 'express';
import {
    addAdminMessage,
    addUserMessage,
    countOpenTickets,
    countTicketsSince,
    countUnreadTickets,
    countUserMessagesSince,
    createTicket,
    getAnyTicket,
    getTicket,
    listAllTickets,
    listMessages,
    listMessagesWithAuthor,
    listTickets,
    markTicketMailed,
    markTicketRead,
    setTicketStatus,
} from '../db/data/support';
import { getUserSettings } from '../db/data/userSettings';
import { getLocale } from '../i18n/translations';
import { log } from '../log';
import { sendSupportReplyMail } from '../mail/mailer';
import { adminMiddleware, authMiddleware, type AuthUser } from '../middlewares/auth';
import { publicOrigin } from '../utils/route';
import { nowSec } from '../utils/time';

export const supportRouter = Router();

const MAX_SUBJECT = 150;
const MAX_MESSAGE = 5000;
// Far above what a real conversation needs; they only stop a script from flooding the admins.
const MAX_TICKETS_PER_DAY = 10;
const MAX_MESSAGES_PER_DAY = 100;
const DAY_SEC = 24 * 60 * 60;

const checkMessage = (message: unknown): { body: string } | { message: string } => {
    if (typeof message !== 'string' || !message.trim()) return { message: 'message is required' };
    if (message.trim().length > MAX_MESSAGE) return { message: `message must be ${MAX_MESSAGE} characters or fewer` };
    return { body: message.trim() };
};

const checkSubject = (subject: unknown): { subject: string } | { message: string } => {
    // One line: it is also the subject of a mail.
    const line = typeof subject === 'string' ? subject.replace(/\s+/g, ' ').trim() : '';
    if (!line) return { message: 'subject is required' };
    if (line.length > MAX_SUBJECT) return { message: `subject must be ${MAX_SUBJECT} characters or fewer` };
    return { subject: line };
};

const sentTooMuch = (userId: string) => countUserMessagesSince(userId, nowSec() - DAY_SEC) >= MAX_MESSAGES_PER_DAY;

const TOO_MANY = { ok: false, message: 'Too many messages today. Please try again tomorrow.' };

// ─── The user's side ──────────────────────────────────────────────────────────

// The numbers in the menu: answers this user has not read and, for an admin, tickets waiting for one.
supportRouter.get('/support/counts', authMiddleware, (_req, res) => {
    const user = res.locals.user as AuthUser;
    return res.json({
        ok: true,
        data: { unread: countUnreadTickets(user.sub), waiting: user.role === 'admin' ? countOpenTickets() : 0 },
    });
});

supportRouter.get('/support/tickets', authMiddleware, (_req, res) => {
    const user = res.locals.user as AuthUser;
    return res.json({ ok: true, data: listTickets(user.sub) });
});

supportRouter.post('/support/tickets', authMiddleware, (req, res) => {
    const user = res.locals.user as AuthUser;
    const subject = checkSubject(req.body?.subject);
    if ('message' in subject) return res.status(400).json({ ok: false, message: subject.message });
    const message = checkMessage(req.body?.message);
    if ('message' in message) return res.status(400).json({ ok: false, message: message.message });
    if (sentTooMuch(user.sub) || countTicketsSince(user.sub, nowSec() - DAY_SEC) >= MAX_TICKETS_PER_DAY) {
        return res.status(429).json(TOO_MANY);
    }

    const id = createTicket(user.sub, subject.subject, message.body);
    log().info({ ticketId: id }, 'Support ticket opened');
    return res.status(201).json({ ok: true, data: { id } });
});

// Reading the conversation is what marks it read. In one request, so an answer that arrives just after
// is never marked read without having been shown.
supportRouter.get('/support/tickets/:id', authMiddleware, (req, res) => {
    ok(req.params.id && typeof req.params.id === 'string');
    const user = res.locals.user as AuthUser;
    const ticket = getTicket(req.params.id, user.sub);
    if (!ticket) return res.status(404).json({ ok: false, message: 'Not found' });
    const messages = listMessages(ticket.id);
    if (ticket.user_unread) markTicketRead(ticket.id);
    return res.json({ ok: true, data: { ticket: { ...ticket, user_unread: false }, messages } });
});

supportRouter.post('/support/tickets/:id/messages', authMiddleware, (req, res) => {
    ok(req.params.id && typeof req.params.id === 'string');
    const user = res.locals.user as AuthUser;
    const ticket = getTicket(req.params.id, user.sub);
    if (!ticket) return res.status(404).json({ ok: false, message: 'Not found' });
    const message = checkMessage(req.body?.message);
    if ('message' in message) return res.status(400).json({ ok: false, message: message.message });
    if (sentTooMuch(user.sub)) return res.status(429).json(TOO_MANY);

    addUserMessage(ticket.id, user.sub, message.body);
    return res.status(201).json({ ok: true, data: { id: ticket.id } });
});

// ─── The admin's side ─────────────────────────────────────────────────────────

supportRouter.get('/admin/support/tickets', authMiddleware, adminMiddleware, (_req, res) => {
    return res.json({ ok: true, data: listAllTickets() });
});

supportRouter.get('/admin/support/tickets/:id', authMiddleware, adminMiddleware, (req, res) => {
    ok(req.params.id && typeof req.params.id === 'string');
    const ticket = getAnyTicket(req.params.id);
    if (!ticket) return res.status(404).json({ ok: false, message: 'Not found' });
    return res.json({ ok: true, data: { ticket, messages: listMessagesWithAuthor(ticket.id) } });
});

// `mail` says what happened to the mail that tells the user: sent, failed, skipped because they were
// mailed about an earlier answer they have not opened yet, or unverified because they never confirmed that
// the address is theirs, so nothing is sent to it. The answer itself is saved in every case.
supportRouter.post('/admin/support/tickets/:id/messages', authMiddleware, adminMiddleware, async (req, res) => {
    ok(req.params.id && typeof req.params.id === 'string');
    const admin = res.locals.user as AuthUser;
    const ticket = getAnyTicket(req.params.id);
    if (!ticket) return res.status(404).json({ ok: false, message: 'Not found' });
    const message = checkMessage(req.body?.message);
    if ('message' in message) return res.status(400).json({ ok: false, message: message.message });

    const { mailDue } = addAdminMessage(ticket.id, admin.sub, message.body);
    let mail: 'sent' | 'failed' | 'skipped' | 'unverified' = 'skipped';
    if (!ticket.user_email_verified) {
        mail = 'unverified';
    } else if (mailDue) {
        const sent = await sendSupportReplyMail(
            ticket.user_email,
            {
                name: ticket.user_name,
                subject: ticket.subject,
                ticketUrl: `${publicOrigin(req)}/dashboard/support/${ticket.id}`,
            },
            getLocale(getUserSettings(ticket.user_id).lang),
        ).catch((err) => {
            log().error({ err, ticketId: ticket.id }, 'Failed to send support reply mail');
            return false;
        });
        if (sent) markTicketMailed(ticket.id);
        mail = sent ? 'sent' : 'failed';
    }
    return res.status(201).json({ ok: true, data: { mail } });
});

supportRouter.patch('/admin/support/tickets/:id', authMiddleware, adminMiddleware, (req, res) => {
    ok(req.params.id && typeof req.params.id === 'string');
    const { closed } = req.body ?? {};
    if (typeof closed !== 'boolean') return res.status(400).json({ ok: false, message: 'closed must be a boolean' });
    if (!setTicketStatus(req.params.id, closed ? 'closed' : 'open')) {
        return res.status(404).json({ ok: false, message: 'Not found' });
    }
    return res.json({ ok: true, data: getAnyTicket(req.params.id) });
});
