// Wall detection from raster floor plan drawings. Pure: works on RGBA pixels, no DOM.
//
// It targets the common estate-agent style of drawing, where walls are solid black or near-black
// fills and everything else (dimension lines, text, door swings, furniture) is either thin or not
// dark. The steps:
//
//   1. Mask the dark, unsaturated pixels.
//   2. Keep only pixels inside a run at least `minWallPx` long both horizontally and vertically.
//      That strips text, dimension lines and door arcs, which are all thinner than a wall.
//   3. Split what is left into horizontal and vertical pixels (whichever run is longer).
//   4. Cut each connected group into straight segments where its cross-section stays constant.
//   5. Join segment ends to the centre-line of the perpendicular wall they run into, so corners and
//      T-junctions meet exactly.
//
// Coordinates are image pixels throughout; the caller applies the scale.

import { newId, type Point, type Wall } from '@/lib/floor-plan';

export type RasterImage = { width: number; height: number; data: Uint8ClampedArray };

/** An axis-aligned wall in image pixels: centre-line a→b plus thickness. */
export type PxWall = { a: Point; b: Point; thickness: number };

export type Detection = {
    width: number;
    height: number;
    walls: PxWall[];
    /** Bounding box of all walls including their thickness. */
    bounds: { min: Point; max: Point };
    /** Length-weighted 90th percentile wall thickness: in practice the exterior walls. */
    exteriorThickness: number;
};

/** Typical exterior wall thickness (cm) used to guess a scale before the user measures one. */
export const ASSUMED_EXTERIOR_WALL_CM = 30;

const DARK_LUMINANCE = 80;
const MAX_DARK_SATURATION = 80;
/** Cross-section change (px) that starts a new segment. */
const PROFILE_TOLERANCE = 2;

type Segment = {
    /** 'h': runs along x, `c` is its centre y. 'v': runs along y, `c` is its centre x. */
    o: 'h' | 'v';
    c: number;
    s0: number;
    s1: number;
    t: number;
};

const darkMask = ({ width, height, data }: RasterImage): Uint8Array => {
    const mask = new Uint8Array(width * height);
    for (let i = 0; i < mask.length; i++) {
        const r = data[i * 4];
        const g = data[i * 4 + 1];
        const b = data[i * 4 + 2];
        const a = data[i * 4 + 3];
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        const sat = Math.max(r, g, b) - Math.min(r, g, b);
        mask[i] = a >= 128 && lum < DARK_LUMINANCE && sat < MAX_DARK_SATURATION ? 1 : 0;
    }
    return mask;
};

/** Length of the horizontal and vertical run each set pixel belongs to. */
const runLengths = (mask: Uint8Array, w: number, h: number) => {
    const hrun = new Uint16Array(w * h);
    const vrun = new Uint16Array(w * h);
    for (let y = 0; y < h; y++) {
        let start = -1;
        for (let x = 0; x <= w; x++) {
            const on = x < w && mask[y * w + x] === 1;
            if (on && start < 0) start = x;
            if (!on && start >= 0) {
                const len = Math.min(x - start, 65535);
                for (let k = start; k < x; k++) hrun[y * w + k] = len;
                start = -1;
            }
        }
    }
    for (let x = 0; x < w; x++) {
        let start = -1;
        for (let y = 0; y <= h; y++) {
            const on = y < h && mask[y * w + x] === 1;
            if (on && start < 0) start = y;
            if (!on && start >= 0) {
                const len = Math.min(y - start, 65535);
                for (let k = start; k < y; k++) vrun[k * w + x] = len;
                start = -1;
            }
        }
    }
    return { hrun, vrun };
};

/** 4-connected components; returns a label per pixel (0 = background) and each label's bbox. */
const components = (mask: Uint8Array, w: number, h: number) => {
    const labels = new Int32Array(w * h);
    const boxes: { x0: number; y0: number; x1: number; y1: number }[] = [];
    const stack = new Int32Array(w * h);
    for (let i = 0; i < mask.length; i++) {
        if (!mask[i] || labels[i]) continue;
        const label = boxes.length + 1;
        const box = { x0: w, y0: h, x1: -1, y1: -1 };
        let top = 0;
        stack[top++] = i;
        labels[i] = label;
        while (top > 0) {
            const p = stack[--top];
            const x = p % w;
            const y = (p - x) / w;
            if (x < box.x0) box.x0 = x;
            if (x > box.x1) box.x1 = x;
            if (y < box.y0) box.y0 = y;
            if (y > box.y1) box.y1 = y;
            const neighbours = [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1];
            for (const n of neighbours) {
                if (n >= 0 && mask[n] && !labels[n]) {
                    labels[n] = label;
                    stack[top++] = n;
                }
            }
        }
        boxes.push(box);
    }
    return { labels, boxes };
};

/**
 * Cut one component into straight segments. Walks along the component's long axis and starts a
 * new segment whenever the cross-section (its two edges) moves by more than PROFILE_TOLERANCE.
 */
const segmentsOf = (
    o: 'h' | 'v',
    labels: Int32Array,
    label: number,
    box: { x0: number; y0: number; x1: number; y1: number },
    w: number,
    minLen: number,
): Segment[] => {
    const out: Segment[] = [];
    const [a0, a1, b0, b1] = o === 'h' ? [box.x0, box.x1, box.y0, box.y1] : [box.y0, box.y1, box.x0, box.x1];
    const at = (along: number, across: number) => (o === 'h' ? labels[across * w + along] : labels[along * w + across]);

    let cur: { start: number; end: number; lo: number; hi: number; loSum: number; hiSum: number } | null = null;
    const flush = () => {
        if (cur && cur.end - cur.start + 1 >= minLen) {
            const n = cur.end - cur.start + 1;
            const lo = cur.loSum / n;
            const hi = cur.hiSum / n + 1;
            out.push({ o, c: (lo + hi) / 2, s0: cur.start, s1: cur.end + 1, t: hi - lo });
        }
        cur = null;
    };

    for (let s = a0; s <= a1; s++) {
        let lo = -1;
        let hi = -1;
        let count = 0;
        for (let q = b0; q <= b1; q++) {
            if (at(s, q) === label) {
                if (lo < 0) lo = q;
                hi = q;
                count++;
            }
        }
        // A cross-section with holes in it is not a solid wall.
        const solid = lo >= 0 && count >= (hi - lo + 1) * 0.8;
        if (solid && cur && Math.abs(lo - cur.lo) <= PROFILE_TOLERANCE && Math.abs(hi - cur.hi) <= PROFILE_TOLERANCE) {
            cur.end = s;
            cur.loSum += lo;
            cur.hiSum += hi;
        } else {
            flush();
            if (solid) cur = { start: s, end: s, lo, hi, loSum: lo, hiSum: hi };
        }
    }
    flush();
    return out;
};

/** Merge collinear neighbours that the profile walk split on a pixel of noise. */
const mergeCollinear = (segs: Segment[]): Segment[] => {
    const sorted = [...segs].sort((p, q) =>
        p.o === q.o ? (p.c === q.c ? p.s0 - q.s0 : p.c - q.c) : p.o < q.o ? -1 : 1,
    );
    const out: Segment[] = [];
    for (const s of sorted) {
        const prev = out.find(
            (p) =>
                p.o === s.o &&
                Math.abs(p.c - s.c) <= PROFILE_TOLERANCE &&
                Math.abs(p.t - s.t) <= PROFILE_TOLERANCE &&
                s.s0 - p.s1 <= PROFILE_TOLERANCE &&
                p.s0 - s.s1 <= PROFILE_TOLERANCE,
        );
        if (prev) {
            const lp = prev.s1 - prev.s0;
            const ls = s.s1 - s.s0;
            prev.c = (prev.c * lp + s.c * ls) / (lp + ls);
            prev.t = (prev.t * lp + s.t * ls) / (lp + ls);
            prev.s0 = Math.min(prev.s0, s.s0);
            prev.s1 = Math.max(prev.s1, s.s1);
        } else {
            out.push({ ...s });
        }
    }
    return out;
};

const segRect = (s: Segment) => {
    const half = s.t / 2;
    return s.o === 'h'
        ? { x0: s.s0, x1: s.s1, y0: s.c - half, y1: s.c + half }
        : { x0: s.c - half, x1: s.c + half, y0: s.s0, y1: s.s1 };
};

/** Fraction of pixels inside a rectangle that satisfy `test`. */
const fraction = (
    r: { x0: number; y0: number; x1: number; y1: number },
    w: number,
    h: number,
    test: (i: number) => boolean,
) => {
    const x0 = Math.max(0, Math.floor(r.x0));
    const y0 = Math.max(0, Math.floor(r.y0));
    const x1 = Math.min(w, Math.ceil(r.x1));
    const y1 = Math.min(h, Math.ceil(r.y1));
    let hit = 0;
    let total = 0;
    for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
            total++;
            if (test(y * w + x)) hit++;
        }
    }
    return total === 0 ? 0 : hit / total;
};

/**
 * Re-join collinear pieces of one wall that were cut apart where an irregular dark shape (a stair,
 * a diagonal cupboard) touches it. Only bridges gaps that are themselves solid dark, so window
 * and door openings stay open.
 */
const bridgeDarkGaps = (segs: Segment[], dark: Uint8Array, w: number, h: number): Segment[] => {
    const out = [...segs].sort((p, q) => (p.o === q.o ? p.s0 - q.s0 : p.o < q.o ? -1 : 1)).map((x) => ({ ...x }));
    let merged = true;
    while (merged) {
        merged = false;
        for (let i = 0; i < out.length && !merged; i++) {
            for (let j = 0; j < out.length && !merged; j++) {
                const p = out[i];
                const q = out[j];
                if (i === j || p.o !== q.o || q.s0 < p.s1) continue;
                const t = Math.max(p.t, q.t);
                const gap = q.s0 - p.s1;
                if (gap > t * 3 || Math.abs(p.c - q.c) > t / 4 || Math.abs(p.t - q.t) > t / 4) continue;
                const c = (p.c + q.c) / 2;
                const between = segRect({ o: p.o, c, s0: p.s1, s1: q.s0, t: Math.min(p.t, q.t) });
                if (gap > 0 && fraction(between, w, h, (k) => dark[k] === 1) < 0.9) continue;
                const lp = p.s1 - p.s0;
                const lq = q.s1 - q.s0;
                out[i] = { o: p.o, c: lp >= lq ? p.c : q.c, t: lp >= lq ? p.t : q.t, s0: p.s0, s1: q.s1 };
                out.splice(j, 1);
                merged = true;
            }
        }
    }
    return out;
};

/** Segments whose surroundings are strongly coloured belong to symbols (a hob), not walls. */
const isAmongColour = (s: Segment, img: RasterImage) => {
    const r = segRect(s);
    const pad = s.t;
    const { data, width, height } = img;
    const colourful = fraction(
        { x0: r.x0 - pad, y0: r.y0 - pad, x1: r.x1 + pad, y1: r.y1 + pad },
        width,
        height,
        (i) => {
            const red = data[i * 4];
            const green = data[i * 4 + 1];
            const blue = data[i * 4 + 2];
            return Math.max(red, green, blue) - Math.min(red, green, blue) > 120;
        },
    );
    return colourful > 0.03;
};

/**
 * Drop groups of touching segments whose overall extent is small: arrows, markers and posts. Real
 * walls, even short free-standing ones, span more than a wall-and-a-half.
 */
const dropSmallClusters = (segs: Segment[], tolerance: number, minExtent: number): Segment[] => {
    const rects = segs.map(segRect);
    const touches = (a: number, b: number) =>
        rects[b].x0 <= rects[a].x1 + tolerance &&
        rects[b].x1 >= rects[a].x0 - tolerance &&
        rects[b].y0 <= rects[a].y1 + tolerance &&
        rects[b].y1 >= rects[a].y0 - tolerance;
    const group = new Int32Array(segs.length).fill(-1);
    const keep = new Array<boolean>(segs.length).fill(false);
    for (let i = 0; i < segs.length; i++) {
        if (group[i] >= 0) continue;
        const members = [i];
        group[i] = i;
        for (let k = 0; k < members.length; k++) {
            for (let j = 0; j < segs.length; j++) {
                if (group[j] < 0 && touches(members[k], j)) {
                    group[j] = i;
                    members.push(j);
                }
            }
        }
        const x0 = Math.min(...members.map((m) => rects[m].x0));
        const x1 = Math.max(...members.map((m) => rects[m].x1));
        const y0 = Math.min(...members.map((m) => rects[m].y0));
        const y1 = Math.max(...members.map((m) => rects[m].y1));
        const big = Math.max(x1 - x0, y1 - y0) >= minExtent;
        for (const m of members) keep[m] = big;
    }
    return segs.filter((_, i) => keep[i]);
};

/** Move each segment end that runs into a perpendicular wall onto that wall's centre-line. */
const joinEnds = (segs: Segment[], tolerance: number): Segment[] =>
    segs.map((s) => {
        const snapEnd = (e: number) => {
            let best = e;
            let bestDist = Infinity;
            for (const o of segs) {
                if (o.o === s.o) continue;
                const d = Math.abs(e - o.c);
                const reachesAcross = d <= o.t / 2 + tolerance;
                const coversUs = s.c >= o.s0 - s.t / 2 - tolerance && s.c <= o.s1 + s.t / 2 + tolerance;
                if (reachesAcross && coversUs && d < bestDist) {
                    best = o.c;
                    bestDist = d;
                }
            }
            return best;
        };
        return { ...s, s0: snapEnd(s.s0), s1: snapEnd(s.s1) };
    });

const weightedPercentile = (segs: Segment[], p: number) => {
    const sorted = [...segs].sort((a, b) => a.t - b.t);
    const total = sorted.reduce((sum, s) => sum + (s.s1 - s.s0), 0);
    let acc = 0;
    for (const s of sorted) {
        acc += s.s1 - s.s0;
        if (acc >= total * p) return s.t;
    }
    return sorted.at(-1)?.t ?? 0;
};

export const detectWalls = (img: RasterImage): Detection => {
    const { width: w, height: h } = img;
    // Thinnest wall we accept, scaled to the drawing: ~6 px on a 2500 px drawing. Text strokes and
    // dimension lines on such a drawing are 1–4 px.
    const minWallPx = Math.max(4, Math.round(Math.max(w, h) / 400));

    const dark = darkMask(img);
    const first = runLengths(dark, w, h);
    const core = new Uint8Array(w * h);
    for (let i = 0; i < core.length; i++) {
        core[i] = dark[i] && Math.min(first.hrun[i], first.vrun[i]) >= minWallPx ? 1 : 0;
    }

    // Runs again on the cleaned mask, so a dimension line touching a wall no longer stretches it.
    const { hrun, vrun } = runLengths(core, w, h);
    const horizontal = new Uint8Array(w * h);
    const vertical = new Uint8Array(w * h);
    for (let i = 0; i < core.length; i++) {
        if (!core[i]) continue;
        if (hrun[i] >= vrun[i]) horizontal[i] = 1;
        else vertical[i] = 1;
    }

    let segs: Segment[] = [];
    for (const [o, mask] of [
        ['h', horizontal],
        ['v', vertical],
    ] as const) {
        const { labels, boxes } = components(mask, w, h);
        boxes.forEach((box, i) => {
            segs.push(...segmentsOf(o, labels, i + 1, box, w, minWallPx));
        });
    }
    segs = mergeCollinear(segs).filter((s) => !isAmongColour(s, img));
    segs = bridgeDarkGaps(segs, dark, w, h);

    // Solid blocks far thicker than the exterior walls are appliances or symbols, not walls.
    const exteriorThickness = weightedPercentile(segs, 0.9);
    segs = segs.filter((s) => s.t <= exteriorThickness * 1.5);
    segs = dropSmallClusters(segs, minWallPx, exteriorThickness * 1.5);
    segs = joinEnds(segs, minWallPx);

    const walls: PxWall[] = segs
        .filter((s) => s.s1 - s.s0 > 0.5)
        .map((s) =>
            s.o === 'h'
                ? { a: { x: s.s0, y: s.c }, b: { x: s.s1, y: s.c }, thickness: s.t }
                : { a: { x: s.c, y: s.s0 }, b: { x: s.c, y: s.s1 }, thickness: s.t },
        );

    const min = { x: w, y: h };
    const max = { x: 0, y: 0 };
    for (const r of walls.map(wallRect)) {
        min.x = Math.min(min.x, r.x0);
        min.y = Math.min(min.y, r.y0);
        max.x = Math.max(max.x, r.x1);
        max.y = Math.max(max.y, r.y1);
    }

    return { width: w, height: h, walls, bounds: { min, max }, exteriorThickness };
};

/** The axis-aligned rectangle a detected wall covers. */
export const wallRect = (wall: PxWall) => {
    const half = wall.thickness / 2;
    const horizontal = wall.a.y === wall.b.y;
    return horizontal
        ? {
              x0: Math.min(wall.a.x, wall.b.x),
              x1: Math.max(wall.a.x, wall.b.x),
              y0: wall.a.y - half,
              y1: wall.a.y + half,
          }
        : {
              x0: wall.a.x - half,
              x1: wall.a.x + half,
              y0: Math.min(wall.a.y, wall.b.y),
              y1: Math.max(wall.a.y, wall.b.y),
          };
};

/**
 * Snap a point to the nearest wall face, per axis. Used for the scale measurement, so clicking
 * near the inside of a wall lands exactly on it, as dimension lines in drawings do.
 */
export const snapToWallFaces = (p: Point, walls: PxWall[], tolerance: number): Point => {
    let x = p.x;
    let y = p.y;
    let dx = tolerance;
    let dy = tolerance;
    for (const r of walls.map(wallRect)) {
        for (const cx of [r.x0, r.x1]) {
            if (Math.abs(cx - p.x) < dx && p.y >= r.y0 - tolerance && p.y <= r.y1 + tolerance) {
                x = cx;
                dx = Math.abs(cx - p.x);
            }
        }
        for (const cy of [r.y0, r.y1]) {
            if (Math.abs(cy - p.y) < dy && p.x >= r.x0 - tolerance && p.x <= r.x1 + tolerance) {
                y = cy;
                dy = Math.abs(cy - p.y);
            }
        }
    }
    return { x, y };
};

/** Half-centimetre grid for imported coordinates: finer than any drawing is accurate. */
const roundCm = (v: number) => Math.round(v * 2) / 2;

/**
 * Convert a detection to plan walls at `cmPerPx`, with the top-left of the detected walls at the
 * world origin. Also returns where the source image sits in world space, for the underlay.
 */
export const toPlan = (detection: Detection, cmPerPx: number) => {
    const { min } = detection.bounds;
    const toCm = (p: Point): Point => ({ x: roundCm((p.x - min.x) * cmPerPx), y: roundCm((p.y - min.y) * cmPerPx) });
    const walls: Wall[] = detection.walls.map((w) => ({
        id: newId(),
        a: toCm(w.a),
        b: toCm(w.b),
        thickness: Math.max(1, Math.round(w.thickness * cmPerPx)),
    }));
    const imageRect = {
        x: -min.x * cmPerPx,
        y: -min.y * cmPerPx,
        width: detection.width * cmPerPx,
        height: detection.height * cmPerPx,
    };
    return { walls, imageRect };
};
