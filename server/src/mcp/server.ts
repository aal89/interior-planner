import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { EMPTY_PLAN, parsePlan } from '../../../shared/floor-plan';
import {
    CATALOG,
    type CatalogItem,
    FURNITURE_CATEGORIES,
    FURNITURE_SHAPES,
    type FurnitureCategory,
    type FurnitureShape,
    SHAPE_DESCRIPTIONS,
    STUDIO_TYPE_PREFIX,
    setStudioCatalog,
} from '../../../shared/furniture';
import { FURNITURE_NAMES } from '../../../shared/furniture-names';
import { FINISH_DESCRIPTIONS, FINISHES } from '../../../shared/materials';
import config from '../config';
import {
    createPlan,
    createProject,
    deletePlan,
    deleteProject,
    getPlan,
    getProject,
    listPlans,
    listProjects,
    renameProject,
    updatePlan,
} from '../db/data/projects';
import {
    createStudioFurniture,
    getStudioFurniture,
    listStudioCatalog,
    type StudioCatalogEntry,
    updateStudioFurniture,
} from '../db/data/studioFurniture';
import { findUserById } from '../db/data/users';
import { applyOperations, EditError, operationSchema } from './planEdits';
import { describePlan } from './planSummary';

// The MCP server: everything to do with interior plans (projects, plans, furniture), for one user.
// A fresh McpServer is built per request (the transport is stateless), bound to the user the OAuth
// access token belongs to; every accessor it calls is scoped to that user, like the REST API.

const INSTRUCTIONS = `Interior Planner: floor plans that look like an interior designer drew them by hand.

Projects are folders (one per client or home) holding floor plans. Each plan is a set of walls, doors and windows, furniture, stairs, floor colours, wall finishes and notes.

Coordinates are in centimetres, seen from above with north up: x grows to the east (right), y grows to the south (down). Directions are given as north, east, south and west. Furniture "facing south" has its front towards the bottom of the plan.

To work on a plan: call get_plan first. It lists the rooms the walls enclose, every wall with its id and the room on each of its sides, and every item with its id. Then make changes with edit_plan: a list of operations applied together, or not at all. Pass the revision get_plan gave you as base_revision, so you never overwrite edits the user made in the editor meanwhile; when that fails, call get_plan again. The edit result says what changed, with the ids of new elements and warnings (overlapping furniture, items outside rooms) worth checking.

Furniture: find a type with search_furniture (the built-in catalogue plus the Studio, furniture people made, shared by everyone). Only when nothing comes close, make a new piece with create_furniture; it joins the shared Studio library.

Making furniture for the Studio: when the user asks you to make or generate a piece of furniture for the Interior Planner (often from a photo, a product link or a description they share with you), use create_furniture. Work out from what they shared its name, the closest top-down shape, its real size in cm (a typical size for its kind when nothing gives the scale), its main colour, and the finish that matches its main material (wood, bouclé, marble, …) with an accent colour for its grain, veins or stripes: the finish is what makes it look like the real piece on the plan. Tell them what you made; it shows up in their Studio library and in the editor's furniture library right away. To correct a piece (another size, colour or finish), use update_furniture on it rather than making a new one.

Typical sizes: interior walls 10 cm thick, exterior walls 20 to 30 cm; doors 85 cm wide, windows 100 to 180 cm; keep at least 80 cm free to walk between furniture.

Every result carries a link (url) the user can open to see and change the plan in the editor. Share it with them. Deleting projects or plans cannot be undone: only do it when the user asked for it.`;

const appUrl = () => config.get('mcp.issuerUrl');
const planUrl = (id: string) => `${appUrl()}/plans/${id}`;

const json = (data: unknown): CallToolResult => ({ content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] });
const fail = (message: string): CallToolResult => ({ content: [{ type: 'text', text: message }], isError: true });

const FLAT: FurnitureShape[] = ['rug', 'roundRug', 'organicRug'];

const toCatalogItem = (p: StudioCatalogEntry): CatalogItem => ({
    type: `${STUDIO_TYPE_PREFIX}${p.id}`,
    category: p.category as FurnitureCategory,
    shape: p.shape as FurnitureShape,
    width: p.width,
    depth: p.depth,
    againstWall: p.against_wall,
    flat: FLAT.includes(p.shape as FurnitureShape),
    name: p.name,
    ...(p.color ? { color: p.color } : {}),
    retired: p.deleted,
});

/** Loads the Studio into the shared catalogue, so plans can place and describe its pieces. */
const loadStudio = () => {
    const studio = listStudioCatalog();
    setStudioCatalog(studio.map(toCatalogItem));
    return studio;
};

const name = z.string().trim().min(1).max(100);

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);

/** The fields of a Studio piece, as create_furniture takes them; update_furniture takes any of them. */
const pieceFields = {
    name: z.string().trim().min(1).max(80).describe('A short product-style name, e.g. "Cognac leather armchair"'),
    category: z.enum(FURNITURE_CATEGORIES),
    shape: z.enum(FURNITURE_SHAPES).describe(
        `The top-down symbol closest to it: ${Object.entries(SHAPE_DESCRIPTIONS)
            .map(([k, v]) => `${k} = ${v}`)
            .join('; ')}`,
    ),
    width: z.number().int().min(10).max(1000).describe('Side to side as it faces you, cm'),
    depth: z.number().int().min(10).max(1000).describe('Front to back, cm'),
    color: hex.describe('Its main colour, #rrggbb: the colour of the finish, e.g. the wood tone or the fabric'),
    finish: z
        .enum(FINISHES)
        .nullable()
        .describe(
            `The texture its body is drawn with, matching its main material; null for a plain colour. ${Object.entries(
                FINISH_DESCRIPTIONS,
            )
                .map(([k, v]) => `${k} = ${v}`)
                .join('; ')}`,
        ),
    accent_color: hex
        .nullable()
        .describe(
            'Second colour of the finish, #rrggbb: wood grain, marble veins, terrazzo chips, stripes or checks. Null for one that goes with color',
        ),
    stands_against_wall: z.boolean().describe('Sofas, beds, cabinets: true'),
    material: z.string().max(80).describe('In words, e.g. "cognac leather", "smoked oak"'),
};

const studioResult = (p: StudioCatalogEntry) => ({
    type: `${STUDIO_TYPE_PREFIX}${p.id}`,
    name: p.name,
    category: p.category,
    shape: p.shape,
    width: p.width,
    depth: p.depth,
    color: p.color,
    finish: p.finish,
    accent_color: p.accent_color,
    stands_against_wall: p.against_wall,
    material: p.material,
    studio_url: `${appUrl()}/dashboard/studio`,
});

export const buildMcpServer = (userId: string) => {
    const server = new McpServer({ name: 'interior-planner', version: '1.0.0' }, { instructions: INSTRUCTIONS });

    // ---- Projects --------------------------------------------------------------------------------

    server.registerTool(
        'list_projects',
        {
            title: 'List projects',
            description:
                "The user's projects (one per client or home), most recently changed first, with how many plans each holds.",
            annotations: { readOnlyHint: true },
        },
        () => json(listProjects(userId).map((p) => ({ ...p, url: `${appUrl()}/dashboard/projects/${p.id}` }))),
    );

    server.registerTool(
        'create_project',
        {
            title: 'Create project',
            description: 'A new project: a folder for the plans of one client or home.',
            inputSchema: { name: name.describe('e.g. the client or the address') },
        },
        ({ name }) => {
            const project = createProject(userId, name);
            return json({ ...project, url: `${appUrl()}/dashboard/projects/${project.id}` });
        },
    );

    server.registerTool(
        'rename_project',
        {
            title: 'Rename project',
            description: 'Gives a project a new name.',
            inputSchema: { project_id: z.string(), name },
            annotations: { idempotentHint: true },
        },
        ({ project_id, name }) =>
            renameProject(project_id, userId, name) ? json(getProject(project_id, userId)) : fail('Project not found'),
    );

    server.registerTool(
        'delete_project',
        {
            title: 'Delete project',
            description:
                'Deletes a project and every plan in it. This cannot be undone: only when the user asked for it.',
            inputSchema: { project_id: z.string() },
            annotations: { destructiveHint: true },
        },
        ({ project_id }) =>
            deleteProject(project_id, userId) ? json({ deleted: project_id }) : fail('Project not found'),
    );

    // ---- Plans -----------------------------------------------------------------------------------

    server.registerTool(
        'list_plans',
        {
            title: 'List plans',
            description: 'The plans in a project, most recently changed first.',
            inputSchema: { project_id: z.string() },
            annotations: { readOnlyHint: true },
        },
        ({ project_id }) => {
            const project = getProject(project_id, userId);
            if (!project) return fail('Project not found');
            return json({ project, plans: listPlans(project_id, userId).map((p) => ({ ...p, url: planUrl(p.id) })) });
        },
    );

    server.registerTool(
        'create_plan',
        {
            title: 'Create plan',
            description: 'A new, empty plan in a project. Draw it with edit_plan, starting with add_room.',
            inputSchema: { project_id: z.string(), name },
        },
        ({ project_id, name }) => {
            const plan = createPlan(project_id, userId, { name, data: JSON.stringify(EMPTY_PLAN), underlay: null });
            if (!plan) return fail('Project not found');
            return json({ ...plan, revision: 1, url: planUrl(plan.id) });
        },
    );

    server.registerTool(
        'rename_plan',
        {
            title: 'Rename plan',
            description: 'Gives a plan a new name.',
            inputSchema: { plan_id: z.string(), name },
            annotations: { idempotentHint: true },
        },
        ({ plan_id, name }) =>
            updatePlan(plan_id, userId, { name })
                ? json({ id: plan_id, name, url: planUrl(plan_id) })
                : fail('Plan not found'),
    );

    server.registerTool(
        'delete_plan',
        {
            title: 'Delete plan',
            description: 'Deletes a plan. This cannot be undone: only when the user asked for it.',
            inputSchema: { plan_id: z.string() },
            annotations: { destructiveHint: true },
        },
        ({ plan_id }) => (deletePlan(plan_id, userId) ? json({ deleted: plan_id }) : fail('Plan not found')),
    );

    server.registerTool(
        'get_plan',
        {
            title: 'Get plan',
            description:
                'A plan described in full: its rooms (worked out from the walls, with area and floor), walls with the room on each side, doors and windows, furniture, stairs and notes, all with ids, plus the revision to pass to edit_plan.',
            inputSchema: { plan_id: z.string() },
            annotations: { readOnlyHint: true },
        },
        ({ plan_id }) => {
            const plan = getPlan(plan_id, userId);
            if (!plan) return fail('Plan not found');
            loadStudio();
            const project = getProject(plan.project_id, userId);
            return json({
                id: plan.id,
                name: plan.name,
                project: project && { id: project.id, name: project.name },
                revision: plan.revision,
                url: planUrl(plan.id),
                ...describePlan(parsePlan(plan.data)),
            });
        },
    );

    server.registerTool(
        'edit_plan',
        {
            title: 'Edit plan',
            description:
                'Changes a plan: a list of operations applied in order, all or nothing. New elements get ids, returned per operation, that later operations in the same list cannot know yet: split dependent steps (add a room, then put a door in its wall) over two calls, or read the ids from get_plan.',
            inputSchema: {
                plan_id: z.string(),
                base_revision: z
                    .number()
                    .int()
                    .optional()
                    .describe(
                        'The revision from get_plan or the last edit; the edit is refused if the plan changed since',
                    ),
                operations: z.array(operationSchema).min(1).max(100),
            },
        },
        ({ plan_id, base_revision, operations }) => {
            const stored = getPlan(plan_id, userId);
            if (!stored) return fail('Plan not found');
            if (base_revision !== undefined && base_revision !== stored.revision) {
                return fail(
                    `The plan changed since revision ${base_revision} (it is now at ${stored.revision}), probably in the editor. Call get_plan and try again.`,
                );
            }
            loadStudio();
            let result: ReturnType<typeof applyOperations>;
            try {
                result = applyOperations(parsePlan(stored.data), operations);
            } catch (err) {
                if (err instanceof EditError) return fail(`${err.message.replace(/[.?]?$/, '.')} Nothing was changed.`);
                throw err;
            }
            const saved = updatePlan(plan_id, userId, {
                data: JSON.stringify(result.plan),
                baseRevision: stored.revision,
            });
            if (!saved) return fail('Plan not found');
            if ('conflict' in saved) return fail('The plan changed while editing it. Call get_plan and try again.');
            return json({
                revision: saved.revision,
                url: planUrl(plan_id),
                results: result.results,
                ...(result.warnings.length > 0 ? { warnings: result.warnings } : {}),
            });
        },
    );

    // ---- Furniture -------------------------------------------------------------------------------

    server.registerTool(
        'search_furniture',
        {
            title: 'Search furniture',
            description:
                'Finds furniture types to place: the built-in catalogue and the Studio (pieces people made, shared by everyone). Search by words in the name or material, and narrow by category, shape or size. With no filters, lists everything.',
            inputSchema: {
                query: z.string().optional().describe('Words to look for, in English or Dutch, e.g. "sofa" or "oak"'),
                category: z.enum(FURNITURE_CATEGORIES).optional(),
                shape: z.enum(FURNITURE_SHAPES).optional(),
                max_width: z.number().positive().optional().describe('cm'),
                max_depth: z.number().positive().optional().describe('cm'),
                source: z.enum(['all', 'catalogue', 'studio']).optional().describe('Default all'),
            },
            annotations: { readOnlyHint: true },
        },
        ({ query, category, shape, max_width, max_depth, source = 'all' }) => {
            const studio = loadStudio().filter((p) => !p.deleted);
            const words = (query ?? '').toLowerCase().split(/\s+/).filter(Boolean);
            const items = [
                ...(source === 'studio'
                    ? []
                    : CATALOG.map((c) => ({
                          type: c.type,
                          name: FURNITURE_NAMES.en[c.type] ?? c.type,
                          source: 'catalogue' as const,
                          category: c.category,
                          shape: c.shape,
                          width: c.width,
                          depth: c.depth,
                          stands_against_wall: c.againstWall,
                          text: `${c.type} ${FURNITURE_NAMES.en[c.type]} ${FURNITURE_NAMES.nl[c.type]} ${c.shape}`,
                      }))),
                ...(source === 'catalogue'
                    ? []
                    : studio.map((p) => ({
                          type: `${STUDIO_TYPE_PREFIX}${p.id}`,
                          name: p.name,
                          source: 'studio' as const,
                          category: p.category,
                          shape: p.shape,
                          width: p.width,
                          depth: p.depth,
                          stands_against_wall: p.against_wall,
                          ...(p.material ? { material: p.material } : {}),
                          ...(p.color ? { color: p.color } : {}),
                          ...(p.finish ? { finish: p.finish } : {}),
                          ...(p.accent_color ? { accent_color: p.accent_color } : {}),
                          mine: p.user_id === userId,
                          made_by: p.creator_name ?? 'a former user',
                          text: `${p.name} ${p.material} ${p.shape} ${p.finish ?? ''}`,
                      }))),
            ].filter(
                (i) =>
                    (!category || i.category === category) &&
                    (!shape || i.shape === shape) &&
                    (!max_width || i.width <= max_width) &&
                    (!max_depth || i.depth <= max_depth) &&
                    words.every((w) => i.text.toLowerCase().includes(w)),
            );
            return json({
                count: items.length,
                furniture: items.slice(0, 100).map(({ text: _text, ...i }) => i),
                ...(items.length > 100 ? { note: 'Only the first 100 are listed; narrow the search.' } : {}),
            });
        },
    );

    server.registerTool(
        'create_furniture',
        {
            title: 'Create furniture',
            description:
                "Makes a new piece of furniture for the user's Studio library: from a photo, product link or description they shared, or when search_furniture finds nothing close enough for a plan (a client's own sideboard, a particular designer chair). It is drawn as the shape you choose, at its real size, in its colour and finish, and everyone using the planner can place it. Returns its type for place_furniture, and the Studio page where the user sees it.",
            inputSchema: {
                ...pieceFields,
                finish: pieceFields.finish.optional(),
                accent_color: pieceFields.accent_color.optional(),
                material: pieceFields.material.optional(),
            },
        },
        (args) => {
            const piece = createStudioFurniture(userId, {
                name: args.name,
                category: args.category,
                shape: args.shape,
                width: args.width,
                depth: args.depth,
                color: args.color.toLowerCase(),
                against_wall: args.stands_against_wall,
                material: args.material?.trim() ?? '',
                swatch: null,
                finish: args.finish ?? null,
                accent_color: args.finish ? (args.accent_color?.toLowerCase() ?? null) : null,
                thumbnail: null,
                photo: null,
            });
            return json(studioResult({ ...piece, user_id: userId }));
        },
    );

    server.registerTool(
        'update_furniture',
        {
            title: 'Update furniture',
            description:
                'Corrects a Studio piece the user made: give only what changes (size, colour, finish, name, …). Plans that use it are redrawn with the change. Only its maker can change a piece; pieces from the built-in catalogue cannot be changed.',
            inputSchema: {
                type: z
                    .string()
                    .describe(`The piece's type from create_furniture or search_furniture, "${STUDIO_TYPE_PREFIX}…"`),
                ...(Object.fromEntries(Object.entries(pieceFields).map(([k, v]) => [k, v.optional()])) as {
                    [K in keyof typeof pieceFields]: z.ZodOptional<(typeof pieceFields)[K]>;
                }),
            },
            annotations: { idempotentHint: true },
        },
        ({ type, ...changes }) => {
            const id = type.startsWith(STUDIO_TYPE_PREFIX) ? type.slice(STUDIO_TYPE_PREFIX.length) : type;
            const piece = getStudioFurniture(id);
            if (!piece || piece.deleted) {
                return fail(
                    type.startsWith(STUDIO_TYPE_PREFIX)
                        ? 'Studio piece not found'
                        : 'Only Studio pieces can be changed, not the built-in catalogue. Make a new piece with create_furniture instead.',
                );
            }
            if (piece.user_id !== userId && findUserById(userId)?.role !== 'admin') {
                return fail('Only its maker can change this piece. Make a new piece with create_furniture instead.');
            }
            const finish = changes.finish === undefined ? piece.finish : changes.finish;
            const accent = changes.accent_color === undefined ? piece.accent_color : changes.accent_color;
            const fields = {
                name: changes.name ?? piece.name,
                category: changes.category ?? piece.category,
                shape: changes.shape ?? piece.shape,
                width: changes.width ?? piece.width,
                depth: changes.depth ?? piece.depth,
                color: changes.color?.toLowerCase() ?? piece.color,
                against_wall: changes.stands_against_wall ?? piece.against_wall,
                material: changes.material?.trim() ?? piece.material,
                // A finish replaces a material sample cut from a photo.
                swatch: finish ? null : piece.swatch,
                finish,
                accent_color: finish ? (accent?.toLowerCase() ?? null) : null,
            };
            updateStudioFurniture(id, fields);
            return json(
                studioResult({
                    ...fields,
                    id,
                    user_id: piece.user_id,
                    deleted: false,
                    creator_name: piece.creator_name,
                }),
            );
        },
    );

    return server;
};
