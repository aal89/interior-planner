import { v4 as uuidv4 } from 'uuid';
import { nowSec } from '../../utils/time';
import { getDb } from '../sqlite';

// Every accessor takes the owner's user id and matches on it, so a router can never hand one user's
// project or plan to another by forgetting a check: a row that is not theirs reads as missing.

export type Project = {
    id: string;
    name: string;
    created_at: number;
    updated_at: number;
};

export type ProjectSummary = Project & { plan_count: number };

export type PlanSummary = {
    id: string;
    project_id: string;
    name: string;
    created_at: number;
    updated_at: number;
};

export type Plan = PlanSummary & {
    /** FloorPlan JSON text. */
    data: string;
    /** Goes up by one with every change to `data`. */
    revision: number;
    /** Underlay JSON text, or null when the plan has no reference drawing. */
    underlay: string | null;
    /** How the plan is shown and presented (styles, sheet), as JSON text; null means the defaults. */
    settings: string | null;
};

export const listProjects = (userId: string): ProjectSummary[] =>
    getDb()
        .prepare(
            `SELECT p.id, p.name, p.created_at, p.updated_at, COUNT(pl.id) AS plan_count
             FROM projects p LEFT JOIN plans pl ON pl.project_id = p.id
             WHERE p.user_id = ?
             GROUP BY p.id
             ORDER BY p.updated_at DESC`,
        )
        .all(userId) as ProjectSummary[];

export const getProject = (id: string, userId: string): Project | null =>
    getDb()
        .prepare('SELECT id, name, created_at, updated_at FROM projects WHERE id = ? AND user_id = ?')
        .get(id, userId) as Project | null;

export const createProject = (userId: string, name: string): Project => {
    const project: Project = { id: uuidv4(), name, created_at: nowSec(), updated_at: nowSec() };
    getDb()
        .prepare('INSERT INTO projects (id, user_id, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)')
        .run(project.id, userId, project.name, project.created_at, project.updated_at);
    return project;
};

export const renameProject = (id: string, userId: string, name: string): boolean =>
    getDb()
        .prepare('UPDATE projects SET name = ?, updated_at = ? WHERE id = ? AND user_id = ?')
        .run(name, nowSec(), id, userId).changes > 0;

/** Its plans go with it (ON DELETE CASCADE). */
export const deleteProject = (id: string, userId: string): boolean =>
    getDb().prepare('DELETE FROM projects WHERE id = ? AND user_id = ?').run(id, userId).changes > 0;

export const listPlans = (projectId: string, userId: string): PlanSummary[] =>
    getDb()
        .prepare(
            `SELECT pl.id, pl.project_id, pl.name, pl.created_at, pl.updated_at
             FROM plans pl JOIN projects p ON p.id = pl.project_id
             WHERE pl.project_id = ? AND p.user_id = ?
             ORDER BY pl.updated_at DESC`,
        )
        .all(projectId, userId) as PlanSummary[];

export const getPlan = (id: string, userId: string): Plan | null =>
    getDb()
        .prepare(
            `SELECT pl.id, pl.project_id, pl.name, pl.data, pl.revision, pl.underlay, pl.settings, pl.created_at, pl.updated_at
             FROM plans pl JOIN projects p ON p.id = pl.project_id
             WHERE pl.id = ? AND p.user_id = ?`,
        )
        .get(id, userId) as Plan | null;

const touchProject = (projectId: string, at: number) =>
    getDb().prepare('UPDATE projects SET updated_at = ? WHERE id = ?').run(at, projectId);

/** Null when the project is not the user's. */
export const createPlan = (
    projectId: string,
    userId: string,
    fields: { name: string; data: string; underlay: string | null; settings?: string | null },
): PlanSummary | null => {
    if (!getProject(projectId, userId)) return null;
    const now = nowSec();
    const plan: PlanSummary = {
        id: uuidv4(),
        project_id: projectId,
        name: fields.name,
        created_at: now,
        updated_at: now,
    };
    const db = getDb();
    db.transaction(() => {
        db.prepare(
            'INSERT INTO plans (id, project_id, name, data, underlay, settings, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        ).run(plan.id, projectId, plan.name, fields.data, fields.underlay, fields.settings ?? null, now, now);
        touchProject(projectId, now);
    })();
    return plan;
};

export type PlanPatch = {
    name?: string;
    data?: string;
    underlay?: string | null;
    settings?: string | null;
    /** The revision the new data was based on; when the plan has moved on since, nothing is saved. */
    baseRevision?: number;
};

export type PlanUpdate = { updated_at: number; revision: number } | { conflict: Plan };

/**
 * Null when the plan is not the user's. A patch whose data is based on an older revision changes
 * nothing and returns the plan as it now is, so the caller can show or merge it.
 */
export const updatePlan = (id: string, userId: string, patch: PlanPatch): PlanUpdate | null => {
    const plan = getPlan(id, userId);
    if (!plan) return null;
    if (patch.data !== undefined && patch.baseRevision !== undefined && patch.baseRevision !== plan.revision) {
        return { conflict: plan };
    }

    const updates: string[] = [];
    const values: (string | number | null)[] = [];
    if (patch.name !== undefined) {
        updates.push('name = ?');
        values.push(patch.name);
    }
    if (patch.data !== undefined) {
        updates.push('data = ?', 'revision = revision + 1');
        values.push(patch.data);
    }
    if (patch.underlay !== undefined) {
        updates.push('underlay = ?');
        values.push(patch.underlay);
    }
    if (patch.settings !== undefined) {
        updates.push('settings = ?');
        values.push(patch.settings);
    }

    const now = nowSec();
    updates.push('updated_at = ?');
    values.push(now, id);

    const db = getDb();
    db.transaction(() => {
        db.prepare(`UPDATE plans SET ${updates.join(', ')} WHERE id = ?`).run(...values);
        touchProject(plan.project_id, now);
    })();
    return { updated_at: now, revision: patch.data !== undefined ? plan.revision + 1 : plan.revision };
};

/** The plan's current revision, or null when it is not the user's: what an open editor polls. */
export const getPlanRevision = (id: string, userId: string): number | null =>
    (
        getDb()
            .prepare(
                `SELECT pl.revision FROM plans pl JOIN projects p ON p.id = pl.project_id
                 WHERE pl.id = ? AND p.user_id = ?`,
            )
            .get(id, userId) as { revision: number } | null
    )?.revision ?? null;

export const deletePlan = (id: string, userId: string): boolean => {
    const plan = getPlan(id, userId);
    if (!plan) return false;
    getDb().prepare('DELETE FROM plans WHERE id = ?').run(id);
    return true;
};
