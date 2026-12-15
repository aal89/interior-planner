import type { Knex } from 'knex';

// High-quality 3D models for Studio furniture: a GLB file an admin makes (in Blender, with AI) and
// uploads through the MCP tools. Drawn in the 3D view in place of the piece's model of simple parts.
export const up = async (knex: Knex): Promise<void> => {
    await knex.schema.alterTable('studio_furniture', (t) => {
        t.text('hq_model').nullable(); // file name in the models directory (config storage.modelsDir)
        t.text('hq_model_info').nullable(); // JSON: HqModelInfo (size, triangles, who uploaded it, when)
    });
};

export const down = async (knex: Knex): Promise<void> => {
    await knex.schema.alterTable('studio_furniture', (t) => {
        t.dropColumn('hq_model');
        t.dropColumn('hq_model_info');
    });
};
