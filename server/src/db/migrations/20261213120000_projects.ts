import type { Knex } from 'knex';

// Projects are folders a user makes; each holds any number of floor plans. Both cascade from the
// user, so deleting an account removes its work.
export const up = async (knex: Knex): Promise<void> => {
    await knex.schema.createTable('projects', (t) => {
        t.text('id').primary(); // UUID
        t.text('user_id').notNullable().references('id').inTable('users').onDelete('CASCADE');
        t.text('name').notNullable();
        t.integer('created_at').notNullable(); // unix seconds
        t.integer('updated_at').notNullable(); // unix seconds; also bumped when one of its plans changes
        t.index(['user_id']);
    });

    await knex.schema.createTable('plans', (t) => {
        t.text('id').primary(); // UUID
        t.text('project_id').notNullable().references('id').inTable('projects').onDelete('CASCADE');
        t.text('name').notNullable();
        t.text('data').notNullable(); // FloorPlan JSON, as the client's lib/floor-plan.ts defines it
        t.text('underlay').nullable(); // imported reference drawing: JSON with a data: URL, or null
        t.integer('created_at').notNullable(); // unix seconds
        t.integer('updated_at').notNullable(); // unix seconds
        t.index(['project_id']);
    });
};

export const down = async (knex: Knex): Promise<void> => {
    await knex.schema.dropTable('plans');
    await knex.schema.dropTable('projects');
};
