import type { Knex } from 'knex';

// Studio furniture made by AI assistants: instead of a material sample cut from a photo, a piece can
// have a finish (shared/materials.ts), drawn as a texture in its colour and an accent colour.
export const up = async (knex: Knex): Promise<void> => {
    await knex.schema.alterTable('studio_furniture', (t) => {
        t.text('finish').nullable(); // e.g. 'wood', 'boucle'; null for a plain colour or a photo swatch
        t.text('accent_color').nullable(); // #rrggbb: grain, veins, chips or stripes; null for the default
    });
};

export const down = async (knex: Knex): Promise<void> => {
    await knex.schema.alterTable('studio_furniture', (t) => {
        t.dropColumn('finish');
        t.dropColumn('accent_color');
    });
};
