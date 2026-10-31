import type { Knex } from 'knex';

export const up = async (knex: Knex): Promise<void> => {
    // Use knex.schema.createTable / alterTable for DDL.
    // For raw SQL use knex.raw('...') with SQLite syntax (? placeholders, not $1).
};

export const down = async (knex: Knex): Promise<void> => {
    // Reverse of up.
};
