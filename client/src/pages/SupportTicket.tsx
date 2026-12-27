import { ArrowLeft01Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { Link, useParams } from 'react-router-dom';
import { toast } from 'sonner';

import {
    ConversationSkeleton,
    SupportConversation,
    SupportStatusBadge,
    useConversation,
} from '@/components/SupportConversation';
import { useLanguage } from '@/context/LanguageContext';
import { http } from '@/lib/http';

/** One of the user's own tickets: the conversation, and writing back. */
export const SupportTicket = () => {
    const { id } = useParams();
    const { t } = useLanguage();
    const url = `/api/support/tickets/${id}`;
    const { ticket, messages, reload } = useConversation(url);

    const send = async (message: string) => {
        const res = await http.post(`${url}/messages`, { message });
        if (!res.ok) {
            toast.error(res.status === 429 ? t.support.tooMany : t.support.sendError);
            return false;
        }
        await reload();
        return true;
    };

    return (
        <div className="mx-auto max-w-3xl space-y-6">
            <Link
                to="/dashboard/support"
                className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
            >
                <HugeiconsIcon icon={ArrowLeft01Icon} size={16} />
                {t.support.back}
            </Link>

            {ticket === undefined ? (
                <ConversationSkeleton />
            ) : ticket === null ? (
                <p className="text-sm text-muted-foreground">{t.support.notFound}</p>
            ) : (
                <>
                    <div className="flex flex-wrap items-center gap-3">
                        <h1 className="min-w-0 break-words text-xl font-semibold text-foreground">{ticket.subject}</h1>
                        <SupportStatusBadge status={ticket.status} label={t.support.status[ticket.status]} />
                    </div>
                    <SupportConversation
                        side="user"
                        messages={messages}
                        placeholder={
                            ticket.status === 'closed' ? t.support.reopenPlaceholder : t.support.replyPlaceholder
                        }
                        sendLabel={t.support.send}
                        onSend={send}
                    />
                </>
            )}
        </div>
    );
};
