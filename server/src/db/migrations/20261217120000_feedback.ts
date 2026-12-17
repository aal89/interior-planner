import type { Knex } from 'knex';

// Feedback that AI assistants send through the MCP server (send_feedback): what they could not do for
// their user, what went wrong, what is missing. Read and resolved by admins on the Admin page.
export const up = async (knex: Knex): Promise<void> => {
    await knex.schema.createTable('feedback', (t) => {
        t.text('id').primary();
        // Kept when the account goes: the feedback is about the app, not the person.
        t.text('user_id').nullable().references('id').inTable('users').onDelete('SET NULL');
        t.text('client_name').nullable(); // the MCP client as it registered itself, e.g. "Claude"
        t.text('kind').notNullable(); // missing_feature | problem | idea
        t.text('summary').notNullable();
        t.text('details').notNullable().defaultTo('');
        t.text('user_request').notNullable().defaultTo(''); // what the user asked for
        t.text('plan_id').nullable(); // no foreign key: a deleted plan leaves the feedback readable
        t.integer('created_at').notNullable();
        t.integer('resolved_at').nullable();
        t.index(['created_at']);
    });
};

export const down = async (knex: Knex): Promise<void> => {
    await knex.schema.dropTable('feedback');
};
