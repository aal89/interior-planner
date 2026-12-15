import type { Knex } from 'knex';

// Studio furniture in 3D: how tall a piece is, and optionally a model of its own made of simple parts
// (shared/furniture-models.ts), which AI assistants make through the MCP tools.
export const up = async (knex: Knex): Promise<void> => {
    await knex.schema.alterTable('studio_furniture', (t) => {
        t.integer('height').nullable(); // cm; null for the usual height of its shape
        t.text('model').nullable(); // JSON: { width, depth, height, parts }; null to draw its shape
    });
};

export const down = async (knex: Knex): Promise<void> => {
    await knex.schema.alterTable('studio_furniture', (t) => {
        t.dropColumn('height');
        t.dropColumn('model');
    });
};
