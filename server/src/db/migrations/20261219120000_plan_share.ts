import type { Knex } from 'knex';

// View-only links to a plan: whoever has the link sees the plan in 2D and 3D without an account, and
// cannot change it. The owner turns a link on and off; turning it on again makes a new one.
export const up = async (knex: Knex): Promise<void> => {
    await knex.schema.alterTable('plans', (t) => {
        t.text('share_token').nullable(); // random, URL-safe; null while the plan is not shared
        t.unique(['share_token']);
    });
};

export const down = async (knex: Knex): Promise<void> => {
    await knex.schema.alterTable('plans', (t) => {
        t.dropUnique(['share_token']);
        t.dropColumn('share_token');
    });
};
