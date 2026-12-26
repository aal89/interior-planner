import config from '../config';
import { getStoredRanges, listAllowlist, saveStoredRanges } from '../db/data/ipAccess';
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
    parseCidr,
    parseDelegations,
    parsePrefixList,
    type RangeSet,
    rangeSet,
    serializeRanges,
} from '../utils/ipRanges';
import { nowSec } from '../utils/time';

// Who may reach the site while it is limited to the Netherlands: addresses registered to the
// Netherlands at RIPE NCC (the registry for Europe), the crawlers of search engines and AI
// assistants (from the address lists they publish), addresses an admin allowed, and internal ones.
// Kept in memory, since every request is checked: loaded at boot, and reloaded whenever the admin
// changes something or the ranges are refreshed (daily, from the cron run).
//
// RIPE's delegation file says which country each block is registered to, not where its users are:
// close enough for a Dutch audience, but NL-registered hosting and VPN ranges get in, and the odd
// Dutch visitor on a foreign-registered range does not (the allowlist is for them).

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
/** How many recently blocked addresses the admin page can show. */
const BLOCKED_LOG_SIZE = 100;

let enabled = false;
const loaded = new Map<string, { ranges: RangeSet; fetchedAt: number }>();
let country: RangeSet = EMPTY_RANGES;
let crawlers: RangeSet = EMPTY_RANGES;
let allowed: RangeSet = EMPTY_RANGES;

export type BlockedVisit = { ip: string; count: number; last_seen: number; last_path: string };
const blocked = new Map<string, BlockedVisit>();

/** Turned off by GEO_BLOCK_FORCE_OFF, whatever the admin page says: the way back in after a lockout. */
const forcedOff = () => config.get('geoBlock.forceOff');

const loadAllowlist = () => {
    allowed = rangeSet(listAllowlist().flatMap((entry) => parseCidr(entry.cidr) ?? []));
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
export const reloadIpAccess = () => {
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
    loadAllowlist();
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
export const initIpAccess = () => {
    reloadIpAccess();
    void refreshIfStale();
};

export type Verdict = 'internal' | 'allowlist' | 'country' | 'crawler' | 'blocked';

/** Why an address gets in, or that it does not; `allowlist` replaces the stored one, to try a change. */
export const verdictFor = (address: Address, allowlist: RangeSet = allowed): Verdict =>
    isInternal(address)
        ? 'internal'
        : contains(allowlist, address)
          ? 'allowlist'
          : contains(country, address)
            ? 'country'
            : contains(crawlers, address)
              ? 'crawler'
              : 'blocked';

/** The allowlist as it would be without the entry `withoutId`. */
export const allowlistWithout = (withoutId: string): RangeSet =>
    rangeSet(
        listAllowlist()
            .filter((entry) => entry.id !== withoutId)
            .flatMap((entry) => parseCidr(entry.cidr) ?? []),
    );

/**
 * Whether the check is on. Off when the admin turned it off, when GEO_BLOCK_FORCE_OFF is set, and
 * while there are no ranges yet (RIPE unreachable on a first boot): blocking everyone instead would
 * take the whole site down, the admin page included.
 */
export const isBlocking = () => enabled && !forcedOff() && hasCountryRanges();

export const hasCountryRanges = () => country.v4.length > 0;

export const setBlockingEnabled = (on: boolean) => {
    setSiteSetting('geo_block_enabled', on ? '1' : '0');
    enabled = on;
};

export const noteBlocked = (ip: string, path: string) => {
    const seen = blocked.get(ip);
    blocked.delete(ip);
    blocked.set(ip, {
        ip,
        count: (seen?.count ?? 0) + 1,
        last_seen: nowSec(),
        last_path: path.slice(0, 200),
    });
    // A Map keeps insertion order: the first key is the one seen longest ago.
    if (blocked.size > BLOCKED_LOG_SIZE) blocked.delete(blocked.keys().next().value!);
};

/** What the admin page shows. */
export const ipAccessStatus = () => ({
    enabled,
    forced_off: forcedOff(),
    blocking: isBlocking(),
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
    recently_blocked: [...blocked.values()].reverse(),
});

/** Takes an address off the recently blocked list, once it is allowed. */
export const forgetBlocked = (cidr: string) => {
    const block = parseCidr(cidr);
    if (!block) return;
    const set = rangeSet([block]);
    for (const ip of blocked.keys()) {
        const verdict = parseCidr(ip);
        if (verdict && contains(set, { family: verdict.family, value: verdict.range[0] })) blocked.delete(ip);
    }
};
