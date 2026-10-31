import { Database, type SQLQueryBindings } from 'bun:sqlite';
import type { Knex } from 'knex';
import Client_BetterSQLite3 from 'knex/lib/dialects/better-sqlite3';

/**
 * A Knex dialect for `bun:sqlite`.
 *
 * Knex ships none, and its better-sqlite3 dialect cannot be reused as-is: better-sqlite3 is a V8 C++
 * addon rather than an N-API one, so Bun refuses to load it outright ("not yet supported in Bun").
 * The dialect is thin though — everything that makes SQLite work in Knex lives in the shared sqlite3
 * query, schema and transaction compilers it inherits — so this subclass keeps all of that and swaps
 * only the four places that touch the driver.
 *
 * Used by ../../knexfile.ts (the `knex` CLI, for creating and running migrations by hand) and by the
 * boot-time migration run in ../app.ts. The application itself never goes through Knex; it talks to
 * the same database through the synchronous accessors in ./data, on the handle from ./sqlite.
 */
export class KnexBunSqliteClient extends Client_BetterSQLite3 {
    override _driver() {
        return Database;
    }

    override async acquireRawConnection(): Promise<Database> {
        const options = this.connectionSettings.options ?? {};

        // Bun rejects an options object that names neither readonly nor readwrite, so both are always
        // spelled out. `create` mirrors better-sqlite3's default of creating the file when missing,
        // which is what lets a first `migrate:latest` bootstrap an empty database.
        const connection = options.readonly
            ? new Database(this.connectionSettings.filename, { readonly: true })
            : new Database(this.connectionSettings.filename, { readwrite: true, create: true });

        // better-sqlite3 enabled this per connection; bun:sqlite leaves SQLite's own default of OFF.
        // Knex's sqlite DDL reads and restores the pragma around the table rebuilds an alterTable
        // needs, so a migration that rebuilds a table behaves differently depending on what it finds
        // here. Keep that in mind when a migration alters a table that other tables reference.
        connection.exec('PRAGMA foreign_keys = ON');

        return connection;
    }

    override async destroyRawConnection(connection: Database): Promise<void> {
        connection.close();
    }

    override async _query(connection: Database, obj: { sql?: string; bindings?: unknown[] }) {
        if (!obj.sql) {
            throw new Error('The query is empty');
        }

        if (!connection) {
            throw new Error('No connection provided');
        }

        const statement = connection.prepare(obj.sql);
        const bindings = this._formatBindings(obj.bindings) as SQLQueryBindings[];

        // better-sqlite3 answers this with `statement.reader`, which bun:sqlite has no equivalent of.
        // A statement that returns rows is exactly one that declares column names, so this is the
        // same question asked of the API Bun does expose.
        if (statement.columnNames.length > 0) {
            // The result object is mutated rather than rebuilt, the way the dialect this extends does
            // it: knex hands the same object on to processResponse and reads bookkeeping fields off it.
            Object.assign(obj, { response: statement.all(...bindings) });

            return obj;
        }

        const response = statement.run(...bindings);

        Object.assign(obj, {
            response,
            context: { lastID: response.lastInsertRowid, changes: response.changes },
        });

        return obj;
    }
}

// knex types its `client` option as `string | typeof Knex.Client`, and the dialect above cannot
// satisfy that nominal shape because the base class it extends is untyped (see ../global.d.ts). The
// cast is the entire mismatch; the class really is a knex Client at runtime. Both knexfile.ts and
// app.ts configure knex with this.
export const bunSqliteClient = KnexBunSqliteClient as unknown as typeof Knex.Client;
