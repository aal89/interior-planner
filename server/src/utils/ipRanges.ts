import { isIP } from 'node:net';

// IP addresses and ranges, for the country check in middlewares/ipAccess.ts. Pure: no I/O.
//
// Every address is a bigint (IPv4 in 32 bits, IPv6 in 128) with its family beside it, and a set of
// ranges is two sorted lists of merged [first, last] pairs, one per family, searched by bisection.

export type Family = 4 | 6;
export type Address = { family: Family; value: bigint };
export type Range = readonly [bigint, bigint];
export type RangeSet = { v4: Range[]; v6: Range[] };

const V4_BITS = 32n;
const V6_BITS = 128n;

const parseV4 = (text: string): bigint | null => {
    const parts = text.split('.');
    if (parts.length !== 4) return null;
    let value = 0n;
    for (const part of parts) {
        if (!/^\d{1,3}$/.test(part)) return null;
        const n = Number(part);
        if (n > 255) return null;
        value = (value << 8n) | BigInt(n);
    }
    return value;
};

const parseV6 = (text: string): bigint | null => {
    // An IPv4 tail (::ffff:1.2.3.4) becomes two groups.
    let body = text;
    const tail = body.match(/(\d+\.\d+\.\d+\.\d+)$/);
    if (tail) {
        const v4 = parseV4(tail[1]!);
        if (v4 === null) return null;
        body = `${body.slice(0, -tail[1]!.length)}${(v4 >> 16n).toString(16)}:${(v4 & 0xffffn).toString(16)}`;
    }
    const halves = body.split('::');
    if (halves.length > 2) return null;
    const groups = (s: string) => (s === '' ? [] : s.split(':'));
    const head = groups(halves[0]!);
    const rest = halves.length === 2 ? groups(halves[1]!) : [];
    const missing = 8 - head.length - rest.length;
    if (halves.length === 1 ? missing !== 0 : missing < 1) return null;
    const all = [...head, ...Array<string>(halves.length === 2 ? missing : 0).fill('0'), ...rest];
    let value = 0n;
    for (const g of all) {
        if (!/^[0-9a-f]{1,4}$/i.test(g)) return null;
        value = (value << 16n) | BigInt(Number.parseInt(g, 16));
    }
    return value;
};

/**
 * An address from its text, or null. An IPv4 address written as IPv6 (::ffff:1.2.3.4, as Node
 * reports IPv4 clients on a dual-stack socket) is read as the IPv4 address it is.
 */
export const parseAddress = (raw: string): Address | null => {
    const text = raw
        .trim()
        .replace(/^\[|\]$/g, '')
        .replace(/%.*$/, '');
    const kind = isIP(text);
    if (kind === 4) {
        const value = parseV4(text);
        return value === null ? null : { family: 4, value };
    }
    if (kind === 6) {
        const value = parseV6(text);
        if (value === null) return null;
        if (value >> 32n === 0xffffn) return { family: 4, value: value & 0xffffffffn };
        return { family: 6, value };
    }
    return null;
};

/** The first and last address of a CIDR block (or of one address, as a /32 or /128), or null. */
export const parseCidr = (raw: string): { family: Family; range: Range } | null => {
    const [ip, bitsText, ...extra] = raw.trim().split('/');
    if (!ip || extra.length > 0) return null;
    const address = parseAddress(ip);
    if (!address) return null;
    const total = address.family === 4 ? V4_BITS : V6_BITS;
    if (bitsText !== undefined && !/^\d{1,3}$/.test(bitsText)) return null;
    const bits = bitsText === undefined ? total : BigInt(bitsText);
    if (bits > total) return null;
    const hostBits = total - bits;
    const first = (address.value >> hostBits) << hostBits;
    const last = first + (1n << hostBits) - 1n;
    return { family: address.family, range: [first, last] };
};

/** The ranges sorted, with overlapping and touching ones merged. */
const merge = (ranges: Range[]): Range[] => {
    const sorted = [...ranges].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
    const out: [bigint, bigint][] = [];
    for (const [first, last] of sorted) {
        const prev = out[out.length - 1];
        if (prev && first <= prev[1] + 1n) {
            if (last > prev[1]) prev[1] = last;
        } else {
            out.push([first, last]);
        }
    }
    return out;
};

export const rangeSet = (ranges: { family: Family; range: Range }[]): RangeSet => ({
    v4: merge(ranges.filter((r) => r.family === 4).map((r) => r.range)),
    v6: merge(ranges.filter((r) => r.family === 6).map((r) => r.range)),
});

export const EMPTY_RANGES: RangeSet = { v4: [], v6: [] };

export const contains = (set: RangeSet, address: Address): boolean => {
    const list = address.family === 4 ? set.v4 : set.v6;
    let lo = 0;
    let hi = list.length - 1;
    while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        const [first, last] = list[mid]!;
        if (address.value < first) hi = mid - 1;
        else if (address.value > last) lo = mid + 1;
        else return true;
    }
    return false;
};

/**
 * Loopback, private, link-local and unique-local addresses: never a visitor from abroad, but the
 * server itself, a health check or the reverse proxy. Always let through.
 */
const INTERNAL = rangeSet(
    [
        '127.0.0.0/8',
        '10.0.0.0/8',
        '172.16.0.0/12',
        '192.168.0.0/16',
        '169.254.0.0/16',
        '::1/128',
        'fc00::/7',
        'fe80::/10',
    ]
        .map(parseCidr)
        .filter((r) => r !== null),
);

export const isInternal = (address: Address) => contains(INTERNAL, address);

/**
 * The ranges registered to `country` in a RIPE NCC delegation file (delegated-ripencc-latest): lines
 * `registry|cc|type|start|value|date|status`, where for ipv4 `value` counts addresses (not always a
 * power of two) and for ipv6 it is the prefix length.
 */
export const parseDelegations = (text: string, country: string): RangeSet => {
    const ranges: { family: Family; range: Range }[] = [];
    for (const line of text.split('\n')) {
        const [, cc, type, start, value, , status] = line.trim().split('|');
        if (cc !== country || (status !== 'allocated' && status !== 'assigned') || !start || !value) continue;
        if (type === 'ipv4') {
            const first = parseV4(start);
            const count = /^\d+$/.test(value) ? BigInt(value) : 0n;
            if (first !== null && count > 0n) ranges.push({ family: 4, range: [first, first + count - 1n] });
        } else if (type === 'ipv6') {
            const block = parseCidr(`${start}/${value}`);
            if (block) ranges.push(block);
        }
    }
    return rangeSet(ranges);
};

/**
 * The ranges in a list of prefixes as search engines and AI companies publish their crawlers' addresses:
 * `{ "prefixes": [{ "ipv4Prefix": "66.249.64.0/27" }, { "ipv6Prefix": "2001:4860:4801:10::/64" }] }`.
 */
export const parsePrefixList = (json: unknown): RangeSet => {
    const prefixes = (json as { prefixes?: unknown } | null)?.prefixes;
    if (!Array.isArray(prefixes)) return EMPTY_RANGES;
    return rangeSet(
        prefixes.flatMap((p) => {
            const text = (p as { ipv4Prefix?: unknown; ipv6Prefix?: unknown } | null) ?? {};
            const cidr = typeof text.ipv4Prefix === 'string' ? text.ipv4Prefix : text.ipv6Prefix;
            return typeof cidr === 'string' ? (parseCidr(cidr) ?? []) : [];
        }),
    );
};

/** A set of ranges as JSON-safe text pairs (hex), to store; and back. */
export const serializeRanges = (set: RangeSet) => ({
    v4: set.v4.map(([a, b]) => [a.toString(16), b.toString(16)]),
    v6: set.v6.map(([a, b]) => [a.toString(16), b.toString(16)]),
});

export const deserializeRanges = (raw: unknown): RangeSet => {
    const data = (typeof raw === 'object' && raw !== null ? raw : {}) as { v4?: unknown; v6?: unknown };
    const read = (list: unknown): Range[] =>
        Array.isArray(list)
            ? list.flatMap((pair) =>
                  Array.isArray(pair) && typeof pair[0] === 'string' && typeof pair[1] === 'string'
                      ? [[BigInt(`0x${pair[0]}`), BigInt(`0x${pair[1]}`)] as const]
                      : [],
              )
            : [];
    return { v4: read(data.v4), v6: read(data.v6) };
};
