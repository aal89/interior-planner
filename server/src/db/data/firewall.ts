import { v4 as uuidv4 } from 'uuid';
import { nowSec } from '../../utils/time';
import { getDb } from '../sqlite';

export type RuleAction = 'allow' | 'block';

/** An address or CIDR block an admin lets in, or keeps out, wherever it is. */
export type IpRule = { id: string; cidr: string; action: RuleAction; note: string; created_at: number };

export const listRules = (): IpRule[] =>
    getDb()
        .prepare('SELECT id, cidr, action, note, created_at FROM ip_rules ORDER BY created_at DESC')
        .all() as IpRule[];

/** Adds a rule in place of `replaces`, the ids of rules for the same addresses. */
export const saveRule = (rule: Pick<IpRule, 'cidr' | 'action' | 'note'>, replaces: string[]): void => {
    const db = getDb();
    db.transaction(() => {
        for (const id of replaces) db.prepare('DELETE FROM ip_rules WHERE id = ?').run(id);
        db.prepare('INSERT INTO ip_rules (id, cidr, action, note, created_at) VALUES (?, ?, ?, ?, ?)').run(
            uuidv4(),
            rule.cidr,
            rule.action,
            rule.note,
            nowSec(),
        );
    })();
};

export const deleteRule = (id: string): boolean =>
    getDb().prepare('DELETE FROM ip_rules WHERE id = ?').run(id).changes > 0;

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
