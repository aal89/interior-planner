import type { Knex } from 'knex';

// Counts changes to the drawing under a plan, like settings_revision does for its settings, so an open
// editor notices a drawing an AI assistant placed over MCP and shows it.
export const up = async (knex: Knex): Promise<void> => {
    await knex.schema.alterTable('plans', (t) => {
        t.integer('underlay_revision').notNullable().defaultTo(1);
    });
};

export const down = async (knex: Knex): Promise<void> => {
    await knex.schema.alterTable('plans', (t) => {
        t.dropColumn('underlay_revision');
    });
};
