import type { Knex } from 'knex';

// The allowlist becomes one table of firewall rules, each letting an address or CIDR block in or keeping it
// out. One table, so the same address is never on both lists. Everything on it so far was let in.
export const up = async (knex: Knex): Promise<void> => {
    await knex.schema.renameTable('ip_allowlist', 'ip_rules');
    await knex.schema.alterTable('ip_rules', (t) => {
        t.text('action').notNullable().defaultTo('allow'); // allow | block
    });
};

export const down = async (knex: Knex): Promise<void> => {
    // The old table lets in everything on it.
    await knex('ip_rules').where({ action: 'block' }).delete();
    await knex.schema.alterTable('ip_rules', (t) => {
        t.dropColumn('action');
    });
    await knex.schema.renameTable('ip_rules', 'ip_allowlist');
};
