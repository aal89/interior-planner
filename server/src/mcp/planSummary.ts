import {
    add,
    type FloorPlan,
    innerLength,
    openingHeights,
    planBounds,
    planHeights,
    type Point,
    scale,
    wallFrame,
    wallHeight,
    wallLength,
    wallMeasurements,
} from '../../../shared/floor-plan';
import { catalogItem, furnitureHeight, furnitureSpan } from '../../../shared/furniture';
import { FURNITURE_NAMES } from '../../../shared/furniture-names';
import { allRooms } from '../../../shared/rooms';
import { compassOf, facingOf, sideNormal } from './planEdits';

// A plan described for an AI model: everything it needs to talk about the plan and edit it by id,
// with rooms worked out from the walls and directions given as compass points.

const r = (v: number) => Math.round(v * 10) / 10;
const rp = (p: Point) => ({ x: r(p.x), y: r(p.y) });

/** The furniture's name: a Studio piece's own, else the catalogue's English one. */
export const furnitureLabel = (type: string) => catalogItem(type).name ?? FURNITURE_NAMES.en[type] ?? type;

export const describePlan = (plan: FloorPlan) => {
    const rooms = allRooms(plan.walls);
    const roomOf = (p: Point): number | null => {
        const i = rooms.findIndex((room) => room.contains(p));
        return i >= 0 ? i + 1 : null;
    };
    const { labelled } = wallMeasurements(plan.walls);
    const bounds = planBounds(plan);
    const heights = planHeights(plan);

    return {
        units: 'cm; x grows east (right), y grows south (down); north is up',
        bounds: bounds && { min: rp(bounds.min), max: rp(bounds.max) },
        heights: {
            walls: heights.wall,
            door_tops: heights.door,
            window_sills: heights.windowSill,
            window_tops: heights.windowHead,
        },
        rooms: rooms.map((room, i) => {
            const floor = plan.fills.find((f) => room.contains(f.seed));
            return {
                room: i + 1,
                area_m2: room.area,
                from: room.min,
                to: room.max,
                point_inside: room.inside,
                floor: floor ? { id: floor.id, color: floor.color, pattern: floor.pattern } : null,
                furniture: plan.furniture.filter((f) => room.contains({ x: f.x, y: f.y })).map((f) => f.id),
            };
        }),
        walls: plan.walls.map((w) => {
            const { half } = wallFrame(w);
            const mid = scale(add(w.a, w.b), 0.5);
            const sideInfo = (s: 'left' | 'right') => {
                const out = sideNormal(w, s);
                return {
                    faces: compassOf(out),
                    room: roomOf(add(mid, scale(out, half + 15))) ?? 'none (outside or open)',
                    ...(w.finishes?.[s] ? { finish: w.finishes[s] } : {}),
                };
            };
            return {
                id: w.id,
                from: rp(w.a),
                to: rp(w.b),
                length: r(wallLength(w)),
                inner_length: r(innerLength(w, labelled)),
                thickness: w.thickness,
                height: wallHeight(w, heights),
                ...(w.height !== undefined ? { own_height: true } : {}),
                left: sideInfo('left'),
                right: sideInfo('right'),
            };
        }),
        doors_and_windows: plan.openings.map((o) => {
            const wall = plan.walls.find((w) => w.id === o.wallId);
            const { bottom, top } = wall ? openingHeights(o, wall, heights) : { bottom: 0, top: heights.door };
            return {
                id: o.id,
                kind: o.kind,
                wall: o.wallId,
                offset: r(o.offset),
                width: o.width,
                ...(o.kind === 'window' ? { sill: r(bottom) } : {}),
                head: r(top),
                ...(o.sill !== undefined || o.head !== undefined ? { own_heights: true } : {}),
                ...(o.kind === 'door'
                    ? { style: o.style ?? 'swing', design: o.design ?? 'flush', hinge: o.hingeEnd ? 'second' : 'first' }
                    : {}),
                ...(o.kind === 'window' ? { covering: o.covering ?? 'none' } : {}),
                opens_to: o.flip ? 'right' : 'left',
            };
        }),
        furniture: plan.furniture.map((f) => {
            const entry = catalogItem(f.type);
            return {
                id: f.id,
                type: f.type,
                name: f.spec?.name ?? furnitureLabel(f.type),
                x: r(f.x),
                y: r(f.y),
                width: r(f.width),
                depth: r(f.depth),
                angle: r(f.angle),
                height: r(furnitureHeight(f)),
                ...(furnitureSpan(f).bottom > 0 ? { elevation: r(furnitureSpan(f).bottom) } : {}),
                facing: facingOf(f.angle),
                room: roomOf({ x: f.x, y: f.y }),
                ...(entry.flat ? { lies_flat: true } : {}),
                ...(f.color ? { color: f.color } : {}),
                ...(f.builtIn ? { built_in: true } : {}),
                ...(f.spec ? { spec: f.spec } : {}),
            };
        }),
        stairs: plan.stairs.map((s) => ({
            id: s.id,
            x: r(s.x),
            y: r(s.y),
            width: s.width,
            length: s.length,
            up_towards: compassOf({ x: Math.cos((s.angle * Math.PI) / 180), y: Math.sin((s.angle * Math.PI) / 180) }),
            steps: s.steps,
            open: s.open === true,
        })),
        notes: plan.notes.map((n) => ({
            id: n.id,
            text: n.text,
            at: rp(n.points[n.points.length - 1] ?? { x: 0, y: 0 }),
            ...(n.anchor ? { points_at: n.anchor.id } : {}),
        })),
    };
};
