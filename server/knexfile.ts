import type { Knex } from 'knex';
import { bunSqliteClient } from './src/db/knexBunSqlite';

const MIGRATIONS: Knex.MigratorConfig = {
    stub: './knex_stub.ts',
    directory: './src/db/migrations',
    tableName: 'migrations',
};

const config: { [key: string]: Knex.Config } = {
    development: {
        // Not the 'better-sqlite3' string dialect: Bun cannot load that driver at all.
        // See src/db/knexBunSqlite.ts.
        client: bunSqliteClient,
        connection: {
            filename: './dev.sqlite3',
        },
        useNullAsDefault: true,
        migrations: MIGRATIONS,
    },
};

// A default export rather than `module.exports`: Bun treats any file with an `import` statement as
// ESM, where assigning module.exports is a hard error. The knex CLI unwraps `.default` itself.
export default config;
