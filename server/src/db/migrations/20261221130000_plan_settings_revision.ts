import type { Knex } from 'knex';

// Counts changes to a plan's settings (drawing styles, sheet), like revision does for its data, so an
// open editor notices styles an AI assistant set over MCP and shows them.
export const up = async (knex: Knex): Promise<void> => {
    await knex.schema.alterTable('plans', (t) => {
        t.integer('settings_revision').notNullable().defaultTo(1);
    });
};

export const down = async (knex: Knex): Promise<void> => {
    await knex.schema.alterTable('plans', (t) => {
        t.dropColumn('settings_revision');
    });
};
