import { BubbleChatQuestionIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';

import { formatDateTime, SupportStatusBadge } from '@/components/SupportConversation';
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { Switch } from '@/components/ui/switch';
import { http } from '@/lib/http';
import { type AdminSupportTicket, pollWhileVisible, type SupportStatus } from '@/lib/support';

// Part of the Admin page, so its copy is hardcoded English — see DESIGN_PATTERNS.md.

export const ADMIN_STATUS_LABEL: Record<SupportStatus, string> = {
    open: 'Needs a reply',
    answered: 'Answered',
    closed: 'Closed',
};

/** Every user's tickets, those waiting for an answer first. */
export const SupportSection = () => {
    const [tickets, setTickets] = useState<AdminSupportTicket[] | null>(null);
    const [failed, setFailed] = useState(false);
    const [showClosed, setShowClosed] = useState(false);

    useEffect(() => {
        const load = async () => {
            const res = await http.get<AdminSupportTicket[]>('/api/admin/support/tickets').catch(() => null);
            if (res?.ok) setTickets(res.data);
            setFailed(!res?.ok);
        };
        load();
        return pollWhileVisible(load, 60_000);
    }, []);

    const count = (status: SupportStatus) => tickets?.filter((ticket) => ticket.status === status).length ?? 0;
    const shown = tickets?.filter((ticket) => showClosed || ticket.status !== 'closed') ?? [];

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                    <h3 className="text-sm font-semibold text-foreground">Support tickets</h3>
                    <p className="mt-1 text-sm text-muted-foreground">
                        Questions and feedback from users. They get an email when you reply, if their address is
                        verified.
                        {tickets
                            ? ` ${count('open')} waiting for a reply, ${count('answered')} answered, ${count('closed')} closed.`
                            : ''}
                    </p>
                </div>
                <label className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Switch checked={showClosed} onCheckedChange={setShowClosed} />
                    Show closed
                </label>
            </div>

            {tickets === null ? (
                <p className="text-sm text-muted-foreground">{failed ? 'Could not load the tickets.' : 'Loading…'}</p>
            ) : shown.length === 0 ? (
                <Empty className="rounded-xl border border-border">
                    <EmptyHeader>
                        <EmptyMedia variant="icon">
                            <HugeiconsIcon icon={BubbleChatQuestionIcon} size={20} strokeWidth={2} />
                        </EmptyMedia>
                        <EmptyTitle>{tickets.length === 0 ? 'No tickets yet' : 'Nothing open'}</EmptyTitle>
                        <EmptyDescription>Users open tickets from Support in their menu.</EmptyDescription>
                    </EmptyHeader>
                </Empty>
            ) : (
                <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border">
                    {shown.map((ticket) => (
                        <li key={ticket.id}>
                            <Link
                                to={`/dashboard/admin/support/${ticket.id}`}
                                className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-muted/50"
                            >
                                <div className="min-w-0 flex-1">
                                    <p className="truncate text-sm font-medium text-foreground">{ticket.subject}</p>
                                    <p className="mt-0.5 truncate text-xs text-muted-foreground">
                                        {formatDateTime(ticket.updated_at, 'en-GB')} · {ticket.user_name} (
                                        {ticket.user_email})
                                    </p>
                                </div>
                                <SupportStatusBadge status={ticket.status} label={ADMIN_STATUS_LABEL[ticket.status]} />
                            </Link>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
};
