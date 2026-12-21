import { ok } from 'node:assert';
import { Router } from 'express';
import {
    createPlan,
    createProject,
    deletePlan,
    deleteProject,
    getPlan,
    getPlanRevision,
    getProject,
    listPlans,
    listProjects,
    type PlanPatch,
    renameProject,
    updatePlan,
} from '../db/data/projects';
import { authMiddleware, type AuthUser } from '../middlewares/auth';

export const projectsRouter = Router();

const MAX_NAME = 100;
// Well under express.json's 2 MB: a plan is a few hundred KB at most, the underlay a downscaled JPEG.
const MAX_PLAN_CHARS = 1_000_000;
const MAX_UNDERLAY_CHARS = 1_900_000;
// The sheet's logo is the bulk of it: a PNG of at most 600 px.
const MAX_SETTINGS_CHARS = 1_000_000;

const EMPTY_PLAN = {
    version: 1,
    walls: [],
    openings: [],
    stairs: [],
    furniture: [],
    notes: [],
    fills: [],
    roomNames: [],
};

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** The name, trimmed, or a message saying what is wrong with it. */
const checkName = (name: unknown): { name: string } | { message: string } => {
    if (typeof name !== 'string' || !name.trim()) return { message: 'name is required' };
    if (name.trim().length > MAX_NAME) return { message: `name must be ${MAX_NAME} characters or fewer` };
    return { name: name.trim() };
};

/**
 * The plan as stored text, or a message. Only the outer shape is checked here: the client parses
 * every element defensively on load (parsePlan), so a malformed wall is dropped there, not here.
 */
const checkPlanData = (data: unknown): { data: string } | { message: string } => {
    if (!isObject(data) || data.version !== 1 || !Array.isArray(data.walls)) {
        return { message: 'data must be a floor plan' };
    }
    const text = JSON.stringify(data);
    if (text.length > MAX_PLAN_CHARS) return { message: 'This plan is too large to save' };
    return { data: text };
};

/**
 * The plan's view and sheet settings as stored text, or a message. Like plan data only the outer
 * shape is checked: the client reads each setting defensively and falls back to its default.
 */
const checkSettings = (settings: unknown): { settings: string | null } | { message: string } => {
    if (settings === null) return { settings: null };
    if (!isObject(settings)) return { message: 'settings must be an object' };
    const text = JSON.stringify(settings);
    if (text.length > MAX_SETTINGS_CHARS) return { message: 'These settings are too large to save' };
    return { settings: text };
};

const checkUnderlay = (underlay: unknown): { underlay: string | null } | { message: string } => {
    if (underlay === null) return { underlay: null };
    const numbers = isObject(underlay) ? [underlay.x, underlay.y, underlay.width, underlay.height] : [];
    if (
        !isObject(underlay) ||
        typeof underlay.src !== 'string' ||
        !underlay.src.startsWith('data:image/') ||
        !numbers.every((n) => typeof n === 'number' && Number.isFinite(n))
    ) {
        return { message: 'underlay must be an image with a position' };
    }
    const text = JSON.stringify({
        src: underlay.src,
        x: underlay.x,
        y: underlay.y,
        width: underlay.width,
        height: underlay.height,
    });
    if (text.length > MAX_UNDERLAY_CHARS) return { message: 'This drawing is too large to save' };
    return { underlay: text };
};

const parseJson = (text: string | null): unknown => {
    if (text === null) return null;
    try {
        return JSON.parse(text);
    } catch {
        return null;
    }
};

// GET /api/projects: the user's projects, most recently changed first, with how many plans each holds.
projectsRouter.get('/projects', authMiddleware, (_req, res) => {
    const user = res.locals.user as AuthUser;
    return res.json({ ok: true, data: listProjects(user.sub) });
});

projectsRouter.post('/projects', authMiddleware, (req, res) => {
    const user = res.locals.user as AuthUser;
    const checked = checkName(req.body?.name);
    if ('message' in checked) return res.status(400).json({ ok: false, message: checked.message });
    return res.status(201).json({ ok: true, data: createProject(user.sub, checked.name) });
});

// GET /api/projects/:id: the project and its plans (without their contents).
projectsRouter.get('/projects/:id', authMiddleware, (req, res) => {
    ok(req.params.id && typeof req.params.id === 'string');
    const user = res.locals.user as AuthUser;
    const project = getProject(req.params.id, user.sub);
    if (!project) return res.status(404).json({ ok: false, message: 'Project not found' });
    return res.json({ ok: true, data: { project, plans: listPlans(project.id, user.sub) } });
});

projectsRouter.patch('/projects/:id', authMiddleware, (req, res) => {
    ok(req.params.id && typeof req.params.id === 'string');
    const user = res.locals.user as AuthUser;
    const checked = checkName(req.body?.name);
    if ('message' in checked) return res.status(400).json({ ok: false, message: checked.message });
    if (!renameProject(req.params.id, user.sub, checked.name)) {
        return res.status(404).json({ ok: false, message: 'Project not found' });
    }
    return res.json({ ok: true, data: getProject(req.params.id, user.sub) });
});

projectsRouter.delete('/projects/:id', authMiddleware, (req, res) => {
    ok(req.params.id && typeof req.params.id === 'string');
    const user = res.locals.user as AuthUser;
    if (!deleteProject(req.params.id, user.sub))
        return res.status(404).json({ ok: false, message: 'Project not found' });
    return res.status(204).send();
});

// POST /api/projects/:id/plans: a new plan, empty unless data (and an underlay) are given, as when
// bringing over the plan an anonymous visitor drew in this browser.
projectsRouter.post('/projects/:id/plans', authMiddleware, (req, res) => {
    ok(req.params.id && typeof req.params.id === 'string');
    const user = res.locals.user as AuthUser;
    const { name, data, underlay, settings } = req.body ?? {};

    const checkedName = checkName(name);
    if ('message' in checkedName) return res.status(400).json({ ok: false, message: checkedName.message });
    const checkedData = checkPlanData(data ?? EMPTY_PLAN);
    if ('message' in checkedData) return res.status(400).json({ ok: false, message: checkedData.message });
    const checkedUnderlay = checkUnderlay(underlay ?? null);
    if ('message' in checkedUnderlay) return res.status(400).json({ ok: false, message: checkedUnderlay.message });
    const checkedSettings = checkSettings(settings ?? null);
    if ('message' in checkedSettings) return res.status(400).json({ ok: false, message: checkedSettings.message });

    const plan = createPlan(req.params.id, user.sub, {
        name: checkedName.name,
        data: checkedData.data,
        underlay: checkedUnderlay.underlay,
        settings: checkedSettings.settings,
    });
    if (!plan) return res.status(404).json({ ok: false, message: 'Project not found' });
    return res.status(201).json({ ok: true, data: plan });
});

// GET /api/plans/:id: the plan with its contents, and the project it sits in.
projectsRouter.get('/plans/:id', authMiddleware, (req, res) => {
    ok(req.params.id && typeof req.params.id === 'string');
    const user = res.locals.user as AuthUser;
    const plan = getPlan(req.params.id, user.sub);
    if (!plan) return res.status(404).json({ ok: false, message: 'Plan not found' });
    const project = getProject(plan.project_id, user.sub);
    return res.json({
        ok: true,
        data: {
            plan: {
                ...plan,
                data: parseJson(plan.data),
                underlay: parseJson(plan.underlay),
                settings: parseJson(plan.settings),
            },
            project,
        },
    });
});

// PATCH /api/plans/:id: any of name, data, underlay and settings (null removes them). The editor saves
// data on its own and sends the underlay and settings only when they change, so an autosave never
// carries the image or the logo.
// With base_revision, data based on an older revision is refused with 409 and the current plan, so an
// open editor never overwrites what an MCP client (or another tab) saved in the meantime.
projectsRouter.patch('/plans/:id', authMiddleware, (req, res) => {
    ok(req.params.id && typeof req.params.id === 'string');
    const user = res.locals.user as AuthUser;
    const body = req.body ?? {};
    const patch: PlanPatch = {};

    if (body.name !== undefined) {
        const checked = checkName(body.name);
        if ('message' in checked) return res.status(400).json({ ok: false, message: checked.message });
        patch.name = checked.name;
    }
    if (body.data !== undefined) {
        const checked = checkPlanData(body.data);
        if ('message' in checked) return res.status(400).json({ ok: false, message: checked.message });
        patch.data = checked.data;
    }
    if (body.underlay !== undefined) {
        const checked = checkUnderlay(body.underlay);
        if ('message' in checked) return res.status(400).json({ ok: false, message: checked.message });
        patch.underlay = checked.underlay;
    }
    if (body.settings !== undefined) {
        const checked = checkSettings(body.settings);
        if ('message' in checked) return res.status(400).json({ ok: false, message: checked.message });
        patch.settings = checked.settings;
    }
    if (body.base_revision !== undefined) {
        if (!Number.isInteger(body.base_revision)) {
            return res.status(400).json({ ok: false, message: 'base_revision must be a whole number' });
        }
        patch.baseRevision = body.base_revision;
    }

    const result = updatePlan(req.params.id, user.sub, patch);
    if (result === null) return res.status(404).json({ ok: false, message: 'Plan not found' });
    if ('conflict' in result) {
        const { data, revision } = result.conflict;
        return res.status(409).json({
            ok: false,
            message: 'This plan was changed elsewhere',
            plan: { data: parseJson(data), revision },
        });
    }
    return res.json({ ok: true, data: result });
});

// GET /api/plans/:id/revision: cheap enough for an open editor to poll for changes made elsewhere.
projectsRouter.get('/plans/:id/revision', authMiddleware, (req, res) => {
    ok(req.params.id && typeof req.params.id === 'string');
    const user = res.locals.user as AuthUser;
    const revision = getPlanRevision(req.params.id, user.sub);
    if (revision === null) return res.status(404).json({ ok: false, message: 'Plan not found' });
    return res.json({ ok: true, data: { revision } });
});

projectsRouter.delete('/plans/:id', authMiddleware, (req, res) => {
    ok(req.params.id && typeof req.params.id === 'string');
    const user = res.locals.user as AuthUser;
    if (!deletePlan(req.params.id, user.sub)) return res.status(404).json({ ok: false, message: 'Plan not found' });
    return res.status(204).send();
});
