import { v4 as uuidv4 } from 'uuid';
import { nowSec } from '../../utils/time';
import { getDb } from '../sqlite';

/** open = waits for an admin, answered = waits for the user, closed = done. */
export type SupportStatus = 'open' | 'answered' | 'closed';

export type SupportTicket = {
    id: string;
    subject: string;
    status: SupportStatus;
    /** An admin answered and the user has not opened the ticket since. */
    user_unread: boolean;
    created_at: number;
    updated_at: number;
};

export type AdminSupportTicket = SupportTicket & {
    user_id: string;
    user_name: string;
    user_email: string;
    user_email_verified: boolean;
};

export type SupportMessage = { id: string; from_admin: boolean; body: string; created_at: number };

export type AdminSupportMessage = SupportMessage & { author_name: string | null };

const TICKET_COLUMNS = 't.id, t.subject, t.status, t.user_unread, t.created_at, t.updated_at';
const ADMIN_TICKET_COLUMNS = `${TICKET_COLUMNS}, t.user_id, u.name AS user_name, u.email AS user_email,
    u.email_verified AS user_email_verified`;

const toTicket = <T extends SupportTicket>(row: unknown): T => {
    const ticket = row as T;
    return { ...ticket, user_unread: Number(ticket.user_unread) === 1 };
};

const toAdminTicket = (row: unknown): AdminSupportTicket => {
    const ticket = toTicket<AdminSupportTicket>(row);
    return { ...ticket, user_email_verified: Number(ticket.user_email_verified) === 1 };
};

const toMessage = <T extends SupportMessage>(row: unknown): T => {
    const message = row as T;
    return { ...message, from_admin: Number(message.from_admin) === 1 };
};

const insertMessage = (ticketId: string, authorId: string, fromAdmin: boolean, body: string, now: number) => {
    getDb()
        .prepare(
            'INSERT INTO support_messages (id, ticket_id, author_id, from_admin, body, created_at) VALUES (?, ?, ?, ?, ?, ?)',
        )
        .run(uuidv4(), ticketId, authorId, fromAdmin ? 1 : 0, body, now);
};

// ─── The user's side: every query is scoped to the owner ──────────────────────

export const createTicket = (userId: string, subject: string, body: string): string => {
    const id = uuidv4();
    const now = nowSec();
    getDb().transaction(() => {
        getDb()
            .prepare(
                `INSERT INTO support_tickets (id, user_id, subject, status, created_at, updated_at)
                 VALUES (?, ?, ?, 'open', ?, ?)`,
            )
            .run(id, userId, subject, now, now);
        insertMessage(id, userId, false, body, now);
    })();
    return id;
};

export const listTickets = (userId: string): SupportTicket[] =>
    getDb()
        .prepare(`SELECT ${TICKET_COLUMNS} FROM support_tickets t WHERE t.user_id = ? ORDER BY t.updated_at DESC`)
        .all(userId)
        .map((row) => toTicket<SupportTicket>(row));

export const getTicket = (id: string, userId: string): SupportTicket | null => {
    const row = getDb()
        .prepare(`SELECT ${TICKET_COLUMNS} FROM support_tickets t WHERE t.id = ? AND t.user_id = ?`)
        .get(id, userId);
    return row ? toTicket<SupportTicket>(row) : null;
};

/** The conversation as the user sees it: without which admin wrote an answer. */
export const listMessages = (ticketId: string): SupportMessage[] =>
    getDb()
        .prepare(
            `SELECT id, from_admin, body, created_at FROM support_messages
             WHERE ticket_id = ? ORDER BY created_at, rowid`,
        )
        .all(ticketId)
        .map((row) => toMessage<SupportMessage>(row));

/** Adds the user's message, which puts the ticket back in line for an admin, also when it was closed. */
export const addUserMessage = (ticketId: string, userId: string, body: string): void => {
    const now = nowSec();
    getDb().transaction(() => {
        insertMessage(ticketId, userId, false, body, now);
        getDb().prepare("UPDATE support_tickets SET status = 'open', updated_at = ? WHERE id = ?").run(now, ticketId);
    })();
};

export const markTicketRead = (ticketId: string): void => {
    getDb().prepare('UPDATE support_tickets SET user_unread = 0, user_mailed = 0 WHERE id = ?').run(ticketId);
};

export const countUnreadTickets = (userId: string): number =>
    (
        getDb()
            .prepare('SELECT COUNT(*) AS n FROM support_tickets WHERE user_id = ? AND user_unread = 1')
            .get(userId) as { n: number }
    ).n;

export const countTicketsSince = (userId: string, since: number): number =>
    (
        getDb()
            .prepare('SELECT COUNT(*) AS n FROM support_tickets WHERE user_id = ? AND created_at >= ?')
            .get(userId, since) as { n: number }
    ).n;

export const countUserMessagesSince = (userId: string, since: number): number =>
    (
        getDb()
            .prepare(
                'SELECT COUNT(*) AS n FROM support_messages WHERE author_id = ? AND from_admin = 0 AND created_at >= ?',
            )
            .get(userId, since) as { n: number }
    ).n;

// ─── The admin's side ─────────────────────────────────────────────────────────

/** Every ticket: those waiting for an answer first, closed ones last, latest message first within each. */
export const listAllTickets = (): AdminSupportTicket[] =>
    getDb()
        .prepare(
            `SELECT ${ADMIN_TICKET_COLUMNS}
             FROM support_tickets t JOIN users u ON u.id = t.user_id
             ORDER BY CASE t.status WHEN 'open' THEN 0 WHEN 'answered' THEN 1 ELSE 2 END, t.updated_at DESC`,
        )
        .all()
        .map(toAdminTicket);

export const getAnyTicket = (id: string): AdminSupportTicket | null => {
    const row = getDb()
        .prepare(
            `SELECT ${ADMIN_TICKET_COLUMNS}
             FROM support_tickets t JOIN users u ON u.id = t.user_id WHERE t.id = ?`,
        )
        .get(id);
    return row ? toAdminTicket(row) : null;
};

export const listMessagesWithAuthor = (ticketId: string): AdminSupportMessage[] =>
    getDb()
        .prepare(
            `SELECT m.id, m.from_admin, m.body, m.created_at, u.name AS author_name
             FROM support_messages m LEFT JOIN users u ON u.id = m.author_id
             WHERE m.ticket_id = ? ORDER BY m.created_at, m.rowid`,
        )
        .all(ticketId)
        .map((row) => toMessage<AdminSupportMessage>(row));

/**
 * Adds an admin's answer. Returns whether the user is still to be told by mail: not when an earlier
 * answer they have not opened yet was mailed about already.
 */
export const addAdminMessage = (ticketId: string, adminId: string, body: string): { mailDue: boolean } => {
    const now = nowSec();
    return getDb().transaction(() => {
        insertMessage(ticketId, adminId, true, body, now);
        getDb()
            .prepare("UPDATE support_tickets SET status = 'answered', user_unread = 1, updated_at = ? WHERE id = ?")
            .run(now, ticketId);
        const row = getDb().prepare('SELECT user_mailed FROM support_tickets WHERE id = ?').get(ticketId) as {
            user_mailed: number;
        };
        return { mailDue: row.user_mailed === 0 };
    })();
};

/** Records that the mail went out; nothing to record when the user opened the ticket in the meantime. */
export const markTicketMailed = (ticketId: string): void => {
    getDb().prepare('UPDATE support_tickets SET user_mailed = 1 WHERE id = ? AND user_unread = 1').run(ticketId);
};

/** Closing or reopening is no message, so the ticket keeps its date. */
export const setTicketStatus = (id: string, status: SupportStatus): boolean =>
    getDb().prepare('UPDATE support_tickets SET status = ? WHERE id = ?').run(status, id).changes > 0;

export const countOpenTickets = (): number =>
    (getDb().prepare("SELECT COUNT(*) AS n FROM support_tickets WHERE status = 'open'").get() as { n: number }).n;
