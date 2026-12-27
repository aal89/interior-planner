import { SentIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { useLanguage } from '@/context/LanguageContext';
import { APP_NAME } from '@/lib/app';
import { http } from '@/lib/http';
import {
    MAX_MESSAGE,
    pollWhileVisible,
    type SupportMessage,
    type SupportStatus,
    type SupportTicket,
    supportChanged,
} from '@/lib/support';
import { cn } from '@/lib/utils';

const STATUS_CLASS: Record<SupportStatus, string> = {
    open: 'bg-amber-500/10 text-amber-700 dark:text-amber-400',
    answered: 'bg-brand/10 text-brand-strong dark:text-brand',
    closed: 'bg-muted text-muted-foreground',
};

export const SupportStatusBadge = ({ status, label }: { status: SupportStatus; label: string }) => (
    <Badge className={STATUS_CLASS[status]}>{label}</Badge>
);

/** A unix-seconds timestamp as a short date with the time, in the UI language. */
export const formatDateTime = (sec: number, lang: string) =>
    new Date(sec * 1000).toLocaleString(lang, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

type Conversation<T> = { ticket: T; messages: SupportMessage[] };

/**
 * A ticket and its messages, from either side's address. New messages come in by themselves while the page
 * is in view. `ticket` is undefined while loading, null when there is no such ticket.
 */
export const useConversation = <T extends SupportTicket>(url: string) => {
    const { t } = useLanguage();
    const [data, setData] = useState<Conversation<T> | null | undefined>(undefined);

    const load = useCallback(async () => {
        const res = await http.get<Conversation<T>>(url).catch(() => null);
        if (res?.ok) setData(res.data);
        else if (res?.status === 404) setData(null);
        return res;
    }, [url]);

    useEffect(() => {
        setData(undefined);
        load().then((res) => {
            if (!res?.ok && res?.status !== 404) toast.error(t.support.loadError);
        });
        return pollWhileVisible(load, 15_000);
    }, [load, t]);

    // Opening a ticket reads it, and a new message changes who is waiting: the menu shows both.
    const seen = data?.messages.at(-1)?.id;
    useEffect(() => {
        if (seen) supportChanged();
    }, [seen]);

    return { ticket: data && data.ticket, messages: data?.messages ?? [], reload: load };
};

/** The messages with the field to answer in. `side` is who is looking; `onSend` resolves to whether it was sent. */
export const SupportConversation = ({
    side,
    messages,
    placeholder,
    sendLabel,
    onSend,
}: {
    side: 'user' | 'admin';
    messages: SupportMessage[];
    placeholder: string;
    sendLabel: string;
    onSend: (message: string) => Promise<boolean>;
}) => {
    const { t, lang } = useLanguage();
    const [text, setText] = useState('');
    const [loading, setLoading] = useState(false);
    const formRef = useRef<HTMLFormElement>(null);

    // Bring the latest message, and the field under it, into view: on opening and whenever one is added.
    const last = messages.at(-1)?.id;
    useEffect(() => {
        if (last) formRef.current?.scrollIntoView({ block: 'end' });
    }, [last]);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!text.trim()) return;
        setLoading(true);
        const sent = await onSend(text.trim()).catch(() => {
            toast.error(t.support.sendError);
            return false;
        });
        setLoading(false);
        if (sent) setText('');
    };

    const authorOf = (message: SupportMessage) => {
        if (side === 'admin') return message.author_name ?? 'Deleted account';
        return message.from_admin ? APP_NAME : t.support.you;
    };

    return (
        <div className="space-y-6">
            <ul className="space-y-4">
                {messages.map((message) => {
                    const own = message.from_admin === (side === 'admin');
                    return (
                        <li key={message.id} className={cn('flex flex-col gap-1', own ? 'items-end' : 'items-start')}>
                            <p className="px-1 text-xs text-muted-foreground">
                                {authorOf(message)} · {formatDateTime(message.created_at, lang)}
                            </p>
                            <p
                                className={cn(
                                    'max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-4 py-2.5 text-sm text-foreground',
                                    own ? 'bg-brand/12' : 'border border-border bg-card',
                                )}
                            >
                                {message.body}
                            </p>
                        </li>
                    );
                })}
            </ul>

            <form ref={formRef} onSubmit={handleSubmit} className="space-y-3 border-t border-border pt-4">
                <Textarea
                    aria-label={placeholder}
                    placeholder={placeholder}
                    value={text}
                    maxLength={MAX_MESSAGE}
                    rows={4}
                    disabled={loading}
                    onChange={(e) => setText(e.target.value)}
                />
                <div className="flex justify-end">
                    <Button type="submit" disabled={loading || !text.trim()}>
                        <HugeiconsIcon icon={SentIcon} data-icon="inline-start" />
                        {sendLabel}
                    </Button>
                </div>
            </form>
        </div>
    );
};

export const ConversationSkeleton = () => (
    <div className="space-y-4">
        <Skeleton className="h-6 w-64" />
        <Skeleton className="h-20 w-3/4 rounded-2xl" />
        <Skeleton className="ml-auto h-20 w-3/4 rounded-2xl" />
    </div>
);
