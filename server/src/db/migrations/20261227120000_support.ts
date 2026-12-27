import type { Knex } from 'knex';

// Support tickets: a conversation between a user and the admins, held on the site because its mail
// address takes no replies. Both tables cascade from the user, so deleting an account removes them.
export const up = async (knex: Knex): Promise<void> => {
    await knex.schema.createTable('support_tickets', (t) => {
        t.text('id').primary(); // UUID
        t.text('user_id').notNullable().references('id').inTable('users').onDelete('CASCADE');
        t.text('subject').notNullable();
        t.text('status').notNullable(); // open (waits for an admin) | answered (waits for the user) | closed
        t.integer('user_unread').notNullable().defaultTo(0); // 0/1: an answer the user has not opened yet
        t.integer('user_mailed').notNullable().defaultTo(0); // 0/1: a mail about that unread answer went out
        t.integer('created_at').notNullable(); // unix seconds
        t.integer('updated_at').notNullable(); // unix seconds: the last message
        t.index(['user_id']);
        t.index(['status']);
    });

    await knex.schema.createTable('support_messages', (t) => {
        t.text('id').primary(); // UUID
        t.text('ticket_id').notNullable().references('id').inTable('support_tickets').onDelete('CASCADE');
        // Who wrote it. Kept when an admin's account goes: the answer still belongs to the conversation.
        t.text('author_id').nullable().references('id').inTable('users').onDelete('SET NULL');
        t.integer('from_admin').notNullable().defaultTo(0); // 0/1
        t.text('body').notNullable();
        t.integer('created_at').notNullable(); // unix seconds
        t.index(['ticket_id']);
        t.index(['author_id']);
    });
};

export const down = async (knex: Knex): Promise<void> => {
    await knex.schema.dropTable('support_messages');
    await knex.schema.dropTable('support_tickets');
};
