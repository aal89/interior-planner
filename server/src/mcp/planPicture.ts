import {
    type FloorPlan,
    furnitureCorners,
    type NoteColor,
    notePoints,
    openingCorners,
    openingSpan,
    type Point,
    planBounds,
    stairCorners,
    stairSteps,
    wallPieces,
    wallPolygons,
} from '../../../shared/floor-plan';
import { catalogItem, hangsOnWall } from '../../../shared/furniture';
import { type Arc, coveringSymbol, doorSymbol } from '../../../shared/openings';
import { allRooms } from '../../../shared/rooms';
import { finishBands } from '../../../shared/wall-finish';
import { darken, type Pt, Raster, type RGB, rgb } from './modelPreview';
import { furnitureLabel } from './planSummary';

// A plan seen from above, for the AI assistant that drew it to look at its own work: floors, walls with
// their doors (leaf and dashed swing) and windows (blue), stairs, and every piece of furniture in its
// colour with its front edge drawn thick, numbered. A legend says what each number is. North is up,
// with a 1 m grid. Wall finishes are a band of their colour along the wall. Notes are their leader line with a label where the text sits. Drawn in plain code,
// like the model previews.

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

/** The plan from above as a PNG, with what each label on it stands for. Null for an empty plan. */
export const planPicture = (plan: FloorPlan): { png: Buffer; legend: PlanLegend } | null => {
    const bounds = planBounds(plan);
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

    // Floors: each room in the colour it was painted, else a light floor.
    const rooms = allRooms(plan.walls);
    const colours = rooms.map((room) => {
        const fill = plan.fills.find((f) => room.contains(f.seed));
        return fill ? rgb(fill.color) : FLOOR;
    });
    if (rooms.length > 0) {
        for (let y = 0; y < height; y++)
            for (let x = 0; x < width; x++) {
                const p = world(x, y);
                const i = rooms.findIndex((room) => room.contains(p));
                if (i >= 0) raster.blend(x, y, colours[i]!, 0.8);
            }
    }

    // Stairs: outline and treads.
    plan.stairs.forEach((st, i) => {
        const corners = stairCorners(st).map(px);
        raster.fill(corners, [250, 250, 250]);
        for (const step of stairSteps(st)) raster.outline(step.map(px), [120, 120, 120]);
        raster.outline(corners, OUTLINE);
        const key = `S${i + 1}`;
        legend[key] = { id: st.id, what: 'stair' };
        label(raster, key, px({ x: st.x, y: st.y }), OUTLINE);
    });

    // Furniture: flat things (rugs) first, then the rest; numbered in plan order.
    const order = plan.furniture
        .map((f, i) => ({ f, n: i + 1 }))
        .sort((a, b) => Number(!catalogItem(a.f.type).flat) - Number(!catalogItem(b.f.type).flat));
    const labels: { key: string; at: Pt }[] = [];
    for (const { f, n } of order) {
        const entry = catalogItem(f.type);
        const colour = rgb(f.color ?? entry.color ?? '#d8d2c8');
        const corners = furnitureCorners(f).map(px);
        raster.fill(corners, colour, entry.flat ? 0.55 : 0.92);
        raster.outline(corners, darken(colour, 0.5), entry.flat ? 4 : 0);
        // Its front: corners 2 and 3 (front-right, front-left).
        if (!entry.flat && !hangsOnWall(entry.shape)) thick(raster, corners[2]!, corners[3]!, darken(colour, 0.35), 3);
        const key = String(n);
        legend[key] = { id: f.id, what: furnitureLabel(f.type) };
        // A rug lies under other furniture: its number goes towards a corner, clear of what stands on it.
        const [cx, cy] = px({ x: f.x, y: f.y });
        const at: Pt = entry.flat ? [cx + (corners[0]![0] - cx) * 0.7, cy + (corners[0]![1] - cy) * 0.7] : [cx, cy];
        labels.push({ key, at });
    }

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

    // Walls, with the openings cut out.
    for (const { id, points } of wallPolygons(plan.walls)) {
        const wall = plan.walls.find((w) => w.id === id);
        if (!wall) continue;
        for (const piece of wallPieces(wall, points, plan.openings)) raster.fill(piece.map(px), WALL);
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
