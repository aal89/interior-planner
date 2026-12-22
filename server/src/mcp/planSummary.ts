import {
    add,
    type FloorPlan,
    type FurnitureItem,
    furnitureFrame,
    scale,
    innerLength,
    openingHeights,
    planBounds,
    planHeights,
    type Point,
    wallHeight,
    wallLength,
    wallMeasurements,
} from '../../../shared/floor-plan';
import { canopyBeams, canopyClearance, canopyPosts } from '../../../shared/canopy';
import {
    canopyOf,
    canopyPostItems,
    catalogItem,
    furnitureHeight,
    furnitureSpan,
    isCanopy,
    isRailing,
    isStairwell,
    railingOf,
    stairwellOf,
    stairwellSideNormal,
} from '../../../shared/furniture';
import { allRooms, isOutdoors, roomsAlong } from '../../../shared/rooms';
import { compassOf, facingOf, furnitureLabel, nearestCompass, sideNormal } from './planEdits';
import { stairEnds } from './stairEnds';

// A plan described for an AI model: everything it needs to talk about the plan and edit it by id,
// with rooms worked out from the walls and directions given as compass points.

const r = (v: number) => Math.round(v * 10) / 10;
const rp = (p: Point) => ({ x: r(p.x), y: r(p.y) });

export { furnitureLabel };

/** A railing in the terms of add_railing: its two ends, and how it is made. */
const describeRailing = (f: FurnitureItem) => {
    const { d } = furnitureFrame(f);
    const { filling, material } = railingOf(f);
    return { from: rp(add(f, scale(d, -f.width / 2))), to: rp(add(f, scale(d, f.width / 2))), filling, material };
};

/** A stairwell opening in the terms of add_stairwell. */
const describeStairwell = (f: FurnitureItem) => {
    const { round, railed, railing } = stairwellOf(f);
    return {
        round,
        railing_sides: railed.map((side) => nearestCompass(stairwellSideNormal(f, side))),
        ...(railed.length > 0 ? railing : {}),
    };
};

/** A canopy in the terms of add_canopy and update_canopy, with what stands under it. */
const describeCanopy = (f: FurnitureItem) => {
    const canopy = canopyOf(f);
    const { front, back } = canopyClearance(canopy, f.width, f.depth, furnitureHeight(f));
    return {
        roof: canopy.roof,
        slope: canopy.slope,
        posts: canopyPosts(canopy, f.width),
        beams: canopyBeams(canopy, f.width),
        freestanding: canopy.freestanding,
        frame_material: canopy.frame,
        ...(canopy.roof === 'glass' ? {} : { roof_material: canopy.roofing }),
        clear_height: { front: r(front), back: r(back) },
        posts_at: canopyPostItems(f).map(rp),
    };
};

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
                ...(isOutdoors(plan.walls, room.inside) ? { outdoors: true } : {}),
                from: room.min,
                to: room.max,
                point_inside: room.inside,
                ...(() => {
                    const named = plan.roomNames.find((n) => room.contains(n.at));
                    return named ? { name: named.name, name_id: named.id } : {};
                })(),
                floor: floor ? { id: floor.id, color: floor.color, pattern: floor.pattern } : null,
                furniture: plan.furniture.filter((f) => room.contains({ x: f.x, y: f.y })).map((f) => f.id),
            };
        }),
        walls: plan.walls.map((w) => {
            const sideInfo = (s: 'left' | 'right') => {
                // A long wall can run along several rooms on one side (an outside wall along three).
                const along = roomsAlong(w, s, rooms);
                const parts = (w.finishParts ?? []).filter((p) => p.side === s);
                return {
                    faces: compassOf(sideNormal(w, s)),
                    ...(along.length === 0
                        ? { room: 'none (outside or open)' }
                        : along.length === 1
                          ? { room: along[0]!.room }
                          : { rooms: along }),
                    ...(w.finishes?.[s] ? { finish: w.finishes[s] } : {}),
                    ...(parts.length > 0
                        ? { part_finishes: parts.map(({ kind, color, from, to }) => ({ kind, color, from, to })) }
                        : {}),
                };
            };
            if (w.open)
                return {
                    id: w.id,
                    open_edge: true,
                    from: rp(w.a),
                    to: rp(w.b),
                    length: r(wallLength(w)),
                    left: sideInfo('left'),
                    right: sideInfo('right'),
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
                ...(entry.flat && !isStairwell(f) ? { lies_flat: true } : {}),
                ...(f.color ? { color: f.color } : {}),
                ...(f.builtIn ? { built_in: true } : {}),
                ...(isCanopy(f) ? { canopy: describeCanopy(f) } : {}),
                ...(isRailing(f) ? { railing: describeRailing(f) } : {}),
                ...(isStairwell(f) ? { stairwell: describeStairwell(f) } : {}),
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
            ...stairEnds(s),
            ...(s.spiral ? { spiral: { diameter: s.width, winds: s.spiral.winds, sweep: s.spiral.sweep } } : {}),
        })),
        ...(() => {
            const astray = plan.roomNames.filter((n) => roomOf(n.at) === null);
            return astray.length > 0
                ? { room_names_outside_rooms: astray.map((n) => ({ id: n.id, name: n.name, at: rp(n.at) })) }
                : {};
        })(),
        notes: plan.notes.map((n) => ({
            id: n.id,
            text: n.text,
            at: rp(n.points[n.points.length - 1] ?? { x: 0, y: 0 }),
            ...(n.anchor ? { points_at: n.anchor.id } : {}),
        })),
    };
};
