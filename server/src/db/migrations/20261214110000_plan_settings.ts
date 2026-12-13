import type { Knex } from 'knex';

// How a plan is shown and presented (pencil, shadow, sun and marker styles, furniture detail, view
// rotation, and the presentation sheet's title block), saved with the plan instead of in the browser.
export const up = async (knex: Knex): Promise<void> => {
    await knex.schema.alterTable('plans', (t) => {
        t.text('settings').nullable();
    });
};

export const down = async (knex: Knex): Promise<void> => {
    await knex.schema.alterTable('plans', (t) => {
        t.dropColumn('settings');
    });
};
