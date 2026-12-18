import { Database } from 'bun:sqlite';
import config from '../config';

let db: Database | undefined;

export const healthCheckDb = () => {
    try {
        // Through getDb() rather than the module-level handle, which is now nullable: the restore
        // path closes it, and this check is what confirms the reopened file is usable.
        getDb().prepare('SELECT * FROM migrations;').get();
    } catch (err) {
        throw new Error(`Database db health check failed: ${(err as Error).message}`);
    }
};

/**
 * Closes the handle so the file underneath it can be replaced.
 *
 * Only the restore path in services/backup.ts uses this. The next getDb() reopens the file, which
 * is safe because every accessor calls getDb() per statement rather than holding the handle: as
 * long as the close, the swap and the reopen happen inside one synchronous block, no request can
 * observe the gap.
 */
export const closeDb = (): void => {
    if (!db) return;

    // TRUNCATE folds the WAL back into the main file and empties it, so the file being moved aside
    // is self-contained and the stale -wal left beside a replaced database cannot be applied to it.
    db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
    // `true`: finalize outstanding statements and throw if the connection will not close, rather
    // than leaving a half-closed handle onto a file that is about to be renamed out from under it.
    db.close(true);
    db = undefined;
};

export const getDb = (): Database => {
    if (!db) {
        // `create: false` is better-sqlite3's `fileMustExist`: the schema is owned by the migrations
        // that ran at boot, so an absent file means a misconfigured SQLITE_PATH and should fail loudly
        // rather than silently serve an empty database.
        db = new Database(config.get('db.sqlite.path'), { readwrite: true, create: false });

        // bun:sqlite has no pragma() helper; these are the statements better-sqlite3 would issue.
        //
        // foreign_keys is SQLite's own default of OFF under bun:sqlite, where better-sqlite3 turned it
        // ON for us. It has to be set here or the ON DELETE CASCADE on every user_id column stops
        // firing and deleteUser() silently leaves orphaned rows
        // behind. It cannot be changed inside a transaction, so it is set the moment the file opens.
        db.exec('PRAGMA foreign_keys = ON');
        db.exec('PRAGMA journal_mode = WAL');
        // SQLite folds the WAL back into the database every 1000 pages (4 MB) by default, and then
        // reuses the file from the start rather than shrinking it, so a small database carries a
        // 4 MB WAL for good. Fold it back every 200 pages (800 KB) instead, which costs nothing at
        // this size, and cut the file back to 1 MB after each time.
        db.exec('PRAGMA wal_autocheckpoint = 200');
        db.exec('PRAGMA journal_size_limit = 1048576');
    }

    return db;
};
