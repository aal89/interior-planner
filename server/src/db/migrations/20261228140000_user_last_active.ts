import type { Knex } from 'knex';

// When an account was last used says more than when it last logged in, as a login lasts 30 days.
// Raw SQL, so SQLite never rebuilds the users table: dropping the old one would cascade to all they own.
export const up = async (knex: Knex): Promise<void> => {
    await knex.raw('ALTER TABLE users RENAME COLUMN last_login_at TO last_active_at');
};

export const down = async (knex: Knex): Promise<void> => {
    await knex.raw('ALTER TABLE users RENAME COLUMN last_active_at TO last_login_at');
};
