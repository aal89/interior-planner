import { ArrowLeft01Icon, ArrowTurnBackwardIcon, Tick01Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { toast } from 'sonner';

import { ADMIN_STATUS_LABEL } from '@/components/AdminSupport';
import {
    ConversationSkeleton,
    SupportConversation,
    SupportStatusBadge,
    useConversation,
} from '@/components/SupportConversation';
import { Button } from '@/components/ui/button';
import { http } from '@/lib/http';
import { type AdminSupportTicket as Ticket, supportChanged } from '@/lib/support';

// Admin-only page (the API refuses anyone else). Hardcoded English by design — see DESIGN_PATTERNS.md.

/** A user's ticket: the conversation, answering it, and closing it. */
export const AdminSupportTicket = () => {
    const { id } = useParams();
    const url = `/api/admin/support/tickets/${id}`;
    const { ticket, messages, reload } = useConversation<Ticket>(url);
    const [loading, setLoading] = useState(false);

    const send = async (message: string) => {
        const res = await http.post<{ mail: 'sent' | 'failed' | 'skipped' | 'unverified' }>(`${url}/messages`, {
            message,
        });
        if (!res.ok) {
            toast.error(res.data.message ?? 'Failed to send the reply');
            return false;
        }
        if (res.data.mail === 'sent') toast.success('Reply sent, and the user was emailed');
        else if (res.data.mail === 'skipped')
            toast.success('Reply sent. They were already emailed about an unread one');
        else if (res.data.mail === 'unverified') toast.success('Reply sent. No email: their address is not verified');
        else toast.warning('Reply saved, but the email to the user could not be sent');
        await reload();
        return true;
    };

    const setClosed = async (closed: boolean) => {
        setLoading(true);
        const res = await http.patch(url, { closed }).catch(() => null);
        if (res?.ok) {
            await reload();
            supportChanged();
        } else toast.error('Failed to update the ticket');
        setLoading(false);
    };

    return (
        <div className="mx-auto max-w-3xl space-y-6">
            <Link
                to="/dashboard/admin/support"
                className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
            >
                <HugeiconsIcon icon={ArrowLeft01Icon} size={16} />
                Support tickets
            </Link>

            {ticket === undefined ? (
                <ConversationSkeleton />
            ) : ticket === null ? (
                <p className="text-sm text-muted-foreground">This ticket could not be found.</p>
            ) : (
                <>
                    <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0 flex-1 basis-64 space-y-1">
                            <div className="flex flex-wrap items-center gap-3">
                                <h1 className="min-w-0 break-words text-xl font-semibold text-foreground">
                                    {ticket.subject}
                                </h1>
                                <SupportStatusBadge status={ticket.status} label={ADMIN_STATUS_LABEL[ticket.status]} />
                            </div>
                            <p className="break-words text-sm text-muted-foreground">
                                {ticket.user_name} ({ticket.user_email})
                                {ticket.user_email_verified ? '' : ' · email not verified, so no emails'}
                                {ticket.user_unread ? ' · has not read your reply yet' : ''}
                            </p>
                        </div>
                        <Button
                            variant="outline"
                            size="sm"
                            disabled={loading}
                            onClick={() => setClosed(ticket.status !== 'closed')}
                        >
                            <HugeiconsIcon
                                icon={ticket.status === 'closed' ? ArrowTurnBackwardIcon : Tick01Icon}
                                size={14}
                            />
                            {ticket.status === 'closed' ? 'Reopen' : 'Close ticket'}
                        </Button>
                    </div>
                    <SupportConversation
                        side="admin"
                        messages={messages}
                        placeholder="Write a reply…"
                        sendLabel="Send reply"
                        onSend={send}
                    />
                </>
            )}
        </div>
    );
};
