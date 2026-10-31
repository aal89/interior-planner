import { Router, type Request, type Response, type NextFunction } from 'express';
import { ok } from 'assert';
import config from '../config';
import { log } from '../log';
import { createBackup, getBackupVolume, listBackups, resolveBackupPath } from '../services/backup';

export const cronRouter = Router();

// Scheduled work, driven from outside the process: an external scheduler (CI timer, systemd timer,
// cron + curl) POSTs to /api/cron/run with `Authorization: Bearer $CRON_SECRET`. Keeping the
// schedule outside means a restart or a second instance never runs a job twice by accident.
//
// Add a task by writing an async function that returns a small JSON-serialisable summary, and
// listing it in CRON_TASKS. Tasks run concurrently and one failing never stops the others.
type CronTask = () => Promise<unknown>;

const exampleTask: CronTask = async () => {
    // Replace with real work: expire stale rows, send digest mails, sync a third-party API, ...
    return { noop: true };
};

const CRON_TASKS: Record<string, CronTask> = {
    example: exampleTask,
};

export const runCronTasks = async (_req: Request, res: Response) => {
    log().info('cron run triggered');

    const names = Object.keys(CRON_TASKS);
    const settled = await Promise.allSettled(names.map((name) => CRON_TASKS[name]!()));

    const results = Object.fromEntries(
        settled.map((result, i) => [names[i], result.status === 'fulfilled' ? result.value : String(result.reason)]),
    );

    return res.json({ ok: true, results });
};

function cronAuthMiddleware(req: Request, res: Response, next: NextFunction) {
    const token = (req.headers.authorization ?? '').replace(/^Bearer\s+/i, '');
    if (!token || token !== config.get('cron.secret')) {
        return res.status(401).json({ message: 'Unauthorized' });
    }
    return next();
}

cronRouter.post('/cron/run', cronAuthMiddleware, runCronTasks);

// The programmatic way to take a backup and pull it off-site: same bearer secret as the cron run,
// so a CI job, a systemd timer or a plain curl can drive it without a browser session. It is
// deliberately not part of /cron/run — backups have their own schedule, and a ten-minute tick is
// not it.
//
//   # take one, then fetch it by name
//   name=$(curl -fsS -X POST -H "Authorization: Bearer $CRON_SECRET" $PUBLIC_URL/api/cron/backup | jq -r .backup.name)
//   curl -fsS -H "Authorization: Bearer $CRON_SECRET" -o "$name" "$PUBLIC_URL/api/cron/backups/$name"
//
//   # or just fetch the newest one there is
//   curl -fsS -OJ -H "Authorization: Bearer $CRON_SECRET" $PUBLIC_URL/api/cron/backups/latest
//
//   # list what is on the volume
//   curl -fsS -H "Authorization: Bearer $CRON_SECRET" $PUBLIC_URL/api/cron/backups
cronRouter.post('/cron/backup', cronAuthMiddleware, (_req, res, next) => {
    try {
        const result = createBackup();
        return res.status(201).json({ ok: true, ...result });
    } catch (err) {
        log().error({ err }, 'Scheduled SQLite backup failed');
        return next(err);
    }
});

cronRouter.get('/cron/backups', cronAuthMiddleware, (_req, res) => {
    return res.json({ ok: true, data: { volume: getBackupVolume(), backups: listBackups() } });
});

// The download is streamed rather than read into memory: the file is a full copy of the database
// and the container is capped at 128 MB.
const sendBackup = (res: Response, name: string, filePath: string) => {
    return res.download(filePath, name, (err) => {
        // Headers are already on the wire by the time a stream fails, so there is nothing to send;
        // the middleware would only throw again. Log it and let the socket close.
        if (err) log().warn({ err, backup: name }, 'Backup download failed mid-stream');
    });
};

// Registered before /cron/backups/:name so the literal wins the match. `latest` cannot pass the
// backup filename check anyway, but the order makes the intent explicit.
cronRouter.get('/cron/backups/latest', cronAuthMiddleware, (_req, res) => {
    const newest = listBackups()[0];
    const filePath = newest ? resolveBackupPath(newest.name) : null;
    if (!newest || !filePath) return res.status(404).json({ ok: false, message: 'Not found' });

    return sendBackup(res, newest.name, filePath);
});

cronRouter.get('/cron/backups/:name', cronAuthMiddleware, (req, res) => {
    ok(req.params.name && typeof req.params.name === 'string');

    const filePath = resolveBackupPath(req.params.name);
    if (!filePath) return res.status(404).json({ ok: false, message: 'Not found' });

    return sendBackup(res, req.params.name, filePath);
});
