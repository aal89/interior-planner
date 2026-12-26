import { useEffect, useState } from 'react';
import { toast } from 'sonner';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
    Item,
    ItemActions,
    ItemContent,
    ItemDescription,
    ItemGroup,
    ItemSeparator,
    ItemTitle,
} from '@/components/ui/item';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { http } from '@/lib/http';

type Verdict = 'internal' | 'allowlist' | 'country' | 'crawler' | 'blocked';

type AllowedRange = { id: string; cidr: string; note: string; created_at: number };

type BlockedVisit = { ip: string; count: number; last_seen: number; last_path: string };

type IpAccess = {
    enabled: boolean;
    forced_off: boolean;
    blocking: boolean;
    country: string;
    /** Each downloaded list: the Dutch ranges, then the search engine and AI crawlers. */
    ranges: { key: string; name: string; crawler: boolean; v4: number; v6: number; fetched_at: number | null }[];
    recently_blocked: BlockedVisit[];
    allowlist: AllowedRange[];
    you: { ip: string | null; verdict: Verdict };
};

const VERDICT_LABEL: Record<Verdict, string> = {
    internal: 'internal network',
    allowlist: 'on the allowlist',
    country: 'Dutch',
    crawler: 'a search engine crawler',
    blocked: 'not Dutch: would be blocked',
};

const when = (unix: number) =>
    new Date(unix * 1000).toLocaleString('en-GB', {
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
    });

/**
 * The site for Dutch visitors only: the switch, the Dutch IP ranges it checks against (from RIPE
 * NCC), the search engine and AI crawlers let in too, the allowlist for addresses let in anyway, and the addresses turned away lately, to allow
 * with one click. Admin-only, so in English.
 */
export const IpAccessSection = () => {
    const [state, setState] = useState<IpAccess | null>(null);
    const [loading, setLoading] = useState(false);
    const [cidr, setCidr] = useState('');
    const [note, setNote] = useState('');

    useEffect(() => {
        http.get<IpAccess>('/api/admin/ip-access').then((res) => res.ok && setState(res.data));
    }, []);

    /** Every change answers with the whole state; a refusal comes with a message saying why. */
    const send = async (request: ReturnType<typeof http.get<IpAccess>>, done?: string) => {
        setLoading(true);
        const res = await request.catch(() => null);
        setLoading(false);
        if (res?.ok) {
            setState(res.data);
            if (done) toast.success(done);
            return true;
        }
        toast.error((res && !res.ok && res.data.message) || 'Something went wrong');
        return false;
    };

    const refresh = async () => {
        setLoading(true);
        const res = await http
            .post<IpAccess & { failed: string[] }>('/api/admin/ip-access/refresh', {})
            .catch(() => null);
        setLoading(false);
        if (!res?.ok) {
            toast.error((res && !res.ok && res.data.message) || 'Could not refresh the ranges');
            return;
        }
        setState(res.data);
        if (res.data.failed.length > 0) toast.error(`Kept the last ranges for: ${res.data.failed.join('; ')}`);
        else toast.success('Ranges refreshed');
    };

    const allow = async (block: string, why: string) => {
        if (await send(http.post<IpAccess>('/api/admin/ip-access/allowlist', { cidr: block, note: why }), 'Added')) {
            setCidr('');
            setNote('');
        }
    };

    const remove = async (id: string) => {
        setLoading(true);
        const res = await http.delete(`/api/admin/ip-access/allowlist/${id}`).catch(() => null);
        if (!res?.ok) {
            setLoading(false);
            toast.error(res?.message ?? 'Could not remove it');
            return;
        }
        await send(http.get<IpAccess>('/api/admin/ip-access'), 'Removed');
    };

    if (!state) return <p className="text-sm text-muted-foreground">Loading…</p>;

    const dutch = state.ranges.find((r) => !r.crawler);
    const crawlers = state.ranges.filter((r) => r.crawler);
    const count = (r: { v4: number; v6: number }) => (r.v4 + r.v6).toLocaleString('en-GB');

    return (
        <div className="space-y-4">
            <div>
                <h3 className="text-sm font-semibold text-foreground">IP access</h3>
                <p className="mt-1 text-sm text-muted-foreground">
                    Limit the site to visitors from Dutch IP addresses. Everyone else gets 403 Forbidden. The MCP
                    connector and its login stay open, so AI assistants keep working.
                </p>
            </div>

            <ItemGroup className="gap-0 rounded-xl border border-border has-data-[size=sm]:gap-0">
                <Item size="sm">
                    <ItemContent className="gap-0.5">
                        <ItemTitle>
                            Dutch visitors only
                            {state.blocking && <Badge variant="secondary">Active</Badge>}
                        </ItemTitle>
                        <ItemDescription className="line-clamp-none max-w-xl text-xs">
                            {state.forced_off
                                ? 'Switched off on the server (GEO_BLOCK_FORCE_OFF), whatever this switch says.'
                                : state.enabled && !state.blocking
                                  ? 'On, but not blocking anyone until the Dutch IP ranges are loaded.'
                                  : 'Addresses registered to the Netherlands, search engine and AI crawlers, and the allowlist below.'}{' '}
                            Your address: <span className="font-mono">{state.you.ip ?? 'unknown'}</span> (
                            {VERDICT_LABEL[state.you.verdict]}).
                        </ItemDescription>
                    </ItemContent>
                    <ItemActions>
                        <Switch
                            checked={state.enabled}
                            disabled={loading}
                            onCheckedChange={(enabled) =>
                                send(
                                    http.patch<IpAccess>('/api/admin/ip-access', { enabled }),
                                    enabled ? 'Only Dutch visitors get in now' : 'Open to everyone again',
                                )
                            }
                        />
                    </ItemActions>
                </Item>

                <ItemSeparator className="my-0" />

                <Item size="sm">
                    <ItemContent className="gap-0.5">
                        <ItemTitle>Dutch IP ranges</ItemTitle>
                        <ItemDescription className="line-clamp-none max-w-xl text-xs">
                            {dutch?.fetched_at
                                ? `${dutch.v4.toLocaleString('en-GB')} IPv4 and ${dutch.v6.toLocaleString('en-GB')} IPv6 ranges registered to the Netherlands at RIPE NCC, fetched ${when(dutch.fetched_at)}. Refreshed daily.`
                                : 'Not loaded yet: RIPE NCC could not be reached.'}
                        </ItemDescription>
                    </ItemContent>
                    <ItemActions>
                        <Button
                            size="sm"
                            variant="outline"
                            className="h-8 text-xs"
                            disabled={loading}
                            onClick={() => void refresh()}
                        >
                            Refresh now
                        </Button>
                    </ItemActions>
                </Item>

                <ItemSeparator className="my-0" />

                <Item size="sm">
                    <ItemContent className="gap-0.5">
                        <ItemTitle>Search engine and AI crawlers</ItemTitle>
                        <ItemDescription className="line-clamp-none max-w-xl text-xs">
                            Let in from anywhere, so the site can still be found, from the address lists each of them
                            publishes (refreshed daily, with the Dutch ranges):{' '}
                            {crawlers
                                .map((r) =>
                                    r.fetched_at ? `${r.name} (${count(r)} ranges)` : `${r.name} (not loaded yet)`,
                                )
                                .join(', ')}
                            . robots.txt lets these read the public pages, and keeps out most others.
                        </ItemDescription>
                    </ItemContent>
                </Item>
            </ItemGroup>

            <div className="space-y-2">
                <h4 className="text-xs font-semibold text-foreground">Allowlist</h4>
                <p className="text-xs text-muted-foreground">
                    Addresses let in from anywhere: one address (203.0.113.7) or a block (203.0.113.0/24, or IPv6).
                </p>
                <form
                    className="flex flex-col gap-2 sm:flex-row"
                    onSubmit={(e) => {
                        e.preventDefault();
                        void allow(cidr.trim(), note.trim());
                    }}
                >
                    <Input
                        value={cidr}
                        onChange={(e) => setCidr(e.target.value)}
                        placeholder="IP address or CIDR block"
                        className="h-8 font-mono text-xs sm:w-56"
                        disabled={loading}
                    />
                    <Input
                        value={note}
                        onChange={(e) => setNote(e.target.value)}
                        placeholder="Note, e.g. who this is"
                        maxLength={200}
                        className="h-8 text-xs sm:w-72"
                        disabled={loading}
                    />
                    <Button size="sm" className="h-8 text-xs" disabled={loading || !cidr.trim()} type="submit">
                        Add
                    </Button>
                </form>
                {state.allowlist.length > 0 && (
                    <div className="rounded-xl border border-border">
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Address</TableHead>
                                    <TableHead>Note</TableHead>
                                    <TableHead>Added</TableHead>
                                    <TableHead />
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {state.allowlist.map((entry) => (
                                    <TableRow key={entry.id}>
                                        <TableCell className="font-mono text-xs">{entry.cidr}</TableCell>
                                        <TableCell className="text-xs text-muted-foreground">{entry.note}</TableCell>
                                        <TableCell className="text-xs text-muted-foreground">
                                            {when(entry.created_at)}
                                        </TableCell>
                                        <TableCell className="text-right">
                                            <Button
                                                size="sm"
                                                variant="ghost"
                                                className="h-7 text-xs"
                                                disabled={loading}
                                                onClick={() => void remove(entry.id)}
                                            >
                                                Remove
                                            </Button>
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </div>
                )}
            </div>

            <div className="space-y-2">
                <h4 className="text-xs font-semibold text-foreground">Recently blocked</h4>
                <p className="text-xs text-muted-foreground">
                    The last 100 addresses turned away since the server started. Allow one that should get in.
                </p>
                {state.recently_blocked.length === 0 ? (
                    <p className="text-xs text-muted-foreground">Nobody blocked yet.</p>
                ) : (
                    <div className="rounded-xl border border-border">
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Address</TableHead>
                                    <TableHead className="text-right">Requests</TableHead>
                                    <TableHead>Last seen</TableHead>
                                    <TableHead>Last path</TableHead>
                                    <TableHead />
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {state.recently_blocked.map((visit) => (
                                    <TableRow key={visit.ip}>
                                        <TableCell className="font-mono text-xs">{visit.ip}</TableCell>
                                        <TableCell className="text-right text-xs">{visit.count}</TableCell>
                                        <TableCell className="text-xs text-muted-foreground">
                                            {when(visit.last_seen)}
                                        </TableCell>
                                        <TableCell className="max-w-48 truncate font-mono text-xs text-muted-foreground">
                                            {visit.last_path}
                                        </TableCell>
                                        <TableCell className="text-right">
                                            <Button
                                                size="sm"
                                                variant="outline"
                                                className="h-7 text-xs"
                                                disabled={loading}
                                                onClick={() => allow(visit.ip, 'Allowed from the blocked list')}
                                            >
                                                Allow
                                            </Button>
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </div>
                )}
            </div>
        </div>
    );
};
