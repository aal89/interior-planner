import { getDb } from '../sqlite';

// Per-user preferences, one row per user. Add a column in a migration, then add it to the type,
// the patch and patchUserSettings() below. Convert booleans here (row.flag === 1) so nothing above
// the data layer ever sees 0/1.
export type UserSettings = {
    user_id: string;
    lang: string;
    /** They finished or skipped the tour of the editor. */
    editor_tour_done: boolean;
    updated_at: number;
};

type UserSettingsRow = Omit<UserSettings, 'editor_tour_done'> & { editor_tour_done: number };

export const getUserSettings = (userId: string): UserSettings => {
    const db = getDb();
    const now = Math.floor(Date.now() / 1000);
    db.prepare('INSERT OR IGNORE INTO user_settings (user_id, updated_at) VALUES (?, ?)').run(userId, now);
    const row = db.prepare('SELECT * FROM user_settings WHERE user_id = ?').get(userId) as UserSettingsRow;
    return { ...row, editor_tour_done: row.editor_tour_done === 1 };
};

export type SettingsPatch = {
    lang?: string;
    editor_tour_done?: boolean;
};

export const patchUserSettings = (userId: string, patch: SettingsPatch): void => {
    const updates: string[] = [];
    // biome-ignore lint/suspicious/noExplicitAny: runtime sqlite binding values
    const values: any[] = [];

    if ('lang' in patch) {
        updates.push('lang = ?');
        values.push(patch.lang);
    }
    if ('editor_tour_done' in patch) {
        updates.push('editor_tour_done = ?');
        values.push(patch.editor_tour_done ? 1 : 0);
    }

    if (updates.length === 0) return;

    updates.push('updated_at = ?');
    values.push(Math.floor(Date.now() / 1000));
    values.push(userId);

    getDb()
        .prepare(`UPDATE user_settings SET ${updates.join(', ')} WHERE user_id = ?`)
        .run(...values);
};
