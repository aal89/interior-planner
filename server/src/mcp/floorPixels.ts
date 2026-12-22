import { floorPatternTile, type PatternStroke, type PatternTile } from '../../../shared/floor-patterns';
import { type FloorPlan, type Point, projectOnSegment } from '../../../shared/floor-plan';
import { clearOfWalls, FLUSH, type RoomInfo, roomAt } from '../../../shared/rooms';
import { type Pt, Raster, type RGB, rgb } from './modelPreview';

// Floors as pixels, for the plan picture and the 3D picture: which room each pixel is in, and the colour
// and pattern of the floor there.

/**
 * The room (its index in `rooms`) at each pixel of a picture whose top left is `min`, at `scale` px per
 * cm; -1 outside them. Rooms run right up to their walls and open edges, where the room grid stops short.
 */
export const roomPixels = (
    plan: FloorPlan,
    rooms: RoomInfo[],
    width: number,
    height: number,
    { min, scale }: { min: Point; scale: number },
): Int16Array => {
    const world = (x: number, y: number): Point => ({ x: min.x + (x + 0.5) / scale, y: min.y + (y + 0.5) / scale });
    const roomOf = new Int16Array(width * height).fill(-1);
    for (let y = 0; y < height; y++)
        for (let x = 0; x < width; x++) {
            const p = world(x, y);
            roomOf[y * width + x] = rooms.findIndex((room) => room.contains(p));
        }
    for (const w of plan.walls) {
        const reach = w.thickness / 2 + FLUSH;
        const x0 = Math.max(0, Math.floor((Math.min(w.a.x, w.b.x) - reach - min.x) * scale));
        const y0 = Math.max(0, Math.floor((Math.min(w.a.y, w.b.y) - reach - min.y) * scale));
        const x1 = Math.min(width, (Math.max(w.a.x, w.b.x) + reach - min.x) * scale);
        const y1 = Math.min(height, (Math.max(w.a.y, w.b.y) + reach - min.y) * scale);
        for (let y = y0; y < y1; y++)
            for (let x = x0; x < x1; x++) {
                if (roomOf[y * width + x]! >= 0) continue;
                const p = world(x, y);
                const near = projectOnSegment(p, w.a, w.b).point;
                if (Math.hypot(p.x - near.x, p.y - near.y) > reach) continue;
                const clear = clearOfWalls(p, plan.walls);
                roomOf[y * width + x] = rooms.findIndex((room) => room.contains(clear));
            }
    }
    return roomOf;
};

/**
 * Per room, the colour of its floor at a point (cm), for a picture of `pxPerCm`; `bare` without a floor.
 * `clearJoints` keeps a pattern's joints visible however small they come out.
 */
export const floorColours = (
    plan: FloorPlan,
    rooms: RoomInfo[],
    pxPerCm: number,
    bare: RGB,
    clearJoints = true,
): ((p: Point) => RGB)[] =>
    rooms.map((room) => {
        const fill = plan.fills.find((f) => room.contains(f.seed));
        if (!fill) return () => bare;
        const region = roomAt(plan.walls, fill.seed, false);
        const corner = region && region !== 'open' ? region.origin : undefined;
        const tile = floorPatternTile(fill.pattern, fill.color, fill.patternAngle, corner);
        const plain = rgb(fill.color);
        return tile ? floorSampler(tile, pxPerCm, clearJoints) : () => plain;
    });

/** A floor pattern's joints are drawn at least this wide (px) and this strong, so they show in the picture. */
const MIN_JOINT_PX = 1;
const MIN_JOINT_OPACITY = 0.3;
/** The longest side of a pattern's tile once drawn, in px. */
const MAX_TILE_PX = 1600;

/**
 * The colour of a patterned floor at each point of the plan (cm), for a picture of `pxPerCm`: the
 * pattern's tile drawn once at three or more times the picture's size, then averaged over each pixel.
 */
export const floorSampler = (tile: PatternTile, pxPerCm: number, clearJoints = true): ((p: Point) => RGB) => {
    const q = Math.min(Math.max(pxPerCm * 3, 3), MAX_TILE_PX / Math.max(tile.width, tile.height));
    const w = Math.max(1, Math.round(tile.width * q));
    const h = Math.max(1, Math.round(tile.height * q));
    const raster = new Raster(w, h);
    const [kx, ky] = [w / tile.width, h / tile.height];
    const at = (p: Point): Pt => [p.x * kx, p.y * ky];

    const stroke = (lines: [Point, Point][], { color, opacity, width }: PatternStroke) => {
        const ink = rgb(color);
        const half = (Math.max(width, clearJoints ? MIN_JOINT_PX / pxPerCm : 1 / q) * q) / 2;
        const alpha = clearJoints ? Math.max(opacity, MIN_JOINT_OPACITY) : opacity;
        for (const [a, b] of lines) {
            const [[ax, ay], [bx, by]] = [at(a), at(b)];
            const len = Math.hypot(bx - ax, by - ay) || 1;
            const [nx, ny] = [(-(by - ay) / len) * half, ((bx - ax) / len) * half];
            raster.fill(
                [
                    [ax + nx, ay + ny],
                    [bx + nx, by + ny],
                    [bx - nx, by - ny],
                    [ax - nx, ay - ny],
                ],
                ink,
                alpha,
            );
        }
    };
    for (const shape of tile.shapes) {
        if (shape.kind === 'lines') stroke(shape.lines, shape.stroke);
        else if (shape.kind === 'ellipse') {
            const { x, y, rx, ry } = shape;
            const ring = Array.from({ length: 24 }, (_, i): Pt => {
                const a = (i / 24) * Math.PI * 2;
                return at({ x: x + Math.cos(a) * rx, y: y + Math.sin(a) * ry });
            });
            raster.fill(ring, rgb(shape.fill));
        } else {
            raster.fill(shape.points.map(at), rgb(shape.fill));
            if (shape.stroke)
                stroke(
                    shape.points.map((p, i) => [p, shape.points[(i + 1) % shape.points.length]!]),
                    shape.stroke,
                );
        }
    }

    const rad = (tile.angle * Math.PI) / 180;
    const [cos, sin] = [Math.cos(rad), Math.sin(rad)];
    const wrap = (v: number, n: number) => ((Math.floor(v) % n) + n) % n;
    const steps = [-1 / 3, 0, 1 / 3].map((o) => o / pxPerCm);
    return (p) => {
        let [r, g, b] = [0, 0, 0];
        for (const oy of steps)
            for (const ox of steps) {
                const x = p.x + ox - tile.origin.x;
                const y = p.y + oy - tile.origin.y;
                const i = (wrap((y * cos - x * sin) * ky, h) * w + wrap((x * cos + y * sin) * kx, w)) * 3;
                r += raster.data[i]!;
                g += raster.data[i + 1]!;
                b += raster.data[i + 2]!;
            }
        return [r / 9, g / 9, b / 9];
    };
};
