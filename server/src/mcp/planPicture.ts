import {
    wallFrame,
    scale,
    add,
    builtWalls,
    type FloorPlan,
    type FurnitureItem,
    furnitureCorners,
    furnitureFrame,
    type NoteColor,
    notePoints,
    openingCorners,
    openingSpan,
    type Point,
    planBounds,
    stairOutline,
    stairGeometry,
    stairSteps,
    wallPieces,
    wallPolygons,
} from '../../../shared/floor-plan';
import {
    DEFAULT_OVERHEAD,
    type MarkerStyle,
    OVERHEAD_OPACITY,
    type OverheadMode,
    type ShadowStyle,
    type SketchStyle,
    type SunStyle,
} from '../../../shared/drawing-styles';
import { CANOPY_MATERIAL_LOOK, type CanopyPart, canopyClearance, canopyParts } from '../../../shared/canopy';
import {
    type CatalogItem,
    canopyOf,
    catalogItem,
    furnitureHeight,
    furnitureOutline,
    furnitureSpan,
    hangsOnWall,
    isCanopy,
    isOverhead,
    isRailing,
    isStairwell,
    railingOf,
    stairwellOf,
    stairwellRailItems,
} from '../../../shared/furniture';
import { type Arc, coveringSymbol, doorSymbol } from '../../../shared/openings';
import { allRooms } from '../../../shared/rooms';
import { DEFAULT_UNDERLAY_OPACITY, planToUnderlay, type Underlay, underlayCorners } from '../../../shared/underlay';
import type { Pixels } from './drawings';
import { sunlight } from '../../../shared/sunlight';
import { finishBands } from '../../../shared/wall-finish';
import { darken, type Pt, Raster, type RGB, rgb } from './modelPreview';
import { floorColours, roomPixels } from './floorPixels';
import { freehand, Mask, noise, PENCIL } from './pictureStyles';
import { furnitureLabel } from './planSummary';

// A plan seen from above, for the AI assistant that drew it to look at its own work: floors, walls with
// their doors (leaf and dashed swing) and windows (blue), stairs, and every piece of furniture in its
// colour with its front edge drawn thick, numbered. A legend says what each number is. North is up,
// with a 1 m grid. Wall finishes are a band of their colour along the wall. Notes are their leader line with a label where the text sits. Drawn in plain code,
// like the model previews.

const boundsOf = (points: Point[]) => ({
    min: { x: Math.min(...points.map((p) => p.x)), y: Math.min(...points.map((p) => p.y)) },
    max: { x: Math.max(...points.map((p) => p.x)), y: Math.max(...points.map((p) => p.y)) },
});

/** What colour an item is drawn in: its paint, its material, or its type's. */
const bodyColor = (f: FurnitureItem, entry: CatalogItem) =>
    f.color ?? (isRailing(f) ? CANOPY_MATERIAL_LOOK[railingOf(f).material].color : (entry.color ?? '#d8d2c8'));

/** A part of a canopy as an item of its own, to draw it where it is on the plan. */
const partItem = (f: FurnitureItem, p: CanopyPart): FurnitureItem => {
    const frame = furnitureFrame(f);
    const centre = add(f, add(scale(frame.d, (p.x0 + p.x1) / 2), scale(frame.f, (p.y0 + p.y1) / 2)));
    return { ...f, ...centre, width: p.x1 - p.x0, depth: p.y1 - p.y0 };
};

/** The longest side of the picture, in px, and the margin around the plan. */
const MAX_SIDE = 1400;
const MARGIN = 48;

const WALL: RGB = [45, 45, 45];
const WINDOW: RGB = [150, 200, 235];
const GRID: RGB = [236, 236, 236];
const FLOOR: RGB = [242, 236, 226];
const OUTLINE: RGB = [60, 60, 60];
/** Notes in roughly the editor's colours. */
const NOTE: Record<NoteColor, RGB> = {
    pencil: [70, 70, 70],
    teal: [20, 130, 120],
    blue: [40, 90, 200],
    red: [200, 50, 50],
};

/** Digits and the few letters labels need, 5 × 7 pixels each, one string per row. */
const GLYPHS: Record<string, string[]> = {
    '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
    '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
    '2': ['01110', '10001', '00001', '00010', '00100', '01000', '11111'],
    '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
    '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
    '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
    '6': ['00110', '01000', '10000', '11110', '10001', '10001', '01110'],
    '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
    '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
    '9': ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
    D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
    W: ['10001', '10001', '10001', '10101', '10101', '10101', '01010'],
    S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
    N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
    T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
    R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
    m: ['00000', '00000', '11010', '10101', '10101', '10101', '10101'],
};

/** Text in the pixel font at `size` px per dot, centred on (cx, cy), on a white tag so it reads over anything. */
const label = (raster: Raster, text: string, [cx, cy]: Pt, color: RGB, size = 2) => {
    const w = text.length * 6 * size - size;
    const h = 7 * size;
    const x0 = Math.round(cx - w / 2);
    const y0 = Math.round(cy - h / 2);
    const pad = size + 1;
    raster.fill(
        [
            [x0 - pad, y0 - pad],
            [x0 + w + pad, y0 - pad],
            [x0 + w + pad, y0 + h + pad],
            [x0 - pad, y0 + h + pad],
        ],
        [255, 255, 255],
        0.85,
    );
    [...text].forEach((ch, i) => {
        const rows = GLYPHS[ch];
        if (!rows) return;
        rows.forEach((row, y) => {
            [...row].forEach((on, x) => {
                if (on !== '1') return;
                for (let dy = 0; dy < size; dy++)
                    for (let dx = 0; dx < size; dx++)
                        raster.blend(x0 + i * 6 * size + x * size + dx, y0 + y * size + dy, color, 1);
            });
        });
    });
};

/** A line `width` px thick. */
const thick = (raster: Raster, a: Pt, b: Pt, color: RGB, width: number) => {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const nx = (-(b[1] - a[1]) / len) * (width / 2);
    const ny = ((b[0] - a[0]) / len) * (width / 2);
    raster.fill(
        [
            [a[0] + nx, a[1] + ny],
            [b[0] + nx, b[1] + ny],
            [b[0] - nx, b[1] - ny],
            [a[0] - nx, a[1] - ny],
        ],
        color,
    );
};

/** A closed outline cut into dashes, `on` px long and `off` px apart, running on round its corners. */
const dashes = (points: Pt[], on: number, off: number, closed = true): [Pt, Pt][] => {
    const out: [Pt, Pt][] = [];
    let phase = 0;
    points.forEach((a, i) => {
        if (!closed && i === points.length - 1) return;
        const b = points[(i + 1) % points.length]!;
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const at = (t: number): Pt => [a[0] + ((b[0] - a[0]) * t) / len, a[1] + ((b[1] - a[1]) * t) / len];
        let t = 0;
        while (len - t > 1e-6) {
            const drawing = phase < on;
            const step = Math.min(len - t, (drawing ? on : on + off) - phase);
            if (drawing) out.push([at(t), at(t + step)]);
            t += step;
            phase = (phase + step) % (on + off);
        }
    });
    return out;
};

/** Points along an arc (world cm): around the centre that turns `from` to `to` the short way, as `sweep` says. */
const arcPoints = ({ from, to, radius, sweep }: Arc): Point[] => {
    const mid = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
    const chord = Math.hypot(to.x - from.x, to.y - from.y);
    const off = Math.sqrt(Math.max(radius * radius - (chord / 2) ** 2, 0));
    const perp = { x: -(to.y - from.y) / (chord || 1), y: (to.x - from.x) / (chord || 1) };
    const centres = [1, -1].map((k) => ({ x: mid.x + perp.x * off * k, y: mid.y + perp.y * off * k }));
    const turns = (c: Point) => (from.x - c.x) * (to.y - c.y) - (from.y - c.y) * (to.x - c.x);
    const c = centres.find((cc) => (turns(cc) > 0 ? 1 : 0) === sweep) ?? centres[0]!;
    const a0 = Math.atan2(from.y - c.y, from.x - c.x);
    let a1 = Math.atan2(to.y - c.y, to.x - c.x);
    if (sweep === 1 && a1 < a0) a1 += Math.PI * 2;
    if (sweep === 0 && a1 > a0) a1 -= Math.PI * 2;
    return Array.from({ length: 25 }, (_, i) => {
        const a = a0 + ((a1 - a0) * i) / 24;
        return { x: c.x + Math.cos(a) * radius, y: c.y + Math.sin(a) * radius };
    });
};

/** What each label stands for: its id for edit_plan (a room without a name has none), and what it is. */
export type PlanLegend = Record<string, { id?: string; what: string }>;

/** The drawing style to draw the plan in, as the plan's settings keep it, with the view's rotation. */
export type PictureLook = {
    sketch: SketchStyle;
    shadow: ShadowStyle;
    sun: SunStyle;
    marker: MarkerStyle;
    rotation: number;
};

/** Marker strokes run at this angle (degrees, clockwise from the plan's x axis), as in the editor. */
const MARKER_ANGLE = (35 * Math.PI) / 180;
const SUNLIGHT: RGB = [255, 247, 220];

/**
 * A direction kept on screen (degrees clockwise from screen right, with the view turned `rotation`
 * quarter turns) as a unit vector in the plan, which the picture draws north up.
 */
const planVector = (direction: number, rotation: number): Point => {
    const rad = ((direction - rotation * 90) * Math.PI) / 180;
    return { x: Math.cos(rad), y: Math.sin(rad) };
};

/**
 * The plan from above as a PNG, with what each label on it stands for. Null for an empty plan. With
 * `look`, drawn in that drawing style (pencil, drop shadows, sunlight, marker floors) as the editor
 * shows it; without, plain. `overhead` says how furniture above head height is drawn.
 */
export const planPicture = (
    plan: FloorPlan,
    look?: PictureLook,
    overhead: OverheadMode = DEFAULT_OVERHEAD,
    /** The drawing under the plan, to show through the floors as in the editor. */
    drawing?: { underlay: Underlay; pixels: Pixels },
): { png: Buffer; legend: PlanLegend } | null => {
    const bounds = planBounds(plan) ?? (drawing ? boundsOf(underlayCorners(drawing.underlay)) : null);
    if (!bounds) return null;
    const bw = Math.max(bounds.max.x - bounds.min.x, 1);
    const bh = Math.max(bounds.max.y - bounds.min.y, 1);
    const s = (MAX_SIDE - 2 * MARGIN) / Math.max(bw, bh);
    const width = Math.ceil(bw * s + 2 * MARGIN);
    const height = Math.ceil(bh * s + 2 * MARGIN);
    const raster = new Raster(width, height);
    const px = (p: Point): Pt => [MARGIN + (p.x - bounds.min.x) * s, MARGIN + (p.y - bounds.min.y) * s];
    const world = (x: number, y: number): Point => ({
        x: bounds.min.x + (x + 0.5 - MARGIN) / s,
        y: bounds.min.y + (y + 0.5 - MARGIN) / s,
    });
    const legend: PlanLegend = {};

    // A 1 m grid, lined up with the plan's coordinates.
    for (let gx = Math.ceil(bounds.min.x / 100) * 100; gx <= bounds.max.x; gx += 100)
        raster.line(px({ x: gx, y: bounds.min.y }), px({ x: gx, y: bounds.max.y }), GRID);
    for (let gy = Math.ceil(bounds.min.y / 100) * 100; gy <= bounds.max.y; gy += 100)
        raster.line(px({ x: bounds.min.x, y: gy }), px({ x: bounds.max.x, y: gy }), GRID);

    // Floors: each room in the colour and pattern it was painted, else a light floor.
    const rooms = allRooms(plan.walls);
    const colours = floorColours(plan, rooms, s, FLOOR);
    const marker = look?.marker.enabled ? look.marker : null;
    if (rooms.length > 0) {
        const roomOf = roomPixels(plan, rooms, width, height, { min: world(-0.5, -0.5), scale: s });
        // Marker floors darken along their edges, where the strokes overlap: how far inside each pixel
        // is, from a blurred copy of the floors.
        const inside = marker ? new Mask(width, height) : null;
        if (inside) {
            roomOf.forEach((r, i) => {
                if (r >= 0) inside.data[i] = 1;
            });
            inside.blur(7 * s);
        }
        for (let y = 0; y < height; y++)
            for (let x = 0; x < width; x++) {
                const i = roomOf[y * width + x]!;
                if (i < 0) continue;
                const p = world(x, y);
                const colour = colours[i]!(p);
                if (!marker || !inside) {
                    raster.blend(x, y, colour, 0.8);
                    continue;
                }
                // The editor's marker filter: streaks of deeper colour along the strokes, paper showing
                // between them, and a deeper rim along the edges.
                const u = p.x * Math.cos(MARKER_ANGLE) + p.y * Math.sin(MARKER_ANGLE);
                const v = -p.x * Math.sin(MARKER_ANGLE) + p.y * Math.cos(MARKER_ANGLE);
                const deeper: RGB = [colour[0] * 0.7, colour[1] * 0.66, colour[2] * 0.6];
                const k = marker.streaks;
                const streak = Math.min(1, Math.max(0, 2.4 * k * noise(u * 0.006, v * 0.12, 2, 3) - 1.05 * k));
                const rim = Math.min(1, Math.max(0, (0.95 - inside.data[y * width + x]!) / 0.45)) * 0.9 * marker.edges;
                const mix = Math.max(streak, rim);
                const tone: RGB = [
                    colour[0] + (deeper[0] - colour[0]) * mix,
                    colour[1] + (deeper[1] - colour[1]) * mix,
                    colour[2] + (deeper[2] - colour[2]) * mix,
                ];
                const q = marker.paper;
                const paper = Math.min(1, Math.max(0, 3 * q * noise(u * 0.008, v * 0.3, 11) - 1.65 * q));
                raster.blend(x, y, tone, 0.85 * (1 - paper * (1 - rim)));
            }
    }

    if (drawing) {
        const { underlay, pixels } = drawing;
        const opacity = underlay.opacity ?? DEFAULT_UNDERLAY_OPACITY;
        // One pixel of the picture can cover several of the drawing: their average, so thin lines stay.
        const across = pixels.width / underlay.width / s;
        const n = Math.min(4, Math.max(1, Math.ceil(across)));
        for (let y = 0; y < height; y++)
            for (let x = 0; x < width; x++) {
                const sum = [0, 0, 0];
                let hits = 0;
                for (let k = 0; k < n * n; k++) {
                    const p = world(x + ((k % n) + 0.5) / n - 0.5, y + (Math.floor(k / n) + 0.5) / n - 0.5);
                    const { u, v } = planToUnderlay(underlay, p);
                    if (u < 0 || v < 0 || u >= 1 || v >= 1) continue;
                    const i = (Math.floor(v * pixels.height) * pixels.width + Math.floor(u * pixels.width)) * 4;
                    for (let c = 0; c < 3; c++) sum[c]! += pixels.data[i + c]!;
                    hits++;
                }
                if (hits > 0)
                    raster.blend(x, y, [sum[0]! / hits, sum[1]! / hits, sum[2]! / hits], (opacity * hits) / (n * n));
            }
    }

    // Furniture: flat things (rugs) first, then sunlight on the floor, then the rest; numbered in plan
    // order.
    const sketch = look?.sketch.enabled ? look.sketch : null;
    const pencil = sketch ? PENCIL[sketch.color] : null;
    const shadow = look?.shadow.enabled ? look.shadow : null;
    const shadowOffset = shadow ? planVector(shadow.direction, look?.rotation ?? 0) : null;
    const items = plan.furniture.map((f, i) => ({ f, n: i + 1, entry: catalogItem(f.type) }));
    const labels: { key: string; at: Pt }[] = [];

    /**
     * Draws a layer of furniture. In pencil each piece gets a fainter second pass beside its lines,
     * under the fills, then the lines themselves, both with graphite grain; a layer at a time, so the
     * grain is worked out once per layer.
     */
    const drawLayer = (layer: typeof items) => {
        const shapes = layer.map((item) => {
            const corners = furnitureCorners(item.f).map(px);
            return { ...item, corners: sketch && item.entry.flat ? freehand(corners, sketch.rugWander) : corners };
        });
        const passes = sketch && sketch.secondPass > 0 ? new Mask(width, height) : null;
        const lines = sketch ? new Mask(width, height) : null;
        for (const { f, n, entry, corners } of shapes) {
            const colour = rgb(bodyColor(f, entry));
            const front = !entry.flat && !hangsOnWall(entry.shape) && !isRailing(f);
            if (sketch) {
                passes?.outline(
                    corners.map(([x, y]): Pt => [x + sketch.offset, y + sketch.offset * 0.75]),
                    Math.max(0.4, sketch.thickness * 0.55),
                );
                lines?.outline(corners, Math.max(1, sketch.thickness));
                // Its front: corners 2 and 3 (front-right, front-left).
                if (front) lines?.stroke(corners[2]!, corners[3]!, sketch.thickness + 1.5);
            }
            const key = String(n);
            legend[key] = { id: f.id, what: furnitureLabel(f.type) };
            // A rug lies under other furniture: its number goes towards a corner, clear of what stands on it.
            const [cx, cy] = px({ x: f.x, y: f.y });
            const at: Pt = entry.flat ? [cx + (corners[0]![0] - cx) * 0.7, cy + (corners[0]![1] - cy) * 0.7] : [cx, cy];
            labels.push({ key, at });
            if (sketch) continue;
            raster.fill(corners, colour, entry.flat ? 0.55 : 0.92);
            raster.outline(corners, darken(colour, 0.5), entry.flat ? 4 : 0);
            if (front) thick(raster, corners[2]!, corners[3]!, darken(colour, 0.35), 3);
        }
        if (!sketch || !pencil) return;
        passes?.grained(sketch.grain).paint(raster, pencil, sketch.secondPass);
        for (const { f, entry, corners } of shapes)
            raster.fill(corners, rgb(bodyColor(f, entry)), entry.flat ? 0.55 : 0.92);
        lines?.grained(sketch.grain).paint(raster, pencil, 1);
    };
    const above = items.filter((i) => isOverhead(i.f));
    // Openings in the floor, as architects draw them: a dashed cross, with the railing along their sides.
    for (const { f, n } of items) {
        if (!isStairwell(f)) continue;
        const well = stairwellOf(f);
        const outline = furnitureOutline(f).map(px);
        raster.fill(outline, [250, 250, 250]);
        raster.outline(outline, OUTLINE);
        const corners = furnitureCorners(f);
        const k = well.round ? Math.SQRT1_2 : 1;
        const [a, b, c, d] = corners.map((p) => px({ x: f.x + (p.x - f.x) * k, y: f.y + (p.y - f.y) * k })) as [
            Pt,
            Pt,
            Pt,
            Pt,
        ];
        for (const cross of [
            [a, c],
            [b, d],
        ])
            for (const [p, q] of dashes(cross, 8, 6, false)) raster.line(p, q, [120, 120, 120]);
        for (const rail of stairwellRailItems(f))
            raster.fill(
                furnitureCorners(rail).map(px),
                rgb(f.color ?? CANOPY_MATERIAL_LOOK[well.railing.material].color),
            );
        const key = String(n);
        legend[key] = { id: f.id, what: furnitureLabel(f.type) };
        labels.push({ key, at: px(f) });
    }
    const rugs = items.filter((i) => i.entry.flat && !isStairwell(i.f) && !isOverhead(i.f));
    const standing = items.filter((i) => !i.entry.flat && !isOverhead(i.f));
    drawLayer(rugs);

    // Sunlight through the windows on the floor and rugs, kept to the room it falls in, with the
    // shadows of the furniture standing in it.
    if (look?.sun.enabled) {
        const light = sunlight(plan, planVector(look.sun.direction, look.rotation), look.sun.height);
        if (light.patches.length > 0) {
            const lit = new Mask(width, height);
            for (const patch of light.patches) {
                const inRoom = patch.inRoom;
                lit.fill(patch.polygon.map(px), 1, inRoom ? (x, y) => inRoom(world(x, y)) : undefined);
            }
            for (const shade of light.shadows) lit.fill(shade.map(px), 0);
            lit.blur((look.sun.softness * s) / 2).paint(raster, SUNLIGHT, look.sun.strength);
        }
    }

    // Stairs: outline and treads.
    plan.stairs.forEach((st, i) => {
        const corners = stairOutline(st).map(px);
        raster.fill(corners, [250, 250, 250]);
        for (const step of stairSteps(st)) raster.outline(step.map(px), [120, 120, 120]);
        raster.outline(corners, OUTLINE);
        const key = `S${i + 1}`;
        legend[key] = { id: st.id, what: st.spiral ? 'spiral stair' : 'stair' };
        // The way up: a line from the first step (a dot) to an arrowhead.
        const { walk, arrowHead } = stairGeometry(st);
        for (const line of [walk, arrowHead])
            line.slice(1).forEach((p, k) => raster.line(px(line[k]!), px(p), OUTLINE));
        const [fx, fy] = px(walk[0]!);
        raster.fill(
            Array.from({ length: 12 }, (_, k): Pt => {
                const a = (k / 12) * Math.PI * 2;
                return [fx + Math.cos(a) * 4, fy + Math.sin(a) * 4];
            }),
            OUTLINE,
        );
        label(raster, key, px({ x: st.x, y: st.y }), OUTLINE);
    });

    // Drop shadows under the furniture, then the furniture itself.
    if (shadow && shadowOffset) {
        const shade = new Mask(width, height);
        const off = { x: shadowOffset.x * shadow.distance, y: shadowOffset.y * shadow.distance };
        for (const { f } of standing)
            shade.fill(furnitureCorners(f).map((p) => px({ x: p.x + off.x, y: p.y + off.y })));
        shade.blur((shadow.softness * s) / 2).paint(raster, [0, 0, 0], shadow.strength);
    }
    drawLayer(standing);

    // Wall finishes: a band of colour along each finished face, with tile and panel joints and
    // wallpaper dots, as the editor draws them.
    for (const band of finishBands(plan.walls, plan.openings)) {
        const colour = rgb(band.color);
        const edge = darken(colour, 0.6);
        const poly = band.polygon.map(px);
        raster.fill(poly, colour);
        raster.outline(poly, edge);
        for (const [a, b] of band.marks) raster.line(px(a), px(b), edge);
        for (const d of band.dots) raster.blend(Math.round(px(d)[0]), Math.round(px(d)[1]), edge, 1);
    }

    // Open edges: dashed, under the walls they meet.
    for (const w of plan.walls) {
        if (!w.open) continue;
        const { len, d } = wallFrame(w);
        const [dash, gap] = [12 / s, 7 / s];
        for (let t = 0; t < len; t += dash + gap)
            thick(raster, px(add(w.a, scale(d, t))), px(add(w.a, scale(d, Math.min(len, t + dash)))), WALL, 2);
    }

    // Walls, with the openings cut out: casting a shadow too, and in pencil, when the style says so.
    const pieces = wallPolygons(builtWalls(plan.walls)).flatMap(({ id, points }) => {
        const wall = plan.walls.find((w) => w.id === id);
        return wall ? wallPieces(wall, points, plan.openings) : [];
    });
    if (shadow?.walls && shadowOffset) {
        const shade = new Mask(width, height);
        const off = { x: shadowOffset.x * shadow.distance, y: shadowOffset.y * shadow.distance };
        for (const piece of pieces) shade.fill(piece.map((p) => px({ x: p.x + off.x, y: p.y + off.y })));
        shade.blur((shadow.softness * s) / 2).paint(raster, [0, 0, 0], shadow.strength);
    }
    if (sketch?.walls) {
        const solid = new Mask(width, height);
        for (const piece of pieces) solid.fill(piece.map(px));
        solid.grained(sketch.grain).paint(raster, WALL, 0.9);
    } else {
        for (const piece of pieces) raster.fill(piece.map(px), WALL);
    }

    // Windows and doors.
    let doors = 0;
    let windows = 0;
    for (const o of plan.openings) {
        const wall = plan.walls.find((w) => w.id === o.wallId);
        const span = wall && openingSpan(o, wall);
        if (!wall || !span) continue;
        const hole = openingCorners(wall, span).map(px);
        const mid: Pt = [(hole[0]![0] + hole[2]![0]) / 2, (hole[0]![1] + hole[2]![1]) / 2];
        if (o.kind === 'window') {
            raster.fill(hole, WINDOW);
            raster.outline(hole, darken(WINDOW, 0.55));
            const sym = coveringSymbol(o, wall);
            for (const panel of sym?.panels ?? []) raster.outline(panel.map(px), [120, 120, 120]);
            for (const curve of sym?.curves ?? [])
                curve.slice(1).forEach((p, i) => raster.line(px(curve[i]!), px(p), [120, 120, 120]));
            windows += 1;
            const key = `W${windows}`;
            legend[key] = { id: o.id, what: 'window' };
            labels.push({ key, at: mid });
        } else {
            const sym = doorSymbol(o, wall);
            for (const [a, b] of sym?.leaves ?? []) thick(raster, px(a), px(b), OUTLINE, 3);
            for (const arc of sym?.arcs ?? []) {
                const pts = arcPoints(arc).map(px);
                pts.slice(1).forEach((p, i) => raster.line(pts[i]!, p, [90, 90, 90], 4));
            }
            for (const panel of sym?.panels ?? []) raster.fill(panel.map(px), OUTLINE);
            for (const [a, b] of sym?.lines ?? []) raster.line(px(a), px(b), OUTLINE);
            doors += 1;
            const key = `D${doors}`;
            legend[key] = { id: o.id, what: `${o.style ?? 'swing'} door` };
            labels.push({ key, at: mid });
        }
    }

    // What hangs above head height, over everything it hangs over, without hiding it. Numbered towards a
    // corner, clear of what is under its middle.
    const lines = sketch && overhead === 'outline' ? new Mask(width, height) : null;
    for (const { f, n, entry } of above) {
        const key = String(n);
        // A canopy's posts stand on the floor: they show however its roof does.
        const canopy = isCanopy(f)
            ? canopyParts(canopyOf(f), f.width, f.depth, furnitureHeight(f)).map((p) => ({
                  kind: p.kind,
                  item: partItem(f, p),
              }))
            : [];
        const colour = rgb(
            f.color ?? (isCanopy(f) ? CANOPY_MATERIAL_LOOK[canopyOf(f).frame].color : (entry.color ?? '#d8d2c8')),
        );
        for (const p of canopy) if (p.kind === 'post') raster.fill(furnitureCorners(p.item).map(px), OUTLINE);
        const under = canopy.length > 0 ? canopyClearance(canopyOf(f), f.width, f.depth, furnitureHeight(f)).front : 0;
        const at = `overhead, from ${Math.round(canopy.length > 0 ? under : furnitureSpan(f).bottom)} cm up`;
        legend[key] = {
            id: f.id,
            what: `${furnitureLabel(f.type)} (${at}${overhead === 'hidden' ? ', not drawn' : ''})`,
        };
        if (overhead === 'hidden') continue;
        const outline = furnitureOutline(f).map(px);
        if (overhead === 'translucent') {
            raster.fill(outline, colour, OVERHEAD_OPACITY);
            raster.outline(outline, darken(colour, 0.5));
            for (const p of canopy)
                if (p.kind === 'rafter' || p.kind === 'purlin')
                    raster.fill(furnitureCorners(p.item).map(px), colour, OVERHEAD_OPACITY);
        } else {
            for (const [a, b] of dashes(outline, 11, 7)) {
                if (lines && sketch) lines.stroke(a, b, Math.max(1, sketch.thickness));
                else thick(raster, a, b, OUTLINE, 2);
            }
        }
        const [cx, cy] = px({ x: f.x, y: f.y });
        const corner = px(furnitureCorners(f)[1]!);
        labels.push({ key, at: [cx + (corner[0] - cx) * 0.8, cy + (corner[1] - cy) * 0.8] });
    }
    if (lines && sketch && pencil) lines.grained(sketch.grain).paint(raster, pencil, 1);

    // Notes: the leader line from what it points at (a dot) to the text, labelled where the text sits.
    plan.notes.forEach((note, i) => {
        const colour = NOTE[note.color] ?? NOTE.pencil;
        const pts = notePoints(note, plan).map(px);
        pts.slice(1).forEach((p, k) => thick(raster, pts[k]!, p, colour, 2));
        if (pts.length > 1) {
            const [x, y] = pts[0]!;
            raster.fill(
                Array.from({ length: 12 }, (_, k): Pt => {
                    const a = (k / 12) * Math.PI * 2;
                    return [x + Math.cos(a) * 4, y + Math.sin(a) * 4];
                }),
                colour,
            );
        }
        const key = `T${i + 1}`;
        legend[key] = { id: note.id, what: `note: ${note.text}` };
        label(raster, key, pts[pts.length - 1]!, colour);
    });

    for (const { key, at } of labels) label(raster, key, at, [20, 20, 120]);

    // Rooms, numbered as get_plan numbers them: at their name, or in their middle.
    rooms.forEach((room, i) => {
        const named = plan.roomNames.find((n) => room.contains(n.at));
        const key = `R${i + 1}`;
        legend[key] = named
            ? { id: named.id, what: `room ${i + 1}: ${named.name}` }
            : { what: `room ${i + 1}, without a name` };
        label(raster, key, px(named?.at ?? room.inside), [120, 40, 40]);
    });

    // A 1 m scale bar and the north arrow, bottom left.
    const barY = height - 18;
    thick(raster, [MARGIN, barY], [MARGIN + 100 * s, barY], OUTLINE, 3);
    label(raster, '1m', [MARGIN + 50 * s, barY - 12], OUTLINE);
    label(raster, 'N', [width - 24, 22], OUTLINE);
    thick(raster, [width - 24, 52], [width - 24, 34], OUTLINE, 2);
    raster.fill(
        [
            [width - 24, 30],
            [width - 30, 40],
            [width - 18, 40],
        ],
        OUTLINE,
    );

    return { png: raster.png(), legend };
};
