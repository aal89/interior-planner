import knex from 'knex';
import config from '../config';
import { bunSqliteClient } from './knexBunSqlite';
import { createBundledMigrationSource } from './bundledMigrationSource';
import { bundledMigrations } from './migrations.generated';

const MIGRATIONS_TABLE = 'migrations';

/** `20260317090627_init.ts` -> `20260317090627_init`; see bundledMigrationSource.ts. */
export const migrationStem = (name: string) => name.replace(/\.[jt]s$/, '');

/**
 * The migrations this build carries, by stem. A database recording a stem that is not in here was
 * written by a newer build and cannot be migrated forward by this one — bundledMigrationSource
 * throws on it, so the restore path checks against this set before swapping anything.
 */
export const bundledMigrationStems = (): Set<string> => new Set(Object.keys(bundledMigrations).map(migrationStem));

/**
 * Runs every migration the database has not recorded yet, from the manifest compiled into the
 * binary. Returns the batch number knex assigned and the names applied.
 *
 * Shared by the boot-time run in app.ts and the restore in services/backup.ts — a restored backup
 * can predate migrations this build carries, and the process would otherwise serve an old schema
 * until someone restarted it.
 */
export const runPendingMigrations = async (): Promise<{ batchNo: number; ran: string[] }> => {
    const db = knex({
        client: bunSqliteClient,
        connection: { filename: config.get('db.sqlite.path') },
        useNullAsDefault: true,
        migrations: {
            tableName: MIGRATIONS_TABLE,
        },
    });

    try {
        // The source is built from the live table, so it must be created after the connection.
        const migrationSource = await createBundledMigrationSource(db);
        const [batchNo, ran] = await db.migrate.latest({ migrationSource, tableName: MIGRATIONS_TABLE });
        return { batchNo, ran };
    } finally {
        await db.destroy();
    }
};
