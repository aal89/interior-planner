// The shapes /api/support and /api/admin/support return. Timestamps are unix seconds.

/** open = waits for an admin, answered = waits for the user, closed = done. */
export type SupportStatus = 'open' | 'answered' | 'closed';

export type SupportTicket = {
    id: string;
    subject: string;
    status: SupportStatus;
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

/** author_name only comes with the admin's side. */
export type SupportMessage = {
    id: string;
    from_admin: boolean;
    body: string;
    created_at: number;
    author_name?: string | null;
};

// As the server checks them (server/src/routers/support.ts).
export const MAX_SUBJECT = 150;
export const MAX_MESSAGE = 5000;

const CHANGED = 'app:support-changed';

/** Tells the menu that a ticket was read, answered or closed, so its numbers are fetched again. */
export const supportChanged = () => window.dispatchEvent(new Event(CHANGED));

export const onSupportChanged = (listener: () => void) => {
    window.addEventListener(CHANGED, listener);
    return () => window.removeEventListener(CHANGED, listener);
};

/** Calls `poll` every `ms` while the tab is in view, and at once when it comes back into view. */
export const pollWhileVisible = (poll: () => void, ms: number) => {
    const tick = () => {
        if (document.visibilityState === 'visible') poll();
    };
    const timer = setInterval(tick, ms);
    document.addEventListener('visibilitychange', tick);
    return () => {
        clearInterval(timer);
        document.removeEventListener('visibilitychange', tick);
    };
};
