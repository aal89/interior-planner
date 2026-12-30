import config from '../config';
import { getStoredRanges, listRules, type RuleAction, saveStoredRanges } from '../db/data/firewall';
import { getSiteSetting, setSiteSetting } from '../db/data/siteSettings';
import { nonCorrelatedLogger } from '../log';
import { TimeInMs } from '../TimeInMs';
import { SpanKind, withSpan } from '../trace';
import {
    type Address,
    contains,
    deserializeRanges,
    EMPTY_RANGES,
    isInternal,
    parseAddress,
    parseCidr,
    parseDelegations,
    parsePrefixList,
    type Range,
    type RangeSet,
    rangeSet,
    serializeRanges,
} from '../utils/ipRanges';
import { nowSec } from '../utils/time';

// Who may reach the site. An admin's rules come first: an address they blocked gets in nowhere, one they
// allowed gets in everywhere, and where rules overlap the narrowest one counts. Without a rule everyone gets
// in, unless the site is limited to the Netherlands: then only addresses registered there at RIPE NCC (the
// registry for Europe) and the crawlers of search engines and AI assistants (from the address lists they
// publish) do. Internal addresses always get in.
// Kept in memory, since every request is checked: loaded at boot, and reloaded whenever the admin
// changes something or the ranges are refreshed (daily, from the cron run).
//
// RIPE's delegation file says which country each block is registered to, not where its users are:
// close enough for a Dutch audience, but NL-registered hosting and VPN ranges get in, and the odd
// Dutch visitor on a foreign-registered range does not (an allow rule is for them).

export const COUNTRY = 'NL';

/** Where each set of ranges is downloaded from, and how it is read. */
type Source = {
    key: string;
    name: string;
    url: string;
    parse: (body: string) => RangeSet;
    /** Fewer IPv4 plus IPv6 ranges than this means a broken download, which must not replace a good list. */
    least: number;
};

const prefixList = (body: string) => parsePrefixList(JSON.parse(body));

const COUNTRY_SOURCE: Source = {
    key: COUNTRY,
    name: 'Netherlands (RIPE NCC)',
    url: 'https://ftp.ripe.net/pub/stats/ripencc/delegated-ripencc-latest',
    parse: (body) => parseDelegations(body, COUNTRY),
    least: 100,
};

/** The crawlers let in from anywhere, so the site can still be found through them. */
const CRAWLER_SOURCES: Source[] = [
    {
        key: 'crawler:googlebot',
        name: 'Googlebot',
        url: 'https://developers.google.com/static/search/apis/ipranges/googlebot.json',
        parse: prefixList,
        least: 1,
    },
    {
        // AdsBot, which checks the pages our Google ads lead to: an ad whose page it cannot open is
        // disapproved. Not in Googlebot's list.
        key: 'crawler:google-special',
        name: 'Google AdsBot',
        url: 'https://developers.google.com/static/search/apis/ipranges/special-crawlers.json',
        parse: prefixList,
        least: 1,
    },
    {
        key: 'crawler:bingbot',
        name: 'Bingbot',
        url: 'https://www.bing.com/toolbox/bingbot.json',
        parse: prefixList,
        least: 1,
    },
    {
        key: 'crawler:duckduckbot',
        name: 'DuckDuckBot',
        url: 'https://duckduckgo.com/duckduckbot.json',
        parse: prefixList,
        least: 1,
    },
    {
        key: 'crawler:oai-searchbot',
        name: 'OAI-SearchBot',
        url: 'https://openai.com/searchbot.json',
        parse: prefixList,
        least: 1,
    },
    {
        key: 'crawler:chatgpt-user',
        name: 'ChatGPT-User',
        url: 'https://openai.com/chatgpt-user.json',
        parse: prefixList,
        least: 1,
    },
    {
        key: 'crawler:gptbot',
        name: 'GPTBot',
        url: 'https://openai.com/gptbot.json',
        parse: prefixList,
        least: 1,
    },
    {
        // One list for ClaudeBot, Claude-SearchBot and Claude-User.
        key: 'crawler:anthropic',
        name: 'Anthropic',
        url: 'https://claude.com/crawling/bots.json',
        parse: prefixList,
        least: 1,
    },
];

const SOURCES = [COUNTRY_SOURCE, ...CRAWLER_SOURCES];

/** Refresh a source once its ranges are older than this. */
const MAX_AGE_SEC = TimeInMs.Day / 1000;
/** How many addresses the admin page's recent visits go back. */
const VISITS_SIZE = 100;
/** Requests that say little about what a visitor came for: they only show when there is nothing else. */
const BACKGROUND_PATHS = /^\/(assets|api\/telemetry)\//;

let enabled = false;
const loaded = new Map<string, { ranges: RangeSet; fetchedAt: number }>();
let country: RangeSet = EMPTY_RANGES;
let crawlers: RangeSet = EMPTY_RANGES;

/** A rule as it is matched: the first and last address it is about. */
type ParsedRule = { id: string; action: RuleAction; family: Address['family']; range: Range };
let rules: ParsedRule[] = [];

/** An address that asked for something, let in or not; `blocked` counts the requests turned away. */
type Visit = { ip: string; count: number; blocked: number; last_seen: number; last_path: string };
const visits = new Map<string, Visit>();

/** Turned off by GEO_BLOCK_FORCE_OFF, whatever the admin page says: the way back in after a lockout. */
const forcedOff = () => config.get('geoBlock.forceOff');

const loadRules = () => {
    rules = listRules().flatMap(({ id, action, cidr }) => {
        const block = parseCidr(cidr);
        return block ? [{ id, action, ...block }] : [];
    });
};

/** The country's ranges and all crawlers' together, from what is loaded. */
const combine = () => {
    country = loaded.get(COUNTRY)?.ranges ?? EMPTY_RANGES;
    const all = CRAWLER_SOURCES.map((s) => loaded.get(s.key)?.ranges ?? EMPTY_RANGES);
    crawlers = {
        v4: rangeSet(all.flatMap((r) => r.v4.map((range) => ({ family: 4 as const, range })))).v4,
        v6: rangeSet(all.flatMap((r) => r.v6.map((range) => ({ family: 6 as const, range })))).v6,
    };
};

/** Reads everything from the database again; after a change on the admin page. */
export const reloadFirewall = () => {
    enabled = getSiteSetting('geo_block_enabled') === '1';
    for (const source of SOURCES) {
        const stored = getStoredRanges(source.key);
        if (!stored) continue;
        try {
            loaded.set(source.key, {
                ranges: deserializeRanges(JSON.parse(stored.ranges)),
                fetchedAt: stored.fetched_at,
            });
        } catch {
            loaded.delete(source.key);
        }
    }
    combine();
    loadRules();
};

/** Downloads one source's current ranges and keeps them. Throws when that fails. */
const refreshSource = async (source: Source) =>
    withSpan(
        `ip ranges ${source.key}`,
        { 'url.full': source.url },
        async () => {
            const res = await fetch(source.url, { signal: AbortSignal.timeout(60_000) });
            if (!res.ok) throw new Error(`${source.name} answered ${res.status}`);
            const ranges = source.parse(await res.text());
            const count = ranges.v4.length + ranges.v6.length;
            if (count < source.least) throw new Error(`Only ${count} ranges from ${source.name}`);
            const at = nowSec();
            saveStoredRanges(source.key, JSON.stringify(serializeRanges(ranges)), at);
            loaded.set(source.key, { ranges, fetchedAt: at });
            combine();
            return count;
        },
        SpanKind.CLIENT,
    );

/**
 * Downloads the sources again: all of them, or only those missing or older than a day. One failing
 * leaves its last ranges in place and never stops the others; the result names each one.
 */
export const refreshRanges = async ({ onlyStale }: { onlyStale: boolean }) => {
    const due = SOURCES.filter((source) => {
        const at = loaded.get(source.key)?.fetchedAt;
        return !onlyStale || at === undefined || nowSec() - at >= MAX_AGE_SEC;
    });
    const settled = await Promise.allSettled(due.map(refreshSource));
    const failed: string[] = [];
    const result = Object.fromEntries(
        settled.map((outcome, i) => {
            const source = due[i]!;
            if (outcome.status === 'fulfilled') return [source.key, outcome.value];
            failed.push(`${source.name}: ${(outcome.reason as Error).message}`);
            nonCorrelatedLogger().error({ err: outcome.reason, source: source.key }, 'Could not fetch IP ranges');
            return [source.key, String(outcome.reason)];
        }),
    );
    return { refreshed: result, failed };
};

/** For the cron run. */
export const refreshIfStale = () => refreshRanges({ onlyStale: true });

/** Loads the stored state at boot, and fetches the ranges in the background when they are stale. */
export const initFirewall = () => {
    reloadFirewall();
    void refreshIfStale();
};

/** `abroad`: no reason to let it in while the site is limited to the Netherlands. */
export type Verdict = 'internal' | 'allowed' | 'blocked' | 'country' | 'crawler' | 'abroad';

const sizeOf = ({ range }: ParsedRule) => range[1] - range[0];

/** The rule that counts for an address: the narrowest one it falls in. */
const ruleFor = (address: Address, among: ParsedRule[]): ParsedRule | undefined => {
    let best: ParsedRule | undefined;
    for (const rule of among) {
        if (rule.family !== address.family || address.value < rule.range[0] || address.value > rule.range[1]) continue;
        if (!best || sizeOf(rule) < sizeOf(best)) best = rule;
    }
    return best;
};

/** What an address is to the firewall; `among` replaces the stored rules, to try a change. */
export const verdictFor = (address: Address, among: ParsedRule[] = rules): Verdict => {
    if (isInternal(address)) return 'internal';
    const rule = ruleFor(address, among);
    if (rule) return rule.action === 'allow' ? 'allowed' : 'blocked';
    if (contains(country, address)) return 'country';
    return contains(crawlers, address) ? 'crawler' : 'abroad';
};

/** The ids of the rules for exactly the same addresses as `block`, however they are written. */
export const rulesForSame = (block: {
    family: Address['family'];
    range: Range;
}): { id: string; action: RuleAction }[] =>
    rules.filter(
        (rule) => rule.family === block.family && rule.range[0] === block.range[0] && rule.range[1] === block.range[1],
    );

/**
 * Whether a change to the rules would shut out an address that gets in now. GEO_BLOCK_FORCE_OFF is left out
 * of it: what is locked out only until that is removed again is locked out.
 */
export const wouldLockOut = (
    address: Address,
    change: { without: string[]; add?: { action: RuleAction; family: Address['family']; range: Range } },
): boolean => {
    const after = rules.filter((rule) => !change.without.includes(rule.id));
    if (change.add) after.push({ id: '', ...change.add });
    const shutOut = (verdict: Verdict) =>
        verdict === 'blocked' || (verdict === 'abroad' && enabled && hasCountryRanges());
    return !shutOut(verdictFor(address)) && shutOut(verdictFor(address, after));
};

/** Whether an admin's rule keeps this address out, of everything. */
export const isBlockedByRule = (address: Address) => !forcedOff() && verdictFor(address) === 'blocked';

/**
 * Whether only Dutch visitors get in. Off when the admin turned it off, when GEO_BLOCK_FORCE_OFF is set, and
 * while there are no ranges yet (RIPE unreachable on a first boot): blocking everyone instead would
 * take the whole site down, the admin page included.
 */
export const isDutchOnly = () => enabled && !forcedOff() && hasCountryRanges();

export const hasCountryRanges = () => country.v4.length > 0;

export const setDutchOnly = (on: boolean) => {
    setSiteSetting('geo_block_enabled', on ? '1' : '0');
    enabled = on;
};

/** An IPv4 address as Node writes it on an IPv6 socket (::ffff:1.2.3.4) without the prefix. */
export const plainIp = (ip: string) => ip.replace(/^::ffff:(?=\d+\.)/i, '');

/** Keeps a request for the recent visits, in memory only: the list starts empty with the server. */
export const noteVisit = (rawIp: string, path: string) => {
    const ip = plainIp(rawIp);
    const seen = visits.get(ip);
    visits.delete(ip);
    visits.set(ip, {
        ip,
        count: (seen?.count ?? 0) + 1,
        blocked: seen?.blocked ?? 0,
        last_seen: nowSec(),
        last_path: seen && BACKGROUND_PATHS.test(path) ? seen.last_path : path.slice(0, 200),
    });
    // A Map keeps insertion order: the first key is the one seen longest ago.
    if (visits.size > VISITS_SIZE) visits.delete(visits.keys().next().value!);
};

/** Marks the request just noted as turned away. */
export const noteBlocked = (rawIp: string) => {
    const visit = visits.get(plainIp(rawIp));
    if (visit) visit.blocked++;
};

/** What the admin page shows. */
export const firewallStatus = () => ({
    enabled,
    forced_off: forcedOff(),
    dutch_only: isDutchOnly(),
    country: COUNTRY,
    ranges: SOURCES.map((source) => {
        const entry = loaded.get(source.key);
        return {
            key: source.key,
            name: source.name,
            crawler: source !== COUNTRY_SOURCE,
            v4: entry?.ranges.v4.length ?? 0,
            v6: entry?.ranges.v6.length ?? 0,
            fetched_at: entry?.fetchedAt ?? null,
        };
    }),
    recent_visits: [...visits.values()].reverse().map((visit) => {
        const address = parseAddress(visit.ip);
        // As it stands now, so a rule just made shows right away.
        return { ...visit, verdict: address ? verdictFor(address) : ('abroad' as const) };
    }),
});
