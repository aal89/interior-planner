import type { Knex } from 'knex';

// Furniture people make in the Studio from a photo. Every user can place every piece, so a piece
// outlives its maker's account (user_id goes NULL) and is never removed outright: plans that use it
// keep drawing it after its maker takes it out of the library (deleted_at).
export const up = async (knex: Knex): Promise<void> => {
    await knex.schema.createTable('studio_furniture', (t) => {
        t.text('id').primary(); // UUID; plans refer to it as the furniture type `studio:<id>`
        t.text('user_id').nullable().references('id').inTable('users').onDelete('SET NULL');
        t.text('name').notNullable();
        t.text('category').notNullable(); // one of FURNITURE_CATEGORIES in the client's lib/furniture.ts
        t.text('shape').notNullable(); // one of FurnitureShape in the client's lib/furniture.ts
        t.integer('width').notNullable(); // cm
        t.integer('depth').notNullable(); // cm
        t.text('color').nullable(); // #rrggbb: its main colour
        t.integer('against_wall').notNullable().defaultTo(0);
        t.text('material').notNullable().defaultTo(''); // a few words, e.g. "cognac leather"
        t.text('swatch').nullable(); // data:image/jpeg URL, a small square of its material, tiled as its fill
        t.text('thumbnail').notNullable(); // data:image/jpeg URL, the photo small
        t.text('photo').notNullable(); // data:image/jpeg URL, the uploaded photo downscaled
        t.integer('created_at').notNullable(); // unix seconds
        t.integer('deleted_at').nullable(); // unix seconds: out of the library, still drawn where used
        t.index(['created_at']);
    });
};

export const down = async (knex: Knex): Promise<void> => {
    await knex.schema.dropTable('studio_furniture');
};
