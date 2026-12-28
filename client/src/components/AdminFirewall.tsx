import { useEffect, useState } from 'react';
import { toast } from 'sonner';

import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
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
import { pollWhileVisible } from '@/lib/support';

// Part of the Admin pages, so its copy is hardcoded English — see DESIGN_PATTERNS.md.

type Verdict = 'internal' | 'allowed' | 'blocked' | 'country' | 'crawler' | 'abroad';

type Action = 'allow' | 'block';

type Rule = { id: string; cidr: string; action: Action; note: string; created_at: number };

/** `blocked`: how many of the requests were turned away. `verdict` is as the rules are now. */
type Visit = { ip: string; count: number; blocked: number; last_seen: number; last_path: string; verdict: Verdict };

type Firewall = {
    enabled: boolean;
    forced_off: boolean;
    /** The Dutch-only check is really on: enabled, with its ranges loaded, and not forced off. */
    dutch_only: boolean;
    country: string;
    /** Each downloaded list: the Dutch ranges, then the search engine and AI crawlers. */
    ranges: { key: string; name: string; crawler: boolean; v4: number; v6: number; fetched_at: number | null }[];
    recent_visits: Visit[];
    rules: Rule[];
    you: { ip: string | null; verdict: Verdict };
};

const VERDICT_LABEL: Record<Verdict, string> = {
    internal: 'Internal network',
    allowed: 'On the allow list',
    blocked: 'On the block list',
    country: 'Dutch',
    crawler: 'Search engine or AI crawler',
    abroad: 'Not Dutch',
};

const LISTS: Record<Action, { title: string; description: string; empty: string }> = {
    allow: {
        title: 'Allow list',
        description: 'Always let in, also from outside the Netherlands.',
        empty: 'Nothing on the allow list.',
    },
    block: {
        title: 'Block list',
        description: 'Never let in, also from the Netherlands and also to the MCP connector.',
        empty: 'Nothing on the block list.',
    },
};

const when = (unix: number) =>
    new Date(unix * 1000).toLocaleString('en-GB', {
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
    });

/**
 * The allow or the block list, with the form to add to it. The entries are collapsed until clicked, as there
 * can be many. `onAdd` resolves to whether it was added.
 */
const RuleList = ({
    action,
    rules,
    loading,
    onAdd,
    onRemove,
}: {
    action: Action;
    rules: Rule[];
    loading: boolean;
    onAdd: (cidr: string, note: string) => Promise<boolean>;
    onRemove: (id: string) => void;
}) => {
    const [cidr, setCidr] = useState('');
    const [note, setNote] = useState('');
    const list = LISTS[action];

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (await onAdd(cidr.trim(), note.trim())) {
            setCidr('');
            setNote('');
        }
    };

    return (
        <div className="min-w-0 space-y-2">
            <h4 className="text-xs font-semibold text-foreground">{list.title}</h4>
            <p className="text-xs text-muted-foreground">{list.description}</p>
            <form className="flex flex-col gap-2 sm:flex-row" onSubmit={handleSubmit}>
                <Input
                    value={cidr}
                    onChange={(e) => setCidr(e.target.value)}
                    placeholder="IP address or CIDR block"
                    aria-label={`${list.title}: IP address or CIDR block`}
                    className="h-8 font-mono text-xs"
                    disabled={loading}
                />
                <Input
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Note, e.g. who this is"
                    aria-label={`${list.title}: note`}
                    maxLength={200}
                    className="h-8 text-xs"
                    disabled={loading}
                />
                <Button size="sm" className="h-8 text-xs" disabled={loading || !cidr.trim()} type="submit">
                    {action === 'allow' ? 'Allow' : 'Block'}
                </Button>
            </form>
            {rules.length === 0 ? (
                <p className="text-xs text-muted-foreground">{list.empty}</p>
            ) : (
                <Accordion className="rounded-xl">
                    <AccordionItem value="rules" className="data-open:bg-transparent">
                        <AccordionTrigger className="px-3 py-2 text-xs">
                            {rules.length === 1 ? '1 entry' : `${rules.length.toLocaleString('en-GB')} entries`}
                        </AccordionTrigger>
                        {/* h-auto: the list can grow or shrink while it is open. */}
                        <AccordionContent className="-mx-4 h-auto border-t border-border pb-0">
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
                                    {rules.map((rule) => (
                                        <TableRow key={rule.id}>
                                            <TableCell className="font-mono text-xs">{rule.cidr}</TableCell>
                                            <TableCell
                                                className="max-w-40 truncate text-xs text-muted-foreground"
                                                title={rule.note}
                                            >
                                                {rule.note}
                                            </TableCell>
                                            <TableCell className="text-xs text-muted-foreground">
                                                {when(rule.created_at)}
                                            </TableCell>
                                            <TableCell className="text-right">
                                                <Button
                                                    size="sm"
                                                    variant="ghost"
                                                    className="h-7 text-xs"
                                                    disabled={loading}
                                                    onClick={() => onRemove(rule.id)}
                                                >
                                                    Remove
                                                </Button>
                                            </TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        </AccordionContent>
                    </AccordionItem>
                </Accordion>
            )}
        </div>
    );
};

/**
 * Who may reach the site: the switch for Dutch visitors only, with the Dutch IP ranges it checks against
 * (from RIPE NCC) and the search engine and AI crawlers let in too; the allow and block lists, which go
 * before it; and the addresses seen lately, to allow or block with one click. Admin-only, so in English.
 */
export const FirewallSection = () => {
    const [state, setState] = useState<Firewall | null>(null);
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        const load = async () => {
            const res = await http.get<Firewall>('/api/admin/firewall').catch(() => null);
            if (res?.ok) setState(res.data);
        };
        load();
        return pollWhileVisible(load, 15_000);
    }, []);

    /** Every change answers with the whole state; a refusal comes with a message saying why. */
    const send = async (request: ReturnType<typeof http.get<Firewall>>, done?: string) => {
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
            .post<Firewall & { failed: string[] }>('/api/admin/firewall/refresh', {})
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

    const addRule = (action: Action, cidr: string, note: string) =>
        send(
            http.post<Firewall>('/api/admin/firewall/rules', { action, cidr, note }),
            action === 'allow' ? `${cidr} is allowed` : `${cidr} is blocked`,
        );

    const remove = async (id: string) => {
        setLoading(true);
        const res = await http.delete(`/api/admin/firewall/rules/${id}`).catch(() => null);
        if (!res?.ok) {
            setLoading(false);
            toast.error(res?.message ?? 'Could not remove it');
            return;
        }
        await send(http.get<Firewall>('/api/admin/firewall'), 'Removed');
    };

    if (!state) return <p className="text-sm text-muted-foreground">Loading…</p>;

    const dutch = state.ranges.find((r) => !r.crawler);
    const crawlers = state.ranges.filter((r) => r.crawler);
    const count = (r: { v4: number; v6: number }) => (r.v4 + r.v6).toLocaleString('en-GB');

    return (
        <div className="space-y-4">
            <div>
                <h3 className="text-sm font-semibold text-foreground">Firewall</h3>
                <p className="mt-1 text-sm text-muted-foreground">
                    Who may reach the site. Anyone turned away gets 403 Forbidden. The allow and block lists go before
                    the Dutch-only check; where two entries overlap, the narrowest one counts.
                </p>
            </div>

            <ItemGroup className="gap-0 rounded-xl border border-border has-data-[size=sm]:gap-0">
                <Item size="sm">
                    <ItemContent className="gap-0.5">
                        <ItemTitle>
                            Dutch visitors only
                            {state.dutch_only && <Badge variant="secondary">Active</Badge>}
                        </ItemTitle>
                        <ItemDescription className="line-clamp-none max-w-xl text-xs">
                            {state.forced_off
                                ? 'Switched off on the server (GEO_BLOCK_FORCE_OFF), and so is the block list, whatever this page says.'
                                : state.enabled && !state.dutch_only
                                  ? 'On, but not blocking anyone until the Dutch IP ranges are loaded.'
                                  : 'Addresses registered to the Netherlands, search engine and AI crawlers, and the allow list below. The MCP connector and its login stay open, so AI assistants keep working.'}{' '}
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
                                    http.patch<Firewall>('/api/admin/firewall', { enabled }),
                                    enabled ? 'Only Dutch visitors get in now' : 'No longer limited to Dutch visitors',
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

            <div className="grid gap-6 xl:grid-cols-2">
                {(['allow', 'block'] as const).map((action) => (
                    <RuleList
                        key={action}
                        action={action}
                        rules={state.rules.filter((rule) => rule.action === action)}
                        loading={loading}
                        onAdd={(cidr, note) => addRule(action, cidr, note)}
                        onRemove={(id) => void remove(id)}
                    />
                ))}
            </div>
            <p className="text-xs text-muted-foreground">
                Add one address (203.0.113.7) or a block (203.0.113.0/24, or IPv6). Adding one that is on the other list
                moves it.
            </p>

            <div className="space-y-2">
                <h4 className="text-xs font-semibold text-foreground">Recent visits</h4>
                <p className="text-xs text-muted-foreground">
                    The last 100 addresses that asked for anything since the server started, let in or not.
                </p>
                {state.recent_visits.length === 0 ? (
                    <p className="text-xs text-muted-foreground">Nobody yet.</p>
                ) : (
                    <div className="rounded-xl border border-border">
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Address</TableHead>
                                    <TableHead>Status</TableHead>
                                    <TableHead className="text-right">Requests</TableHead>
                                    <TableHead>Last seen</TableHead>
                                    <TableHead>Last path</TableHead>
                                    <TableHead />
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {state.recent_visits.map((visit) => {
                                    const you = visit.ip === state.you.ip;
                                    const shutOut =
                                        (visit.verdict === 'blocked' && !state.forced_off) ||
                                        (visit.verdict === 'abroad' && state.dutch_only);
                                    return (
                                        <TableRow key={visit.ip}>
                                            <TableCell className="font-mono text-xs">
                                                {visit.ip}
                                                {you && <span className="font-sans text-muted-foreground"> (you)</span>}
                                            </TableCell>
                                            <TableCell>
                                                <Badge variant={shutOut ? 'destructive' : 'outline'}>
                                                    {VERDICT_LABEL[visit.verdict]}
                                                </Badge>
                                            </TableCell>
                                            <TableCell className="text-right text-xs">
                                                {visit.count}
                                                {visit.blocked > 0 && (
                                                    <span className="text-muted-foreground">
                                                        {' '}
                                                        ({visit.blocked} blocked)
                                                    </span>
                                                )}
                                            </TableCell>
                                            <TableCell className="text-xs text-muted-foreground">
                                                {when(visit.last_seen)}
                                            </TableCell>
                                            <TableCell
                                                className="max-w-48 truncate font-mono text-xs text-muted-foreground"
                                                title={visit.last_path}
                                            >
                                                {visit.last_path}
                                            </TableCell>
                                            <TableCell>
                                                {/* Internal addresses always get in, so there is nothing to choose. */}
                                                {visit.verdict !== 'internal' && (
                                                    <div className="flex justify-end gap-1.5">
                                                        <Button
                                                            size="sm"
                                                            variant="outline"
                                                            className="h-7 text-xs"
                                                            disabled={loading || visit.verdict === 'allowed'}
                                                            onClick={() => void addRule('allow', visit.ip, '')}
                                                        >
                                                            Allow access
                                                        </Button>
                                                        <Button
                                                            size="sm"
                                                            variant="destructive"
                                                            className="h-7 text-xs"
                                                            disabled={loading || you || visit.verdict === 'blocked'}
                                                            onClick={() => void addRule('block', visit.ip, '')}
                                                        >
                                                            Block access
                                                        </Button>
                                                    </div>
                                                )}
                                            </TableCell>
                                        </TableRow>
                                    );
                                })}
                            </TableBody>
                        </Table>
                    </div>
                )}
            </div>
        </div>
    );
};
