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
    SHAPE_HEIGHT,
    STUDIO_TYPE_PREFIX,
    setStudioCatalog,
} from '../../../shared/furniture';
import {
    type FurnitureModel,
    hqModelUrl,
    MAX_PARTS,
    type ModelPart,
    modelWarnings,
    PART_MATERIAL_DESCRIPTIONS,
    PART_MATERIALS,
    SHAPE_BODY_COLOR,
} from '../../../shared/furniture-models';
import { FURNITURE_NAMES } from '../../../shared/furniture-names';
import { FINISH_DESCRIPTIONS, FINISHES } from '../../../shared/materials';
import { readFileSync } from 'node:fs';
import path from 'node:path';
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
    countPlansUsing,
    createStudioFurniture,
    getStudioFurniture,
    getStudioPhoto,
    listStudioCatalog,
    listStudioFurniture,
    type StudioCatalogEntry,
    updateStudioFurniture,
    updateStudioModel,
} from '../db/data/studioFurniture';
import { findUserById } from '../db/data/users';
import { applyOperations, EditError, operationSchema } from './planEdits';
import { GlbError, readGlb } from './glb';
import { createUploadTicket, modelsDir, removeHqModel, sizeWarnings, studioPieceHeight } from './hqModels';
import { meshPreviewPng, modelPreviewPng } from './modelPreview';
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

Furniture in 3D: the editor has a 3D view, where a Studio piece is drawn as the usual model of its shape unless it has a model of its own. When you make a piece for the Studio, also give it a model: pass height (cm) and model, a list of simple parts (boxes, cylinders, spheres) that together look like the real piece. Work out its proportions from what the user shared: a dining chair is four legs, a seat and a back; a sideboard a plinth or legs, a body and handles; a floor lamp a base, a stem and a shade. Use about 5 to 30 parts: enough to recognise the piece, not every screw. Every part is a box with its centre at x (across the width, 0 in the middle) and y (back to front: negative is the back, positive the front), its bottom at z above the floor, sized w × d × h; a cylinder or sphere fills its box. Keep every part within ±width/2 and ±depth/2 and below the height, let parts touch (legs reach up to the seat, the seat rests on the legs), and give most parts material body (the piece's colour and finish). The result says what looks wrong (parts floating or sticking out) and shows a picture of the model from the front, the right side and above: look at it, and when it does not look like the piece, correct it with update_furniture.

Heights: plans have wall, door, window sill and window top heights (get_plan lists them as heights) that the 3D view builds with. Change them for the whole plan with the edit_plan operation set_heights, or for one wall, door, window or piece of furniture with its update operation.

Typical sizes: interior walls 10 cm thick, exterior walls 20 to 30 cm; doors 85 cm wide, windows 100 to 180 cm; keep at least 80 cm free to walk between furniture.

Every result carries a link (url) the user can open to see and change the plan in the editor. Share it with them. Deleting projects or plans cannot be undone: only do it when the user asked for it.`;

/** Added to the instructions for admins only: making high-quality models for the Studio. */
const ADMIN_INSTRUCTIONS = `

High-quality models (admins only): besides the quick model of simple parts, a Studio piece can have a high-quality model, a GLB file made in Blender, which every plan with the piece shows in the 3D view. The workflow: list_hq_model_queue lists the pieces without one (most used first). For a piece, prepare_hq_model gives everything known about it (its fields, its photo or its parts model, how it was described) and a one-time upload link. Find more about the real product on the web when you can (product pages, dimensions, materials, photos from several sides). Then build the model in Blender (with the Blender tools), following the conventions prepare_hq_model gives, export it and upload it with the Python it gives. Check the result with check_hq_model, which draws the model as the 3D view will show it, and fix and upload again when it looks wrong. remove_hq_model takes a model away.`;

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
    ...(p.height !== null ? { height: p.height } : {}),
    ...(p.model ? { model: p.model } : {}),
    ...(p.hq_model ? { hqModel: hqModelUrl(p.hq_model) } : {}),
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

const part = z
    .object({
        type: z
            .enum(['box', 'cylinder', 'sphere'])
            .describe('A cylinder or sphere is the round shape that fills its box'),
        x: z
            .number()
            .finite()
            .describe('Centre across the width, cm; 0 is the middle, positive is to the right seen from the front'),
        y: z
            .number()
            .finite()
            .describe('Centre from back to front, cm; 0 is the middle, negative is the back, positive the front'),
        z: z.number().finite().describe('Bottom above the floor, cm; 0 stands on the floor'),
        w: z.number().positive().describe('Size across the width (x), cm'),
        d: z.number().positive().describe('Size from back to front (y), cm'),
        h: z.number().positive().describe('Size upwards (z), cm'),
        material: z.enum(PART_MATERIALS).describe(
            Object.entries(PART_MATERIAL_DESCRIPTIONS)
                .map(([k, v]) => `${k} = ${v}`)
                .join('; '),
        ),
        axis: z
            .enum(['x', 'y', 'z'])
            .optional()
            .describe(
                'Cylinders: the way they run; z (upright, the default) for legs and posts, x or y for rails and bolsters',
            ),
        taper: z
            .number()
            .gt(0)
            .lt(1)
            .optional()
            .describe(
                'Cylinders: the far end (the top, for upright ones) as a share of the size, e.g. 0.7 for a lamp shade or a tapered leg',
            ),
    })
    .describe('One part of the model');

const modelFields = {
    height: z.number().int().min(1).max(400).describe("Height of the piece's top above the floor, cm"),
    model: z
        .array(part)
        .min(1)
        .max(MAX_PARTS)
        .describe(
            `The piece in 3D as up to ${MAX_PARTS} simple parts, in the piece's own frame seen from its front: x across its width, y from back (negative) to front (positive), z up from the floor, all in cm. Use body for most parts.`,
        ),
};

type PartInput = z.infer<typeof part>;

/** A part as given, as stored: axis and taper only on cylinders, and only when given. */
const cleanPart = ({ axis, taper, ...rest }: PartInput): ModelPart => {
    const out: ModelPart = rest;
    if (rest.type === 'cylinder' && axis) out.axis = axis;
    if (rest.type === 'cylinder' && taper !== undefined) out.taper = taper;
    return out;
};

/** A model as stored: its parts with the size they were made for, so they stretch when the piece is resized. */
const storedModel = (parts: PartInput[], width: number, depth: number, height: number): FurnitureModel => ({
    width,
    depth,
    height: Math.max(height, 1),
    parts: parts.map(cleanPart),
});

/** The top of the highest part, in whole cm. */
const topOf = (parts: Pick<ModelPart, 'z' | 'h'>[]) => Math.ceil(Math.max(...parts.map((p) => p.z + p.h)));

/** How tall a piece is: its own height, else the top of its model, else the usual height of its shape. */
const pieceHeight = (p: Pick<StudioCatalogEntry, 'height' | 'model' | 'shape'>) =>
    p.height ?? p.model?.height ?? SHAPE_HEIGHT[p.shape as FurnitureShape];

/** A tool result for a piece: its fields as JSON, and a picture of its model when it has one. */
const pieceResult = (p: StudioCatalogEntry, extra: Record<string, unknown> = {}): CallToolResult => {
    const result = json({
        ...studioResult(p),
        ...(p.model
            ? {
                  model_parts: p.model.parts.length,
                  model_warnings: modelWarnings(p.model),
                  model_picture:
                      'Attached: the model from the front, from its right side (its front to the right) and from above (its front at the bottom). The dashed box is its size.',
              }
            : { model: 'none: it is drawn as the usual model of its shape. Give it one with update_furniture.' }),
        ...extra,
    });
    if (!p.model) return result;
    const png = modelPreviewPng(p.model, p.color ?? SHAPE_BODY_COLOR[p.shape as FurnitureShape]);
    return { content: [...result.content, { type: 'image', data: png.toString('base64'), mimeType: 'image/png' }] };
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
    height: pieceHeight(p),
    high_quality_model: p.hq_model_info
        ? {
              ...p.hq_model_info,
              note: 'The 3D view draws this model (made by an admin) in place of the model of parts.',
          }
        : null,
    studio_url: `${appUrl()}/dashboard/studio`,
});

export const buildMcpServer = (userId: string) => {
    const isAdmin = () => findUserById(userId)?.role === 'admin';
    const admin = isAdmin();
    const server = new McpServer(
        { name: 'interior-planner', version: '1.0.0' },
        { instructions: admin ? INSTRUCTIONS + ADMIN_INSTRUCTIONS : INSTRUCTIONS },
    );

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
                "Makes a new piece of furniture for the user's Studio library: from a photo, product link or description they shared, or when search_furniture finds nothing close enough for a plan (a client's own sideboard, a particular designer chair). On the plan it is drawn as the shape you choose, at its real size, in its colour and finish; in the 3D view as its model (give it height and model). Everyone using the planner can place it. Returns its type for place_furniture, the Studio page where the user sees it, and a picture of its model with anything that looks wrong.",
            inputSchema: {
                ...pieceFields,
                finish: pieceFields.finish.optional(),
                accent_color: pieceFields.accent_color.optional(),
                material: pieceFields.material.optional(),
                height: modelFields.height.optional(),
                model: modelFields.model.optional(),
            },
        },
        (args) => {
            const height = args.height ?? (args.model ? topOf(args.model) : null);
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
                height,
                model: args.model
                    ? storedModel(args.model, args.width, args.depth, height ?? SHAPE_HEIGHT[args.shape])
                    : null,
                thumbnail: null,
                photo: null,
            });
            return pieceResult({ ...piece, user_id: userId });
        },
    );

    server.registerTool(
        'get_furniture',
        {
            title: 'Get furniture',
            description:
                'A Studio piece in full: its fields, its height and its 3D model part by part, with a picture of the model from the front, the right side and above. Use it before correcting a model with update_furniture.',
            inputSchema: {
                type: z
                    .string()
                    .describe(`The piece's type from create_furniture or search_furniture, "${STUDIO_TYPE_PREFIX}…"`),
            },
            annotations: { readOnlyHint: true },
        },
        ({ type }) => {
            const id = type.startsWith(STUDIO_TYPE_PREFIX) ? type.slice(STUDIO_TYPE_PREFIX.length) : type;
            const piece = getStudioFurniture(id);
            if (!piece) {
                return fail(
                    type.startsWith(STUDIO_TYPE_PREFIX)
                        ? 'Studio piece not found'
                        : 'Only Studio pieces have a model of their own; the built-in catalogue is drawn by shape.',
                );
            }
            return pieceResult(piece, {
                ...(piece.model ? { model: piece.model } : {}),
                mine: piece.user_id === userId,
                ...(piece.deleted ? { removed_from_library: true } : {}),
            });
        },
    );

    server.registerTool(
        'update_furniture',
        {
            title: 'Update furniture',
            description:
                'Corrects a Studio piece the user made: give only what changes (size, colour, finish, name, height, model…). A new model replaces the whole model; a new size or height without a model stretches the model it has. Plans that use it are redrawn with the change. Only its maker can change a piece; pieces from the built-in catalogue cannot be changed.',
            inputSchema: {
                type: z
                    .string()
                    .describe(`The piece's type from create_furniture or search_furniture, "${STUDIO_TYPE_PREFIX}…"`),
                ...(Object.fromEntries(Object.entries(pieceFields).map(([k, v]) => [k, v.optional()])) as {
                    [K in keyof typeof pieceFields]: z.ZodOptional<(typeof pieceFields)[K]>;
                }),
                height: modelFields.height
                    .nullable()
                    .optional()
                    .describe('null: back to the usual height of its shape'),
                model: modelFields.model.nullable().optional().describe('null: back to the usual model of its shape'),
            },
            annotations: { idempotentHint: true },
        },
        ({ type, height: newHeight, model: newModel, ...changes }) => {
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
            // A new model is made for the piece's size now; without one, the model it has stretches.
            const height = newHeight === undefined ? piece.height : newHeight;
            let model = piece.model;
            if (newModel === null) model = null;
            else if (newModel) model = storedModel(newModel, fields.width, fields.depth, height ?? topOf(newModel));
            if (newHeight !== undefined || newModel !== undefined) updateStudioModel(id, { height, model });
            return pieceResult({
                ...fields,
                height,
                model,
                id,
                user_id: piece.user_id,
                deleted: false,
                creator_name: piece.creator_name,
                hq_model: piece.hq_model,
                hq_model_info: piece.hq_model_info,
            });
        },
    );

    if (admin) registerAdminTools(server, userId, isAdmin);

    return server;
};

// ---- High-quality models (admins only) ---------------------------------------------------------------

const pieceType = z.string().describe(`The piece's type, "${STUDIO_TYPE_PREFIX}…"`);
const pieceId = (type: string) => (type.startsWith(STUDIO_TYPE_PREFIX) ? type.slice(STUDIO_TYPE_PREFIX.length) : type);
const notAdmin = () => fail('Only admins can work on high-quality models.');

const image = (data: Buffer | string, mimeType: string) => ({
    type: 'image' as const,
    data: typeof data === 'string' ? data : data.toString('base64'),
    mimeType,
});

/** How a high-quality model must be made, so the 3D view places it right. */
const conventions = (p: { width: number; depth: number }, height: number) => [
    `Real size: ${p.width} cm wide (X), ${p.depth} cm deep (Y), ${height} cm high (Z). Model it at that size in metres (1 Blender unit = 1 m): ${p.width / 100} × ${p.depth / 100} × ${height / 100}. The 3D view stretches the model to the piece's size, so a wrong scale shows as a distorted piece.`,
    "Z up. Its front (the side you sit on, open, or look at) faces -Y, so Blender's Front view (numpad 1) shows the front. Against-the-wall pieces have their back towards +Y.",
    'Centred on the origin in X and Y, its lowest point at Z = 0 (standing on the floor). Apply all transforms (Ctrl+A) and modifiers before exporting.',
    'Materials: Principled BSDF with base colour, roughness and metallic (and normal maps where they help). Image textures are packed into the GLB; keep them at most 2048 px (1024 px is usually plenty), as JPEG or PNG.',
    'Keep it light for a plan full of furniture: aim for 20 000 to 100 000 triangles in total. Bevel edges a little (they catch the light); no hidden insides, no ground plane, cameras or lights.',
    'Only the piece itself: one object or a few, selected when exporting. Export as glTF Binary (.glb) without Draco compression.',
];

/** Python for Blender that exports the selected objects as GLB and uploads them. */
const uploadScript = (url: string) => `import bpy, os, tempfile, urllib.request, urllib.error

UPLOAD_URL = "${url}"
path = os.path.join(tempfile.gettempdir(), "studio-piece.glb")
# Exports the selected objects: select the finished piece first.
bpy.ops.export_scene.gltf(
    filepath=path, export_format="GLB", use_selection=True, export_apply=True, export_yup=True,
    export_draco_mesh_compression_enable=False, export_cameras=False, export_lights=False,
)
with open(path, "rb") as f:
    request = urllib.request.Request(UPLOAD_URL, data=f.read(), method="PUT",
                                     headers={"Content-Type": "model/gltf-binary"})
try:
    print(urllib.request.urlopen(request, timeout=120).read().decode())
except urllib.error.HTTPError as e:
    print("Upload failed:", e.code, e.read().decode())`;

const registerAdminTools = (server: McpServer, userId: string, isAdmin: () => boolean) => {
    server.registerTool(
        'list_hq_model_queue',
        {
            title: 'List pieces for high-quality models',
            description:
                'Admins only. Studio pieces still in the library that have no high-quality 3D model yet, the most used in plans first (with include_done, all pieces, with the models they have). Work on one with prepare_hq_model.',
            inputSchema: {
                include_done: z
                    .boolean()
                    .optional()
                    .describe('Also list pieces that already have a high-quality model'),
            },
            annotations: { readOnlyHint: true },
        },
        ({ include_done }) => {
            if (!isAdmin()) return notAdmin();
            const pieces = listStudioFurniture()
                .filter((p) => !p.deleted && (include_done || !p.hq_model))
                .map((p) => ({
                    type: `${STUDIO_TYPE_PREFIX}${p.id}`,
                    name: p.name,
                    category: p.category,
                    shape: p.shape,
                    size_cm: { width: p.width, depth: p.depth, height: studioPieceHeight(p) },
                    material: p.material,
                    color: p.color,
                    finish: p.finish,
                    made_by: p.creator_name,
                    made_at: new Date(p.created_at * 1000).toISOString().slice(0, 10),
                    used_in_plans: countPlansUsing(`${STUDIO_TYPE_PREFIX}${p.id}`),
                    has_photo: p.thumbnail !== null,
                    has_parts_model: p.model !== null,
                    high_quality_model: p.hq_model_info,
                }))
                .sort((a, b) => b.used_in_plans - a.used_in_plans);
            return json({ count: pieces.length, pieces });
        },
    );

    server.registerTool(
        'prepare_hq_model',
        {
            title: 'Prepare a high-quality model',
            description:
                "Admins only. Everything known about a Studio piece for building its high-quality 3D model in Blender: its fields, the photo it was made from (old pieces) or a picture of its model of parts, the conventions the model must follow, and a one-time upload link (valid an hour) with the Python that exports the selection from Blender and uploads it. Search the web for the real product too. Uploading replaces the piece's high-quality model, if it has one.",
            inputSchema: { type: pieceType },
        },
        ({ type }) => {
            if (!isAdmin()) return notAdmin();
            const id = pieceId(type);
            const piece = getStudioFurniture(id);
            if (!piece) return fail('Studio piece not found');
            const height = studioPieceHeight(piece);
            const { token, expiresInMinutes } = createUploadTicket(id, userId);
            const url = `${appUrl()}/api/studio/hq-models/${token}`;
            const photo = getStudioPhoto(id);
            const brief = {
                piece: {
                    ...studioResult(piece),
                    made_by: piece.creator_name,
                    used_in_plans: countPlansUsing(`${STUDIO_TYPE_PREFIX}${id}`),
                    ...(piece.model ? { parts_model: piece.model } : {}),
                },
                about_it:
                    'This is all the Studio knows: a name, a size and a material from whoever made it. Search the web for the real product (its name, maker, materials, dimensions, photos from several sides) before modelling.',
                attached: [
                    ...(photo ? ['the photo the piece was made from'] : []),
                    ...(piece.model
                        ? [
                              'its quick model of simple parts from the front, its right side and above: the proportions to match',
                          ]
                        : []),
                ],
                conventions: conventions(piece, height),
                upload: {
                    url,
                    method: 'PUT, the GLB file as the body',
                    expires_in_minutes: expiresInMinutes,
                    blender_python: uploadScript(url),
                    after: 'The upload answers with the size it measured and warnings. Then call check_hq_model to see the model as the 3D view shows it.',
                },
            };
            const content: CallToolResult['content'] = [{ type: 'text', text: JSON.stringify(brief, null, 2) }];
            const jpeg = photo?.match(/^data:image\/jpeg;base64,(.+)$/)?.[1];
            if (jpeg) content.push(image(jpeg, 'image/jpeg'));
            if (piece.model) {
                content.push(
                    image(
                        modelPreviewPng(piece.model, piece.color ?? SHAPE_BODY_COLOR[piece.shape as FurnitureShape]),
                        'image/png',
                    ),
                );
            }
            return { content };
        },
    );

    server.registerTool(
        'check_hq_model',
        {
            title: 'Check a high-quality model',
            description:
                "Admins only. A piece's uploaded high-quality model as the 3D view draws it, fitted to the piece's size: from the front, its right side (its front to the right) and above (its front at the bottom), flat shaded in its materials' base colours (textures left out), with the size it was made at and warnings. Use it after every upload: is the front at the front, is it the right way up, are the proportions right?",
            inputSchema: { type: pieceType },
            annotations: { readOnlyHint: true },
        },
        ({ type }) => {
            if (!isAdmin()) return notAdmin();
            const piece = getStudioFurniture(pieceId(type));
            if (!piece) return fail('Studio piece not found');
            if (!piece.hq_model || !piece.hq_model_info) {
                return fail('This piece has no high-quality model yet. Make one with prepare_hq_model.');
            }
            const height = studioPieceHeight(piece);
            let mesh: ReturnType<typeof readGlb>;
            try {
                mesh = readGlb(readFileSync(path.join(modelsDir(), piece.hq_model)));
            } catch (err) {
                return fail(
                    err instanceof GlbError ? err.message : 'Its model file could not be read; upload it again.',
                );
            }
            return {
                content: [
                    {
                        type: 'text',
                        text: JSON.stringify(
                            {
                                type: `${STUDIO_TYPE_PREFIX}${piece.id}`,
                                name: piece.name,
                                piece_size_cm: { width: piece.width, depth: piece.depth, height },
                                model: piece.hq_model_info,
                                url: `${appUrl()}${hqModelUrl(piece.hq_model)}`,
                                warnings: sizeWarnings(piece.hq_model_info, {
                                    width: piece.width,
                                    depth: piece.depth,
                                    height,
                                }),
                                picture:
                                    'Attached: from the front, its right side (front to the right) and above (front at the bottom), fitted to the dashed size box.',
                            },
                            null,
                            2,
                        ),
                    },
                    image(meshPreviewPng(mesh, { width: piece.width, depth: piece.depth, height }), 'image/png'),
                ],
            };
        },
    );

    server.registerTool(
        'remove_hq_model',
        {
            title: 'Remove a high-quality model',
            description:
                "Admins only. Takes a piece's high-quality model away; the 3D view goes back to its model of parts. Only when the user asked for it.",
            inputSchema: { type: pieceType },
            annotations: { destructiveHint: true },
        },
        ({ type }) => {
            if (!isAdmin()) return notAdmin();
            const piece = getStudioFurniture(pieceId(type));
            if (!piece) return fail('Studio piece not found');
            if (!piece.hq_model) return fail('This piece has no high-quality model.');
            removeHqModel(piece.id);
            return json({ type: `${STUDIO_TYPE_PREFIX}${piece.id}`, name: piece.name, high_quality_model: null });
        },
    );
};
