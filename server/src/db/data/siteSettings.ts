import { getDb } from '../sqlite';

export type SiteSettings = {
    registration_enabled: boolean;
    registration_disabled_message: string;
    theme_toggle_enabled: boolean;
    /** Only visitors from Dutch IP ranges (and addresses an admin allowed) get in; see services/firewall.ts. */
    geo_block_enabled: boolean;
};

export const getSiteSetting = (key: string): string | null => {
    const row = getDb().prepare('SELECT value FROM site_settings WHERE key = ?').get(key) as
        | { value: string }
        | undefined;
    return row?.value ?? null;
};

export const setSiteSetting = (key: string, value: string): void => {
    getDb().prepare('INSERT OR REPLACE INTO site_settings (key, value) VALUES (?, ?)').run(key, value);
};

export const getAllSiteSettings = (): SiteSettings => {
    const rows = getDb().prepare('SELECT key, value FROM site_settings').all() as { key: string; value: string }[];
    const map = Object.fromEntries(rows.map((r) => [r.key, r.value]));
    return {
        registration_enabled: map.registration_enabled !== '0',
        registration_disabled_message: map.registration_disabled_message ?? '',
        theme_toggle_enabled: map.theme_toggle_enabled !== '0',
        geo_block_enabled: map.geo_block_enabled === '1',
    };
};
