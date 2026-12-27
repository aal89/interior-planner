import { promisify } from 'node:util';
import { deflate, deflateSync } from 'node:zlib';
import {
    type FurnitureModel,
    type ModelPart,
    PART_MATERIAL_COLORS,
    type PartMaterial,
} from '../../../shared/furniture-models';

// A picture of a Studio piece's 3D model, for the AI assistant that made it to look at: three views
// side by side, like a technical drawing (from the front, from its right side, from above), each part
// filled in its material's colour with a darker outline, nearer parts drawn over farther ones. The
// dashed grey box is the piece's size. Drawn in plain code into a PNG, so the server needs no image
// library (it compiles to a single binary).

export type RGB = [number, number, number];
export type Pt = [number, number];

const PANEL = 300;
const MARGIN = 24;
const GAP = 12;

export const rgb = (hex: string): RGB => {
    const n = Number.parseInt(hex.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
export const darken = ([r, g, b]: RGB, f: number): RGB => [r * f, g * f, b * f];

export class Raster {
    readonly data: Uint8Array;
    constructor(
        readonly width: number,
        readonly height: number,
    ) {
        this.data = new Uint8Array(width * height * 3).fill(255);
    }

    blend(x: number, y: number, [r, g, b]: RGB, alpha: number) {
        if (x < 0 || y < 0 || x >= this.width || y >= this.height) return;
        const i = (y * this.width + x) * 3;
        const d = this.data;
        d[i] = Math.round(d[i]! * (1 - alpha) + r * alpha);
        d[i + 1] = Math.round(d[i + 1]! * (1 - alpha) + g * alpha);
        d[i + 2] = Math.round(d[i + 2]! * (1 - alpha) + b * alpha);
    }

    /**
     * Fills a polygon (even-odd), sampling each row through its pixel centres. `hatch` draws diagonal
     * lines in that colour over it.
     */
    fill(points: Pt[], color: RGB, alpha = 1, hatch?: RGB) {
        const ys = points.map((p) => p[1]);
        const y0 = Math.max(0, Math.floor(Math.min(...ys)));
        const y1 = Math.min(this.height - 1, Math.ceil(Math.max(...ys)));
        for (let y = y0; y <= y1; y++) {
            const cy = y + 0.5;
            const xs: number[] = [];
            for (let i = 0; i < points.length; i++) {
                const [ax, ay] = points[i]!;
                const [bx, by] = points[(i + 1) % points.length]!;
                if ((ay <= cy && by > cy) || (by <= cy && ay > cy)) xs.push(ax + ((cy - ay) / (by - ay)) * (bx - ax));
            }
            xs.sort((a, b) => a - b);
            for (let k = 0; k + 1 < xs.length; k += 2) {
                for (let x = Math.max(0, Math.round(xs[k]!)); x < Math.min(this.width, Math.round(xs[k + 1]!)); x++)
                    this.blend(x, y, hatch && (x + y) % 6 < 2 ? hatch : color, alpha);
            }
        }
    }

    line([ax, ay]: Pt, [bx, by]: Pt, color: RGB, dash = 0) {
        const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay)));
        for (let i = 0; i <= steps; i++) {
            if (dash && Math.floor(i / dash) % 2 === 1) continue;
            const t = i / steps;
            this.blend(Math.round(ax + (bx - ax) * t), Math.round(ay + (by - ay) * t), color, 1);
        }
    }

    outline(points: Pt[], color: RGB, dash = 0) {
        points.forEach((p, i) => this.line(p, points[(i + 1) % points.length]!, color, dash));
    }

    png(): Buffer {
        return this.file(deflateSync(this.rows()));
    }

    /** As `png`, packed on another thread so the server can go on meanwhile. */
    async pngInBackground(): Promise<Buffer> {
        return this.file(await promisify(deflate)(this.rows()));
    }

    private rows(): Buffer {
        const raw = Buffer.alloc((this.width * 3 + 1) * this.height);
        for (let y = 0; y < this.height; y++) {
            raw[y * (this.width * 3 + 1)] = 0;
            raw.set(this.data.subarray(y * this.width * 3, (y + 1) * this.width * 3), y * (this.width * 3 + 1) + 1);
        }
        return raw;
    }

    private file(packed: Buffer): Buffer {
        const header = Buffer.alloc(13);
        header.writeUInt32BE(this.width, 0);
        header.writeUInt32BE(this.height, 4);
        header[8] = 8; // bit depth
        header[9] = 2; // truecolour RGB
        return Buffer.concat([
            Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
            chunk('IHDR', header),
            chunk('IDAT', packed),
            chunk('IEND', Buffer.alloc(0)),
        ]);
    }
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
});
const crc32 = (buf: Buffer) => {
    let c = 0xffffffff;
    for (const byte of buf) c = CRC_TABLE[(c ^ byte) & 0xff]! ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type: string, data: Buffer) => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, crc]);
};

/**
 * One view: which of the part's coordinates run right (u) and up (v) on the picture, which way is
 * towards the viewer (depth), and which cylinder axis points at the viewer (drawn round).
 */
type View = {
    u: (p: ModelPart) => [number, number]; // centre, size
    v: (p: ModelPart) => [number, number]; // bottom, size
    depth: (p: ModelPart) => number;
    facing: 'x' | 'y' | 'z';
    /** The cylinder axis that runs along u, and the one along v (with the sign of its far end on the picture). */
    alongU: 'x' | 'y' | 'z';
    alongV: { axis: 'x' | 'y' | 'z'; sign: 1 | -1 };
    /** The piece's own size in this view: across and up. */
    size: (m: FurnitureModel) => [number, number];
    /** Whether the bottom of the picture is the floor (else the view is centred). */
    floor: boolean;
};

const VIEWS: View[] = [
    // From the front: x to the right, z up; parts further forward are nearer.
    {
        u: (p) => [p.x, p.w],
        v: (p) => [p.z, p.h],
        depth: (p) => p.y + p.d / 2,
        facing: 'y',
        alongU: 'x',
        alongV: { axis: 'z', sign: 1 },
        size: (m) => [m.width, m.height],
        floor: true,
    },
    // From its right side: the front to the right, z up; parts further right are nearer.
    {
        u: (p) => [p.y, p.d],
        v: (p) => [p.z, p.h],
        depth: (p) => p.x + p.w / 2,
        facing: 'x',
        alongU: 'y',
        alongV: { axis: 'z', sign: 1 },
        size: (m) => [m.depth, m.height],
        floor: true,
    },
    // From above: x to the right, the back at the top; higher parts are nearer.
    {
        u: (p) => [p.x, p.w],
        v: (p) => [-p.y - p.d / 2, p.d],
        depth: (p) => p.z + p.h,
        facing: 'z',
        alongU: 'x',
        alongV: { axis: 'y', sign: -1 },
        size: (m) => [m.width, m.depth],
        floor: false,
    },
];

const ellipse = (cx: number, cy: number, rx: number, ry: number): Pt[] =>
    Array.from({ length: 40 }, (_, i) => {
        const a = (i / 40) * Math.PI * 2;
        return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry] as Pt;
    });

/** A part's outline in a view, in model cm with v up. */
const outline = (p: ModelPart, view: View): Pt[] => {
    const [uc, uw] = view.u(p);
    const [v0, vh] = view.v(p);
    const axis = p.axis ?? 'z';
    if (p.type === 'sphere' || (p.type === 'cylinder' && axis === view.facing))
        return ellipse(uc, v0 + vh / 2, uw / 2, vh / 2);
    const taper = p.type === 'cylinder' ? (p.taper ?? 1) : 1;
    if (taper !== 1 && axis === view.alongV.axis) {
        // Narrower at the far end of the axis: the top of an upright cylinder.
        const [near, far] = view.alongV.sign === 1 ? [v0, v0 + vh] : [v0 + vh, v0];
        return [
            [uc - uw / 2, near],
            [uc + uw / 2, near],
            [uc + (uw * taper) / 2, far],
            [uc - (uw * taper) / 2, far],
        ];
    }
    if (taper !== 1 && axis === view.alongU) {
        return [
            [uc - uw / 2, v0],
            [uc + uw / 2, v0 + vh / 2 - (vh * taper) / 2],
            [uc + uw / 2, v0 + vh / 2 + (vh * taper) / 2],
            [uc - uw / 2, v0 + vh],
        ];
    }
    return [
        [uc - uw / 2, v0],
        [uc + uw / 2, v0],
        [uc + uw / 2, v0 + vh],
        [uc - uw / 2, v0 + vh],
    ];
};

/**
 * The model drawn from the front, from its right side and from above, as a PNG. `body` is the
 * piece's main colour; `accent` parts are drawn a shade darker.
 */
export const modelPreviewPng = (model: FurnitureModel, body: string): Buffer => {
    const raster = new Raster(PANEL * 3 + GAP * 2, PANEL);
    const extent = Math.max(model.width, model.depth, model.height, ...model.parts.map((p) => p.z + p.h));
    const scale = (PANEL - 2 * MARGIN) / extent;
    const colorOf = (m: PartMaterial): RGB =>
        m === 'body' ? rgb(body) : m === 'accent' ? darken(rgb(body), 0.7) : rgb(PART_MATERIAL_COLORS[m]);

    VIEWS.forEach((view, i) => {
        const left = i * (PANEL + GAP);
        const [sw, sh] = view.size(model);
        // Model cm (v up) to pixels: centred across, on the floor line or centred up and down.
        const base = view.floor ? PANEL - MARGIN : PANEL / 2 + (sh * scale) / 2;
        const lift = view.floor ? 0 : -sh / 2;
        const px = ([u, v]: Pt): Pt => [left + PANEL / 2 + u * scale, base - (v - lift) * scale];

        raster.fill(
            [
                [left, 0],
                [left + PANEL, 0],
                [left + PANEL, PANEL],
                [left, PANEL],
            ],
            [250, 249, 247],
        );
        if (view.floor) raster.line([left + 4, base], [left + PANEL - 4, base], [150, 150, 150]);
        // The piece's size, dashed.
        const v0 = view.floor ? 0 : -sh / 2;
        raster.outline(
            [px([-sw / 2, v0]), px([sw / 2, v0]), px([sw / 2, v0 + sh]), px([-sw / 2, v0 + sh])],
            [185, 185, 185],
            4,
        );

        const order = [...model.parts].sort((a, b) => view.depth(a) - view.depth(b));
        for (const part of order) {
            const shape = outline(part, view).map(px);
            const color = colorOf(part.material);
            raster.fill(shape, color, part.material === 'glass' ? 0.4 : 1);
            raster.outline(shape, darken(color, 0.55));
        }
    });
    return raster.png();
};

/** How a view of a mesh projects a point (piece cm): right, up and towards the viewer. */
type MeshView = { project: (p: Vec3) => [number, number, number]; light: Vec3; floor: boolean };
type Vec3 = [number, number, number];

const normalise = ([x, y, z]: Vec3): Vec3 => {
    const l = Math.hypot(x, y, z) || 1;
    return [x / l, y / l, z / l];
};

const MESH_VIEWS: MeshView[] = [
    { project: ([x, y, z]) => [x, z, y], light: normalise([0.35, 1, 0.6]), floor: true },
    { project: ([x, y, z]) => [y, z, x], light: normalise([1, 0.35, 0.6]), floor: true },
    { project: ([x, y, z]) => [x, -y, z], light: normalise([0.35, 0.5, 1]), floor: false },
];

/**
 * A high-quality model (its triangles, from readGlb) drawn as the 3D view draws it: fitted to the
 * piece's size, from the front, its right side and above, flat shaded. Textures cannot be shown here:
 * a triangle has its material's base colour, hatched when an image texture colours it in the 3D view.
 */
export const meshPreviewPng = (
    mesh: {
        min: Vec3;
        max: Vec3;
        triangles: { a: Vec3; b: Vec3; c: Vec3; color: RGB; alpha: number; textured: boolean }[];
    },
    size: { width: number; depth: number; height: number },
): Buffer => {
    const raster = new Raster(PANEL * 3 + GAP * 2, PANEL);
    const extent = Math.max(size.width, size.depth, size.height);
    const scale = (PANEL - 2 * MARGIN) / extent;
    // Fitted as the 3D view fits it: centred across and front to back, standing on the floor.
    const fit = [size.width, size.depth, size.height].map((s, k) => s / Math.max(mesh.max[k]! - mesh.min[k]!, 1e-6));
    const centre = [(mesh.min[0] + mesh.max[0]) / 2, (mesh.min[1] + mesh.max[1]) / 2];
    const place = ([x, y, z]: Vec3): Vec3 => [
        (x - centre[0]!) * fit[0]!,
        (y - centre[1]!) * fit[1]!,
        (z - mesh.min[2]) * fit[2]!,
    ];
    const triangles = mesh.triangles.map((t) => ({ ...t, a: place(t.a), b: place(t.b), c: place(t.c) }));
    const sizes: [number, number][] = [
        [size.width, size.height],
        [size.depth, size.height],
        [size.width, size.depth],
    ];

    MESH_VIEWS.forEach((view, i) => {
        const left = i * (PANEL + GAP);
        const [sw, sh] = sizes[i]!;
        const base = view.floor ? PANEL - MARGIN : PANEL / 2 + (sh * scale) / 2;
        const lift = view.floor ? 0 : -sh / 2;
        const px = ([u, v]: [number, number]): Pt => [left + PANEL / 2 + u * scale, base - (v - lift) * scale];
        raster.fill(
            [
                [left, 0],
                [left + PANEL, 0],
                [left + PANEL, PANEL],
                [left, PANEL],
            ],
            [250, 249, 247],
        );
        if (view.floor) raster.line([left + 4, base], [left + PANEL - 4, base], [150, 150, 150]);
        const v0 = view.floor ? 0 : -sh / 2;
        raster.outline(
            [px([-sw / 2, v0]), px([sw / 2, v0]), px([sw / 2, v0 + sh]), px([-sw / 2, v0 + sh])],
            [185, 185, 185],
            4,
        );
        // Far triangles first; each shaded by how much it faces the light (either side: models are not always closed).
        const drawn = triangles
            .map((t) => {
                const [a, b, c] = [view.project(t.a), view.project(t.b), view.project(t.c)];
                return { t, a, b, c, depth: (a[2] + b[2] + c[2]) / 3 };
            })
            .sort((p, q) => p.depth - q.depth);
        for (const { t, a, b, c } of drawn) {
            const e1: Vec3 = [t.b[0] - t.a[0], t.b[1] - t.a[1], t.b[2] - t.a[2]];
            const e2: Vec3 = [t.c[0] - t.a[0], t.c[1] - t.a[1], t.c[2] - t.a[2]];
            const n = normalise([
                e1[1] * e2[2] - e1[2] * e2[1],
                e1[2] * e2[0] - e1[0] * e2[2],
                e1[0] * e2[1] - e1[1] * e2[0],
            ]);
            const lit = 0.45 + 0.55 * Math.abs(n[0] * view.light[0] + n[1] * view.light[1] + n[2] * view.light[2]);
            const shape = [px([a[0], a[1]]), px([b[0], b[1]]), px([c[0], c[1]])];
            // Slivers thinner than a pixel still count: grow them a little so the model has no cracks.
            const [cx, cy] = [
                (shape[0]![0] + shape[1]![0] + shape[2]![0]) / 3,
                (shape[0]![1] + shape[1]![1] + shape[2]![1]) / 3,
            ];
            const grown = shape.map(([x, y]): Pt => [x + Math.sign(x - cx) * 0.35, y + Math.sign(y - cy) * 0.35]);
            raster.fill(grown, darken(t.color, lit), t.alpha, t.textured ? darken(t.color, lit * 0.6) : undefined);
        }
    });
    return raster.png();
};
