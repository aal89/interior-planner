import { z } from 'zod';
import {
    asBuiltWall,
    asOpenEdge,
    builtWalls,
    add,
    angleFacing,
    DEFAULT_DOOR_WIDTH,
    DEFAULT_HEIGHTS,
    asSpiral,
    DEFAULT_SPIRAL,
    DEFAULT_SPIRAL_DIAMETER,
    MAX_SPIRAL_DIAMETER,
    MAX_SPIRAL_SWEEP,
    MIN_SPIRAL_DIAMETER,
    MIN_SPIRAL_SWEEP,
    DEFAULT_STAIR_LENGTH,
    DEFAULT_STAIR_WIDTH,
    DEFAULT_WALL_THICKNESS,
    DEFAULT_WINDOW_WIDTH,
    DOOR_DESIGNS,
    DOOR_STYLES,
    dist,
    endpointsAt,
    FLOOR_PATTERNS,
    type FloorPlan,
    type FurnitureItem,
    furnitureCorners,
    MAX_WALL_HEIGHT,
    MAX_WALL_THICKNESS,
    MIN_OPENING_WIDTH,
    MIN_WALL_THICKNESS,
    MAX_ROOM_NAME,
    NOTE_COLORS,
    type Note,
    newId,
    type RoomName,
    type Opening,
    offsetEndpoints,
    onFurniture,
    openingOverlaps,
    type PlanHeights,
    type Point,
    planHeights,
    projectOnSegment,
    pruneWalls,
    scale,
    setEndpoints,
    type Stair,
    stepsFor,
    sub,
    type Wall,
    WALL_FINISH_KINDS,
    withFinishPart,
    type WallSide,
    wallFrame,
    wallLength,
    wallMeasurements,
    WINDOW_COVERINGS,
    withoutOrphans,
} from '../../../shared/floor-plan';
import {
    RAILING_FILLINGS,
    RAILING_THICKNESS,
    type RailingFilling,
    STAIRWELL_SIDES,
    type StairwellSide,
} from '../../../shared/railing';
import {
    CANOPY_MATERIALS,
    type CanopyMaterial,
    CANOPY_ROOFS,
    canopyClearance,
    MAX_CANOPY_BEAMS,
    MAX_CANOPY_POSTS,
    MAX_CANOPY_SLOPE,
    MIN_CANOPY_BEAMS,
    MIN_CANOPY_HEIGHT,
    MIN_CANOPY_POSTS,
} from '../../../shared/canopy';
import {
    CATALOG,
    canBeBuiltIn,
    canopyOf,
    canopyPostItems,
    catalogItem,
    furnitureHeight,
    furnitureSpan,
    HEAD_HEIGHT,
    hangsOnWall,
    isCanopy,
    isRailing,
    isStairwell,
    railingOf,
    stairwellOf,
    stairwellSideNormal,
    stairwellType,
    isKnownType,
    placeFurniture,
    withDepth,
} from '../../../shared/furniture';
import { FURNITURE_NAMES } from '../../../shared/furniture-names';
import { stairEnds } from './stairEnds';
import { allRooms, clearOfWalls, FLUSH, roomAt, roomsAlong } from '../../../shared/rooms';

// Edits an MCP client makes to a plan, as a list of operations applied in order. They work in the
// plan's own terms (rooms, walls by id, furniture types) and use the editor's own geometry from
// shared/, so a sofa placed against a wall here sits exactly where dragging it there would put it.

/** A mistake in an operation, told to the AI model so it can correct it. Nothing is saved. */
export class EditError extends Error {}

// ---- Directions ----------------------------------------------------------------------------------
// The plan is seen from above with north up: x grows to the east (right), y to the south (down).

export const COMPASS = ['north', 'east', 'south', 'west'] as const;
export type Compass = (typeof COMPASS)[number];

/** Furniture angle that makes an item's front face each way (0° faces south). */
const FACING_ANGLE: Record<Compass, number> = { south: 0, west: 90, north: 180, east: 270 };
/** Stair angle for going up towards each way (0° goes east). */
const STAIR_ANGLE: Record<Compass, number> = { east: 0, south: 90, west: 180, north: 270 };

/** The compass direction of a vector, when it is (nearly) one of the four. */
export const compassOf = (v: Point): Compass | null => {
    const len = Math.hypot(v.x, v.y);
    if (len === 0) return null;
    const x = v.x / len;
    const y = v.y / len;
    if (y < -0.98) return 'north';
    if (y > 0.98) return 'south';
    if (x > 0.98) return 'east';
    if (x < -0.98) return 'west';
    return null;
};

/** The compass point a direction is closest to. */
export const nearestCompass = (v: Point): Compass =>
    Math.abs(v.x) > Math.abs(v.y) ? (v.x > 0 ? 'east' : 'west') : v.y > 0 ? 'south' : 'north';

/** Which way an item at this angle faces, when it is one of the four. */
export const facingOf = (angle: number): Compass | null => {
    const a = ((Math.round(angle) % 360) + 360) % 360;
    return (Object.entries(FACING_ANGLE).find(([, v]) => v === a)?.[0] as Compass | undefined) ?? null;
};

// ---- Operation schemas ---------------------------------------------------------------------------

const cm = z.number().finite();
const size = z.number().finite().positive();
const point = z.object({ x: cm, y: cm });
const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'a colour as #rrggbb');
const side = z.enum(['left', 'right']).describe('A wall side, as get_plan lists it for each wall.');
/** A height above the floor; null goes back to the plan's (or, for furniture, the usual) height. */
const height = z.number().min(0).max(MAX_WALL_HEIGHT);
const spec = z
    .object({
        name: z.string().max(100).optional(),
        brand: z.string().max(100).optional(),
        model: z.string().max(100).optional(),
        colour: z.string().max(100).optional(),
        notes: z.string().max(500).optional(),
    })
    .describe("What it actually is, for the client's item list and callouts");

const canopyFields = {
    width: size.min(50).max(2000).optional().describe('Along the wall or the front, cm'),
    depth: size.min(50).max(2000).optional().describe('From its back to its front, cm'),
    height: z
        .number()
        .min(MIN_CANOPY_HEIGHT)
        .max(MAX_WALL_HEIGHT)
        .optional()
        .describe('Top of the roof at its back, the high side, cm'),
    slope: z
        .number()
        .min(0)
        .max(MAX_CANOPY_SLOPE)
        .optional()
        .describe('Degrees the roof falls towards its front; 0 is flat'),
    roof: z.enum(CANOPY_ROOFS).optional().describe('glass, solid (closed) or slats (open laths)'),
    posts: z
        .number()
        .int()
        .min(MIN_CANOPY_POSTS)
        .max(MAX_CANOPY_POSTS)
        .optional()
        .describe('Posts in a row; default as many as its width needs'),
    beams: z
        .number()
        .int()
        .min(MIN_CANOPY_BEAMS)
        .max(MAX_CANOPY_BEAMS)
        .optional()
        .describe('Beams under the roof, from back to front; default as many as its width needs'),
    freestanding: z.boolean().optional().describe('Posts at the back too; false: its back rests on a wall'),
    frame_material: z.enum(CANOPY_MATERIALS).optional().describe('Of the posts and beams'),
    roof_material: z.enum(CANOPY_MATERIALS).optional().describe('Of a solid or slatted roof'),
};

const stepCount = z.number().int().min(2).max(60);
const spiralFields = {
    diameter: z
        .number()
        .min(MIN_SPIRAL_DIAMETER)
        .max(MAX_SPIRAL_DIAMETER)
        .optional()
        .describe(`Spiral only: across the whole stair, cm; default ${DEFAULT_SPIRAL_DIAMETER}, comfortable from 180`),
    winds: z
        .enum(['left', 'right'])
        .optional()
        .describe('Spiral only: the way it turns as you go up; right is clockwise from above. Default right'),
    sweep: z
        .number()
        .min(MIN_SPIRAL_SWEEP)
        .max(MAX_SPIRAL_SWEEP)
        .optional()
        .describe(
            'Spiral only: how far it winds from the first step to the last, in degrees; default 360, a full turn',
        ),
};

const railingFields = {
    filling: z
        .enum(RAILING_FILLINGS)
        .optional()
        .describe('Between the posts: bars (upright), glass, cables (steel) or solid (closed). Default bars'),
    material: z.enum(CANOPY_MATERIALS).optional().describe('Of the posts, handrail and bars. Default black'),
    height: z.number().min(30).max(250).optional().describe('Top of the railing, cm; default 100'),
};
const stairwellFields = {
    width: size.min(40).max(2000).optional().describe('From west to east when not turned, cm; round: its diameter'),
    depth: size.min(40).max(2000).optional().describe('From north to south when not turned, cm'),
    round: z.boolean().optional().describe('A round (or oval) opening, for a spiral stair'),
    railing_sides: z
        .array(z.enum(COMPASS))
        .max(4)
        .optional()
        .describe(
            'The sides with a railing (of a round opening: the quarter around that side). Leave out the side where the stair comes up',
        ),
    ...railingFields,
};

export const operationSchema = z.discriminatedUnion('op', [
    z
        .object({
            op: z.literal('add_room'),
            x: cm.describe('West edge of the floor inside the room'),
            y: cm.describe('North edge of the floor inside the room'),
            width: size.describe('Inside size from west to east'),
            depth: size.describe('Inside size from north to south'),
            wall_thickness: z.number().min(MIN_WALL_THICKNESS).max(MAX_WALL_THICKNESS).optional(),
            open_sides: z
                .array(z.enum(COMPASS))
                .optional()
                .describe(
                    'Sides without a wall, only an open edge exactly along the floor: for a canopy, veranda, carport or terrace, or a room open to the next',
                ),
        })
        .describe(
            'Four walls (or open edges, with open_sides) around a rectangle of floor. A side that lies exactly on an existing wall reuses it, so rooms can share walls: put the next room one wall thickness further.',
        ),
    z
        .object({
            op: z.literal('add_walls'),
            points: z.array(point).min(2).describe('Centre line of the walls, corner by corner'),
            closed: z.boolean().optional().describe('Also join the last point back to the first'),
            thickness: z.number().min(MIN_WALL_THICKNESS).max(MAX_WALL_THICKNESS).optional(),
            open: z
                .boolean()
                .optional()
                .describe('Open edges instead of walls: a boundary with nothing built on it, drawn dashed'),
        })
        .describe(
            'Walls along a line of points, joined at the corners; or, with open, open edges: they close off an area like walls do, so it can have a floor and a name, without a wall standing there (the open sides of a canopy, veranda, carport or terrace, or the line between an open kitchen and the living room). Start and end them on the walls they meet.',
        ),
    z
        .object({
            op: z.literal('move_wall'),
            wall_id: z.string(),
            dx: cm.describe('Shift east (negative: west)'),
            dy: cm.describe('Shift south (negative: north)'),
        })
        .describe('Shifts a wall. Walls joined to its ends stretch along, so rooms stay closed.'),
    z
        .object({
            op: z.literal('update_wall'),
            wall_id: z.string(),
            from: point.optional().describe('New position of its first end; joined walls follow'),
            to: point.optional().describe('New position of its second end; joined walls follow'),
            thickness: z.number().min(MIN_WALL_THICKNESS).max(MAX_WALL_THICKNESS).optional(),
            height: height
                .min(1)
                .nullable()
                .optional()
                .describe("Its own height in cm (a half wall, a kitchen bar); null: the plan's wall height"),
            open: z
                .boolean()
                .optional()
                .describe(
                    'true: make it an open edge, without a wall (its doors, windows and finishes go); false: build a wall on an open edge',
                ),
        })
        .describe(
            'Moves the ends of a wall or open edge, changes its thickness or height, or turns one into the other.',
        ),
    z
        .object({
            op: z.literal('add_opening'),
            kind: z.enum(['door', 'window']),
            wall_id: z.string(),
            offset: cm
                .optional()
                .describe("Distance from the wall's first end to the opening's centre; default the middle"),
            width: z.number().min(MIN_OPENING_WIDTH).optional().describe('Default 85 for doors, 120 for windows'),
            style: z.enum(DOOR_STYLES).optional().describe('Doors: how they open'),
            design: z
                .enum(DOOR_DESIGNS)
                .optional()
                .describe(
                    'Doors: what the leaf looks like: flush (smooth, the default), panelled, glazed (glass) or shoji (wooden lattice over paper)',
                ),
            covering: z
                .enum(WINDOW_COVERINGS)
                .optional()
                .describe('Windows: curtain, blinds or shoji (two sliding lattice-and-paper panels)'),
            opens_to: side
                .optional()
                .describe(
                    'Doors: the side the door swings or slides into (the room it opens into); windows: the side the covering hangs on. Default: the side facing a room.',
                ),
            hinge: z
                .enum(['first', 'second'])
                .optional()
                .describe("Doors: which of the wall's ends the hinge is nearer"),
            sill: height.optional().describe("Windows: height of the sill above the floor, cm; default the plan's"),
            head: height
                .optional()
                .describe("Height of the top of the door or window above the floor, cm; default the plan's"),
        })
        .describe('A door or window in a wall.'),
    z
        .object({
            op: z.literal('update_opening'),
            opening_id: z.string(),
            offset: cm.optional(),
            width: z.number().min(MIN_OPENING_WIDTH).optional(),
            style: z.enum(DOOR_STYLES).optional(),
            design: z.enum(DOOR_DESIGNS).optional(),
            covering: z.enum(WINDOW_COVERINGS).optional(),
            opens_to: side.optional(),
            hinge: z.enum(['first', 'second']).optional(),
            sill: height.nullable().optional().describe("Windows: sill height, cm; null: the plan's"),
            head: height.nullable().optional().describe("Height of its top, cm; null: the plan's"),
        })
        .describe('Changes a door or window.'),
    z
        .object({
            op: z.literal('place_furniture'),
            type: z.string().describe('A type from search_furniture'),
            x: cm.optional().describe('Centre, unless against_wall is given'),
            y: cm.optional(),
            against_wall: z
                .object({
                    wall_id: z.string(),
                    along: cm
                        .optional()
                        .describe("Distance from the wall's first end to the item's centre; default the middle"),
                    side: side
                        .optional()
                        .describe('Which side of the wall it stands on; default the side facing a room'),
                })
                .optional()
                .describe('Stand it with its back flush against this wall, facing into the room'),
            facing: z
                .enum(COMPASS)
                .optional()
                .describe('Which way its front faces (a sofa: where you look when seated)'),
            angle: cm
                .optional()
                .describe('Exact turn in degrees instead of facing: 0 faces south, 90 west, 180 north, 270 east'),
            width: size.optional().describe('Default: its usual size'),
            depth: size.optional(),
            color: hex.optional().describe('Paint for its body; default its natural look'),
            built_in: z.boolean().optional().describe('Cabinets, wardrobes and shelves: draw as fitted storage'),
            spec: spec.optional(),
            elevation: height
                .optional()
                .describe(
                    'How high its bottom is above the floor, cm: standing on something, or where the lower edge of a painting hangs. Default: on the floor; paintings at eye level',
                ),
            on_top_of: z
                .string()
                .optional()
                .describe(
                    "The id of furniture it stands on (a vase on a sideboard): its elevation becomes that piece's top, and without x and y it goes in its middle. Stacked things do not count as overlapping",
                ),
            snap: z
                .boolean()
                .optional()
                .describe('false: put it exactly at x, y with the facing or angle given, without moving it to a wall'),
        })
        .describe(
            'Places a piece of furniture. Items that stand against walls (sofas, beds, cabinets) placed by x and y with their back within about 25 cm of a wall move flush against it, like in the editor. With facing or angle given they keep that and only go against the wall behind them; without, they turn to face the room from the nearest wall. snap: false places it exactly.',
        ),
    z
        .object({
            op: z.literal('add_canopy'),
            kind: z
                .enum(['veranda', 'canopy', 'pergola'])
                .optional()
                .describe(
                    'What to start from: veranda (glass, sloped, against a wall), canopy (solid, freestanding) or pergola (flat slats, freestanding). Default: veranda with against_wall, else canopy',
                ),
            against_wall: z
                .object({
                    wall_id: z.string(),
                    along: cm
                        .optional()
                        .describe("Distance from the wall's first end to the canopy's centre; default the middle"),
                    side: side.optional().describe('Default: the outside'),
                })
                .optional()
                .describe('Put its high side (its back) flush against this wall'),
            x: cm.optional().describe('Centre, unless against_wall is given'),
            y: cm.optional(),
            facing: z.enum(COMPASS).optional().describe('Which way its front, the low side, faces; default south'),
            angle: cm.optional().describe('Exact turn in degrees instead of facing, as for furniture'),
            ...canopyFields,
        })
        .describe(
            'A canopy, veranda or pergola as one element: posts, beams and a sloped roof, all worked out from its size. Do not build one from separate beams and panels. It is only what is built: for a floor and a name under it, close the area off with open edges (add_room with open_sides).',
        ),
    z
        .object({
            op: z.literal('update_canopy'),
            canopy_id: z.string(),
            ...canopyFields,
            posts: canopyFields.posts.nullable().describe('null: as many as its width needs'),
            beams: canopyFields.beams.nullable().describe('null: as many as its width needs'),
        })
        .describe(
            'Changes a canopy; what you leave out stays, and every part adjusts to a new size. A canopy against a wall stays against it when its depth changes. Move or turn it with update_furniture.',
        ),
    z
        .object({
            op: z.literal('add_railing'),
            points: z
                .array(point)
                .min(2)
                .max(30)
                .describe('The line it follows, corner by corner; each stretch becomes a railing of its own'),
            ...railingFields,
        })
        .describe(
            'A railing or balustrade: along a landing, a mezzanine, a balcony or a terrace. Around a stairwell use add_stairwell, which has its own.',
        ),
    z
        .object({ op: z.literal('update_railing'), railing_id: z.string(), ...railingFields })
        .describe('Changes a railing. Move, turn or lengthen (width) it with update_furniture.'),
    z
        .object({
            op: z.literal('add_stairwell'),
            x: cm.describe('Centre'),
            y: cm,
            angle: cm.optional().describe('Turn in degrees, clockwise; default 0'),
            ...stairwellFields,
        })
        .describe(
            'A stairwell: an opening in an upper floor, over the stair of the floor below, with a railing around it. Without railing_sides every side that is not along a wall gets one. The stair itself belongs on the plan of the floor below: put the opening at the same x and y as that stair, and as large as its footprint.',
        ),
    z
        .object({ op: z.literal('update_stairwell'), stairwell_id: z.string(), ...stairwellFields })
        .describe('Changes a stairwell opening; what you leave out stays. Move or turn it with update_furniture.'),
    z
        .object({
            op: z.literal('update_furniture'),
            furniture_id: z.string(),
            type: z.string().optional().describe('Swap it for another type, keeping where it stands'),
            x: cm.optional(),
            y: cm.optional(),
            facing: z.enum(COMPASS).optional(),
            angle: cm.optional(),
            width: size.optional(),
            depth: size.optional(),
            color: hex.nullable().optional().describe('null: back to its natural look'),
            built_in: z.boolean().optional(),
            spec: spec.nullable().optional().describe('null removes it'),
            height: height.nullable().optional().describe('Its height in cm, for the 3D view; null: the usual height'),
            elevation: height
                .nullable()
                .optional()
                .describe('How high its bottom is above the floor, cm; null: on the floor (paintings: at eye level)'),
            on_top_of: z
                .string()
                .optional()
                .describe('The id of furniture it stands on: its elevation becomes its top'),
        })
        .describe('Moves, turns, resizes or restyles a piece of furniture. Exact: no snapping to walls.'),
    z
        .object({
            op: z.literal('set_floor'),
            at: point.describe('Any point inside the room'),
            color: hex.describe('Base colour; patterns are drawn in shades of it'),
            pattern: z
                .enum(FLOOR_PATTERNS)
                .optional()
                .describe('Default solid. tatami: 90 × 180 cm mats with dark cloth borders, rows staggered'),
            pattern_angle: z
                .union([z.literal(0), z.literal(90)])
                .optional()
                .describe('90 turns planks, parquet, herringbone, chevron and tatami'),
        })
        .describe(
            "Colours a room's floor, replacing any floor it had. The room or area must be closed off by walls or open edges.",
        ),
    z
        .object({
            op: z.literal('set_wall_finish'),
            wall_id: z.string(),
            side,
            kind: z.enum(WALL_FINISH_KINDS).nullable().describe('null removes the finish'),
            color: hex.optional(),
            room: z
                .number()
                .int()
                .positive()
                .optional()
                .describe(
                    'Only the part of this side that faces this room (its number in get_plan), for a wall that runs along several rooms',
                ),
            from: cm
                .optional()
                .describe("Only part of this side: from this many cm from the wall's first end (with to)"),
            to: cm.optional().describe("…to this many cm from the wall's first end"),
        })
        .describe(
            "Paint, wallpaper, panelling or tiles on one side of a wall: the whole side, or with room (or from and to) only part of it, drawn over the whole side's finish. A part with kind null takes away the part finishes there; without room or from and to, kind null clears the whole side, parts included.",
        ),
    z
        .object({
            op: z.literal('add_note'),
            text: z.string().min(1).max(500),
            at: point.describe('Where the text sits'),
            points_to: point.optional().describe('Draw a leader line from the text to this point'),
            furniture_id: z
                .string()
                .optional()
                .describe('Point the leader line at this item and keep pointing at it when it moves'),
            color: z.enum(NOTE_COLORS).optional(),
        })
        .describe('A handwritten remark for the client, optionally with a leader line to what it is about.'),
    z
        .object({
            op: z.literal('name_room'),
            room: z.number().int().positive().optional().describe('The room, by its number in get_plan'),
            at: point
                .optional()
                .describe(
                    "Where the name is written, inside the room; default the room's middle. Without room: names the room this point is in",
                ),
            name: z
                .string()
                .trim()
                .min(1)
                .max(MAX_ROOM_NAME)
                .nullable()
                .describe('The name, e.g. "Living room", "Bedroom 1", "Bathroom"; null removes it'),
        })
        .describe(
            'Names a room, written in it on the plan. Give room or at. A room has one name: naming it again renames it (and with at moves it). Names stay with the room as its walls move.',
        ),
    z
        .object({
            op: z.literal('update_note'),
            note_id: z.string(),
            text: z.string().min(1).max(500).optional(),
            color: z.enum(NOTE_COLORS).optional(),
        })
        .describe('Changes the text or colour of a note.'),
    z
        .object({
            op: z.literal('add_stair'),
            x: cm.describe('Centre of its footprint (a spiral stair: its pole)'),
            y: cm,
            shape: z
                .enum(['straight', 'spiral'])
                .optional()
                .describe(
                    'straight: a flight, with a quarter turn at its ends if asked (the default); spiral: around a pole',
                ),
            width: size.optional().describe('Straight: across the flight; default 90'),
            length: size.optional().describe('Straight: along the flight; default 300'),
            up_towards: z
                .enum(COMPASS)
                .optional()
                .describe('Which way you walk going up; spiral: which way you walk stepping onto it. Default north'),
            bottom_turn: z.enum(['none', 'left', 'right']).optional().describe('Straight only'),
            top_turn: z.enum(['none', 'left', 'right']).optional().describe('Straight only'),
            ...spiralFields,
            steps: stepCount.optional().describe('Default: what its size asks for'),
            open: z
                .boolean()
                .optional()
                .describe('An open stair: treads only, no risers between them. Default false: closed'),
        })
        .describe('A stair, straight or spiral. The result says where one steps on and off it.'),
    z
        .object({
            op: z.literal('update_stair'),
            stair_id: z.string(),
            x: cm.optional().describe('New centre'),
            y: cm.optional(),
            shape: z
                .enum(['straight', 'spiral'])
                .optional()
                .describe('Turns it into the other kind, at its default size'),
            width: size.optional(),
            length: size.optional(),
            up_towards: z.enum(COMPASS).optional(),
            bottom_turn: z.enum(['none', 'left', 'right']).optional(),
            top_turn: z.enum(['none', 'left', 'right']).optional(),
            ...spiralFields,
            steps: stepCount.optional().describe('Kept when left out, unless its size or shape changes'),
            open: z.boolean().optional().describe('true: an open stair (treads only); false: closed (with risers)'),
        })
        .describe('Changes a stair; what you leave out stays.'),
    z
        .object({
            op: z.literal('set_heights'),
            walls: height.min(1).optional().describe(`Floor to ceiling, cm; default ${DEFAULT_HEIGHTS.wall}`),
            door_tops: height.min(1).optional().describe(`Top of doorways, cm; default ${DEFAULT_HEIGHTS.door}`),
            window_sills: height.optional().describe(`Bottom of windows, cm; default ${DEFAULT_HEIGHTS.windowSill}`),
            window_tops: height.min(1).optional().describe(`Top of windows, cm; default ${DEFAULT_HEIGHTS.windowHead}`),
        })
        .describe(
            'Sets the heights the 3D view builds the whole plan with. Single walls, doors, windows and furniture can have their own (their update operations).',
        ),
    z
        .object({
            op: z.literal('delete'),
            ids: z.array(z.string()).min(1),
        })
        .describe(
            'Removes walls (with their doors and windows), doors, windows, furniture, stairs, notes, floors or room names by id.',
        ),
]);

export type Operation = z.infer<typeof operationSchema>;

// ---- Helpers -------------------------------------------------------------------------------------

const round = (v: number) => Math.round(v * 10) / 10;

/** The furniture's name: a Studio piece's own, else the catalogue's English one. */
const furnitureLabel = (type: string) => catalogItem(type).name ?? FURNITURE_NAMES.en[type] ?? type;
/** What a placed item is called: the name the user gave it, else its type's. */
export const itemLabel = (f: FurnitureItem) => f.spec?.name?.trim() || furnitureLabel(f.type);
const where = (f: FurnitureItem) => `${f.id} (${itemLabel(f)} at ${round(f.x)}, ${round(f.y)})`;
const roundPoint = (p: Point): Point => ({ x: round(p.x), y: round(p.y) });

const wallById = (plan: FloorPlan, id: string): Wall => {
    const wall = plan.walls.find((w) => w.id === id);
    if (!wall) throw new EditError(`There is no wall ${id}. get_plan lists the walls.`);
    return wall;
};

const furnitureById = (plan: FloorPlan, id: string): FurnitureItem => {
    const item = plan.furniture.find((f) => f.id === id);
    if (!item) throw new EditError(`There is no furniture ${id}. get_plan lists the furniture.`);
    return item;
};

/** A wall something is put in, on or against, which an open edge cannot take. */
const builtWallById = (plan: FloorPlan, id: string): Wall => {
    const wall = wallById(plan, id);
    if (wall.open)
        throw new EditError(`${id} is an open edge: there is no wall there. update_wall with open: false builds one.`);
    return wall;
};

/** The unit normal pointing out of a wall's side. */
export const sideNormal = (wall: Wall, s: 'left' | 'right'): Point => {
    const { n } = wallFrame(wall);
    return s === 'left' ? n : scale(n, -1);
};

/** Whether a wall's side lies along a room (anywhere along it) rather than only the outside. */
const facesRoom = (plan: FloorPlan, wall: Wall, s: WallSide) =>
    roomsAlong(wall, s, allRooms(builtWalls(plan.walls))).length > 0;

/** The side to use when none was given: the one facing a room, else the left. */
const roomSide = (plan: FloorPlan, wall: Wall): 'left' | 'right' =>
    !facesRoom(plan, wall, 'left') && facesRoom(plan, wall, 'right') ? 'right' : 'left';

/**
 * Whether an existing wall already stands where a new room wants its side a–b: running its whole
 * length, with the side's centre line inside the wall. A room put against a thicker wall then
 * shares it instead of getting a second wall inside the first.
 */
const coversSide = (w: Wall, a: Point, b: Point, half: number) => {
    const reach = Math.max(1, w.thickness / 2 - half + 1);
    return [a, b].every((p) => dist(projectOnSegment(p, w.a, w.b).point, p) <= reach);
};

/** Two items' footprints overlap (separating axis test on their rectangles). */
const overlaps = (a: FurnitureItem, b: FurnitureItem) => {
    const pa = furnitureCorners(a);
    const pb = furnitureCorners(b);
    for (const poly of [pa, pb]) {
        for (let i = 0; i < poly.length; i++) {
            const e = sub(poly[(i + 1) % poly.length] as Point, poly[i] as Point);
            const axis = { x: -e.y, y: e.x };
            const project = (ps: Point[]) => ps.map((p) => p.x * axis.x + p.y * axis.y);
            const ra = project(pa);
            const rb = project(pb);
            if (Math.max(...ra) <= Math.min(...rb) + 1 || Math.max(...rb) <= Math.min(...ra) + 1) return false;
        }
    }
    return true;
};

const angleFrom = (op: { facing?: Compass | undefined; angle?: number | undefined }): number | undefined =>
    op.angle !== undefined ? ((op.angle % 360) + 360) % 360 : op.facing ? FACING_ANGLE[op.facing] : undefined;

const checkType = (type: string) => {
    if (isKnownType(type)) return;
    const word = type.toLowerCase();
    const close = CATALOG.map((c) => c.type)
        .filter((t) => t.toLowerCase().includes(word) || word.includes(t.toLowerCase()))
        .slice(0, 6);
    const hint = close.length > 0 ? ` (did you mean ${close.join(', ')}?)` : '';
    throw new EditError(
        `There is no furniture type "${type}"${hint}. Use search_furniture to find one, or create_furniture.`,
    );
};

/** Warnings worth telling the model about a placed item: overlaps, standing outside every room. */
const placementWarnings = (plan: FloorPlan, item: FurnitureItem): string[] => {
    const warnings: string[] = [];
    const entry = catalogItem(item.type);
    const hangs = hangsOnWall(entry.shape);
    if (!entry.flat) {
        // Only things that also meet in height: a vase on a sideboard or a painting above it is fine.
        const meet = (o: FurnitureItem, p: FurnitureItem) => {
            const span = furnitureSpan(p);
            const s = furnitureSpan(o);
            return Math.min(s.top, span.top) - Math.max(s.bottom, span.bottom) > 1;
        };
        // Things stand under a canopy: only its posts are in the way.
        const solid = (f: FurnitureItem) => (isCanopy(f) ? canopyPostItems(f) : [f]);
        const hit = plan.furniture.filter(
            (o) =>
                o.id !== item.id &&
                !catalogItem(o.type).flat &&
                // Railings meet in a post.
                !(isRailing(o) && isRailing(item)) &&
                solid(o).some((p) => solid(item).some((q) => meet(p, q) && overlaps(p, q))),
        );
        if (hit.length > 0)
            warnings.push(
                `${isCanopy(item) ? 'A post of ' : ''}${where(item)} overlaps ${hit.map((o) => (isCanopy(o) ? `a post of ${where(o)}` : where(o))).join(', ')}`,
            );
    }
    // Nothing stands over an opening in the floor, but the railing along it and what hangs there may.
    const onFloor = (f: FurnitureItem) => !isRailing(f) && !isCanopy(f) && furnitureSpan(f).bottom < 1;
    const wells = plan.furniture.filter((o) => o.id !== item.id && isStairwell(o) && overlaps(o, item));
    if (isStairwell(item)) {
        const over = plan.furniture.filter(
            (o) => o.id !== item.id && !isStairwell(o) && onFloor(o) && overlaps(o, item),
        );
        if (over.length > 0)
            warnings.push(`${where(item)} is under ${over.map(where).join(', ')}: move what stands there`);
        if (STAIRWELL_SIDES.every((s) => stairwellOf(item).railed.includes(s) || alongWall(plan, item, s)))
            warnings.push(
                `${where(item)} is closed on every side by a railing or a wall: leave the side where the stair comes up out of railing_sides`,
            );
    } else if (wells.length > 0 && onFloor(item))
        warnings.push(`${where(item)} stands over ${wells.map(where).join(', ')}, an opening in the floor`);
    if (isCanopy(item)) {
        const { front } = canopyClearance(canopyOf(item), item.width, item.depth, furnitureHeight(item));
        if (front < HEAD_HEIGHT)
            warnings.push(
                `${where(item)} leaves only ${round(front)} cm under the beam along its front: make it higher, or its slope or depth less`,
            );
        return warnings;
    }
    if (plan.walls.length > 0) {
        const centre = { x: item.x, y: item.y };
        // Standing across an open edge between two rooms is fine; under a canopy, its open edges count.
        const built = builtWalls(plan.walls);
        const indoors = built.length === 0 ? 'open' : roomAt(built, clearOfWalls(centre, built), false);
        const walls = indoors === 'open' ? plan.walls : built;
        const region = indoors === 'open' ? roomAt(walls, clearOfWalls(centre, walls), false) : indoors;
        if (region === null && indoors === 'open') warnings.push(`${item.id} has its centre on an open edge`);
        else if (region === null) warnings.push(`${item.id} has its centre inside a wall`);
        else if (region === 'open') {
            // Out under a canopy is as good a place as a room.
            const covered = plan.furniture.some((f) => isCanopy(f) && onFurniture(centre, f, 0));
            if (!covered) warnings.push(`${item.id} is not inside a closed room`);
        } else if (!entry.flat) {
            // Corners pulled in a little from each side, so standing flush against a wall or along an
            // open edge is not counted, however thin the item. A painting hangs with its back on the
            // wall: only its front counts, and it should be against one.
            const all = furnitureCorners(item);
            const inset = (size: number) => size - 2 * Math.min(FLUSH, size / 4);
            const pulledIn = furnitureCorners({ ...item, width: inset(item.width), depth: inset(item.depth) });
            const corners = hangs ? pulledIn.slice(2) : pulledIn;
            if (!corners.every((c) => region.contains(clearOfWalls(c, walls))))
                warnings.push(
                    indoors === 'open'
                        ? `${item.id} sticks out of its area, through a wall or over an open edge`
                        : `${item.id} sticks out of its room, through a wall`,
                );
            else if (hangs) {
                // A little behind the middle of its back should be in the wall.
                const behind = scale(sub(all[0]!, all[3]!), 1 / item.depth);
                const back = add(scale(add(all[0]!, all[1]!), 0.5), scale(behind, 3));
                if (region.contains(back))
                    warnings.push(`${item.id} hangs on no wall: put its back against one (against_wall)`);
            }
        }
    }
    return warnings;
};

// ---- Applying operations -------------------------------------------------------------------------

export type EditResult = {
    plan: FloorPlan;
    /** Per operation: what it made, by id. */
    results: Record<string, unknown>[];
    warnings: string[];
};

/**
 * Applies the operations in order. Throws an EditError (naming the operation) at the first that fails.
 * Furniture placed or changed is checked once all operations are done, against where everything
 * ended up, so moving two pieces apart in one edit gives no warning about where they stood before.
 */
export const applyOperations = (start: FloorPlan, operations: Operation[]): EditResult => {
    let plan = start;
    const results: Record<string, unknown>[] = [];
    const touched = new Set<string>();
    operations.forEach((op, index) => {
        try {
            const out = applyOne(plan, op);
            plan = withoutOrphans(out.plan);
            results.push({ op: op.op, ...out.result });
            for (const id of [out.furniture ?? []].flat()) touched.add(id);
        } catch (err) {
            if (err instanceof EditError) throw new EditError(`Operation ${index + 1} (${op.op}): ${err.message}`);
            throw err;
        }
    });
    const warnings = [...touched].flatMap((id) => {
        const item = plan.furniture.find((f) => f.id === id);
        return item ? placementWarnings(plan, item) : [];
    });
    return { plan, results, warnings: [...new Set(warnings)] };
};

type CanopyChanges = {
    [K in keyof typeof canopyFields]?: z.infer<(typeof canopyFields)[K]> | null;
};

/** A canopy with the choices given in an operation; null takes a number of posts or beams back to automatic. */
const withCanopy = (item: FurnitureItem, op: CanopyChanges): FurnitureItem => {
    const canopy = { ...canopyOf(item) };
    if (op.roof) canopy.roof = op.roof;
    if (typeof op.slope === 'number') canopy.slope = op.slope;
    if (typeof op.freestanding === 'boolean') canopy.freestanding = op.freestanding;
    if (op.frame_material) canopy.frame = op.frame_material;
    if (op.roof_material) canopy.roofing = op.roof_material;
    for (const key of ['posts', 'beams'] as const) {
        const value = op[key];
        if (value === null) delete canopy[key];
        else if (value !== undefined) canopy[key] = value;
    }
    const next: FurnitureItem = { ...item, canopy };
    if (op.width) next.width = op.width;
    if (op.depth) next.depth = op.depth;
    if (op.height) next.height = op.height;
    // Paint goes over the material: a new one shows.
    if (op.frame_material) delete next.color;
    return next;
};

const withRailing = (
    item: FurnitureItem,
    op: { filling?: RailingFilling | undefined; material?: CanopyMaterial | undefined; height?: number | undefined },
): FurnitureItem => {
    const was = railingOf(item);
    const next = { ...item, railing: { filling: op.filling ?? was.filling, material: op.material ?? was.material } };
    if (op.height) next.height = op.height;
    // Paint goes over the material: a new one shows.
    if (op.material) delete next.color;
    return next;
};

/** Whether a side of a stairwell lies along a wall, so nobody can fall in there. */
const alongWall = (plan: FloorPlan, item: FurnitureItem, side: StairwellSide) => {
    const n = stairwellSideNormal(item, side);
    const out = (side === 'left' || side === 'right' ? item.width : item.depth) / 2;
    const edge = add(item, scale(n, out));
    return plan.walls.some((w) => {
        if (w.open) return false;
        const { point: foot } = projectOnSegment(edge, w.a, w.b);
        return dist(foot, edge) < w.thickness / 2 + 15;
    });
};

/** What came of a canopy, to place things under it: where it stands, its posts, and the room under its beams. */
const canopyResult = (item: FurnitureItem) => {
    const { front, back } = canopyClearance(canopyOf(item), item.width, item.depth, furnitureHeight(item));
    return {
        x: item.x,
        y: item.y,
        facing: facingOf(item.angle),
        clear_height: { front: round(front), back: round(back) },
        posts_at: canopyPostItems(item).map(roundPoint),
    };
};

/** A stair with the choices given in an operation. Options of the other kind of stair are refused. */
const withStairOptions = (
    found: Stair,
    op: Omit<Extract<Operation, { op: 'update_stair' }>, 'op' | 'stair_id'>,
): Stair => {
    const isSpiral = op.shape ? op.shape === 'spiral' : found.spiral !== undefined;
    const wrong = isSpiral
        ? (['width', 'length', 'bottom_turn', 'top_turn'] as const).filter(
              (k) => op[k] !== undefined && op[k] !== 'none',
          )
        : (['diameter', 'winds', 'sweep'] as const).filter((k) => op[k] !== undefined);
    if (wrong.length > 0)
        throw new EditError(
            isSpiral
                ? `a spiral stair has no ${wrong.join(', ')}: give diameter, winds and sweep`
                : `${wrong.join(', ')} ${wrong.length === 1 ? 'is' : 'are'} for a spiral stair: pass shape: spiral`,
        );
    const { spiral, open, ...rest } = found;
    let next: Stair = rest;
    if (isSpiral) {
        const from = spiral ?? DEFAULT_SPIRAL;
        next = asSpiral(
            next,
            { winds: op.winds ?? from.winds, sweep: op.sweep ?? from.sweep },
            op.diameter ?? (spiral ? found.width : DEFAULT_SPIRAL_DIAMETER),
        );
    } else {
        if (spiral) next = { ...next, width: DEFAULT_STAIR_WIDTH, length: DEFAULT_STAIR_LENGTH };
        next = {
            ...next,
            width: op.width ?? next.width,
            length: op.length ?? next.length,
            bottomTurn: op.bottom_turn ?? next.bottomTurn,
            topTurn: op.top_turn ?? next.topTurn,
        };
    }
    if (op.up_towards) next.angle = STAIR_ANGLE[op.up_towards];
    next.x = op.x ?? next.x;
    next.y = op.y ?? next.y;
    if (op.open ?? open) next.open = true;
    const reshaped =
        next.width !== found.width ||
        next.length !== found.length ||
        next.bottomTurn !== found.bottomTurn ||
        next.topTurn !== found.topTurn ||
        next.spiral?.sweep !== spiral?.sweep;
    next.steps = op.steps ?? (reshaped ? stepsFor(next) : next.steps);
    return next;
};

/** One operation's outcome; `furniture` names a piece it placed or changed, to check at the end. */
type One = { plan: FloorPlan; result: Record<string, unknown>; furniture?: string | string[] };

const applyOne = (plan: FloorPlan, op: Operation): One => {
    switch (op.op) {
        case 'add_room': {
            const t = op.wall_thickness ?? DEFAULT_WALL_THICKNESS;
            // A wall stands around the floor; an open edge runs along it.
            const isOpen = (name: Compass) => op.open_sides?.includes(name) ?? false;
            const h = (name: Compass) => (isOpen(name) ? 0 : t / 2);
            const north = op.y - h('north');
            const east = op.x + op.width + h('east');
            const south = op.y + op.depth + h('south');
            const west = op.x - h('west');
            const nw = { x: west, y: north };
            const ne = { x: east, y: north };
            const se = { x: east, y: south };
            const sw = { x: west, y: south };
            const walls = [...plan.walls];
            const ids: Record<string, string> = {};
            for (const [name, a, b] of [
                ['north', nw, ne],
                ['east', ne, se],
                ['south', se, sw],
                ['west', sw, nw],
            ] as const) {
                const open = isOpen(name);
                // An open side is closed off by whatever is there; a wall is only shared with a wall.
                const shared = walls.find((w) => (open || !w.open) && coversSide(w, a, b, h(name)));
                if (shared) {
                    ids[name] = shared.id;
                    continue;
                }
                const built: Wall = { id: newId(), a, b, thickness: t };
                const wall = open ? asOpenEdge(built) : built;
                walls.push(wall);
                ids[name] = wall.id;
            }
            return { plan: { ...plan, walls }, result: { walls: ids } };
        }
        case 'add_walls': {
            const t = op.thickness ?? DEFAULT_WALL_THICKNESS;
            const pts = op.closed ? [...op.points, op.points[0] as Point] : op.points;
            const walls: Wall[] = [];
            for (let i = 0; i + 1 < pts.length; i++) {
                const a = pts[i] as Point;
                const b = pts[i + 1] as Point;
                if (dist(a, b) < 1) continue;
                const wall: Wall = { id: newId(), a, b, thickness: t };
                walls.push(op.open ? asOpenEdge(wall) : wall);
            }
            if (walls.length === 0) throw new EditError('the points are all in the same place');
            return { plan: { ...plan, walls: [...plan.walls, ...walls] }, result: { walls: walls.map((w) => w.id) } };
        }
        case 'move_wall': {
            const wall = wallById(plan, op.wall_id);
            const ends = [...endpointsAt(plan.walls, wall.a), ...endpointsAt(plan.walls, wall.b)];
            const walls = pruneWalls(offsetEndpoints(plan.walls, ends, { x: op.dx, y: op.dy }));
            return { plan: { ...plan, walls }, result: { wall: wall.id } };
        }
        case 'update_wall': {
            const wall = wallById(plan, op.wall_id);
            let walls = plan.walls;
            const open = op.open ?? wall.open === true;
            if (open && (op.thickness !== undefined || typeof op.height === 'number'))
                throw new EditError('an open edge has no thickness or height; open: false builds a wall on it');
            const removed =
                open && !wall.open ? plan.openings.filter((o) => o.wallId === wall.id).map((o) => o.id) : [];
            if (op.open !== undefined)
                walls = walls.map((w) =>
                    w.id !== wall.id ? w : open ? asOpenEdge(w) : asBuiltWall(w, DEFAULT_WALL_THICKNESS),
                );
            if (op.from) walls = setEndpoints(walls, endpointsAt(walls, wall.a), op.from);
            if (op.to) walls = setEndpoints(walls, endpointsAt(walls, wall.b), op.to);
            if (op.thickness !== undefined) {
                const thickness = op.thickness;
                walls = walls.map((w) => (w.id === wall.id ? { ...w, thickness } : w));
            }
            if (op.height !== undefined) {
                const own = op.height;
                walls = walls.map((w) => {
                    if (w.id !== wall.id) return w;
                    const { height: _old, ...rest } = w;
                    return own === null ? rest : { ...rest, height: own };
                });
            }
            const moved = walls.find((w) => w.id === wall.id);
            if (!moved || wallLength(moved) < 1) throw new EditError('the wall would have no length');
            return {
                plan: { ...plan, walls: pruneWalls(walls) },
                result: { wall: wall.id, ...(removed.length > 0 ? { removed_openings: removed } : {}) },
            };
        }
        case 'add_opening': {
            const wall = builtWallById(plan, op.wall_id);
            const len = wallLength(wall);
            const width = op.width ?? (op.kind === 'door' ? DEFAULT_DOOR_WIDTH : DEFAULT_WINDOW_WIDTH);
            if (width > len)
                throw new EditError(`a ${width} cm ${op.kind} does not fit in wall ${wall.id} (${round(len)} cm)`);
            const opening: Opening = {
                id: newId(),
                kind: op.kind,
                wallId: wall.id,
                offset: Math.min(Math.max(op.offset ?? len / 2, width / 2), len - width / 2),
                width,
                flip: (op.opens_to ?? roomSide(plan, wall)) === 'right',
                hingeEnd: op.hinge === 'second',
            };
            if (op.kind === 'door' && op.style && op.style !== 'swing') opening.style = op.style;
            if (op.kind === 'door' && op.design && op.design !== 'flush') opening.design = op.design;
            if (op.kind === 'window' && op.covering && op.covering !== 'none') opening.covering = op.covering;
            if (op.kind === 'window' && op.sill !== undefined) opening.sill = op.sill;
            if (op.head !== undefined) opening.head = op.head;
            if (openingOverlaps(opening, plan.openings, wall)) {
                const others = plan.openings
                    .filter((o) => o.wallId === wall.id)
                    .map((o) => `${o.id} at ${round(o.offset)}`);
                throw new EditError(`it would overlap another opening in wall ${wall.id} (${others.join(', ')})`);
            }
            return { plan: { ...plan, openings: [...plan.openings, opening] }, result: { opening: opening.id } };
        }
        case 'update_opening': {
            const found = plan.openings.find((o) => o.id === op.opening_id);
            if (!found) throw new EditError(`There is no door or window ${op.opening_id}.`);
            const wall = wallById(plan, found.wallId);
            const next: Opening = { ...found };
            if (op.width !== undefined) next.width = op.width;
            if (op.offset !== undefined) next.offset = op.offset;
            const len = wallLength(wall);
            if (next.width > len) throw new EditError(`it does not fit in wall ${wall.id} (${round(len)} cm)`);
            next.offset = Math.min(Math.max(next.offset, next.width / 2), len - next.width / 2);
            if (op.opens_to) next.flip = op.opens_to === 'right';
            if (op.hinge) next.hingeEnd = op.hinge === 'second';
            if (op.style && next.kind === 'door') {
                if (op.style === 'swing') delete next.style;
                else next.style = op.style;
            }
            if (op.design && next.kind === 'door') {
                if (op.design === 'flush') delete next.design;
                else next.design = op.design;
            }
            if (op.covering && next.kind === 'window') {
                if (op.covering === 'none') delete next.covering;
                else next.covering = op.covering;
            }
            if (op.sill === null) delete next.sill;
            else if (op.sill !== undefined && next.kind === 'window') next.sill = op.sill;
            if (op.head === null) delete next.head;
            else if (op.head !== undefined) next.head = op.head;
            if (openingOverlaps(next, plan.openings, wall)) throw new EditError('it would overlap another opening');
            return {
                plan: { ...plan, openings: plan.openings.map((o) => (o.id === next.id ? next : o)) },
                result: { opening: next.id },
            };
        }
        case 'place_furniture': {
            checkType(op.type);
            const entry = catalogItem(op.type);
            const width = op.width ?? entry.width;
            const depth = op.depth ?? entry.depth;
            const base: Omit<FurnitureItem, 'x' | 'y' | 'angle'> = { id: newId(), type: op.type, width, depth };
            const under = op.on_top_of !== undefined ? furnitureById(plan, op.on_top_of) : undefined;
            if (under && op.elevation !== undefined) throw new EditError('give elevation or on_top_of, not both');
            const elevation = under ? furnitureSpan(under).top : op.elevation;
            if (elevation) base.elevation = elevation;
            let item: FurnitureItem;
            if (op.against_wall) {
                const wall = builtWallById(plan, op.against_wall.wall_id);
                const { len, d, half } = wallFrame(wall);
                const s = op.against_wall.side ?? roomSide(plan, wall);
                const out = sideNormal(wall, s);
                const along = Math.min(
                    Math.max(op.against_wall.along ?? len / 2, width / 2),
                    Math.max(width / 2, len - width / 2),
                );
                const centre = add(add(wall.a, scale(d, along)), scale(out, half + depth / 2));
                item = { ...base, ...roundPoint(centre), angle: angleFacing(out) };
            } else if (under && op.x === undefined && op.y === undefined) {
                item = { ...base, x: under.x, y: under.y, angle: angleFrom(op) ?? under.angle };
            } else {
                if (op.x === undefined || op.y === undefined) throw new EditError('give x and y, or against_wall');
                const given = angleFrom(op);
                item = { ...base, x: op.x, y: op.y, angle: given ?? 0 };
                // Like dropping it in the editor: things that stand against walls go flush when close,
                // but a facing or angle that was asked for is kept: then only the wall behind counts.
                if (entry.againstWall && op.snap !== false) {
                    const { runs } = wallMeasurements(plan.walls);
                    item = placeFurniture(item, { x: op.x, y: op.y }, runs, true, plan.furniture, {
                        keepAngle: given !== undefined,
                    }).item;
                }
            }
            if (op.color) item.color = op.color;
            if (op.built_in && canBeBuiltIn(entry.shape)) item.builtIn = true;
            if (op.spec) item.spec = cleanSpec(op.spec);
            return {
                plan: { ...plan, furniture: [...plan.furniture, item] },
                result: {
                    furniture: item.id,
                    x: item.x,
                    y: item.y,
                    angle: item.angle,
                    facing: facingOf(item.angle),
                    ...(item.elevation ? { elevation: item.elevation } : {}),
                },
                furniture: item.id,
            };
        }
        case 'add_canopy': {
            const type = op.kind ?? (op.against_wall ? 'veranda' : 'canopy');
            const entry = catalogItem(type);
            const depth = op.depth ?? entry.depth;
            const width = op.width ?? entry.width;
            let spot: Pick<FurnitureItem, 'x' | 'y' | 'angle'>;
            if (op.against_wall) {
                if (op.x !== undefined || op.y !== undefined || op.facing || op.angle !== undefined)
                    throw new EditError('give against_wall, or x and y with a facing or angle, not both');
                const wall = builtWallById(plan, op.against_wall.wall_id);
                const { len, d, half } = wallFrame(wall);
                const out = sideNormal(
                    wall,
                    op.against_wall.side ?? (roomSide(plan, wall) === 'left' ? 'right' : 'left'),
                );
                const centre = add(
                    add(wall.a, scale(d, op.against_wall.along ?? len / 2)),
                    scale(out, half + depth / 2),
                );
                spot = { ...roundPoint(centre), angle: angleFacing(out) };
            } else {
                if (op.x === undefined || op.y === undefined) throw new EditError('give x and y, or against_wall');
                spot = { x: op.x, y: op.y, angle: angleFrom(op) ?? 0 };
            }
            const freestanding = op.freestanding ?? !op.against_wall;
            const base: FurnitureItem = { id: newId(), type, ...spot, width, depth };
            const item = withCanopy(base, { ...op, freestanding });
            return {
                plan: { ...plan, furniture: [...plan.furniture, item] },
                result: { canopy: item.id, ...canopyResult(item) },
                furniture: item.id,
            };
        }
        case 'update_canopy': {
            const found = furnitureById(plan, op.canopy_id);
            if (!isCanopy(found)) throw new EditError(`${where(found)} is not a canopy: use update_furniture.`);
            const changed = withCanopy(found, op);
            const deeper = withDepth({ ...changed, depth: found.depth }, changed.depth);
            const next = { ...deeper, ...roundPoint(deeper) };
            return {
                plan: { ...plan, furniture: plan.furniture.map((f) => (f.id === next.id ? next : f)) },
                result: { canopy: next.id, ...canopyResult(next) },
                furniture: next.id,
            };
        }
        case 'add_railing': {
            const line = op.points.filter((p, i) => i === 0 || dist(p, op.points[i - 1] as Point) >= 1);
            if (line.length < 2) throw new EditError('a railing needs two points that are apart');
            const items = line.slice(1).map((b, i): FurnitureItem => {
                // Stretches meet in one post, so each reaches half a post past a corner it shares.
                const a = line[i] as Point;
                const u = scale(sub(b, a), 1 / dist(a, b));
                const from = i > 0 ? sub(a, scale(u, RAILING_THICKNESS / 2)) : a;
                const to = i < line.length - 2 ? add(b, scale(u, RAILING_THICKNESS / 2)) : b;
                const base: FurnitureItem = {
                    id: newId(),
                    type: 'railing',
                    x: (from.x + to.x) / 2,
                    y: (from.y + to.y) / 2,
                    angle: ((Math.atan2(u.y, u.x) * 180) / Math.PI + 360) % 360,
                    width: dist(from, to),
                    depth: RAILING_THICKNESS,
                };
                return withRailing(base, op);
            });
            return {
                plan: { ...plan, furniture: [...plan.furniture, ...items] },
                result: { railings: items.map((f) => f.id) },
                furniture: items.map((f) => f.id),
            };
        }
        case 'update_railing': {
            const found = furnitureById(plan, op.railing_id);
            if (!isRailing(found)) throw new EditError(`${where(found)} is not a railing.`);
            const next = withRailing(found, op);
            return {
                plan: { ...plan, furniture: plan.furniture.map((f) => (f.id === next.id ? next : f)) },
                result: { railing: next.id },
                furniture: next.id,
            };
        }
        case 'add_stairwell':
        case 'update_stairwell': {
            const adding = op.op === 'add_stairwell';
            const type = stairwellType(op.round === true);
            const found: FurnitureItem = adding
                ? {
                      id: newId(),
                      type,
                      x: op.x,
                      y: op.y,
                      angle: angleFrom(op) ?? 0,
                      width: op.width ?? (op.round ? op.depth : undefined) ?? catalogItem(type).width,
                      depth: op.depth ?? (op.round ? op.width : undefined) ?? catalogItem(type).depth,
                  }
                : furnitureById(plan, op.stairwell_id);
            if (!isStairwell(found)) throw new EditError(`${where(found)} is not a stairwell opening.`);
            const next = { ...found };
            if (op.round !== undefined) next.type = stairwellType(op.round);
            if (op.width) next.width = op.width;
            if (op.depth) next.depth = op.depth;
            if (op.height) next.height = op.height;
            if (op.material) delete next.color;
            const well = stairwellOf(found);
            const sideTo = (c: Compass) => {
                const rad = ((STAIR_ANGLE[c] as number) * Math.PI) / 180;
                const towards = (side: StairwellSide) => {
                    const n = stairwellSideNormal(next, side);
                    return n.x * Math.cos(rad) + n.y * Math.sin(rad);
                };
                return STAIRWELL_SIDES.reduce((best, s) => (towards(s) > towards(best) + 1e-6 ? s : best));
            };
            next.stairwell = {
                round: op.round ?? well.round,
                railed: op.railing_sides
                    ? STAIRWELL_SIDES.filter((s) => op.railing_sides?.some((c) => sideTo(c) === s))
                    : adding
                      ? STAIRWELL_SIDES.filter((s) => !alongWall(plan, next, s))
                      : well.railed,
                railing: {
                    filling: op.filling ?? well.railing.filling,
                    material: op.material ?? well.railing.material,
                },
            };
            return {
                plan: {
                    ...plan,
                    furniture: adding
                        ? [...plan.furniture, next]
                        : plan.furniture.map((f) => (f.id === next.id ? next : f)),
                },
                result: {
                    stairwell: next.id,
                    railing_sides: next.stairwell.railed.map((s) => nearestCompass(stairwellSideNormal(next, s))),
                },
                furniture: next.id,
            };
        }
        case 'update_furniture': {
            const found = plan.furniture.find((f) => f.id === op.furniture_id);
            if (!found) throw new EditError(`There is no furniture ${op.furniture_id}.`);
            const next: FurnitureItem = { ...found };
            const dropped: string[] = [];
            if (op.type !== undefined && op.type !== found.type) {
                checkType(op.type);
                next.type = op.type;
                // A new kind of thing comes in its own size, colour and height unless they are given
                // too: what was set for the old piece rarely suits the new one.
                next.width = catalogItem(op.type).width;
                next.depth = catalogItem(op.type).depth;
                delete next.canopy;
                delete next.railing;
                delete next.stairwell;
                if (next.color && op.color === undefined) {
                    dropped.push(`its colour ${next.color}`);
                    delete next.color;
                }
                if (next.height !== undefined && op.height === undefined) {
                    dropped.push(`its own height of ${next.height} cm`);
                    delete next.height;
                }
                if (next.builtIn && !canBeBuiltIn(catalogItem(op.type).shape)) delete next.builtIn;
            }
            if (op.x !== undefined) next.x = op.x;
            if (op.y !== undefined) next.y = op.y;
            const angle = angleFrom(op);
            if (angle !== undefined) next.angle = angle;
            if (op.width !== undefined) next.width = op.width;
            if (op.depth !== undefined) next.depth = op.depth;
            if (op.color === null) delete next.color;
            else if (op.color) next.color = op.color;
            if (op.built_in === false) delete next.builtIn;
            else if (op.built_in && canBeBuiltIn(catalogItem(next.type).shape)) next.builtIn = true;
            if (op.spec === null) delete next.spec;
            else if (op.spec) next.spec = cleanSpec(op.spec);
            if (op.height === null) delete next.height;
            else if (op.height !== undefined) next.height = op.height;
            if (op.on_top_of !== undefined) {
                if (op.elevation !== undefined) throw new EditError('give elevation or on_top_of, not both');
                if (op.on_top_of === next.id) throw new EditError('it cannot stand on itself');
                next.elevation = furnitureSpan(furnitureById(plan, op.on_top_of)).top;
            } else if (op.elevation === null) delete next.elevation;
            else if (op.elevation !== undefined) next.elevation = op.elevation;
            if (next.elevation === 0) delete next.elevation;
            const others = plan.furniture.map((f) => (f.id === next.id ? next : f));
            return {
                plan: { ...plan, furniture: others },
                result: {
                    furniture: next.id,
                    ...(next.elevation ? { elevation: next.elevation } : {}),
                    ...(dropped.length > 0
                        ? {
                              note: `With the new type it lost ${dropped.join(' and ')}, ${dropped.length === 1 ? 'which was' : 'which were'} set for the old piece, so it shows as the new piece does. Pass color or height to set them anew.`,
                          }
                        : {}),
                },
                furniture: next.id,
            };
        }
        case 'set_floor': {
            const region = roomAt(plan.walls, op.at, false);
            if (region === null) throw new EditError('that point is inside a wall or on an open edge');
            if (region === 'open')
                throw new EditError('that point is not inside a room or area closed off by walls or open edges');
            const fill = {
                id: newId(),
                seed: op.at,
                color: op.color.toLowerCase(),
                pattern: op.pattern ?? 'solid',
                patternAngle: op.pattern_angle ?? 0,
            };
            const fills = [...plan.fills.filter((f) => !region.contains(f.seed)), fill];
            return { plan: { ...plan, fills }, result: { floor: fill.id } };
        }
        case 'set_wall_finish': {
            const wall = builtWallById(plan, op.wall_id);
            const finish = op.kind === null ? null : { kind: op.kind, color: (op.color ?? '#f2efe9').toLowerCase() };
            const len = wallLength(wall);
            // The stretches of the side to finish, or null for the whole side.
            let stretches: { from: number; to: number }[] | null = null;
            if (op.room !== undefined) {
                if (op.from !== undefined || op.to !== undefined)
                    throw new EditError('give room or from and to, not both');
                const along = roomsAlong(wall, op.side, allRooms(plan.walls));
                stretches = along.filter((r) => r.room === op.room);
                if (stretches.length === 0) {
                    const there = along.map((r) => r.room);
                    const which =
                        there.length === 0
                            ? 'no room does'
                            : there.length === 1
                              ? `room ${there[0]} does`
                              : `rooms ${there.join(', ')} do`;
                    throw new EditError(
                        `room ${op.room} does not lie along the ${op.side} side of wall ${wall.id} (${which})`,
                    );
                }
            } else if (op.from !== undefined || op.to !== undefined) {
                const from = Math.max(0, op.from ?? 0);
                const to = Math.min(len, op.to ?? len);
                if (to - from < 1)
                    throw new EditError(
                        `from and to must mark a stretch of the wall, which runs from 0 to ${round(len)} cm`,
                    );
                stretches = [{ from: round(from), to: round(to) }];
            }
            const finishes = { ...wall.finishes };
            let parts = wall.finishParts ?? [];
            if (stretches === null) {
                if (finish) finishes[op.side] = finish;
                else {
                    delete finishes[op.side];
                    parts = parts.filter((p) => p.side !== op.side);
                }
            } else {
                for (const { from, to } of stretches) parts = withFinishPart(parts, op.side, from, to, finish);
            }
            const next: Wall = { ...wall };
            if (Object.keys(finishes).length > 0) next.finishes = finishes;
            else delete next.finishes;
            if (parts.length > 0) next.finishParts = parts;
            else delete next.finishParts;
            return {
                plan: { ...plan, walls: plan.walls.map((w) => (w.id === wall.id ? next : w)) },
                result: { wall: wall.id, side: op.side, ...(stretches ? { stretches } : { whole_side: true }) },
            };
        }
        case 'add_note': {
            const note: Note = {
                id: newId(),
                points: [op.at],
                text: op.text,
                color: op.color ?? 'pencil',
                smooth: true,
            };
            if (op.furniture_id) {
                const item = plan.furniture.find((f) => f.id === op.furniture_id);
                if (!item) throw new EditError(`There is no furniture ${op.furniture_id}.`);
                note.points = [{ x: item.x, y: item.y }, op.at];
                note.anchor = { kind: 'furniture', id: item.id, u: 0, v: 0 };
            } else if (op.points_to) {
                note.points = [op.points_to, op.at];
            }
            return { plan: { ...plan, notes: [...plan.notes, note] }, result: { note: note.id } };
        }
        case 'update_stair': {
            const found = plan.stairs.find((st) => st.id === op.stair_id);
            if (!found) throw new EditError(`There is no stair ${op.stair_id}.`);
            const next = withStairOptions(found, op);
            return {
                plan: { ...plan, stairs: plan.stairs.map((st) => (st.id === next.id ? next : st)) },
                result: { stair: next.id, steps: next.steps, ...stairEnds(next) },
            };
        }
        case 'name_room': {
            const rooms = allRooms(plan.walls);
            let index: number;
            if (op.room !== undefined) {
                index = op.room - 1;
                if (!rooms[index])
                    throw new EditError(`there is no room ${op.room}: get_plan lists ${rooms.length} rooms`);
                if (op.at && !rooms[index]!.contains(op.at))
                    throw new EditError(`(${op.at.x}, ${op.at.y}) is not inside room ${op.room}`);
            } else if (op.at) {
                const at = op.at;
                index = rooms.findIndex((r) => r.contains(at));
                if (index < 0)
                    throw new EditError('that point is not inside a room or area closed off by walls or open edges');
            } else throw new EditError('give room, or at: a point inside the room');
            const room = rooms[index]!;
            const named = plan.roomNames.filter((r) => room.contains(r.at));
            const others = plan.roomNames.filter((r) => !named.includes(r));
            if (op.name === null) {
                return {
                    plan: { ...plan, roomNames: others },
                    result: { room: index + 1, removed: named.map((r) => r.id) },
                };
            }
            const first = named[0];
            const entry: RoomName = {
                id: first?.id ?? newId(),
                at: roundPoint(op.at ?? first?.at ?? room.inside),
                name: op.name,
            };
            // One name per room: a second one there (from the editor, say) goes.
            const roomNames = first
                ? plan.roomNames.flatMap((r) => (r.id === first.id ? [entry] : named.includes(r) ? [] : [r]))
                : [...plan.roomNames, entry];
            return {
                plan: { ...plan, roomNames },
                result: { room: index + 1, room_name: entry.id, at: entry.at },
            };
        }
        case 'update_note': {
            const found = plan.notes.find((n) => n.id === op.note_id);
            if (!found) throw new EditError(`There is no note ${op.note_id}.`);
            const next: Note = { ...found };
            if (op.text !== undefined) {
                next.text = op.text;
                delete next.fromSpec;
            }
            if (op.color) next.color = op.color;
            return {
                plan: { ...plan, notes: plan.notes.map((n) => (n.id === next.id ? next : n)) },
                result: { note: next.id },
            };
        }
        case 'add_stair': {
            const base: Stair = {
                id: newId(),
                x: op.x,
                y: op.y,
                angle: STAIR_ANGLE.north,
                width: DEFAULT_STAIR_WIDTH,
                length: DEFAULT_STAIR_LENGTH,
                bottomTurn: 'none',
                topTurn: 'none',
                steps: 0,
            };
            const made = withStairOptions(base, op);
            const stair = { ...made, steps: op.steps ?? stepsFor(made) };
            return {
                plan: { ...plan, stairs: [...plan.stairs, stair] },
                result: { stair: stair.id, steps: stair.steps, ...stairEnds(stair) },
            };
        }
        case 'set_heights': {
            const next: PlanHeights = { ...planHeights(plan) };
            if (op.walls !== undefined) next.wall = op.walls;
            if (op.door_tops !== undefined) next.door = op.door_tops;
            if (op.window_sills !== undefined) next.windowSill = op.window_sills;
            if (op.window_tops !== undefined) next.windowHead = op.window_tops;
            if (next.windowSill >= next.windowHead) throw new EditError('window sills must be lower than window tops');
            // Only what differs from the defaults is stored.
            const changed: Partial<PlanHeights> = {};
            for (const key of Object.keys(DEFAULT_HEIGHTS) as (keyof PlanHeights)[]) {
                if (next[key] !== DEFAULT_HEIGHTS[key]) changed[key] = next[key];
            }
            const { heights: _old, ...rest } = plan;
            return {
                plan: Object.keys(changed).length > 0 ? { ...rest, heights: changed } : rest,
                result: {
                    heights: {
                        walls: next.wall,
                        door_tops: next.door,
                        window_sills: next.windowSill,
                        window_tops: next.windowHead,
                    },
                },
            };
        }
        case 'delete': {
            const ids = new Set(op.ids);
            const known = new Set(
                [
                    plan.walls,
                    plan.openings,
                    plan.furniture,
                    plan.stairs,
                    plan.notes,
                    plan.fills,
                    plan.roomNames,
                ].flatMap((list) => list.map((x) => x.id)),
            );
            const missing = op.ids.filter((id) => !known.has(id));
            if (missing.length > 0) throw new EditError(`nothing has the id ${missing.join(', ')}`);
            const keep = <T extends { id: string }>(list: T[]) => list.filter((x) => !ids.has(x.id));
            return {
                plan: {
                    ...plan,
                    walls: keep(plan.walls),
                    openings: keep(plan.openings),
                    furniture: keep(plan.furniture),
                    stairs: keep(plan.stairs),
                    notes: keep(plan.notes),
                    fills: keep(plan.fills),
                    roomNames: keep(plan.roomNames),
                },
                result: { deleted: op.ids },
            };
        }
    }
};

const cleanSpec = (s: z.infer<typeof spec>) => {
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(s)) if (typeof v === 'string' && v.trim()) out[k] = v.trim();
    return out;
};
