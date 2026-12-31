import * as THREE from 'three';
import { z } from 'zod';
import { type FloorPlan, type Point, planBounds, planHeights } from '../../../shared/floor-plan';
import { DEFAULT_SUN, type SunStyle } from '../../../shared/drawing-styles';
import { allRooms } from '../../../shared/rooms';
import {
    GROUND_COLOR,
    ROOM_COLOR,
    TERRACE_JOINT,
    TERRACE_SLAB,
    TERRACE_STONE,
} from '../../../shared/scene/floor-colors';
import { buildPlanScene, FLOOR_MARGIN, LOW_WALL_HEIGHT } from '../../../shared/scene/plan-3d';
import { EYE_HEIGHT, walkColliders, walkStart } from '../../../shared/scene/walk';
import { floorColours, roomPixels } from './floorPixels';
import { Raster, rgb } from './modelPreview';
import { serverAssets } from './sceneAssets';
import { type SceneCamera, renderScene, sampledTexture, Turns } from './sceneRender';

// The plan's 3D view as a picture, for the AI assistant that drew it: from outside on a side or corner,
// from above, standing in a room, or from any spot. The same scene as the editor's 3D view, drawn in code.

const WIDTH = 1200;
const HEIGHT = 800;
const BACKDROP = rgb('#f3f1ed');

/** Degrees clockwise from north. */
const COMPASS = {
    north: 0,
    north_east: 45,
    east: 90,
    south_east: 135,
    south: 180,
    south_west: 225,
    west: 270,
    north_west: 315,
} as const;
type Compass = keyof typeof COMPASS;
const COMPASS_NAMES = Object.keys(COMPASS) as [Compass, ...Compass[]];
/** The way a compass bearing points on the plan. */
const bearing = (degrees: number): Point => {
    const a = (degrees * Math.PI) / 180;
    return { x: Math.sin(a), y: -Math.cos(a) };
};

const coordinate = z.number().min(-100_000).max(100_000);
const directionField = z.union([z.enum(COMPASS_NAMES), z.number().min(-360).max(360)]);

export const sceneViewFields = {
    from: z
        .enum([...COMPASS_NAMES, 'above'])
        .optional()
        .describe(
            'The whole plan from outside, from this side or corner (looking down at it), or straight from above. Default: south',
        ),
    room: z
        .number()
        .int()
        .min(1)
        .optional()
        .describe(
            'Instead of from: stand in this room (its number in get_plan) at eye height, on a free spot near its middle; look sets the direction',
        ),
    camera: z
        .object({
            x: coordinate,
            y: coordinate,
            height: z
                .number()
                .min(1)
                .max(10_000)
                .optional()
                .describe('Above the floor, in cm; default 150, eye height'),
            look_at: z
                .object({
                    x: coordinate,
                    y: coordinate,
                    height: z.number().min(0).max(10_000).optional().describe('In cm; default 100'),
                })
                .optional()
                .describe('The point to look at, instead of look and tilt'),
        })
        .optional()
        .describe('Instead of from and room: the exact spot of the camera on the plan, in cm'),
    look: directionField
        .optional()
        .describe(
            'With room or camera: the direction to look in, a compass name or degrees clockwise from north. Default: along the room, or from the camera to the middle of the plan',
        ),
    tilt: z
        .number()
        .min(-89)
        .max(89)
        .optional()
        .describe('With room or camera: degrees to look up (positive) or down (negative); default -5'),
    field_of_view: z
        .number()
        .min(15)
        .max(110)
        .optional()
        .describe('How wide the lens is, in degrees across; default 80 with room or camera, 57 from outside'),
    walls: z
        .enum(['cutaway', 'full', 'low'])
        .optional()
        .describe(
            'cutaway: walls between the camera and the rooms are cut low, to look inside (default from outside); full: all at full height, as the outside looks (default from within the plan); low: all cut at 110 cm',
        ),
    garden: z
        .boolean()
        .optional()
        .describe('Stand the plan in a garden: lawn, paths and trees, as the editor can; default false'),
};
export type SceneView = z.infer<z.ZodObject<typeof sceneViewFields>>;

/** A view that cannot be drawn, with a message for whoever asked for it. */
export class SceneViewError extends Error {}

type Bounds = { min: Point; max: Point };
const DEFAULT_TILT = -5;

const sceneCamera = (plan: FloorPlan, view: SceneView, bounds: Bounds, height: number): SceneCamera => {
    if ([view.from, view.room, view.camera].filter((v) => v !== undefined).length > 1)
        throw new SceneViewError('Give only one of from, room and camera.');
    const inside = view.room !== undefined || view.camera !== undefined;
    if (!inside && (view.look !== undefined || view.tilt !== undefined))
        throw new SceneViewError('look and tilt go with room or camera; with from, the camera looks at the plan.');
    if (view.camera?.look_at && (view.look !== undefined || view.tilt !== undefined))
        throw new SceneViewError('Give either look_at, or look and tilt.');
    const centre = { x: (bounds.min.x + bounds.max.x) / 2, y: (bounds.min.y + bounds.max.y) / 2 };
    const across = view.field_of_view ?? (inside ? 80 : 57);
    const halfUp = Math.atan((Math.tan((across * Math.PI) / 360) * HEIGHT) / WIDTH);
    const fov = (halfUp * 360) / Math.PI;
    const at = (p: Point, z: number) => new THREE.Vector3(p.x / 100, z / 100, p.y / 100);

    if (!inside) {
        const from = view.from ?? 'south';
        // As close as every corner of the plan, on the floor and at the top of the walls, stays in view.
        const steep = from === 'above' ? Math.PI / 2 - 1e-4 : (50 * Math.PI) / 180;
        const side = bearing(from === 'above' ? 180 : COMPASS[from]);
        const back = new THREE.Vector3(side.x * Math.cos(steep), Math.sin(steep), side.y * Math.cos(steep));
        const right = new THREE.Vector3(0, 1, 0).cross(back).normalize();
        const up = back.clone().cross(right);
        const target = at(centre, from === 'above' ? 0 : height / 3);
        const [tanUp, tanAcross] = [Math.tan(halfUp), Math.tan((across * Math.PI) / 360)];
        let distance = 1;
        for (const x of [bounds.min.x, bounds.max.x])
            for (const y of [bounds.min.y, bounds.max.y])
                for (const z of [0, height]) {
                    const p = at({ x, y }, z).sub(target);
                    const needed = Math.max(Math.abs(p.dot(right)) / tanAcross, Math.abs(p.dot(up)) / tanUp);
                    distance = Math.max(distance, p.dot(back) + needed * 1.12);
                }
        return { position: target.clone().addScaledVector(back, distance), target, fov };
    }

    let position: Point;
    let facing: Point;
    let eye = EYE_HEIGHT;
    if (view.camera) {
        position = view.camera;
        eye = view.camera.height ?? EYE_HEIGHT;
        const to = view.camera.look_at;
        if (to) {
            const target = at(to, to.height ?? 100);
            if (target.distanceTo(at(position, eye)) < 0.01)
                throw new SceneViewError('look_at is where the camera stands.');
            return { position: at(position, eye), target, fov };
        }
        const [dx, dy] = [centre.x - position.x, centre.y - position.y];
        const len = Math.hypot(dx, dy);
        facing = len < 1 ? { x: 0, y: -1 } : { x: dx / len, y: dy / len };
    } else {
        const rooms = allRooms(plan.walls);
        const room = rooms[view.room! - 1];
        if (!room)
            throw new SceneViewError(
                rooms.length > 0
                    ? `There is no room ${view.room}: get_plan lists rooms 1 to ${rooms.length}.`
                    : 'The plan has no rooms: use from or camera.',
            );
        ({ position, facing } = walkStart(plan, walkColliders(plan), undefined, room));
    }
    if (view.look !== undefined) facing = bearing(typeof view.look === 'number' ? view.look : COMPASS[view.look]);
    const pitch = ((view.tilt ?? DEFAULT_TILT) * Math.PI) / 180;
    const reach = 100 * Math.cos(pitch);
    return {
        position: at(position, eye),
        target: at({ x: position.x + facing.x * reach, y: position.y + facing.y * reach }, eye + 100 * Math.sin(pitch)),
        fov,
    };
};

/** The floor's rooms are looked up on a grid of at most this many pixels a side. */
const MAX_FLOOR_PX = 900;

/** The floor picture as the 3D view paints it, for a camera that sees about `pxPerCm` of it. */
const floorPicture = (plan: FloorPlan, min: Point, max: Point, pxPerCm: number, terrace: boolean) => {
    const [w, h] = [max.x - min.x, max.y - min.y];
    const scale = Math.min(0.5, MAX_FLOOR_PX / Math.max(w, h));
    const [cols, rows] = [Math.ceil(w * scale), Math.ceil(h * scale)];
    const rooms = allRooms(plan.walls);
    const roomOf = roomPixels(plan, rooms, cols, rows, { min, scale });
    const colours = floorColours(plan, rooms, pxPerCm, rgb(ROOM_COLOR), false);
    const ground = rgb(GROUND_COLOR);
    const [stone, joint] = [rgb(TERRACE_STONE), rgb(TERRACE_JOINT)];
    const inSlab = (v: number) => {
        const at = ((v % TERRACE_SLAB) + TERRACE_SLAB) % TERRACE_SLAB;
        return at >= 0.6 && at <= TERRACE_SLAB - 0.6;
    };
    return sampledTexture((u, v) => {
        const p = { x: min.x + u * w, y: max.y - v * h };
        const col = Math.min(cols - 1, Math.max(0, Math.floor((p.x - min.x) * scale)));
        const row = Math.min(rows - 1, Math.max(0, Math.floor((p.y - min.y) * scale)));
        const room = roomOf[row * cols + col]!;
        if (room >= 0) return colours[room]!(p);
        if (!terrace) return ground;
        return inSlab(p.x) && inSlab(p.y) ? stone : joint;
    });
};

/** The plan in 3D as a PNG with where the camera stood, or null when there is nothing to draw. */
const drawPicture = async (plan: FloorPlan, view: SceneView, light?: { sun: SunStyle; rotation: number }) => {
    const bounds = planBounds({ ...plan, notes: [] });
    if (!bounds) return null;
    const tallest = Math.max(planHeights(plan).wall, ...plan.walls.map((w) => w.height ?? 0));
    const height = view.walls === 'low' ? LOW_WALL_HEIGHT : tallest;
    const camera = sceneCamera(plan, view, bounds, height);
    const eye = { x: camera.position.x * 100, y: camera.position.z * 100 };
    const within = eye.x > bounds.min.x && eye.x < bounds.max.x && eye.y > bounds.min.y && eye.y < bounds.max.y;
    const walls = view.walls ?? (within ? 'full' : 'cutaway');
    const garden = view.garden ?? false;

    const scene = buildPlanScene(plan, bounds, {
        assets: serverAssets(),
        cut: walls === 'low' ? LOW_WALL_HEIGHT : null,
        outdoor: garden,
        onTextureLoad: () => undefined,
    });
    try {
        scene.cutaway(walls === 'cutaway' ? eye : null);
        const min = { x: bounds.min.x - FLOOR_MARGIN, y: bounds.min.y - FLOOR_MARGIN };
        const max = { x: bounds.max.x + FLOOR_MARGIN, y: bounds.max.y + FLOOR_MARGIN };
        // How large the floor a few metres off (or the whole plan, from outside) shows in the picture.
        const distance = Math.max(200, within ? 300 : camera.position.distanceTo(camera.target) * 100);
        const pxPerCm = HEIGHT / 2 / Math.tan((camera.fov * Math.PI) / 360) / distance;
        scene.floor.material.map = floorPicture(plan, min, max, Math.min(pxPerCm, 3), garden);
        scene.floor.material.color.set('#ffffff');

        // The sun as the 3D view has it: from the side of the plan's sunlight, at its height or else 50°.
        const centre = new THREE.Vector3((bounds.min.x + bounds.max.x) / 200, 0, (bounds.min.y + bounds.max.y) / 200);
        const radius = Math.max(bounds.max.x - bounds.min.x, bounds.max.y - bounds.min.y) / 200 + FLOOR_MARGIN / 100;
        const { sun, rotation } = light ?? { sun: { ...DEFAULT_SUN, enabled: false }, rotation: 0 };
        const travels = ((sun.direction - rotation * 90) * Math.PI) / 180;
        const high = ((sun.enabled ? sun.height : 50) * Math.PI) / 180;
        const towardsSun = new THREE.Vector3(
            -Math.cos(travels) * Math.cos(high),
            Math.sin(high),
            -Math.sin(travels) * Math.cos(high),
        ).multiplyScalar(radius * 3);
        const raster = new Raster(WIDTH, HEIGHT);
        await renderScene(
            scene.root,
            camera,
            { position: centre.clone().add(towardsSun), target: centre, radius },
            raster,
            BACKDROP,
            new Turns(),
        );
        return {
            png: await raster.pngInBackground(),
            camera: {
                x: Math.round(eye.x),
                y: Math.round(eye.y),
                height: Math.round(camera.position.y * 100),
                looking_at: {
                    x: Math.round(camera.target.x * 100),
                    y: Math.round(camera.target.z * 100),
                    height: Math.round(camera.target.y * 100),
                },
            },
            walls,
        };
    } finally {
        scene.dispose();
    }
};

/** Pictures waiting for the one being drawn; more are refused, as an assistant would give up on them. */
const MAX_WAITING = 10;
let waiting = 0;
let last: Promise<unknown> = Promise.resolve();

/** `drawPicture`, one at a time: together they would need as many times the memory, and none be faster. */
export const scenePicture = (...args: Parameters<typeof drawPicture>): ReturnType<typeof drawPicture> => {
    if (waiting > MAX_WAITING)
        return Promise.reject(
            new SceneViewError(
                'Many 3D pictures are being drawn right now: try again in a minute, or use get_plan_picture.',
            ),
        );
    waiting++;
    const picture = last
        .then(() => drawPicture(...args))
        .finally(() => {
            waiting--;
            // A picture leaves some 50 MB behind that would otherwise pile up over the next ones.
            Bun.gc(true);
        });
    last = picture.catch(() => undefined);
    return picture;
};
