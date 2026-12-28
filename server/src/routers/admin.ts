import { type Request, Router } from 'express';
import { ok } from 'assert';
import { authMiddleware, adminMiddleware, type AuthUser } from '../middlewares/auth';
import {
    getAllUsersWithLang,
    findUserById,
    updateUserRole,
    updateUserName,
    deleteUser,
    banUser,
    unbanUser,
} from '../db/data/users';
import { listPlanNames } from '../db/data/projects';
import { getUserSettings, patchUserSettings } from '../db/data/userSettings';
import { getAllSiteSettings, setSiteSetting } from '../db/data/siteSettings';
import { deleteFeedback, listFeedback, setFeedbackResolved } from '../db/data/feedback';
import {
    createBackup,
    deleteBackup,
    getBackupVolume,
    getDatabaseStats,
    listBackups,
    MAX_UPLOAD_BYTES,
    resolveBackupPath,
    restoreBackup,
    storeUpload,
} from '../services/backup';
import { deleteRule, listRules, saveRule } from '../db/data/firewall';
import {
    firewallStatus,
    hasCountryRanges,
    plainIp,
    refreshRanges,
    reloadFirewall,
    rulesForSame,
    setDutchOnly,
    verdictFor,
    wouldLockOut,
} from '../services/firewall';
import { isInternal, parseAddress, parseCidr } from '../utils/ipRanges';
import { ALLOWED_LANGS } from '../constants';
import { log } from '../log';

export const adminRouter = Router();

const ALLOWED_ROLES = ['user', 'admin'];

// ─── Site settings ────────────────────────────────────────────────────────────

adminRouter.get('/admin/settings', authMiddleware, adminMiddleware, (_req, res) => {
    return res.json(getAllSiteSettings());
});

adminRouter.patch('/admin/settings', authMiddleware, adminMiddleware, (req, res) => {
    const { registration_enabled, registration_disabled_message, theme_toggle_enabled } = req.body ?? {};

    if (registration_enabled !== undefined) {
        if (typeof registration_enabled !== 'boolean') {
            return res.status(400).json({ message: 'registration_enabled must be a boolean' });
        }
        setSiteSetting('registration_enabled', registration_enabled ? '1' : '0');
    }

    if (registration_disabled_message !== undefined) {
        if (typeof registration_disabled_message !== 'string') {
            return res.status(400).json({ message: 'registration_disabled_message must be a string' });
        }
        setSiteSetting('registration_disabled_message', registration_disabled_message);
    }

    if (theme_toggle_enabled !== undefined) {
        if (typeof theme_toggle_enabled !== 'boolean') {
            return res.status(400).json({ message: 'theme_toggle_enabled must be a boolean' });
        }
        setSiteSetting('theme_toggle_enabled', theme_toggle_enabled ? '1' : '0');
    }

    return res.json({ ok: true });
});

// ─── Firewall: who may reach the site ─────────────────────────────────────────
// Enveloped, unlike the older routes above. Every change that would turn the admin's own address away
// is refused, so this page cannot lock out the person using it.

const MAX_NOTE = 200;

/** The admin's own address and what the firewall makes of it. */
const requester = (req: Request) => {
    const address = req.ip ? parseAddress(req.ip) : null;
    return {
        ip: req.ip ? plainIp(req.ip) : null,
        address,
        verdict: address ? verdictFor(address) : ('abroad' as const),
    };
};

const firewallOverview = (req: Request) => {
    const { ip, verdict } = requester(req);
    return { ...firewallStatus(), rules: listRules(), you: { ip, verdict } };
};

adminRouter.get('/admin/firewall', authMiddleware, adminMiddleware, (req, res) => {
    return res.json({ ok: true, data: firewallOverview(req) });
});

adminRouter.patch('/admin/firewall', authMiddleware, adminMiddleware, (req, res) => {
    const { enabled } = req.body ?? {};
    if (typeof enabled !== 'boolean') return res.status(400).json({ ok: false, message: 'enabled must be a boolean' });
    if (enabled) {
        if (!hasCountryRanges()) {
            return res.status(409).json({
                ok: false,
                message: 'The Dutch IP ranges have not been loaded yet. Refresh them first.',
            });
        }
        const you = requester(req);
        if (you.verdict === 'abroad') {
            return res.status(409).json({
                ok: false,
                message: `Your own address (${you.ip ?? 'unknown'}) is not Dutch and would be blocked. Add it to the allow list first.`,
            });
        }
    }
    setDutchOnly(enabled);
    log().info({ enabled }, 'Dutch-only access switched');
    return res.json({ ok: true, data: firewallOverview(req) });
});

// Downloads every list again. One that fails keeps its last ranges; `failed` says which, and why.
adminRouter.post('/admin/firewall/refresh', authMiddleware, adminMiddleware, async (req, res) => {
    const { failed } = await refreshRanges({ onlyStale: false });
    return res.json({ ok: true, data: { ...firewallOverview(req), failed } });
});

// Lets an address or block in, or keeps it out. One that is on the other list moves to this one.
adminRouter.post('/admin/firewall/rules', authMiddleware, adminMiddleware, (req, res) => {
    const { cidr, action, note } = req.body ?? {};
    if (action !== 'allow' && action !== 'block') {
        return res.status(400).json({ ok: false, message: 'action must be allow or block' });
    }
    const block = typeof cidr === 'string' ? parseCidr(cidr) : null;
    if (!block) {
        return res
            .status(400)
            .json({ ok: false, message: 'Not an IP address or CIDR block, e.g. 203.0.113.7 or 203.0.113.0/24' });
    }
    if (note !== undefined && (typeof note !== 'string' || note.length > MAX_NOTE)) {
        return res.status(400).json({ ok: false, message: `note must be text of at most ${MAX_NOTE} characters` });
    }
    const { family, range } = block;
    if (range.every((value) => isInternal({ family, value }))) {
        return res.status(400).json({ ok: false, message: 'Internal addresses always get in' });
    }
    const same = rulesForSame(block);
    if (same.some((rule) => rule.action === action)) {
        return res.status(409).json({ ok: false, message: `That is on the ${action} list already` });
    }
    const replaces = same.map((rule) => rule.id);
    const you = requester(req);
    if (you.address && wouldLockOut(you.address, { without: replaces, add: { action, family, range } })) {
        return res
            .status(409)
            .json({ ok: false, message: `That includes your own address (${you.ip}); it would lock you out.` });
    }
    saveRule({ cidr: cidr.trim(), action, note: (note ?? '').trim() }, replaces);
    reloadFirewall();
    log().info({ cidr: cidr.trim(), action }, 'Firewall rule added');
    return res.json({ ok: true, data: firewallOverview(req) });
});

adminRouter.delete('/admin/firewall/rules/:id', authMiddleware, adminMiddleware, (req, res) => {
    ok(req.params.id && typeof req.params.id === 'string');
    const you = requester(req);
    if (you.address && wouldLockOut(you.address, { without: [req.params.id] })) {
        return res.status(409).json({
            ok: false,
            message: `This entry lets in your own address (${you.ip}); removing it would lock you out.`,
        });
    }
    if (!deleteRule(req.params.id)) return res.status(404).json({ ok: false, message: 'Not on a list' });
    reloadFirewall();
    return res.json({ ok: true, data: firewallOverview(req) });
});

// ─── Users ────────────────────────────────────────────────────────────────────

adminRouter.get('/admin/users', authMiddleware, adminMiddleware, (_req, res) => {
    return res.json(getAllUsersWithLang());
});

// Names and ids only, to match with the paths in the firewall's recent visits; not the plans themselves.
adminRouter.get('/admin/users/:id/plans', authMiddleware, adminMiddleware, (req, res) => {
    ok(req.params.id && typeof req.params.id === 'string');

    if (!findUserById(req.params.id)) return res.status(404).json({ ok: false, message: 'Not found' });
    return res.json({ ok: true, data: listPlanNames(req.params.id) });
});

adminRouter.patch('/admin/users/:id', authMiddleware, adminMiddleware, (req, res) => {
    ok(req.params.id && typeof req.params.id === 'string');

    const { name, role, lang } = req.body ?? {};

    if (name !== undefined && (typeof name !== 'string' || name.trim().length === 0)) {
        return res.status(400).json({ message: 'Invalid name' });
    }
    if (role !== undefined && !ALLOWED_ROLES.includes(role)) {
        return res.status(400).json({ message: 'Invalid role' });
    }
    if (lang !== undefined && !(ALLOWED_LANGS as readonly string[]).includes(lang)) {
        return res.status(400).json({ message: 'Invalid lang' });
    }

    if (role !== undefined && !updateUserRole(req.params.id, role)) {
        return res.status(404).json({ message: 'Not found' });
    }
    if (name !== undefined) {
        updateUserName(req.params.id, name.trim());
    }
    if (lang !== undefined) {
        getUserSettings(req.params.id); // ensure row exists
        patchUserSettings(req.params.id, { lang });
    }

    return res.json({ ok: true });
});

adminRouter.delete('/admin/users/:id', authMiddleware, adminMiddleware, (req, res) => {
    ok(req.params.id && typeof req.params.id === 'string');

    const caller = res.locals.user as AuthUser;
    if (req.params.id === caller.sub) {
        return res.status(400).json({ message: 'Cannot delete your own account' });
    }

    const deleted = deleteUser(req.params.id);
    return deleted ? res.status(204).send() : res.status(404).json({ message: 'Not found' });
});

adminRouter.post('/admin/users/:id/ban', authMiddleware, adminMiddleware, (req, res) => {
    ok(req.params.id && typeof req.params.id === 'string');

    const caller = res.locals.user as AuthUser;
    if (req.params.id === caller.sub) {
        return res.status(400).json({ message: 'Cannot ban your own account' });
    }

    const { reason } = req.body ?? {};
    if (!reason || typeof reason !== 'string' || !reason.trim()) {
        return res.status(400).json({ message: 'A ban reason is required' });
    }

    const updated = banUser(req.params.id, reason.trim());
    return updated ? res.json({ ok: true }) : res.status(404).json({ message: 'Not found' });
});

adminRouter.post('/admin/users/:id/unban', authMiddleware, adminMiddleware, (req, res) => {
    ok(req.params.id && typeof req.params.id === 'string');

    const updated = unbanUser(req.params.id);
    return updated ? res.json({ ok: true }) : res.status(404).json({ message: 'Not found' });
});

// ─── Feedback ─────────────────────────────────────────────────────────────────
// Sent by AI assistants through the MCP tool send_feedback.

adminRouter.get('/admin/feedback', authMiddleware, adminMiddleware, (_req, res) => {
    return res.json(listFeedback());
});

adminRouter.patch('/admin/feedback/:id', authMiddleware, adminMiddleware, (req, res) => {
    ok(req.params.id && typeof req.params.id === 'string');

    const { resolved } = req.body ?? {};
    if (typeof resolved !== 'boolean') {
        return res.status(400).json({ message: 'resolved must be a boolean' });
    }

    return setFeedbackResolved(req.params.id, resolved)
        ? res.json({ ok: true })
        : res.status(404).json({ message: 'Not found' });
});

adminRouter.delete('/admin/feedback/:id', authMiddleware, adminMiddleware, (req, res) => {
    ok(req.params.id && typeof req.params.id === 'string');

    return deleteFeedback(req.params.id) ? res.status(204).send() : res.status(404).json({ message: 'Not found' });
});

// ─── Database ─────────────────────────────────────────────────────────────────

adminRouter.get('/admin/database', authMiddleware, adminMiddleware, (_req, res) => {
    return res.json({
        database: getDatabaseStats(),
        volume: getBackupVolume(),
        backups: listBackups(),
    });
});

adminRouter.post('/admin/database/backups', authMiddleware, adminMiddleware, (_req, res, next) => {
    try {
        const result = createBackup();
        return res.status(201).json({ ...result, volume: getBackupVolume(), backups: listBackups() });
    } catch (err) {
        log().error({ err }, 'Failed to create SQLite backup');
        return next(err);
    }
});

adminRouter.get('/admin/database/backups/:name/download', authMiddleware, adminMiddleware, (req, res) => {
    ok(req.params.name && typeof req.params.name === 'string');

    const filePath = resolveBackupPath(req.params.name);
    if (!filePath) return res.status(404).json({ message: 'Not found' });

    // The download is streamed rather than read into memory: the file is a full copy of the
    // database and the container is capped at 128 MB.
    return res.download(filePath, req.params.name, (err) => {
        // Headers are already on the wire by the time a stream fails, so there is nothing to send;
        // the middleware would only throw again. Log it and let the socket close.
        if (err) log().warn({ err, backup: req.params.name }, 'Backup download failed mid-stream');
    });
});

adminRouter.delete('/admin/database/backups/:name', authMiddleware, adminMiddleware, (req, res) => {
    ok(req.params.name && typeof req.params.name === 'string');

    const deleted = deleteBackup(req.params.name);
    return deleted ? res.status(204).send() : res.status(404).json({ message: 'Not found' });
});

// The body is the database file itself, streamed straight to disk — express.json() ignores it
// because the client sends application/octet-stream, and nothing here buffers it.
adminRouter.post('/admin/database/uploads', authMiddleware, adminMiddleware, async (req, res, next) => {
    const declared = Number(req.headers['content-length'] ?? '0');
    if (declared > MAX_UPLOAD_BYTES) {
        return res
            .status(413)
            .json({ message: `File is larger than ${Math.floor(MAX_UPLOAD_BYTES / 1024 / 1024)} MB` });
    }

    try {
        const result = await storeUpload(req);
        if (!result.ok) return res.status(400).json({ message: result.message });

        return res.status(201).json({ backup: result.backup, volume: getBackupVolume(), backups: listBackups() });
    } catch (err) {
        log().error({ err }, 'Failed to store uploaded backup');
        return next(err);
    }
});

// Deliberately admin-only and not on the cron router: an unattended restore is a way to lose a
// database, not a way to keep one.
adminRouter.post('/admin/database/restore', authMiddleware, adminMiddleware, async (req, res, next) => {
    const { name } = req.body ?? {};

    if (!name || typeof name !== 'string') {
        return res.status(400).json({ message: 'name is required' });
    }

    const caller = res.locals.user as AuthUser;
    log().warn({ backup: name, admin: caller.email }, 'Database restore requested');

    try {
        const outcome = await restoreBackup(name);
        if (!outcome.ok) {
            return res.status(outcome.reason === 'not_found' ? 404 : 400).json({ message: outcome.message });
        }

        return res.json({ ...outcome.result, volume: getBackupVolume(), backups: listBackups() });
    } catch (err) {
        // restoreBackup rolls back to the database it started on before rethrowing, so this is a
        // failed restore rather than a broken site — but it is still a 500 and still worth paging on.
        log().error({ err, backup: name }, 'Restore failed');
        return next(err);
    }
});
