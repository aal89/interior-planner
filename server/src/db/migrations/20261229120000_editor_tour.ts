import type { Knex } from 'knex';

// Whether someone has had the tour of the editor (finished or skipped), so it is offered once per account
// rather than once per browser. Everyone starts at 0, accounts from before the tour too.
export const up = async (knex: Knex): Promise<void> => {
    await knex.schema.alterTable('user_settings', (t) => {
        t.integer('editor_tour_done').notNullable().defaultTo(0);
    });
};

export const down = async (knex: Knex): Promise<void> => {
    // Not knex's dropColumn: see 20261228130000_user_last_login.ts.
    await knex.raw('ALTER TABLE user_settings DROP COLUMN editor_tour_done');
};
