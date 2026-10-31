import { Database } from 'bun:sqlite';
import {
    closeSync,
    copyFileSync,
    createWriteStream,
    existsSync,
    mkdirSync,
    openSync,
    readdirSync,
    readSync,
    renameSync,
    rmSync,
    statfsSync,
    statSync,
} from 'node:fs';
import path from 'node:path';
import type { Readable } from 'node:stream';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import config from '../config';
import { closeDb, getDb, healthCheckDb } from '../db/sqlite';
import { bundledMigrationStems, migrationStem, runPendingMigrations } from '../db/migrate';
import { log } from '../log';

// A backup is a single SQLite file named after the moment it was taken. The prefix says where it
// came from, which is what decides whether the retention sweep may delete it:
//
//   app-*          taken from the running database, by an admin or the cron endpoint — pruned
//   upload-*       uploaded by an admin — never pruned, nothing can recreate it
//   pre-restore-*  taken automatically just before a restore — never pruned, it is the undo
//
// The trailing counter only breaks a collision between two files written in the same second; it is
// not a sequence number.
const BACKUP_NAME_RE = /^(app|upload|pre-restore)-\d{8}-\d{6}(-\d+)?\.sqlite3$/;
// A file that is still being written carries this suffix, so a crash mid-write cannot leave a
// truncated file that lists (and downloads, and restores) as if it were a real backup.
const PARTIAL_SUFFIX = '.partial';

export type BackupKind = 'backup' | 'upload' | 'pre-restore';

const PREFIX: Record<BackupKind, string> = {
    backup: 'app',
    upload: 'upload',
    'pre-restore': 'pre-restore',
};

const kindOf = (name: string): BackupKind => {
    if (name.startsWith(`${PREFIX.upload}-`)) return 'upload';
    if (name.startsWith(`${PREFIX['pre-restore']}-`)) return 'pre-restore';
    return 'backup';
};

export type BackupFile = {
    name: string;
    kind: BackupKind;
    size_bytes: number;
    created_at: number;
};

export type TableStat = {
    name: string;
    rows: number;
    // Payload + index pages attributed to this table. Null when the SQLite build has no dbstat
    // virtual table, which is the one part of these stats that is not guaranteed to exist.
    size_bytes: number | null;
};

export type DatabaseStats = {
    path: string;
    // The main file, the WAL and the shared-memory index. The WAL is the interesting one: it grows
    // between checkpoints, so the main file alone understates what the volume is actually holding.
    file_bytes: number;
    wal_bytes: number;
    shm_bytes: number;
    total_bytes: number;
    page_size: number;
    page_count: number;
    // Pages the database has allocated but is no longer using. A large number here is the gap
    // between file_bytes and what a fresh backup weighs, since VACUUM INTO drops them.
    free_bytes: number;
    tables: TableStat[];
};

export type BackupVolume = {
    dir: string;
    retention: number;
    count: number;
    total_bytes: number;
    last_backup_at: number | null;
    // Free space on the filesystem holding the backup directory, or null if it cannot be read.
    free_bytes: number | null;
};

const backupDir = (): string => config.get('db.sqlite.backupDir');

const fileSize = (filePath: string): number => {
    try {
        return statSync(filePath).size;
    } catch {
        return 0;
    }
};

// dbstat reports one row per btree — a table and each of its indexes are separate names — so the
// index pages are folded back into the table they belong to via sqlite_master.tbl_name.
const tableSizes = (): Map<string, number> | null => {
    try {
        const owners = getDb().prepare('SELECT name, tbl_name FROM sqlite_master').all() as {
            name: string;
            tbl_name: string;
        }[];
        const ownerByName = new Map(owners.map((row) => [row.name, row.tbl_name]));

        const rows = getDb().prepare('SELECT name, SUM(pgsize) AS bytes FROM dbstat GROUP BY name').all() as {
            name: string;
            bytes: number;
        }[];

        const sizes = new Map<string, number>();
        for (const row of rows) {
            const owner = ownerByName.get(row.name);
            if (!owner) continue; // sqlite_schema and other internal btrees belong to no table
            sizes.set(owner, (sizes.get(owner) ?? 0) + row.bytes);
        }
        return sizes;
    } catch (err) {
        // dbstat is a compile-time option (SQLITE_ENABLE_DBSTAT_VTAB). Row counts still work
        // without it, so the section degrades to those rather than failing.
        log().warn({ err }, 'dbstat unavailable, reporting table row counts without sizes');
        return null;
    }
};

export const getDatabaseStats = (): DatabaseStats => {
    const dbPath = config.get('db.sqlite.path');
    const db = getDb();

    const { page_size: pageSize } = db.prepare('PRAGMA page_size').get() as { page_size: number };
    const { page_count: pageCount } = db.prepare('PRAGMA page_count').get() as { page_count: number };
    const { freelist_count: freeCount } = db.prepare('PRAGMA freelist_count').get() as { freelist_count: number };

    const sizes = tableSizes();
    const tables = (
        db
            .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
            .all() as { name: string }[]
    ).map(({ name }) => ({
        name,
        // The name comes straight out of sqlite_master, so it cannot be attacker-controlled; it is
        // still quoted because a table name is an identifier and cannot be bound as a parameter.
        rows: (db.prepare(`SELECT COUNT(*) AS count FROM "${name.replace(/"/g, '""')}"`).get() as { count: number })
            .count,
        size_bytes: sizes?.get(name) ?? null,
    }));

    const fileBytes = fileSize(dbPath);
    const walBytes = fileSize(`${dbPath}-wal`);
    const shmBytes = fileSize(`${dbPath}-shm`);

    return {
        path: dbPath,
        file_bytes: fileBytes,
        wal_bytes: walBytes,
        shm_bytes: shmBytes,
        total_bytes: fileBytes + walBytes + shmBytes,
        page_size: pageSize,
        page_count: pageCount,
        free_bytes: freeCount * pageSize,
        tables,
    };
};

// Newest first. The ordering is taken from the file's mtime at millisecond precision rather than
// from its name: names only carry whole seconds, and two backups inside the same second would
// otherwise order by their collision counter — which, once a prune has freed a counter for reuse,
// is not creation order at all and lets the retention sweep delete the backup just written.
export const listBackups = (): BackupFile[] => {
    const dir = backupDir();
    if (!existsSync(dir)) return [];

    return readdirSync(dir)
        .filter((name) => BACKUP_NAME_RE.test(name))
        .map((name) => {
            const stat = statSync(path.join(dir, name));
            return { name, size_bytes: stat.size, mtime_ms: stat.mtimeMs };
        })
        .sort((a, b) => b.mtime_ms - a.mtime_ms || b.name.localeCompare(a.name))
        .map((backup) => ({
            name: backup.name,
            kind: kindOf(backup.name),
            size_bytes: backup.size_bytes,
            created_at: Math.floor(backup.mtime_ms / 1000),
        }));
};

export const getBackupVolume = (): BackupVolume => {
    const dir = backupDir();
    const backups = listBackups();

    let freeBytes: number | null = null;
    try {
        // statfs needs an existing path; before the first backup the directory is not there yet, so
        // fall back to the volume the database itself lives on — in practice the same mount.
        const stat = statfsSync(existsSync(dir) ? dir : path.dirname(config.get('db.sqlite.path')));
        freeBytes = Number(stat.bavail) * Number(stat.bsize);
    } catch (err) {
        log().warn({ err, dir }, 'Could not read free space for the backup volume');
    }

    return {
        dir,
        retention: config.get('db.sqlite.backupRetention'),
        count: backups.length,
        total_bytes: backups.reduce((sum, backup) => sum + backup.size_bytes, 0),
        last_backup_at: backups[0]?.created_at ?? null,
        free_bytes: freeBytes,
    };
};

// `path.basename` alone is not enough: a name is used to build a path that is then read from disk,
// so it is matched against the exact shape backups are written with and nothing else.
export const resolveBackupPath = (name: string): string | null => {
    if (!BACKUP_NAME_RE.test(name)) return null;

    const dir = backupDir();
    const filePath = path.resolve(dir, name);
    if (path.dirname(filePath) !== path.resolve(dir)) return null;
    if (!existsSync(filePath)) return null;

    return filePath;
};

const backupName = (kind: BackupKind, at: Date): string => {
    // UTC throughout: the container has no timezone configured, and a name that shifts with DST
    // would read as out of order next to its neighbours.
    const pad = (value: number, width = 2) => String(value).padStart(width, '0');
    const stamp =
        `${at.getUTCFullYear()}${pad(at.getUTCMonth() + 1)}${pad(at.getUTCDate())}` +
        `-${pad(at.getUTCHours())}${pad(at.getUTCMinutes())}${pad(at.getUTCSeconds())}`;
    return `${PREFIX[kind]}-${stamp}.sqlite3`;
};

// Two files written inside the same second — a cron tick landing on a manual click, an upload
// during a restore — would otherwise collide, and VACUUM INTO refuses to write over an existing
// file. The counter is only ever a collision breaker.
const freeBackupName = (kind: BackupKind, at: Date): string => {
    const dir = backupDir();
    let name = backupName(kind, at);
    for (
        let counter = 2;
        existsSync(path.join(dir, name)) || existsSync(path.join(dir, `${name}${PARTIAL_SUFFIX}`));
        counter++
    ) {
        name = backupName(kind, at).replace('.sqlite3', `-${counter}.sqlite3`);
    }
    return name;
};

export const pruneBackups = (): string[] => {
    const keep = config.get('db.sqlite.backupRetention');
    if (keep <= 0) return [];

    const dir = backupDir();
    const removed: string[] = [];

    // Uploads and pre-restore snapshots are exempt: neither can be taken again from the running
    // system, so the sweep only ever counts and removes the ones it could recreate.
    for (const backup of listBackups()
        .filter((backup) => backup.kind === 'backup')
        .slice(keep)) {
        rmSync(path.join(dir, backup.name), { force: true });
        removed.push(backup.name);
    }

    return removed;
};

export type BackupResult = {
    backup: BackupFile;
    pruned: string[];
    duration_ms: number;
};

// Takes a consistent snapshot of the site database.
//
// `VACUUM INTO` rather than a file copy: it runs inside a read transaction, so it captures the WAL
// along with the main file and never observes a half-written page, and it needs no sqlite3 binary —
// the production image is a compiled binary on bare Debian with no subprocess to call. It is
// synchronous and blocks the loop for its duration, which is the right trade for a database this
// size and is why nothing here is exposed to end users.
export const createBackup = (kind: BackupKind = 'backup'): BackupResult => {
    const started = Date.now();
    const dir = backupDir();
    mkdirSync(dir, { recursive: true });

    const now = new Date();
    const name = freeBackupName(kind, now);
    const finalPath = path.join(dir, name);
    const partialPath = `${finalPath}${PARTIAL_SUFFIX}`;
    rmSync(partialPath, { force: true });

    try {
        getDb().prepare('VACUUM INTO ?').run(partialPath);
        renameSync(partialPath, finalPath);
    } catch (err) {
        rmSync(partialPath, { force: true });
        throw err;
    }

    const backup: BackupFile = {
        name,
        kind,
        size_bytes: fileSize(finalPath),
        created_at: Math.floor(now.getTime() / 1000),
    };
    const pruned = pruneBackups();
    const duration = Date.now() - started;

    log().info({ backup: backup.name, sizeBytes: backup.size_bytes, pruned, ms: duration }, 'SQLite backup created');

    return { backup, pruned, duration_ms: duration };
};

export const deleteBackup = (name: string): boolean => {
    const filePath = resolveBackupPath(name);
    if (!filePath) return false;

    rmSync(filePath, { force: true });
    log().info({ backup: name }, 'SQLite backup deleted');
    return true;
};

// ─── Validation ───────────────────────────────────────────────────────────────

const SQLITE_MAGIC = 'SQLite format 3\0';

export type FileCheck = { ok: true } | { ok: false; message: string };

/**
 * Decides whether a file is safe to put in the live database's place.
 *
 * Everything here is checked *before* anything is swapped, because the failure modes on the other
 * side are ugly: a truncated file takes the site down, and a database recording migrations this
 * build does not carry makes every boot from now on throw in bundledMigrationSource.
 */
export const inspectDatabaseFile = (filePath: string): FileCheck => {
    const header = Buffer.alloc(SQLITE_MAGIC.length);
    const fd = openSync(filePath, 'r');
    try {
        readSync(fd, header, 0, header.length, 0);
    } finally {
        closeSync(fd);
    }
    if (header.toString('latin1') !== SQLITE_MAGIC) {
        return { ok: false, message: 'That file is not a SQLite database' };
    }

    let db: Database | undefined;
    try {
        // Opened read-write, not read-only: a database in WAL mode needs to write its -shm index to
        // be read at all, and a read-only open would fail on exactly the files most worth checking.
        db = new Database(filePath, { readwrite: true, create: false });

        const integrity = db.prepare('PRAGMA integrity_check').get() as { integrity_check: string } | undefined;
        if (integrity?.integrity_check !== 'ok') {
            return { ok: false, message: 'That database fails SQLite’s integrity check' };
        }

        const hasMigrations = db
            .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'migrations'")
            .get();
        if (!hasMigrations) {
            return { ok: false, message: 'That database has no migrations table, so it is not a backup of this app' };
        }

        const bundled = bundledMigrationStems();
        const unknown = (db.prepare('SELECT name FROM migrations').all() as { name: string }[])
            .map((row) => migrationStem(row.name))
            .filter((stem) => !bundled.has(stem));
        if (unknown.length > 0) {
            return {
                ok: false,
                message:
                    `That database records ${unknown.length} migration(s) this build does not have ` +
                    `(${unknown[0]}). It was taken by a newer version of the site — deploy that version first.`,
            };
        }

        return { ok: true };
    } catch (err) {
        log().warn({ err, filePath }, 'Candidate database failed inspection');
        return { ok: false, message: 'That file could not be read as a SQLite database' };
    } finally {
        db?.close(true);
        // A read-write open creates these beside the file; a clean close removes them, but not if
        // the open itself failed halfway.
        rmSync(`${filePath}-wal`, { force: true });
        rmSync(`${filePath}-shm`, { force: true });
    }
};

// ─── Uploads ──────────────────────────────────────────────────────────────────

// Uploads are streamed to disk rather than buffered: the container runs on 128 MB and a database
// file has no reason to pass through memory. The cap is here to stop a runaway request filling the
// volume the live database sits on — it is not a statement about how big a real backup gets.
export const MAX_UPLOAD_BYTES = 256 * 1024 * 1024;

export type UploadOutcome = { ok: true; backup: BackupFile } | { ok: false; message: string };

export const storeUpload = async (stream: Readable): Promise<UploadOutcome> => {
    const dir = backupDir();
    mkdirSync(dir, { recursive: true });

    const now = new Date();
    const name = freeBackupName('upload', now);
    const finalPath = path.join(dir, name);
    const partialPath = `${finalPath}${PARTIAL_SUFFIX}`;
    rmSync(partialPath, { force: true });

    let received = 0;
    const limiter = new Transform({
        transform(chunk, _encoding, callback) {
            received += chunk.length;
            if (received > MAX_UPLOAD_BYTES) {
                // Fails the pipeline, which destroys the request stream — the bytes stop arriving
                // rather than being read and thrown away.
                return callback(new Error('Upload exceeds the maximum size'));
            }
            return callback(null, chunk);
        },
    });

    try {
        await pipeline(stream, limiter, createWriteStream(partialPath));
    } catch (err) {
        rmSync(partialPath, { force: true });
        if (received > MAX_UPLOAD_BYTES) {
            return { ok: false, message: `Upload is larger than ${Math.floor(MAX_UPLOAD_BYTES / 1024 / 1024)} MB` };
        }
        log().warn({ err }, 'Backup upload failed mid-stream');
        return { ok: false, message: 'Upload failed before the whole file arrived' };
    }

    if (received === 0) {
        rmSync(partialPath, { force: true });
        return { ok: false, message: 'The uploaded file is empty' };
    }

    const check = inspectDatabaseFile(partialPath);
    if (!check.ok) {
        rmSync(partialPath, { force: true });
        return check;
    }

    renameSync(partialPath, finalPath);
    log().info({ backup: name, sizeBytes: received }, 'Backup uploaded');

    return {
        ok: true,
        backup: { name, kind: 'upload', size_bytes: received, created_at: Math.floor(now.getTime() / 1000) },
    };
};

// ─── Restore ──────────────────────────────────────────────────────────────────

export type RestoreResult = {
    restored: string;
    kind: BackupKind;
    // The snapshot of the database as it was a moment before, taken unconditionally. Restoring this
    // is the undo.
    safety_backup: string;
    migrations_applied: string[];
    duration_ms: number;
};

export type RestoreOutcome =
    | { ok: true; result: RestoreResult }
    | { ok: false; reason: 'not_found' | 'invalid'; message: string };

/**
 * Puts `previous` back and reopens it. Used when the swap, the health check or the migration run
 * fails: the process is already serving a database it cannot use, so a failure in here is worse
 * than the one that got us here and is logged rather than thrown.
 */
const rollbackTo = (dbPath: string, previousPath: string): void => {
    try {
        closeDb();
    } catch (err) {
        log().error({ err }, 'Could not close the failed database during rollback');
    }

    rmSync(dbPath, { force: true });
    rmSync(`${dbPath}-wal`, { force: true });
    rmSync(`${dbPath}-shm`, { force: true });

    if (existsSync(previousPath)) {
        renameSync(previousPath, dbPath);
    }

    healthCheckDb();
};

/**
 * Replaces the live database with one of the files in the backup directory.
 *
 * The swap itself is synchronous — close, move aside, move in, reopen — so no request can be served
 * against a half-swapped file: nothing else runs between the first statement and the last. The old
 * file is kept until the restored one has passed its health check and been migrated forward, so
 * every failure short of the filesystem itself ends with the site back on the database it started
 * on.
 */
export const restoreBackup = async (name: string): Promise<RestoreOutcome> => {
    const source = resolveBackupPath(name);
    if (!source) return { ok: false, reason: 'not_found', message: 'Backup not found' };

    const check = inspectDatabaseFile(source);
    if (!check.ok) return { ok: false, reason: 'invalid', message: check.message };

    const started = Date.now();
    const dbPath = config.get('db.sqlite.path');
    const incomingPath = `${dbPath}.incoming`;
    const previousPath = `${dbPath}.previous`;

    // Taken before anything is touched, and from the running database, so it is the exact state the
    // restore is about to discard.
    const safety = createBackup('pre-restore');

    rmSync(incomingPath, { force: true });
    rmSync(previousPath, { force: true });
    // Copied next to the live database first: the move that puts it in place is then a rename
    // within one directory, which is atomic, rather than a copy that can be interrupted half-way.
    copyFileSync(source, incomingPath);

    log().warn(
        { backup: name, safetyBackup: safety.backup.name },
        'Restoring SQLite database — the live database is about to be replaced',
    );

    closeDb();
    try {
        renameSync(dbPath, previousPath);
        // These belong to the database just moved aside, not to the one taking its place. closeDb()
        // truncated the WAL, so nothing is lost with them.
        rmSync(`${dbPath}-wal`, { force: true });
        rmSync(`${dbPath}-shm`, { force: true });
        renameSync(incomingPath, dbPath);
        healthCheckDb();
    } catch (err) {
        log().error({ err, backup: name }, 'Restore failed during the swap, rolling back');
        rmSync(incomingPath, { force: true });
        rollbackTo(dbPath, previousPath);
        throw err;
    }

    // A backup older than the running build is a schema behind. Migrating it here rather than
    // waiting for the next boot means the process is serving the schema its code expects.
    let migrationsApplied: string[] = [];
    try {
        migrationsApplied = (await runPendingMigrations()).ran;
    } catch (err) {
        log().error({ err, backup: name }, 'Restored database could not be migrated forward, rolling back');
        rollbackTo(dbPath, previousPath);
        throw err;
    }

    rmSync(previousPath, { force: true });
    const duration = Date.now() - started;

    log().warn(
        {
            backup: name,
            safetyBackup: safety.backup.name,
            migrationsApplied,
            ms: duration,
        },
        'SQLite database restored',
    );

    return {
        ok: true,
        result: {
            restored: name,
            kind: kindOf(name),
            safety_backup: safety.backup.name,
            migrations_applied: migrationsApplied,
            duration_ms: duration,
        },
    };
};
