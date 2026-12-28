import type { Knex } from 'knex';

// Where an account last used the site from, for the admin to match with the firewall's recent visits. Only
// the latest address, never a history: it is personal data. It goes when the account is deleted.
export const up = async (knex: Knex): Promise<void> => {
    await knex.schema.alterTable('users', (t) => {
        t.text('last_ip').nullable();
    });
};

export const down = async (knex: Knex): Promise<void> => {
    // Not knex's dropColumn: see 20261228130000_user_last_login.ts.
    await knex.raw('ALTER TABLE users DROP COLUMN last_ip');
};
