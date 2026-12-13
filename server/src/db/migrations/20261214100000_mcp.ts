import type { Knex } from 'knex';

// For the MCP server: plans get a revision so the editor and MCP clients never overwrite each other's
// edits, Studio furniture may come without a photo (pieces made through MCP from a description), and
// the app becomes an OAuth authorization server for the MCP clients people connect.
export const up = async (knex: Knex): Promise<void> => {
    // Bumped on every change to a plan's data; a save based on an older revision is refused.
    await knex.schema.alterTable('plans', (t) => {
        t.integer('revision').notNullable().defaultTo(1);
    });

    // SQLite cannot drop NOT NULL in place: copy into a table where thumbnail and photo may be NULL.
    await knex.raw(`CREATE TABLE studio_furniture_new (
        id text PRIMARY KEY,
        user_id text NULL REFERENCES users(id) ON DELETE SET NULL,
        name text NOT NULL,
        category text NOT NULL,
        shape text NOT NULL,
        width integer NOT NULL,
        depth integer NOT NULL,
        color text NULL,
        against_wall integer NOT NULL DEFAULT 0,
        material text NOT NULL DEFAULT '',
        swatch text NULL,
        thumbnail text NULL,
        photo text NULL,
        created_at integer NOT NULL,
        deleted_at integer NULL
    )`);
    await knex.raw(
        'INSERT INTO studio_furniture_new SELECT id, user_id, name, category, shape, width, depth, color, against_wall, material, swatch, thumbnail, photo, created_at, deleted_at FROM studio_furniture',
    );
    await knex.raw('DROP TABLE studio_furniture');
    await knex.raw('ALTER TABLE studio_furniture_new RENAME TO studio_furniture');
    await knex.raw('CREATE INDEX studio_furniture_created_at_index ON studio_furniture (created_at)');

    // MCP clients that registered themselves (OAuth dynamic client registration).
    await knex.schema.createTable('oauth_clients', (t) => {
        t.text('client_id').primary();
        t.text('client_secret').nullable(); // public clients (PKCE only) have none
        t.text('metadata').notNullable(); // the registration as JSON: name, redirect URIs, …
        t.integer('created_at').notNullable(); // unix seconds
    });

    // One authorization attempt: created when a client sends someone to log in, approved by them on
    // the consent page (user_id and code_hash set), then exchanged once for tokens and deleted.
    await knex.schema.createTable('oauth_grants', (t) => {
        t.text('id').primary(); // UUID, in the consent page's URL
        t.text('client_id').notNullable().references('client_id').inTable('oauth_clients').onDelete('CASCADE');
        t.text('redirect_uri').notNullable();
        t.text('code_challenge').notNullable(); // PKCE, S256
        t.text('state').nullable();
        t.text('scopes').notNullable(); // space-separated
        t.text('resource').nullable();
        t.text('user_id').nullable().references('id').inTable('users').onDelete('CASCADE');
        t.text('code_hash').nullable().unique(); // sha256 of the authorization code
        t.integer('expires_at').notNullable(); // unix seconds
    });

    // A connection: one client acting for one user. Tokens are stored as sha256 hashes only.
    await knex.schema.createTable('oauth_tokens', (t) => {
        t.text('id').primary(); // UUID
        t.text('client_id').notNullable().references('client_id').inTable('oauth_clients').onDelete('CASCADE');
        t.text('user_id').notNullable().references('id').inTable('users').onDelete('CASCADE');
        t.text('access_hash').notNullable().unique();
        t.text('refresh_hash').notNullable().unique();
        t.text('scopes').notNullable();
        t.text('resource').nullable();
        t.integer('access_expires_at').notNullable(); // unix seconds
        t.integer('refresh_expires_at').notNullable(); // unix seconds
        t.integer('created_at').notNullable(); // unix seconds: when the user connected
        t.integer('last_used_at').nullable(); // unix seconds
        t.index(['user_id']);
    });
};

export const down = async (knex: Knex): Promise<void> => {
    await knex.schema.dropTable('oauth_tokens');
    await knex.schema.dropTable('oauth_grants');
    await knex.schema.dropTable('oauth_clients');
    await knex.schema.alterTable('plans', (t) => {
        t.dropColumn('revision');
    });
};
