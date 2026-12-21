import type { Knex } from 'knex';

// Limiting the site to visitors from the Netherlands. Seeded off: nobody is blocked until an admin
// turns it on in /dashboard/admin.
//
// - geoip_ranges: downloaded address ranges by source, as JSON, refreshed daily: those registered to the
//   Netherlands (from RIPE NCC), and the published ranges of the Google, Bing and DuckDuckGo crawlers.
//   Kept here so a restart does not depend on any of them being reachable.
// - ip_allowlist: addresses and CIDR blocks an admin lets in anyway, wherever they are.
export const up = async (knex: Knex): Promise<void> => {
    await knex('site_settings').insert({ key: 'geo_block_enabled', value: '0' }).onConflict('key').ignore();
    await knex.schema.createTable('geoip_ranges', (t) => {
        t.text('source').primary();
        t.text('ranges').notNullable();
        t.integer('fetched_at').notNullable();
    });
    await knex.schema.createTable('ip_allowlist', (t) => {
        t.text('id').primary();
        t.text('cidr').notNullable().unique();
        t.text('note').notNullable().defaultTo('');
        t.integer('created_at').notNullable();
    });
};

export const down = async (knex: Knex): Promise<void> => {
    await knex.schema.dropTable('ip_allowlist');
    await knex.schema.dropTable('geoip_ranges');
    await knex('site_settings').where({ key: 'geo_block_enabled' }).delete();
};
