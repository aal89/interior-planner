import type { Knex } from 'knex';

// Empty for accounts that have not logged in since this column was added: earlier logins were not recorded.
export const up = async (knex: Knex): Promise<void> => {
    await knex.schema.alterTable('users', (t) => {
        t.integer('last_login_at').nullable(); // unix seconds
    });
};

export const down = async (knex: Knex): Promise<void> => {
    // Not knex's dropColumn: on SQLite that can rebuild the table, and dropping the old users table
    // would cascade to everything the users own.
    await knex.raw('ALTER TABLE users DROP COLUMN last_login_at');
};
