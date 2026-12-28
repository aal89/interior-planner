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
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { http } from '@/lib/http';
import {
    ArrowDown01Icon,
    ArrowRight01Icon,
    PencilEdit01Icon,
    Tick01Icon,
    Cancel01Icon,
    UserBlock01Icon,
    UserCheck01Icon,
    Delete01Icon,
    CheckmarkCircle02Icon,
    QuestionIcon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { cn } from '@/lib/utils';
import { formatDate, formatDateTime } from '@/lib/admin';

// Part of the Admin pages, so its copy is hardcoded English — see DESIGN_PATTERNS.md.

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
    /** Null when they have not used the site since this was first recorded. */
    last_active_at: number | null;
    last_ip: string | null;
}

type PlanName = { id: string; name: string; project_name: string };

type UserPatch = Partial<Pick<AdminUser, 'name' | 'role' | 'lang'>>;

const PAGE_SIZE = 20;

const COLUMN_COUNT = 7;

/** The projects, names and ids of a user's plans, to match with the paths on the Firewall page. Not links, on purpose. */
const UserPlans = ({ userId }: { userId: string }) => {
    const [plans, setPlans] = useState<PlanName[] | null>(null);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        let gone = false;
        const load = async () => {
            const res = await http.get<PlanName[]>(`/api/admin/users/${userId}/plans`).catch(() => null);
            if (gone) return;
            if (res?.ok) setPlans(res.data);
            else setError('Could not load the plans');
        };
        load();
        return () => {
            gone = true;
        };
    }, [userId]);

    if (error) return <p className="text-xs text-destructive">{error}</p>;
    if (!plans) return <p className="text-xs text-muted-foreground">Loading…</p>;
    if (plans.length === 0) return <p className="text-xs text-muted-foreground">No plans.</p>;

    return (
        <ul className="max-h-80 space-y-1 overflow-y-auto text-xs">
            {plans.map((plan) => (
                <li key={plan.id} className="flex flex-wrap gap-x-4">
                    <span className="w-48 truncate text-muted-foreground" title={plan.project_name}>
                        {plan.project_name}
                    </span>
                    <span className="w-48 truncate text-foreground" title={plan.name}>
                        {plan.name}
                    </span>
                    <span className="font-mono text-muted-foreground select-all">{plan.id}</span>
                </li>
            ))}
        </ul>
    );
};

function UserRow({ user, onRefresh }: { user: AdminUser; onRefresh: () => void }) {
    const [loading, setLoading] = useState(false);
    const [expanded, setExpanded] = useState(false);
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
            <TableRow className="cursor-pointer" onClick={() => setExpanded((open) => !open)}>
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
                            {/* The whole row toggles; this is the same for the keyboard and screen readers. */}
                            <button
                                type="button"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    setExpanded((open) => !open);
                                }}
                                aria-expanded={expanded}
                                aria-label={`Plans of ${user.name}`}
                                className="text-muted-foreground"
                            >
                                <HugeiconsIcon icon={expanded ? ArrowDown01Icon : ArrowRight01Icon} size={14} />
                            </button>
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

                <TableCell
                    className="text-xs text-muted-foreground"
                    title={user.last_active_at === null ? 'Not active since this was first recorded' : undefined}
                >
                    {user.last_active_at === null ? '—' : formatDateTime(user.last_active_at)}
                </TableCell>

                <TableCell className="font-mono text-xs text-muted-foreground">
                    {/* Selecting the address to copy it should not toggle the row. */}
                    <span className="cursor-text select-all" onClick={(e) => e.stopPropagation()}>
                        {user.last_ip ?? '—'}
                    </span>
                </TableCell>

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
                                <AlertDialogTrigger
                                    render={
                                        <Button
                                            variant="ghost"
                                            size="sm"
                                            disabled={loading}
                                            className="h-7 px-2 text-xs text-amber-600 hover:text-amber-600"
                                        />
                                    }
                                >
                                    <HugeiconsIcon icon={UserCheck01Icon} size={13} />
                                    Unban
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
                                <AlertDialogTrigger
                                    render={
                                        <Button
                                            variant="ghost"
                                            size="sm"
                                            disabled={loading}
                                            className="h-7 px-2 text-xs text-orange-600 hover:text-orange-600"
                                        />
                                    }
                                >
                                    <HugeiconsIcon icon={UserBlock01Icon} size={13} />
                                    Ban
                                </AlertDialogTrigger>
                                <AlertDialogContent>
                                    <AlertDialogHeader>
                                        <AlertDialogTitle>Ban {user.name}?</AlertDialogTitle>
                                        <AlertDialogDescription>
                                            This logs <span className="font-medium text-foreground">{user.email}</span>{' '}
                                            out right away and keeps them from logging in. The reason will be shown to
                                            them.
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
                            <AlertDialogTrigger
                                render={
                                    <Button
                                        variant="ghost"
                                        size="sm"
                                        disabled={loading}
                                        className="h-7 px-2 text-xs text-destructive hover:text-destructive"
                                    />
                                }
                            >
                                <HugeiconsIcon icon={Delete01Icon} size={13} />
                                Delete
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
            {expanded && (
                <TableRow className="bg-muted/30 hover:bg-muted/30">
                    <TableCell colSpan={COLUMN_COUNT} className="pl-8">
                        <UserPlans userId={user.id} />
                    </TableCell>
                </TableRow>
            )}
        </>
    );
}

export function UsersSection() {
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
                                    <TableHead>Last active</TableHead>
                                    <TableHead>Last IP</TableHead>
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
    );
}
