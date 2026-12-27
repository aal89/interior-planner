import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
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
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { http } from '@/lib/http';
import {
    Delete01Icon,
    DatabaseBackupIcon,
    DatabaseRestoreIcon,
    Download01Icon,
    RefreshIcon,
    Upload01Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { formatDate, formatDateTime } from '@/lib/admin';

// Part of the Admin pages, so its copy is hardcoded English — see DESIGN_PATTERNS.md.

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
            <AlertDialogTrigger
                render={<Button size="sm" variant="ghost" disabled={disabled} title="Restore this backup" />}
            >
                <HugeiconsIcon icon={DatabaseRestoreIcon} size={14} strokeWidth={2} />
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

export function DatabaseSection() {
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
                                                        <AlertDialogTrigger
                                                            render={
                                                                <Button
                                                                    size="sm"
                                                                    variant="ghost"
                                                                    disabled={busyBackup === backup.name}
                                                                    title="Delete"
                                                                />
                                                            }
                                                        >
                                                            <HugeiconsIcon
                                                                icon={Delete01Icon}
                                                                size={14}
                                                                strokeWidth={2}
                                                                className="text-destructive"
                                                            />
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
