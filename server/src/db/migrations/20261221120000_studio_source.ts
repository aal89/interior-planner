import type { Knex } from 'knex';

// Where a Studio piece was made from: a product link, or words such as a shop and article number. Kept
// so the original can always be found again, for instance when a client wants to buy it.
export const up = async (knex: Knex): Promise<void> => {
    await knex.schema.alterTable('studio_furniture', (t) => {
        t.text('source').nullable();
    });
};

export const down = async (knex: Knex): Promise<void> => {
    await knex.schema.alterTable('studio_furniture', (t) => {
        t.dropColumn('source');
    });
};
