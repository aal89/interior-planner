import type { SketchColor } from '../../../shared/drawing-styles';
import type { PatternStroke, PatternTile } from '../../../shared/floor-patterns';
import type { Point } from '../../../shared/floor-plan';
import { type Pt, Raster, type RGB, rgb } from './modelPreview';

// What the plan picture needs to draw a plan in its drawing style, the way the editor's SVG filters do
// in the browser: masks that can be blurred (drop shadows, sunlight), smooth noise (marker strokes,
// graphite grain, rugs drawn freehand) and pencil lines. Plain code on pixels, like the rest of the
// picture.

/** The colour of each pencil on white paper, as the editor draws it. */
export const PENCIL: Record<SketchColor, RGB> = {
    graphite: [90, 90, 90],
    charcoal: [30, 30, 30],
    sepia: [139, 90, 43],
    blue: [3, 105, 161],
};

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/** A number between 0 and 1 for each lattice point, the same every time. */
const hash = (x: number, y: number, seed: number) => {
    let h = (x * 374761393 + y * 668265263 + seed * 2147483647) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
};

/** Smooth value noise around 0.5, varying about once per unit. */
const valueNoise = (x: number, y: number, seed: number) => {
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = x - x0;
    const fy = y - y0;
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const top = hash(x0, y0, seed) * (1 - sx) + hash(x0 + 1, y0, seed) * sx;
    const bottom = hash(x0, y0 + 1, seed) * (1 - sx) + hash(x0 + 1, y0 + 1, seed) * sx;
    return top * (1 - sy) + bottom * sy;
};

/** Fractal noise between 0 and 1: `octaves` layers of value noise, each twice as fine and half as strong. */
export const noise = (x: number, y: number, seed: number, octaves = 2) => {
    let sum = 0;
    let weight = 0;
    let amp = 1;
    let f = 1;
    for (let i = 0; i < octaves; i++) {
        sum += valueNoise(x * f, y * f, seed + i * 17) * amp;
        weight += amp;
        amp /= 2;
        f *= 2;
    }
    return sum / weight;
};

/** The fine noise graphite grain is made of, -0.5 to 0.5 per pixel each way: worked out once per size. */
let grainCache: { width: number; height: number; dx: Float32Array; dy: Float32Array } | null = null;
const grainField = (width: number, height: number) => {
    if (grainCache?.width === width && grainCache.height === height) return grainCache;
    const dx = new Float32Array(width * height);
    const dy = new Float32Array(width * height);
    for (let y = 0; y < height; y++)
        for (let x = 0; x < width; x++) {
            dx[y * width + x] = noise(x * 0.8, y * 0.8, 3) - 0.5;
            dy[y * width + x] = noise(x * 0.8, y * 0.8, 31) - 0.5;
        }
    grainCache = { width, height, dx, dy };
    return grainCache;
};

/** A grey layer the size of the picture, 0 to 1 per pixel: what is lit, shaded or drawn. */
export class Mask {
    readonly data: Float32Array;
    constructor(
        readonly width: number,
        readonly height: number,
    ) {
        this.data = new Float32Array(width * height);
    }

    get(x: number, y: number) {
        const xi = Math.round(x);
        const yi = Math.round(y);
        if (xi < 0 || yi < 0 || xi >= this.width || yi >= this.height) return 0;
        return this.data[yi * this.width + xi]!;
    }

    /** Sets every pixel of a polygon (even-odd) to `value`, where `keep` (given the pixel) allows. */
    fill(points: Pt[], value = 1, keep?: (x: number, y: number) => boolean) {
        if (points.length < 3) return;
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
                    if (!keep || keep(x, y)) this.data[y * this.width + x] = value;
            }
        }
    }

    /** A line `width` px thick with soft edges, added to what is there. */
    stroke(a: Pt, b: Pt, width: number) {
        const r = width / 2;
        const x0 = Math.max(0, Math.floor(Math.min(a[0], b[0]) - r - 1));
        const x1 = Math.min(this.width - 1, Math.ceil(Math.max(a[0], b[0]) + r + 1));
        const y0 = Math.max(0, Math.floor(Math.min(a[1], b[1]) - r - 1));
        const y1 = Math.min(this.height - 1, Math.ceil(Math.max(a[1], b[1]) + r + 1));
        const dx = b[0] - a[0];
        const dy = b[1] - a[1];
        const len2 = dx * dx + dy * dy || 1;
        for (let y = y0; y <= y1; y++)
            for (let x = x0; x <= x1; x++) {
                const px = x + 0.5 - a[0];
                const py = y + 0.5 - a[1];
                const t = clamp01((px * dx + py * dy) / len2);
                const d = Math.hypot(px - t * dx, py - t * dy);
                const cover = clamp01(r + 0.5 - d);
                const i = y * this.width + x;
                if (cover > this.data[i]!) this.data[i] = cover;
            }
    }

    /** A closed outline, every edge stroked. */
    outline(points: Pt[], width: number) {
        points.forEach((p, i) => this.stroke(p, points[(i + 1) % points.length]!, width));
    }

    /** A soft blur, about `radius` px of standard deviation: three box blurs each way. */
    blur(radius: number) {
        const r = Math.round(radius);
        if (r < 1) return this;
        const { width: w, height: h } = this;
        const tmp = new Float32Array(Math.max(w, h));
        const pass = (count: number, step: number, length: number, stride: number) => {
            for (let line = 0; line < count; line++) {
                const base = line * step;
                for (let k = 0; k < 3; k++) {
                    let sum = 0;
                    for (let i = -r; i <= r; i++)
                        sum += this.data[base + Math.min(length - 1, Math.max(0, i)) * stride]!;
                    for (let i = 0; i < length; i++) {
                        tmp[i] = sum / (2 * r + 1);
                        const add = Math.min(length - 1, i + r + 1);
                        const drop = Math.max(0, i - r);
                        sum += this.data[base + add * stride]! - this.data[base + drop * stride]!;
                    }
                    for (let i = 0; i < length; i++) this.data[base + i * stride] = tmp[i]!;
                }
            }
        };
        pass(h, w, w, 1);
        pass(w, 1, h, w);
        return this;
    }

    /** Paints `color` over the raster wherever the mask is, `alpha` at full strength. */
    paint(raster: Raster, color: RGB, alpha: number) {
        for (let y = 0; y < this.height; y++)
            for (let x = 0; x < this.width; x++) {
                const m = this.data[y * this.width + x]!;
                if (m > 0.004) raster.blend(x, y, color, m * alpha);
            }
    }

    /**
     * The mask with graphite grain, as the editor's pencil filter does it: every pixel takes its value
     * from a pixel up to `grain` / 2 px away, picked by fine noise, so edges turn rough and speckled.
     */
    grained(grain: number) {
        if (grain <= 0) return this;
        const field = grainField(this.width, this.height);
        const out = new Mask(this.width, this.height);
        for (let y = 0; y < this.height; y++)
            for (let x = 0; x < this.width; x++) {
                const i = y * this.width + x;
                out.data[i] = this.get(x + field.dx[i]! * grain, y + field.dy[i]! * grain);
            }
        return out;
    }
}

/**
 * A polygon as if drawn freehand: its edges cut into short pieces whose ends wander up to `wander` / 2
 * px, smoothly, like the editor's rugs.
 */
export const freehand = (points: Pt[], wander: number): Pt[] => {
    if (wander <= 0) return points;
    return points.flatMap((p, i) => {
        const q = points[(i + 1) % points.length]!;
        const steps = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 6));
        return Array.from({ length: steps }, (_, k): Pt => {
            const x = p[0] + ((q[0] - p[0]) * k) / steps;
            const y = p[1] + ((q[1] - p[1]) * k) / steps;
            return [
                x + (noise(x * 0.012, y * 0.012, 7) - 0.5) * wander * 2,
                y + (noise(x * 0.012, y * 0.012, 43) - 0.5) * wander * 2,
            ];
        });
    });
};

/** A floor pattern's joints are drawn at least this wide (px) and this strong, so they show in the picture. */
const MIN_JOINT_PX = 1;
const MIN_JOINT_OPACITY = 0.3;
/** The longest side of a pattern's tile once drawn, in px. */
const MAX_TILE_PX = 1600;

/**
 * The colour of a patterned floor at each point of the plan (cm), for a picture of `pxPerCm`: the
 * pattern's tile drawn once at three or more times the picture's size, then averaged over each pixel.
 */
export const floorSampler = (tile: PatternTile, pxPerCm: number): ((p: Point) => RGB) => {
    const q = Math.min(Math.max(pxPerCm * 3, 3), MAX_TILE_PX / Math.max(tile.width, tile.height));
    const w = Math.max(1, Math.round(tile.width * q));
    const h = Math.max(1, Math.round(tile.height * q));
    const raster = new Raster(w, h);
    const [kx, ky] = [w / tile.width, h / tile.height];
    const at = (p: Point): Pt => [p.x * kx, p.y * ky];

    const stroke = (lines: [Point, Point][], { color, opacity, width }: PatternStroke) => {
        const ink = rgb(color);
        const half = (Math.max(width, MIN_JOINT_PX / pxPerCm) * q) / 2;
        const alpha = Math.max(opacity, MIN_JOINT_OPACITY);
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
