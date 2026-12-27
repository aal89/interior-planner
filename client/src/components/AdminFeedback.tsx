import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
    AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { http } from '@/lib/http';
import { Tick01Icon, Delete01Icon, BubbleChatIcon, ArrowTurnBackwardIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { cn } from '@/lib/utils';
import { formatDateTime } from '@/lib/admin';

// Part of the Admin pages, so its copy is hardcoded English — see DESIGN_PATTERNS.md.

// Sent by AI assistants through the MCP tool send_feedback.

type FeedbackKind = 'missing_feature' | 'problem' | 'idea';

interface FeedbackEntry {
    id: string;
    kind: FeedbackKind;
    summary: string;
    details: string;
    user_request: string;
    plan_id: string | null;
    user_id: string | null;
    user_name: string | null;
    user_email: string | null;
    client_name: string | null;
    created_at: number;
    resolved_at: number | null;
}

const FEEDBACK_KIND_LABEL: Record<FeedbackKind, string> = {
    missing_feature: 'Missing feature',
    problem: 'Problem',
    idea: 'Idea',
};

const FEEDBACK_KIND_CLASS: Record<FeedbackKind, string> = {
    missing_feature: 'bg-amber-500/10 text-amber-700 dark:text-amber-400',
    problem: 'bg-destructive/10 text-destructive',
    idea: 'bg-brand/10 text-brand-strong dark:text-brand',
};

function FeedbackCard({
    entry,
    onResolve,
    onDelete,
}: {
    entry: FeedbackEntry;
    onResolve: (resolved: boolean) => void;
    onDelete: () => void;
}) {
    const resolved = entry.resolved_at !== null;
    const who = entry.user_name ? `${entry.user_name} (${entry.user_email})` : 'Deleted account';

    return (
        <div className={cn('space-y-3 px-4 py-4', resolved && 'opacity-60')}>
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                        <Badge className={FEEDBACK_KIND_CLASS[entry.kind]}>
                            {FEEDBACK_KIND_LABEL[entry.kind] ?? entry.kind}
                        </Badge>
                        {resolved && <Badge variant="outline">Resolved</Badge>}
                        <p className="text-sm font-medium text-foreground">{entry.summary}</p>
                    </div>
                    <p className="text-xs text-muted-foreground">
                        {formatDateTime(entry.created_at)} · {who}
                        {entry.client_name ? ` · via ${entry.client_name}` : ''}
                        {entry.plan_id ? ` · plan ${entry.plan_id}` : ''}
                    </p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                    <Button variant="outline" size="sm" onClick={() => onResolve(!resolved)}>
                        <HugeiconsIcon icon={resolved ? ArrowTurnBackwardIcon : Tick01Icon} size={14} />
                        {resolved ? 'Reopen' : 'Resolve'}
                    </Button>
                    <AlertDialog>
                        <AlertDialogTrigger
                            render={<Button variant="ghost" size="icon-sm" aria-label="Delete feedback" />}
                        >
                            <HugeiconsIcon icon={Delete01Icon} size={14} />
                        </AlertDialogTrigger>
                        <AlertDialogContent>
                            <AlertDialogHeader>
                                <AlertDialogTitle>Delete this feedback?</AlertDialogTitle>
                                <AlertDialogDescription>
                                    It is removed for good. Resolve it instead to keep it on record.
                                </AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                                <AlertDialogCancel>Cancel</AlertDialogCancel>
                                <AlertDialogAction variant="destructive" onClick={onDelete}>
                                    Delete
                                </AlertDialogAction>
                            </AlertDialogFooter>
                        </AlertDialogContent>
                    </AlertDialog>
                </div>
            </div>
            {entry.user_request && (
                <div className="text-sm">
                    <span className="text-xs font-medium text-muted-foreground">The user wanted: </span>
                    <span className="text-foreground">{entry.user_request}</span>
                </div>
            )}
            {entry.details && (
                <p className="whitespace-pre-wrap rounded-lg bg-muted/40 px-3 py-2 text-sm text-foreground">
                    {entry.details}
                </p>
            )}
        </div>
    );
}

export function FeedbackSection() {
    const [entries, setEntries] = useState<FeedbackEntry[] | null>(null);
    const [showResolved, setShowResolved] = useState(false);

    useEffect(() => {
        http.get<FeedbackEntry[]>('/api/admin/feedback').then((res) => setEntries(res.ok ? res.data : []));
    }, []);

    async function resolve(id: string, resolved: boolean) {
        const res = await http.patch(`/api/admin/feedback/${id}`, { resolved });
        if (!res.ok) return toast.error('Failed to update feedback');
        const now = Math.floor(Date.now() / 1000);
        setEntries(
            (list) => list?.map((e) => (e.id === id ? { ...e, resolved_at: resolved ? now : null } : e)) ?? null,
        );
    }

    async function remove(id: string) {
        const res = await http.delete(`/api/admin/feedback/${id}`);
        if (!res.ok) return toast.error('Failed to delete feedback');
        setEntries((list) => list?.filter((e) => e.id !== id) ?? null);
    }

    const open = entries?.filter((e) => e.resolved_at === null) ?? [];
    const shown = showResolved ? (entries ?? []) : open;

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                    <h3 className="text-sm font-semibold text-foreground">Feedback</h3>
                    <p className="mt-1 text-sm text-muted-foreground">
                        What AI assistants could not do for their users, sent through the MCP server.
                        {entries ? ` ${open.length} open, ${entries.length - open.length} resolved.` : ''}
                    </p>
                </div>
                <label className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Switch checked={showResolved} onCheckedChange={setShowResolved} />
                    Show resolved
                </label>
            </div>

            {entries === null ? (
                <p className="text-sm text-muted-foreground">Loading…</p>
            ) : shown.length === 0 ? (
                <Empty className="rounded-xl border border-border">
                    <EmptyHeader>
                        <EmptyMedia variant="icon">
                            <HugeiconsIcon icon={BubbleChatIcon} size={20} strokeWidth={2} />
                        </EmptyMedia>
                        <EmptyTitle>{entries.length === 0 ? 'No feedback yet' : 'Nothing open'}</EmptyTitle>
                        <EmptyDescription>
                            Assistants send feedback with the send_feedback tool when they cannot do something for their
                            user.
                        </EmptyDescription>
                    </EmptyHeader>
                </Empty>
            ) : (
                <div className="divide-y divide-border rounded-xl border border-border">
                    {shown.map((e) => (
                        <FeedbackCard
                            key={e.id}
                            entry={e}
                            onResolve={(resolved) => resolve(e.id, resolved)}
                            onDelete={() => remove(e.id)}
                        />
                    ))}
                </div>
            )}
        </div>
    );
}
