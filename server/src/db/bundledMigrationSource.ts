import type { Knex } from 'knex';
import { bundledMigrations } from './migrations.generated';

/**
 * A knex MigrationSource that serves the migrations compiled into the binary.
 *
 * Knex's default source lists a directory and requires each file it finds. That works when Bun runs
 * the TypeScript sources directly (the knex CLI in ./package.json still uses it, via ../knexfile.ts),
 * but not inside the `bun build --compile` binary the Docker image ships: there is no migrations
 * directory next to the executable, and `__dirname` there is the build machine's absolute path.
 */

const MIGRATIONS_TABLE = 'migrations';

/** `20260317090627_init.ts` -> `20260317090627_init`. */
const stemOf = (name: string) => name.replace(/\.[jt]s$/, '');

const migrationsByStem = new Map(
    Object.entries(bundledMigrations).map(([file, migration]) => [stemOf(file), migration]),
);

const recordedNames = async (db: Knex): Promise<string[]> =>
    (await db.schema.hasTable(MIGRATIONS_TABLE)) ? db(MIGRATIONS_TABLE).pluck<string[]>('name') : [];

/**
 * Knex identifies a migration by its recorded file name, extension included, so the names this
 * source yields have to match the ones already in the `migrations` table or knex re-runs everything
 * (and, since these migrations are not re-runnable, fails the boot). Two extensions are in play:
 * production's rows were written by the pre-Bun stack, which ran the tsc output and so recorded
 * `.js`, while dev's were written by the knex CLI over the sources and read `.ts`. So each bundled
 * migration takes the name the database already knows it by, and only ones not yet applied anywhere
 * get the `.ts` name the CLI would give them.
 */
export const createBundledMigrationSource = async (db: Knex): Promise<Knex.MigrationSource<string>> => {
    const recordedByStem = new Map((await recordedNames(db)).map((name) => [stemOf(name), name]));

    // Sorted by stem: knex runs migrations in the order the source yields them, and the timestamp
    // prefix is what defines that order — the extension must not get a say in it.
    const names = [...migrationsByStem.keys()].sort().map((stem) => recordedByStem.get(stem) ?? `${stem}.ts`);

    return {
        getMigrations: async () => names,
        getMigrationName: (name) => name,
        getMigration: async (name) => {
            const migration = migrationsByStem.get(stemOf(name));
            if (!migration) {
                // Only reachable if the `migrations` table names a migration the binary was not built
                // with — a deleted or renamed file. Failing here beats booting on a half-known schema.
                throw new Error(`Migration '${name}' is not bundled in this build`);
            }
            return migration;
        },
    };
};
