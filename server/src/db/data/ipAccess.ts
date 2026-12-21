import { v4 as uuidv4 } from 'uuid';
import { nowSec } from '../../utils/time';
import { getDb } from '../sqlite';

/** An address or CIDR block an admin lets in, wherever it is. */
export type AllowedRange = { id: string; cidr: string; note: string; created_at: number };

export const listAllowlist = (): AllowedRange[] =>
    getDb()
        .prepare('SELECT id, cidr, note, created_at FROM ip_allowlist ORDER BY created_at DESC')
        .all() as AllowedRange[];

/** Null when the block is on the list already. */
export const addToAllowlist = (cidr: string, note: string): AllowedRange | null => {
    const entry: AllowedRange = { id: uuidv4(), cidr, note, created_at: nowSec() };
    const changes = getDb()
        .prepare('INSERT OR IGNORE INTO ip_allowlist (id, cidr, note, created_at) VALUES (?, ?, ?, ?)')
        .run(entry.id, entry.cidr, entry.note, entry.created_at).changes;
    return changes > 0 ? entry : null;
};

export const removeFromAllowlist = (id: string): boolean =>
    getDb().prepare('DELETE FROM ip_allowlist WHERE id = ?').run(id).changes > 0;

/**
 * Downloaded ranges by source ('NL', 'crawler:googlebot', …) as stored (JSON text), with when they
 * were fetched; null before the first fetch.
 */
export const getStoredRanges = (source: string): { ranges: string; fetched_at: number } | null =>
    (getDb().prepare('SELECT ranges, fetched_at FROM geoip_ranges WHERE source = ?').get(source) as {
        ranges: string;
        fetched_at: number;
    } | null) ?? null;

export const saveStoredRanges = (source: string, ranges: string, fetchedAt: number): void => {
    getDb()
        .prepare('INSERT OR REPLACE INTO geoip_ranges (source, ranges, fetched_at) VALUES (?, ?, ?)')
        .run(source, ranges, fetchedAt);
};
