import type { Knex } from 'knex';

// The base schema: accounts, per-user preferences and admin-toggleable site flags. Everything else
// is yours to add with `bun run migration:make <name>`.
export const up = async (knex: Knex): Promise<void> => {
    await knex.schema.createTable('users', (t) => {
        t.text('id').primary(); // UUID
        t.text('name').notNullable();
        t.text('email').notNullable().unique();
        t.text('password_hash').notNullable();
        t.text('role').notNullable().defaultTo('user'); // 'user' | 'admin'
        t.integer('banned').notNullable().defaultTo(0);
        t.text('ban_reason').nullable();
        t.integer('email_verified').notNullable().defaultTo(0);
        t.text('email_verification_token').nullable();
        t.text('password_reset_token').nullable();
        t.integer('password_reset_token_expires_at').nullable(); // unix seconds
        t.integer('created_at').notNullable(); // unix seconds
    });

    await knex.schema.createTable('user_settings', (t) => {
        t.text('user_id').primary().references('id').inTable('users').onDelete('CASCADE');
        t.text('lang').notNullable().defaultTo('en-US'); // 'en-US' | 'nl-NL'
        t.integer('updated_at').notNullable(); // unix seconds
    });

    await knex.schema.createTable('site_settings', (t) => {
        t.text('key').primary();
        t.text('value').notNullable();
    });

    // Seeded explicitly: getAllSiteSettings() reads a missing flag as enabled, so a flag that should
    // default off needs a '0' row here rather than no row at all.
    await knex('site_settings').insert([
        { key: 'registration_enabled', value: '1' },
        { key: 'registration_disabled_message', value: '' },
        { key: 'theme_toggle_enabled', value: '1' },
    ]);
};

export const down = async (knex: Knex): Promise<void> => {
    await knex.schema.dropTable('site_settings');
    await knex.schema.dropTable('user_settings');
    await knex.schema.dropTable('users');
};
