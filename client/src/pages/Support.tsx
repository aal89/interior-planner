import { Add01Icon, BubbleChatQuestionIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';

import { formatDateTime, SupportStatusBadge } from '@/components/SupportConversation';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { useLanguage } from '@/context/LanguageContext';
import { http } from '@/lib/http';
import { MAX_MESSAGE, MAX_SUBJECT, pollWhileVisible, type SupportTicket } from '@/lib/support';
import { cn } from '@/lib/utils';

const NewTicketDialog = ({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) => {
    const { t } = useLanguage();
    const navigate = useNavigate();
    const [subject, setSubject] = useState('');
    const [message, setMessage] = useState('');
    const [error, setError] = useState<string | null>(null);
    const [loading, setLoading] = useState(false);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!subject.trim() || !message.trim()) return;
        setLoading(true);
        setError(null);
        const res = await http.post<{ id: string }>('/api/support/tickets', { subject, message }).catch(() => null);
        setLoading(false);
        if (res?.ok) navigate(`/dashboard/support/${res.data.id}`);
        else setError(res?.status === 429 ? t.support.tooMany : t.support.sendError);
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent>
                <form onSubmit={handleSubmit} className="grid gap-6">
                    <DialogHeader>
                        <DialogTitle>{t.support.newTitle}</DialogTitle>
                        <DialogDescription>{t.support.newBody}</DialogDescription>
                    </DialogHeader>
                    <div className="grid gap-4">
                        <div className="flex flex-col gap-1.5">
                            <label htmlFor="ticket-subject" className="text-sm font-medium text-foreground">
                                {t.support.subject}
                            </label>
                            <Input
                                id="ticket-subject"
                                autoFocus
                                required
                                maxLength={MAX_SUBJECT}
                                value={subject}
                                placeholder={t.support.subjectPlaceholder}
                                onChange={(e) => setSubject(e.target.value)}
                            />
                        </div>
                        <div className="flex flex-col gap-1.5">
                            <label htmlFor="ticket-message" className="text-sm font-medium text-foreground">
                                {t.support.message}
                            </label>
                            <Textarea
                                id="ticket-message"
                                required
                                rows={6}
                                maxLength={MAX_MESSAGE}
                                value={message}
                                placeholder={t.support.messagePlaceholder}
                                onChange={(e) => setMessage(e.target.value)}
                            />
                        </div>
                        {error && <p className="text-sm text-destructive">{error}</p>}
                    </div>
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                            {t.support.cancel}
                        </Button>
                        <Button type="submit" disabled={loading || !subject.trim() || !message.trim()}>
                            {t.support.send}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
};

/** The user's support tickets, and opening a new one. */
export const Support = () => {
    const { t, lang } = useLanguage();
    const [tickets, setTickets] = useState<SupportTicket[] | null>(null);
    const [creating, setCreating] = useState(false);

    useEffect(() => {
        const load = async () => {
            const res = await http.get<SupportTicket[]>('/api/support/tickets').catch(() => null);
            if (res?.ok) setTickets(res.data);
            return res?.ok === true;
        };
        load().then((loaded) => {
            if (loaded) return;
            setTickets((list) => list ?? []);
            toast.error(t.support.loadError);
        });
        return pollWhileVisible(load, 60_000);
    }, [t]);

    const newButton = (
        <Button onClick={() => setCreating(true)}>
            <HugeiconsIcon icon={Add01Icon} data-icon="inline-start" />
            {t.support.new}
        </Button>
    );

    return (
        <div className="mx-auto max-w-3xl space-y-6">
            <div className="flex flex-wrap items-end justify-between gap-4">
                <div className="min-w-0 flex-1 basis-64">
                    <h1 className="text-xl font-semibold text-foreground">{t.support.title}</h1>
                    <p className="mt-1 text-sm text-muted-foreground">{t.support.subtitle}</p>
                </div>
                {tickets !== null && tickets.length > 0 && newButton}
            </div>

            {tickets === null ? (
                <div className="space-y-3">
                    {[0, 1, 2].map((i) => (
                        <Skeleton key={i} className="h-16 rounded-xl" />
                    ))}
                </div>
            ) : tickets.length === 0 ? (
                <Empty className="border border-dashed border-border">
                    <EmptyHeader>
                        <EmptyMedia variant="icon">
                            <HugeiconsIcon icon={BubbleChatQuestionIcon} />
                        </EmptyMedia>
                        <EmptyTitle>{t.support.emptyTitle}</EmptyTitle>
                        <EmptyDescription>{t.support.emptyBody}</EmptyDescription>
                    </EmptyHeader>
                    <EmptyContent>{newButton}</EmptyContent>
                </Empty>
            ) : (
                <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
                    {tickets.map((ticket) => (
                        <li key={ticket.id}>
                            <Link
                                to={`/dashboard/support/${ticket.id}`}
                                className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-muted/50"
                            >
                                <div className="min-w-0 flex-1">
                                    <p
                                        className={cn(
                                            'truncate text-sm text-foreground',
                                            ticket.user_unread ? 'font-semibold' : 'font-medium',
                                        )}
                                    >
                                        {ticket.subject}
                                    </p>
                                    <p className="mt-0.5 text-xs text-muted-foreground">
                                        {t.support.lastMessage.replace(
                                            '{date}',
                                            formatDateTime(ticket.updated_at, lang),
                                        )}
                                    </p>
                                </div>
                                <SupportStatusBadge
                                    status={ticket.user_unread ? 'answered' : ticket.status}
                                    label={ticket.user_unread ? t.support.newReply : t.support.status[ticket.status]}
                                />
                            </Link>
                        </li>
                    ))}
                </ul>
            )}

            <NewTicketDialog open={creating} onOpenChange={setCreating} />
        </div>
    );
};
