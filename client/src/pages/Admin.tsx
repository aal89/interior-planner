import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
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
import {
    Pagination,
    PaginationContent,
    PaginationEllipsis,
    PaginationItem,
    PaginationLink,
    PaginationNext,
    PaginationPrevious,
} from '@/components/ui/pagination';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import {
    Item,
    ItemActions,
    ItemContent,
    ItemDescription,
    ItemGroup,
    ItemSeparator,
    ItemTitle,
} from '@/components/ui/item';
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { IpAccessSection } from '@/components/AdminIpAccess';
import { SupportSection } from '@/components/AdminSupport';
import { http } from '@/lib/http';
import {
    PencilEdit01Icon,
    Tick01Icon,
    Cancel01Icon,
    UserBlock01Icon,
    UserCheck01Icon,
    Delete01Icon,
    CheckmarkCircle02Icon,
    QuestionIcon,
    DatabaseBackupIcon,
    DatabaseRestoreIcon,
    Download01Icon,
    RefreshIcon,
    Upload01Icon,
    BubbleChatIcon,
    ArrowTurnBackwardIcon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { cn } from '@/lib/utils';

// Admin-only page (role === 'admin'). Copy here is hardcoded English by design — see DESIGN_PATTERNS.md.

// ─── Types ────────────────────────────────────────────────────────────────────

interface AdminUser {
    id: string;
    name: string;
    email: string;
    email_verified: number;
    role: 'user' | 'admin';
    lang: string;
    banned: number;
    ban_reason: string | null;
    created_at: number;
}

type UserPatch = Partial<Pick<AdminUser, 'name' | 'role' | 'lang'>>;

const PAGE_SIZE = 20;

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatDateTime(unix: number) {
    return new Date(unix * 1000).toLocaleString('en-GB', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    });
}

function formatDate(unix: number) {
    return new Date(unix * 1000).toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
    });
}

// ─── Feedback ─────────────────────────────────────────────────────────────────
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

function FeedbackSection() {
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

// ─── Row ──────────────────────────────────────────────────────────────────────

function UserRow({ user, onRefresh }: { user: AdminUser; onRefresh: () => void }) {
    const [loading, setLoading] = useState(false);
    const [editingName, setEditingName] = useState(false);
    const [nameValue, setNameValue] = useState(user.name);
    const nameInputRef = useRef<HTMLInputElement>(null);
    const [banDialogOpen, setBanDialogOpen] = useState(false);
    const [banReason, setBanReason] = useState('');

    function startEditName() {
        setNameValue(user.name);
        setEditingName(true);
        setTimeout(() => nameInputRef.current?.focus(), 0);
    }

    function cancelEditName() {
        setEditingName(false);
        setNameValue(user.name);
    }

    async function saveName() {
        const trimmed = nameValue.trim();
        if (!trimmed || trimmed === user.name) {
            cancelEditName();
            return;
        }
        await patch({ name: trimmed });
        setEditingName(false);
    }

    async function patch(body: UserPatch) {
        setLoading(true);
        const res = await http.patch(`/api/admin/users/${user.id}`, body);
        if (res.ok) {
            toast.success('User updated');
            onRefresh();
        } else {
            toast.error('Failed to update user');
            setLoading(false);
        }
    }

    async function handleDelete() {
        setLoading(true);
        const res = await http.delete(`/api/admin/users/${user.id}`);
        if (res.ok) {
            toast.success('User deleted');
            onRefresh();
        } else {
            toast.error('Failed to delete user');
            setLoading(false);
        }
    }

    async function handleBan() {
        if (!banReason.trim()) return;
        setLoading(true);
        const res = await http.post(`/api/admin/users/${user.id}/ban`, { reason: banReason.trim() });
        setBanDialogOpen(false);
        setBanReason('');
        if (res.ok) {
            toast.success('User banned');
            onRefresh();
        } else {
            toast.error('Failed to ban user');
            setLoading(false);
        }
    }

    async function handleUnban() {
        setLoading(true);
        const res = await http.post(`/api/admin/users/${user.id}/unban`, {});
        if (res.ok) {
            toast.success('User unbanned');
            onRefresh();
        } else {
            toast.error('Failed to unban user');
            setLoading(false);
        }
    }

    return (
        <>
            <TableRow>
                <TableCell>
                    {editingName ? (
                        <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                            <Input
                                ref={nameInputRef}
                                value={nameValue}
                                onChange={(e) => setNameValue(e.target.value)}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter') saveName();
                                    if (e.key === 'Escape') cancelEditName();
                                }}
                                className="h-7 w-36 text-xs"
                                disabled={loading}
                            />
                            <Button
                                variant="ghost"
                                size="sm"
                                className="h-7 w-7 p-0 text-green-600 hover:text-green-600"
                                onClick={saveName}
                                disabled={loading}
                            >
                                <HugeiconsIcon icon={Tick01Icon} size={13} />
                            </Button>
                            <Button
                                variant="ghost"
                                size="sm"
                                className="h-7 w-7 p-0 text-muted-foreground"
                                onClick={cancelEditName}
                                disabled={loading}
                            >
                                <HugeiconsIcon icon={Cancel01Icon} size={13} />
                            </Button>
                        </div>
                    ) : (
                        <div className="group flex items-center gap-1.5">
                            <div>
                                <div className="flex items-center gap-1.5">
                                    <p className="font-medium text-foreground">{user.name}</p>
                                    {user.banned === 1 && (
                                        <span className="rounded px-1 py-0.5 text-[10px] font-semibold uppercase tracking-wide bg-destructive/15 text-destructive">
                                            banned
                                        </span>
                                    )}
                                </div>
                                <div className="flex items-center gap-1 text-xs text-muted-foreground">
                                    <span>{user.email}</span>
                                    {user.email_verified === 1 ? (
                                        <HugeiconsIcon
                                            icon={CheckmarkCircle02Icon}
                                            size={12}
                                            className="text-emerald-500 shrink-0"
                                        />
                                    ) : (
                                        <HugeiconsIcon
                                            icon={QuestionIcon}
                                            size={12}
                                            className="text-yellow-500 shrink-0"
                                        />
                                    )}
                                </div>
                                {user.banned === 1 && user.ban_reason && (
                                    <p className="text-xs text-destructive/70 mt-0.5">{user.ban_reason}</p>
                                )}
                            </div>
                            <button
                                type="button"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    startEditName();
                                }}
                                className="text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100"
                                aria-label="Edit name"
                            >
                                <HugeiconsIcon icon={PencilEdit01Icon} size={13} />
                            </button>
                        </div>
                    )}
                </TableCell>

                <TableCell className="text-xs text-muted-foreground">{formatDate(user.created_at)}</TableCell>

                <TableCell>
                    <div onClick={(e) => e.stopPropagation()}>
                        <Select
                            value={user.role}
                            disabled={loading}
                            onValueChange={(value) => patch({ role: value as AdminUser['role'] })}
                        >
                            <SelectTrigger className="h-8 w-24 text-xs">
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="user">user</SelectItem>
                                <SelectItem value="admin">admin</SelectItem>
                            </SelectContent>
                        </Select>
                    </div>
                </TableCell>

                <TableCell>
                    <div onClick={(e) => e.stopPropagation()}>
                        <Select
                            value={user.lang}
                            disabled={loading}
                            onValueChange={(value) => patch({ lang: value ?? undefined })}
                        >
                            <SelectTrigger className="h-8 w-24 text-xs">
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="en-US">EN</SelectItem>
                                <SelectItem value="nl-NL">NL</SelectItem>
                            </SelectContent>
                        </Select>
                    </div>
                </TableCell>

                <TableCell className="text-right">
                    <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
                        {/* Ban / Unban */}
                        {user.banned === 1 ? (
                            <AlertDialog>
                                <AlertDialogTrigger>
                                    <Button
                                        variant="ghost"
                                        size="sm"
                                        disabled={loading}
                                        className="h-7 px-2 text-xs text-amber-600 hover:text-amber-600"
                                    >
                                        <HugeiconsIcon icon={UserCheck01Icon} size={13} />
                                        Unban
                                    </Button>
                                </AlertDialogTrigger>
                                <AlertDialogContent>
                                    <AlertDialogHeader>
                                        <AlertDialogTitle>Unban {user.name}?</AlertDialogTitle>
                                        <AlertDialogDescription>
                                            This will allow{' '}
                                            <span className="font-medium text-foreground">{user.email}</span> to log in
                                            again.
                                        </AlertDialogDescription>
                                    </AlertDialogHeader>
                                    <AlertDialogFooter>
                                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                                        <AlertDialogAction onClick={handleUnban}>Unban</AlertDialogAction>
                                    </AlertDialogFooter>
                                </AlertDialogContent>
                            </AlertDialog>
                        ) : (
                            <AlertDialog open={banDialogOpen} onOpenChange={setBanDialogOpen}>
                                <AlertDialogTrigger>
                                    <Button
                                        variant="ghost"
                                        size="sm"
                                        disabled={loading}
                                        className="h-7 px-2 text-xs text-orange-600 hover:text-orange-600"
                                    >
                                        <HugeiconsIcon icon={UserBlock01Icon} size={13} />
                                        Ban
                                    </Button>
                                </AlertDialogTrigger>
                                <AlertDialogContent>
                                    <AlertDialogHeader>
                                        <AlertDialogTitle>Ban {user.name}?</AlertDialogTitle>
                                        <AlertDialogDescription>
                                            This will prevent{' '}
                                            <span className="font-medium text-foreground">{user.email}</span> from
                                            logging in. The reason will be shown to them on login.
                                        </AlertDialogDescription>
                                    </AlertDialogHeader>
                                    <div className="px-6 pb-2">
                                        <Input
                                            placeholder="Reason for ban…"
                                            value={banReason}
                                            onChange={(e) => setBanReason(e.target.value)}
                                            onKeyDown={(e) => {
                                                if (e.key === 'Enter' && banReason.trim()) handleBan();
                                            }}
                                            className="text-sm"
                                            autoFocus
                                        />
                                    </div>
                                    <AlertDialogFooter>
                                        <AlertDialogCancel onClick={() => setBanReason('')}>Cancel</AlertDialogCancel>
                                        <AlertDialogAction
                                            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                                            onClick={handleBan}
                                            disabled={!banReason.trim()}
                                        >
                                            Ban user
                                        </AlertDialogAction>
                                    </AlertDialogFooter>
                                </AlertDialogContent>
                            </AlertDialog>
                        )}

                        {/* Delete */}
                        <AlertDialog>
                            <AlertDialogTrigger>
                                <Button
                                    variant="ghost"
                                    size="sm"
                                    disabled={loading}
                                    className="h-7 px-2 text-xs text-destructive hover:text-destructive"
                                >
                                    <HugeiconsIcon icon={Delete01Icon} size={13} />
                                    Delete
                                </Button>
                            </AlertDialogTrigger>
                            <AlertDialogContent>
                                <AlertDialogHeader>
                                    <AlertDialogTitle>Delete {user.name}?</AlertDialogTitle>
                                    <AlertDialogDescription>
                                        This permanently deletes the account and all associated data for{' '}
                                        <span className="font-medium text-foreground">{user.email}</span>. This cannot
                                        be undone.
                                    </AlertDialogDescription>
                                </AlertDialogHeader>
                                <AlertDialogFooter>
                                    <AlertDialogCancel>Cancel</AlertDialogCancel>
                                    <AlertDialogAction
                                        className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                                        onClick={handleDelete}
                                    >
                                        Delete
                                    </AlertDialogAction>
                                </AlertDialogFooter>
                            </AlertDialogContent>
                        </AlertDialog>
                    </div>
                </TableCell>
            </TableRow>
        </>
    );
}

// ─── Site settings section ────────────────────────────────────────────────────

interface SiteSettingsState {
    registration_enabled: boolean;
    registration_disabled_message: string;
    theme_toggle_enabled: boolean;
}

function SiteSettingsSection() {
    const [settings, setSettings] = useState<SiteSettingsState | null>(null);
    const [loading, setLoading] = useState(false);
    const [messageValue, setMessageValue] = useState('');

    useEffect(() => {
        http.get<SiteSettingsState>('/api/admin/settings').then((res) => {
            if (res.ok) {
                setSettings(res.data);
                setMessageValue(res.data.registration_disabled_message);
            }
        });
    }, []);

    async function patchSettings(patch: Partial<SiteSettingsState>) {
        setLoading(true);
        const res = await http.patch('/api/admin/settings', patch);
        if (res.ok) {
            setSettings((prev) => (prev ? { ...prev, ...patch } : prev));
            toast.success('Settings saved');
        } else {
            toast.error('Failed to save settings');
        }
        setLoading(false);
    }

    if (!settings) return <p className="text-sm text-muted-foreground">Loading…</p>;

    return (
        <div className="space-y-4">
            <div>
                <h3 className="text-sm font-semibold text-foreground">Site settings</h3>
                <p className="mt-1 text-sm text-muted-foreground">Global configuration for the site.</p>
            </div>

            {/* One panel, divided rows — the group owns the border, the items stay borderless. */}
            <ItemGroup className="gap-0 rounded-xl border border-border has-data-[size=sm]:gap-0">
                <Item size="sm">
                    <ItemContent className="gap-0.5">
                        <ItemTitle>Registration</ItemTitle>
                        <ItemDescription className="line-clamp-none max-w-xl text-xs">
                            Allow new users to create an account.
                        </ItemDescription>
                    </ItemContent>
                    <ItemActions>
                        <Switch
                            checked={settings.registration_enabled}
                            disabled={loading}
                            onCheckedChange={(checked) => patchSettings({ registration_enabled: checked })}
                        />
                    </ItemActions>
                </Item>

                <ItemSeparator className="my-0" />

                <Item size="sm">
                    <ItemContent className="gap-0.5">
                        <ItemTitle>Disabled message</ItemTitle>
                        <ItemDescription className="line-clamp-none max-w-xl text-xs">
                            Shown on the signup page when registration is off.
                        </ItemDescription>
                    </ItemContent>
                    <ItemActions className="flex-col sm:flex-row items-stretch sm:items-center">
                        <Input
                            value={messageValue}
                            onChange={(e) => setMessageValue(e.target.value)}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter') patchSettings({ registration_disabled_message: messageValue });
                            }}
                            disabled={loading}
                            className="w-full sm:w-72 text-xs h-8"
                            placeholder="Registration is currently closed."
                        />
                        <Button
                            size="sm"
                            variant="outline"
                            className="h-8 text-xs shrink-0"
                            disabled={loading || messageValue === settings.registration_disabled_message}
                            onClick={() => patchSettings({ registration_disabled_message: messageValue })}
                        >
                            Save
                        </Button>
                    </ItemActions>
                </Item>

                <ItemSeparator className="my-0" />

                <Item size="sm">
                    <ItemContent className="gap-0.5">
                        <ItemTitle>Theme toggle</ItemTitle>
                        <ItemDescription className="line-clamp-none max-w-xl text-xs">
                            Light/dark/system switch in the navbar. Off forces the light theme for everyone, including
                            users already on dark.
                        </ItemDescription>
                    </ItemContent>
                    <ItemActions>
                        <Switch
                            checked={settings.theme_toggle_enabled}
                            disabled={loading}
                            onCheckedChange={(checked) => patchSettings({ theme_toggle_enabled: checked })}
                        />
                    </ItemActions>
                </Item>
            </ItemGroup>
        </div>
    );
}

// ─── Admin database section ───────────────────────────────────────────────────

interface DatabaseTable {
    name: string;
    rows: number;
    size_bytes: number | null;
}

interface DatabaseStats {
    path: string;
    file_bytes: number;
    wal_bytes: number;
    shm_bytes: number;
    total_bytes: number;
    page_size: number;
    page_count: number;
    free_bytes: number;
    tables: DatabaseTable[];
}

interface BackupVolume {
    dir: string;
    retention: number;
    count: number;
    total_bytes: number;
    last_backup_at: number | null;
    free_bytes: number | null;
}

type BackupKind = 'backup' | 'upload' | 'pre-restore';

interface BackupFile {
    name: string;
    kind: BackupKind;
    size_bytes: number;
    created_at: number;
}

interface RestoreResult {
    restored: string;
    kind: BackupKind;
    safety_backup: string;
    migrations_applied: string[];
    duration_ms: number;
}

// What each prefix means, spelled out where an admin is deciding what to restore.
const BACKUP_KIND_LABEL: Record<BackupKind, string> = {
    backup: 'Backup',
    upload: 'Uploaded',
    'pre-restore': 'Pre-restore',
};

const BACKUP_KIND_TITLE: Record<BackupKind, string> = {
    backup: 'Taken from the running database. Pruned once the retention limit is passed.',
    upload: 'Uploaded by an admin. Never pruned automatically.',
    'pre-restore': 'Taken automatically just before a restore. Never pruned automatically.',
};

interface DatabaseOverview {
    database: DatabaseStats;
    volume: BackupVolume;
    backups: BackupFile[];
}

function formatBytes(bytes: number | null): string {
    if (bytes === null) return '—';
    if (bytes < 1024) return `${bytes} B`;
    const units = ['KB', 'MB', 'GB', 'TB'];
    let value = bytes / 1024;
    let unit = 0;
    while (value >= 1024 && unit < units.length - 1) {
        value /= 1024;
        unit++;
    }
    return `${value.toFixed(value < 10 ? 1 : 0)} ${units[unit]}`;
}

function DbStat({ label, value, sub }: { label: string; value: string; sub?: string }) {
    return (
        <div className="rounded-lg border border-border bg-card p-4">
            <p className="text-xs font-medium text-muted-foreground">{label}</p>
            <p className="mt-1.5 break-all text-2xl font-semibold text-card-foreground">{value}</p>
            {sub && <p className="mt-1 text-xs text-muted-foreground">{sub}</p>}
        </div>
    );
}

function RestoreBackupDialog({
    backup,
    disabled,
    onRestored,
}: {
    backup: BackupFile;
    disabled: boolean;
    onRestored: () => void;
}) {
    const [open, setOpen] = useState(false);
    // Typing the word is the whole safety mechanism on this button: it replaces every row in the
    // database, and the click that does it looks like any other.
    const [confirmation, setConfirmation] = useState('');
    const [loading, setLoading] = useState(false);

    async function handleRestore() {
        setLoading(true);
        const res = await http.post<RestoreResult>('/api/admin/database/restore', { name: backup.name });
        if (res.ok) {
            const migrations = res.data.migrations_applied.length;
            toast.success(
                `Restored ${res.data.restored}. Previous database kept as ${res.data.safety_backup}` +
                    (migrations > 0 ? `, ${migrations} migration${migrations === 1 ? '' : 's'} applied` : '') +
                    '. Reload the page to refresh the rest of the admin data.',
            );
            setOpen(false);
            setConfirmation('');
            onRestored();
        } else {
            toast.error(res.data.message ?? 'Failed to restore backup');
        }
        setLoading(false);
    }

    return (
        <AlertDialog
            open={open}
            onOpenChange={(next: boolean) => {
                setOpen(next);
                if (!next) setConfirmation('');
            }}
        >
            <AlertDialogTrigger>
                <Button size="sm" variant="ghost" disabled={disabled} title="Restore this backup">
                    <HugeiconsIcon icon={DatabaseRestoreIcon} size={14} strokeWidth={2} />
                </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
                <AlertDialogHeader>
                    <AlertDialogTitle>Restore {backup.name}?</AlertDialogTitle>
                    <AlertDialogDescription>
                        This replaces the live database. Everything currently in it — users, settings, all data — is
                        discarded and replaced by the contents of this file. A{' '}
                        <span className="font-mono">pre-restore-*</span> snapshot of the current database is taken
                        first, so this can be undone by restoring that. If this backup predates your own account you
                        will lose admin access.
                    </AlertDialogDescription>
                </AlertDialogHeader>
                <div className="px-6 pb-2">
                    <Input
                        placeholder="Type restore to confirm"
                        value={confirmation}
                        onChange={(e) => setConfirmation(e.target.value)}
                        onKeyDown={(e) => {
                            if (e.key === 'Enter' && confirmation === 'restore' && !loading) handleRestore();
                        }}
                        className="text-sm"
                        autoFocus
                    />
                </div>
                <AlertDialogFooter>
                    <AlertDialogCancel>Cancel</AlertDialogCancel>
                    <AlertDialogAction
                        className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                        onClick={handleRestore}
                        disabled={confirmation !== 'restore' || loading}
                    >
                        {loading ? 'Restoring…' : 'Restore database'}
                    </AlertDialogAction>
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
    );
}

function DatabaseSection() {
    const [overview, setOverview] = useState<DatabaseOverview | null>(null);
    const [loading, setLoading] = useState(true);
    // Separate from `loading`: taking a backup blocks the server's event loop for its duration, so
    // the button has to stay disabled while it runs, and the panel keeps showing the current data.
    const [backingUp, setBackingUp] = useState(false);
    const [uploading, setUploading] = useState(false);
    const [busyBackup, setBusyBackup] = useState<string | null>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);

    function fetchOverview() {
        setLoading(true);
        http.get<DatabaseOverview>('/api/admin/database').then((res) => {
            if (res.ok) setOverview(res.data);
            else toast.error(res.data.message ?? 'Failed to load database stats');
            setLoading(false);
        });
    }

    useEffect(() => {
        fetchOverview();
    }, []);

    async function createBackup() {
        setBackingUp(true);
        const res = await http.post<{ backup: BackupFile; pruned: string[]; duration_ms: number } & DatabaseOverview>(
            '/api/admin/database/backups',
            {},
        );
        if (res.ok) {
            const pruned = res.data.pruned.length;
            toast.success(
                `Backup ${res.data.backup.name} created (${formatBytes(res.data.backup.size_bytes)})` +
                    (pruned > 0 ? ` · ${pruned} old ${pruned === 1 ? 'backup' : 'backups'} pruned` : ''),
            );
            // The response carries the new volume and listing, but not the database stats — a
            // backup checkpoints the WAL, so those are refetched rather than patched.
            fetchOverview();
        } else {
            toast.error(res.data.message ?? 'Failed to create backup');
        }
        setBackingUp(false);
    }

    async function uploadBackup(file: File) {
        setUploading(true);
        const res = await http.upload<{ backup: BackupFile }>('/api/admin/database/uploads', file);
        if (res.ok) {
            toast.success(`Uploaded as ${res.data.backup.name}. Restore it from the list below.`);
            fetchOverview();
        } else {
            toast.error(res.data.message ?? 'Failed to upload backup');
        }
        setUploading(false);
    }

    async function downloadBackup(name: string) {
        setBusyBackup(name);
        const res = await http.download(`/api/admin/database/backups/${encodeURIComponent(name)}/download`, name);
        if (!res.ok) toast.error(res.message ?? 'Failed to download backup');
        setBusyBackup(null);
    }

    async function deleteBackup(name: string) {
        setBusyBackup(name);
        const res = await http.delete(`/api/admin/database/backups/${encodeURIComponent(name)}`);
        if (res.ok) {
            toast.success('Backup deleted');
            fetchOverview();
        } else {
            toast.error('Failed to delete backup');
        }
        setBusyBackup(null);
    }

    return (
        <div className="space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                    <h3 className="text-sm font-semibold text-foreground">Database</h3>
                    <p className="mt-1 text-sm text-muted-foreground">
                        Size of the site's SQLite database and its backups.
                        {overview && <span className="ml-1 font-mono text-xs break-all">{overview.database.path}</span>}
                    </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <Button size="sm" variant="outline" onClick={fetchOverview} disabled={loading || backingUp}>
                        <HugeiconsIcon icon={RefreshIcon} size={14} strokeWidth={2} />
                        Refresh
                    </Button>
                    <input
                        ref={fileInputRef}
                        type="file"
                        accept=".sqlite3,.sqlite,.db"
                        className="hidden"
                        onChange={(e) => {
                            const file = e.target.files?.[0];
                            // Cleared straight away so picking the same file twice still fires onChange.
                            e.target.value = '';
                            if (file) uploadBackup(file);
                        }}
                    />
                    <Button
                        size="sm"
                        variant="outline"
                        onClick={() => fileInputRef.current?.click()}
                        disabled={loading || uploading || backingUp}
                    >
                        <HugeiconsIcon icon={Upload01Icon} size={14} strokeWidth={2} />
                        {uploading ? 'Uploading…' : 'Upload backup'}
                    </Button>
                    <Button size="sm" onClick={createBackup} disabled={loading || backingUp}>
                        <HugeiconsIcon icon={DatabaseBackupIcon} size={14} strokeWidth={2} />
                        {backingUp ? 'Backing up…' : 'Create backup'}
                    </Button>
                </div>
            </div>

            {loading && !overview && <p className="text-sm text-muted-foreground">Loading…</p>}

            {overview && (
                <>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                        <DbStat
                            label="Database size"
                            value={formatBytes(overview.database.total_bytes)}
                            sub={`${formatBytes(overview.database.file_bytes)} file · ${formatBytes(
                                overview.database.wal_bytes,
                            )} WAL`}
                        />
                        <DbStat
                            label="Pages"
                            value={overview.database.page_count.toLocaleString('en-GB')}
                            sub={`${formatBytes(overview.database.page_size)} each · ${formatBytes(
                                overview.database.free_bytes,
                            )} unused`}
                        />
                        <DbStat
                            label="Backups"
                            value={String(overview.volume.count)}
                            sub={`${formatBytes(overview.volume.total_bytes)} · keeping ${overview.volume.retention}`}
                        />
                        <DbStat
                            label="Last backup"
                            value={
                                overview.volume.last_backup_at ? formatDate(overview.volume.last_backup_at) : 'Never'
                            }
                            sub={
                                overview.volume.free_bytes !== null
                                    ? `${formatBytes(overview.volume.free_bytes)} free on the volume`
                                    : undefined
                            }
                        />
                    </div>

                    <div className="rounded-xl border border-border">
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Table</TableHead>
                                    <TableHead className="text-right">Rows</TableHead>
                                    <TableHead className="text-right">Size</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {overview.database.tables.map((table) => (
                                    <TableRow key={table.name}>
                                        <TableCell className="font-mono text-xs">{table.name}</TableCell>
                                        <TableCell className="text-right text-xs">
                                            {table.rows.toLocaleString('en-GB')}
                                        </TableCell>
                                        <TableCell className="text-right text-xs text-muted-foreground">
                                            {formatBytes(table.size_bytes)}
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </div>

                    <div>
                        <h4 className="text-sm font-semibold text-foreground">Backups</h4>
                        <p className="mt-1 text-sm text-muted-foreground">
                            Written to <span className="font-mono text-xs">{overview.volume.dir}</span> on the mounted
                            volume. The oldest are pruned once there are more than {overview.volume.retention} — uploads
                            and pre-restore snapshots are never pruned. Restoring replaces the live database with the
                            file, migrates it forward if it is a schema behind, and keeps the current one as a
                            pre-restore snapshot.
                        </p>
                    </div>

                    {overview.backups.length === 0 ? (
                        <Empty className="rounded-xl border border-border">
                            <EmptyHeader>
                                <EmptyMedia variant="icon">
                                    <HugeiconsIcon icon={DatabaseBackupIcon} size={20} strokeWidth={2} />
                                </EmptyMedia>
                                <EmptyTitle>No backups yet</EmptyTitle>
                                <EmptyDescription>
                                    Create one here, upload a database file, or call POST /api/cron/backup with the cron
                                    secret.
                                </EmptyDescription>
                            </EmptyHeader>
                        </Empty>
                    ) : (
                        <div className="rounded-xl border border-border">
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>Backup</TableHead>
                                        <TableHead>Kind</TableHead>
                                        <TableHead>Taken</TableHead>
                                        <TableHead className="text-right">Size</TableHead>
                                        <TableHead />
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {overview.backups.map((backup) => (
                                        <TableRow key={backup.name}>
                                            <TableCell className="font-mono text-xs">{backup.name}</TableCell>
                                            <TableCell>
                                                <Badge
                                                    variant={backup.kind === 'backup' ? 'outline' : 'secondary'}
                                                    title={BACKUP_KIND_TITLE[backup.kind]}
                                                >
                                                    {BACKUP_KIND_LABEL[backup.kind]}
                                                </Badge>
                                            </TableCell>
                                            <TableCell className="text-xs text-muted-foreground">
                                                {formatDateTime(backup.created_at)}
                                            </TableCell>
                                            <TableCell className="text-right text-xs text-muted-foreground">
                                                {formatBytes(backup.size_bytes)}
                                            </TableCell>
                                            <TableCell>
                                                <div className="flex items-center justify-end gap-1">
                                                    <RestoreBackupDialog
                                                        backup={backup}
                                                        disabled={busyBackup === backup.name || backingUp || uploading}
                                                        onRestored={fetchOverview}
                                                    />
                                                    <Button
                                                        size="sm"
                                                        variant="ghost"
                                                        disabled={busyBackup === backup.name}
                                                        onClick={() => downloadBackup(backup.name)}
                                                        title="Download"
                                                    >
                                                        <HugeiconsIcon
                                                            icon={Download01Icon}
                                                            size={14}
                                                            strokeWidth={2}
                                                        />
                                                    </Button>
                                                    <AlertDialog>
                                                        <AlertDialogTrigger>
                                                            <Button
                                                                size="sm"
                                                                variant="ghost"
                                                                disabled={busyBackup === backup.name}
                                                                title="Delete"
                                                            >
                                                                <HugeiconsIcon
                                                                    icon={Delete01Icon}
                                                                    size={14}
                                                                    strokeWidth={2}
                                                                    className="text-destructive"
                                                                />
                                                            </Button>
                                                        </AlertDialogTrigger>
                                                        <AlertDialogContent>
                                                            <AlertDialogHeader>
                                                                <AlertDialogTitle>Delete backup?</AlertDialogTitle>
                                                                <AlertDialogDescription>
                                                                    {backup.name} will be removed from the volume. This
                                                                    cannot be undone.
                                                                </AlertDialogDescription>
                                                            </AlertDialogHeader>
                                                            <AlertDialogFooter>
                                                                <AlertDialogCancel>Cancel</AlertDialogCancel>
                                                                <AlertDialogAction
                                                                    onClick={() => deleteBackup(backup.name)}
                                                                >
                                                                    Delete
                                                                </AlertDialogAction>
                                                            </AlertDialogFooter>
                                                        </AlertDialogContent>
                                                    </AlertDialog>
                                                </div>
                                            </TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        </div>
                    )}
                </>
            )}
        </div>
    );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export function Admin() {
    const [users, setUsers] = useState<AdminUser[]>([]);
    const [loading, setLoading] = useState(true);
    const [search, setSearch] = useState('');
    const [page, setPage] = useState(1);

    function fetchUsers() {
        setLoading(true);
        http.get<AdminUser[]>('/api/admin/users').then((res) => {
            if (res.ok) setUsers(res.data);
            setLoading(false);
        });
    }

    useEffect(() => {
        fetchUsers();
    }, []);

    // Reset to page 1 when search changes
    useEffect(() => {
        setPage(1);
    }, [search]);

    const filtered = users.filter((u) => {
        const q = search.toLowerCase();
        return u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q);
    });

    const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    const paginated = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

    function getPageNumbers(): (number | 'ellipsis')[] {
        if (totalPages <= 7) return Array.from({ length: totalPages }, (_, i) => i + 1);
        if (page <= 4) return [1, 2, 3, 4, 5, 'ellipsis', totalPages];
        if (page >= totalPages - 3)
            return [1, 'ellipsis', totalPages - 4, totalPages - 3, totalPages - 2, totalPages - 1, totalPages];
        return [1, 'ellipsis', page - 1, page, page + 1, 'ellipsis', totalPages];
    }

    return (
        <div className="space-y-8">
            <SupportSection />

            <div className="border-t border-border" />

            <SiteSettingsSection />

            <div className="border-t border-border" />

            <IpAccessSection />

            <div className="border-t border-border" />

            <FeedbackSection />

            <div className="border-t border-border" />

            <DatabaseSection />

            <div className="border-t border-border" />

            <div className="space-y-5">
                <div>
                    <h3 className="text-sm font-semibold text-foreground">User management</h3>
                    <p className="mt-1 text-sm text-muted-foreground">
                        {loading
                            ? '…'
                            : search
                              ? `${filtered.length} of ${users.length} ${users.length === 1 ? 'user' : 'users'}`
                              : `${users.length} ${users.length === 1 ? 'user' : 'users'}`}
                    </p>
                </div>

                <Input
                    placeholder="Search by name or email…"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="max-w-sm text-sm"
                />

                {loading && <p className="text-sm text-muted-foreground">Loading…</p>}

                {!loading && filtered.length === 0 && (
                    <p className="text-sm text-muted-foreground">
                        {search ? 'No users match your search.' : 'No users found.'}
                    </p>
                )}

                {!loading && filtered.length > 0 && (
                    <>
                        <div className="rounded-xl border border-border">
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>User</TableHead>
                                        <TableHead>Joined</TableHead>
                                        <TableHead>Role</TableHead>
                                        <TableHead>Language</TableHead>
                                        <TableHead />
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {paginated.map((u) => (
                                        <UserRow key={u.id} user={u} onRefresh={fetchUsers} />
                                    ))}
                                </TableBody>
                            </Table>
                        </div>

                        {totalPages > 1 && (
                            <Pagination>
                                <PaginationContent>
                                    <PaginationItem>
                                        <PaginationPrevious
                                            href="#"
                                            onClick={(e) => {
                                                e.preventDefault();
                                                setPage((p) => Math.max(1, p - 1));
                                            }}
                                            aria-disabled={page === 1}
                                            className={cn(page === 1 && 'pointer-events-none opacity-50')}
                                        />
                                    </PaginationItem>
                                    {getPageNumbers().map((p, i) =>
                                        p === 'ellipsis' ? (
                                            <PaginationItem key={`ellipsis-${i}`}>
                                                <PaginationEllipsis />
                                            </PaginationItem>
                                        ) : (
                                            <PaginationItem key={p}>
                                                <PaginationLink
                                                    href="#"
                                                    isActive={p === page}
                                                    onClick={(e) => {
                                                        e.preventDefault();
                                                        setPage(p);
                                                    }}
                                                >
                                                    {p}
                                                </PaginationLink>
                                            </PaginationItem>
                                        ),
                                    )}
                                    <PaginationItem>
                                        <PaginationNext
                                            href="#"
                                            onClick={(e) => {
                                                e.preventDefault();
                                                setPage((p) => Math.min(totalPages, p + 1));
                                            }}
                                            aria-disabled={page === totalPages}
                                            className={cn(page === totalPages && 'pointer-events-none opacity-50')}
                                        />
                                    </PaginationItem>
                                </PaginationContent>
                            </Pagination>
                        )}
                    </>
                )}
            </div>
        </div>
    );
}
