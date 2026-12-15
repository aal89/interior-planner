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

import { newId, type Opening, type Point, type Wall } from '@shared/floor-plan';

export type RasterImage = { width: number; height: number; data: Uint8ClampedArray };

/** An axis-aligned wall in image pixels: centre-line a→b plus thickness. */
export type PxWall = { a: Point; b: Point; thickness: number };

/** A door or window found in a wall, as an interval along that wall's axis in image pixels. */
export type PxOpening = {
    wall: number;
    kind: 'door' | 'window';
    from: number;
    to: number;
    /** Doors: the hinge is at `to` rather than `from`. */
    hingeAtEnd: boolean;
    /** Doors: swings towards +x / +y (image axes) rather than −x / −y. */
    towardsPositive: boolean;
};

export type Detection = {
    width: number;
    height: number;
    walls: PxWall[];
    openings: PxOpening[];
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

// ---------- openings ----------
//
// In these drawings every opening, door or window, is drawn as a light "frame": thin grey lines
// running along the wall inside the wall's width, where the solid black stops. Doors add a leaf (a
// long thin line at right angles to the wall) and a swing arc. So:
//
//   1. From every free wall end, walk along the wall's axis to the next wall. If most of the way is
//      framed, it is an opening: the wall is continued across it.
//   2. Inside each opening, look for door leaves; whatever framed stretch is left is a window on an
//      exterior wall, or a doorway on an interior one.

const luminance = (img: RasterImage, x: number, y: number) => {
    const xi = Math.round(x);
    const yi = Math.round(y);
    if (xi < 0 || yi < 0 || xi >= img.width || yi >= img.height) return 255;
    const i = (yi * img.width + xi) * 4;
    return 0.299 * img.data[i] + 0.587 * img.data[i + 1] + 0.114 * img.data[i + 2];
};

/** A point on a segment's axis: `along` on its long axis, `across` on its short one. */
const axisPoint = (o: 'h' | 'v', along: number, across: number) =>
    o === 'h' ? { x: along, y: across } : { x: across, y: along };

const insideRect = (p: Point, r: { x0: number; y0: number; x1: number; y1: number }, pad: number) =>
    p.x >= r.x0 - pad && p.x <= r.x1 + pad && p.y >= r.y0 - pad && p.y <= r.y1 + pad;

/** True where the wall band shows a frame: at least two thin dark lines across it. */
const isFramed = (img: RasterImage, o: 'h' | 'v', along: number, c: number, t: number) => {
    let runs = 0;
    let inDark = false;
    for (let q = Math.floor(c - t / 2); q <= Math.ceil(c + t / 2); q++) {
        const p = axisPoint(o, along, q);
        const dark = luminance(img, p.x, p.y) < 170;
        if (dark && !inDark) runs++;
        inDark = dark;
    }
    return runs >= 2;
};

/** Length of a thin dark line leaving the wall face at `along`, going `side` (±1) across the wall. */
const leafLength = (img: RasterImage, s: Segment, along: number, side: number, max: number) => {
    const start = s.c + side * (s.t / 2 + 2);
    let len = 0;
    let misses = 0;
    for (let k = 0; k < max; k++) {
        const across = start + side * k;
        let dark = false;
        for (const da of [-1, 0, 1]) {
            const p = axisPoint(s.o, along + da, across);
            if (luminance(img, p.x, p.y) < 150) dark = true;
        }
        if (dark) {
            len = k + 1;
            misses = 0;
        } else if (++misses > 2) break;
    }
    return len;
};

/** Is there a swing arc from a leaf of length `len` at `hinge`, closing towards `dir` along the wall? */
const hasArc = (img: RasterImage, s: Segment, hinge: number, side: number, dir: number, len: number) => {
    const face = s.c + side * (s.t / 2 + 2);
    let hits = 0;
    const samples = [0.35, 0.5, 0.65];
    for (const f of samples) {
        const angle = (f * Math.PI) / 2;
        const along = hinge + dir * len * Math.sin(angle);
        const across = face + side * len * Math.cos(angle);
        let dark = false;
        for (let dy = -2; dy <= 2 && !dark; dy++) {
            for (let dx = -2; dx <= 2 && !dark; dx++) {
                const p = axisPoint(s.o, along + dx, across + dy);
                if (luminance(img, p.x, p.y) < 190) dark = true;
            }
        }
        // A swing is a thin line: light just inside and outside it, unlike a grey cupboard or floor.
        // Its radius can be a little more than the leaf as measured, so look for it around there.
        const lum = (r: number) => {
            const p = axisPoint(s.o, hinge + dir * r * Math.sin(angle), face + side * r * Math.cos(angle));
            return luminance(img, p.x, p.y);
        };
        let thin = false;
        for (let r = len - 3; r <= len + 8 && !thin; r++) {
            const around = Math.min(lum(r - ARC_CLEARANCE_PX), lum(r + ARC_CLEARANCE_PX));
            if (lum(r) < 190 && around - lum(r) >= ARC_CONTRAST) thin = true;
        }
        if (dark && thin) hits++;
    }
    return hits >= 2;
};

/** How far (px) inside and outside a swing arc the drawing must be lighter, for it to be a thin line. */
const ARC_CLEARANCE_PX = 5;
/** How much lighter (luminance) it must be there: floors are tinted, so compare rather than ask for white. */
const ARC_CONTRAST = 40;

/** Share of the wall band that must be dark for a line across it: a frame post, or where the wall resumes. */
const FRAME_LINE_SHARE = 0.4;

/**
 * Walk along the wall band from `from` in `dir` (±1), at most `limit` px, to the first line across
 * the band: a frame post or the end of the opening. That is where a door's frame stops; its leaf
 * is drawn a little shorter. Null when there is none within reach.
 */
const frameEdge = (img: RasterImage, s: Segment, from: number, dir: number, limit: number) => {
    for (let k = 0; k <= limit; k++) {
        const along = from + dir * k;
        let dark = 0;
        let total = 0;
        for (let q = Math.floor(s.c - s.t / 2); q <= Math.ceil(s.c + s.t / 2); q++) {
            const p = axisPoint(s.o, along, q);
            total++;
            if (luminance(img, p.x, p.y) < 170) dark++;
        }
        if (dark / total >= FRAME_LINE_SHARE) return along;
    }
    return null;
};

type Span = { o: 'h' | 'v'; c: number; t: number; from: number; to: number };

/**
 * Whether a span of wall has the outside on one of its sides. The paper around the building is pure
 * white, where room floors are tinted; that tells a window in a façade from a doorway between rooms.
 */
const facesOutside = (img: RasterImage, s: Segment, sp: Span, ext: number) => {
    for (const side of [-1, 1]) {
        let white = 0;
        let total = 0;
        for (let along = sp.from; along <= sp.to; along += 2) {
            for (const reach of [ext * 0.75, ext * 1.25, ext * 2]) {
                const p = axisPoint(s.o, along, s.c + side * (s.t / 2 + reach));
                total++;
                if (luminance(img, p.x, p.y) >= 250) white++;
            }
        }
        if (total > 0 && white / total >= 0.7) return true;
    }
    return false;
};

/**
 * Find a frame band running sideways from a wall end: thin dark lines parallel to the would-be wall,
 * just past the end's side. Returns its centre and width on `s`'s long axis, or null.
 */
const sideBand = (img: RasterImage, s: Segment, endAlong: number, side: number, ext: number) => {
    const probe = s.c + side * (s.t / 2 + 4);
    const runs: [number, number][] = [];
    let runStart = -1;
    const lo = Math.floor(endAlong - ext * 1.5);
    const hi = Math.ceil(endAlong + ext * 1.5);
    for (let a = lo; a <= hi + 1; a++) {
        const p = axisPoint(s.o, a, probe);
        const dark = a <= hi && luminance(img, p.x, p.y) < 170;
        if (dark && runStart < 0) runStart = a;
        if (!dark && runStart >= 0) {
            runs.push([runStart, a - 1]);
            runStart = -1;
        }
    }
    // Frame lines are thin; anything thick here is a wall or furniture, not a frame.
    const thin = runs.filter(([a, b]) => b - a + 1 <= 4);
    if (thin.length < 2) return null;
    // The band nearest the wall end.
    const near = thin.filter(([a, b]) => Math.min(Math.abs(a - endAlong), Math.abs(b - endAlong)) <= ext);
    if (near.length < 2) return null;
    const b0 = near[0][0];
    const b1 = near[near.length - 1][1] + 1;
    const width = b1 - b0;
    if (width < ext * 0.3 || width > ext * 1.6) return null;
    return { c: (b0 + b1) / 2, t: width, probe };
};

/** Walk from `start` along `o` at cross-position `c` until another wall; null unless mostly framed. */
const walkFramed = (
    img: RasterImage,
    o: 'h' | 'v',
    c: number,
    t: number,
    start: number,
    dir: number,
    others: Segment[],
    maxGap: number,
) => {
    let framed = 0;
    for (let k = 1; k <= maxGap; k++) {
        const p = axisPoint(o, start + dir * k, c);
        const hit = others.find((x) => insideRect(p, segRect(x), 0));
        if (hit) return { hit, k, framed };
        if (isFramed(img, o, start + dir * k, c, Math.max(t, 6))) framed++;
    }
    return null;
};

/** Find framed gaps at wall ends, and continue (or create) walls across them. */
const bridgeOpenings = (segs: Segment[], img: RasterImage, ext: number): { segs: Segment[]; spans: Span[] } => {
    const out = segs.map((x) => ({ ...x }));
    const spans: Span[] = [];
    const minGap = ext * 1.2;
    const maxGap = ext * 20;
    // An interior opening wider than this without a wall beyond it is a counter or a pass-through.
    const maxInteriorGap = ext * 4.5;
    const covered = (sp: Span) =>
        spans.some(
            (q) => q.o === sp.o && Math.abs(q.c - sp.c) < Math.max(q.t, sp.t) && sp.from < q.to && q.from < sp.to,
        );

    for (let i = 0; i < out.length; i++) {
        let restart = false;
        for (const dir of [-1, 1]) {
            const s = out[i];
            const endAlong = dir < 0 ? s.s0 : s.s1;
            const others = out.filter((_, j) => j !== i);

            // 1. Along the wall. A joined end is walked through the wall it joins (a T-junction can
            //    have an opening on its far side); a corner leads outside and fails the frame test.
            let start = endAlong;
            for (let k = 0; k < ext * 2; k++) {
                const p = axisPoint(s.o, endAlong + dir * k, s.c);
                if (!others.some((o) => insideRect(p, segRect(o), 1))) break;
                start = endAlong + dir * (k + 1);
            }
            const free = start === endAlong;
            const walk = walkFramed(img, s.o, s.c, s.t, start, dir, others, maxGap);
            const interior = s.t < ext * 0.75;
            if (walk && walk.k >= minGap && walk.framed >= walk.k * 0.6 && !(interior && walk.k > maxInteriorGap)) {
                const span: Span = {
                    o: s.o,
                    c: s.c,
                    t: s.t,
                    from: Math.min(start, start + dir * walk.k),
                    to: Math.max(start, start + dir * walk.k),
                };
                if (!covered(span)) {
                    spans.push(span);
                    const hit = walk.hit;
                    if (hit.o === s.o && Math.abs(hit.c - s.c) < Math.max(hit.t, s.t) / 2) {
                        out[i] = {
                            o: s.o,
                            c: s.s1 - s.s0 >= hit.s1 - hit.s0 ? s.c : hit.c,
                            t: Math.max(s.t, hit.t),
                            s0: Math.min(s.s0, hit.s0),
                            s1: Math.max(s.s1, hit.s1),
                        };
                        out.splice(out.indexOf(hit), 1);
                        restart = true;
                        break;
                    }
                    if (dir < 0) s.s0 = hit.o === s.o ? hit.s1 : hit.c;
                    else s.s1 = hit.o === s.o ? hit.s0 : hit.c;
                    continue;
                }
            }

            // 2. Sideways from a free end: a façade or doorway made entirely of frame, with no
            //    black stub of its own to start from.
            if (!free) continue;
            const o2 = s.o === 'h' ? 'v' : 'h';
            for (const side of [-1, 1]) {
                const band = sideBand(img, s, endAlong, side, ext);
                if (!band) continue;
                const begin = s.c + side * (s.t / 2);
                const w2 = walkFramed(img, o2, band.c, band.t, begin, side, others, maxGap);
                if (!w2 || w2.k < minGap || w2.framed < w2.k * 0.6) continue;
                if (band.t < ext * 0.75 && w2.k > maxInteriorGap) continue;
                const far = w2.hit.o === o2 ? (side > 0 ? w2.hit.s0 : w2.hit.s1) : w2.hit.c;
                const span: Span = {
                    o: o2,
                    c: band.c,
                    t: band.t,
                    from: Math.min(begin, begin + side * w2.k),
                    to: Math.max(begin, begin + side * w2.k),
                };
                if (covered(span)) continue;
                spans.push(span);
                // The new wall runs from this wall's centre-line to the far wall, and this wall's
                // end moves onto the new wall's centre-line so the two meet in a clean corner.
                out.push({ o: o2, c: band.c, t: band.t, s0: Math.min(s.c, far), s1: Math.max(s.c, far) });
                if (dir < 0) s.s0 = band.c;
                else s.s1 = band.c;
                break;
            }
        }
        if (restart) i = -1;
    }
    return { segs: out, spans };
};

/** Split each framed span into doors (found by their leaf and arc) and windows or doorways. */
const classifySpans = (spans: Span[], segs: Segment[], img: RasterImage, ext: number): PxOpening[] => {
    const openings: PxOpening[] = [];
    const minLeaf = ext * 1.5;
    const maxLeaf = ext * 4.5;
    for (const sp of spans) {
        const wall = segs.findIndex(
            (s) => s.o === sp.o && Math.abs(s.c - sp.c) <= s.t / 2 + 1 && sp.from >= s.s0 - 2 && sp.to <= s.s1 + 2,
        );
        if (wall < 0) continue;
        const s = segs[wall];
        const exterior = facesOutside(img, s, sp, ext);

        // Door leaves: a long line straight off the wall face, with an arc swinging back to the wall.
        const doors: PxOpening[] = [];
        for (let along = Math.ceil(sp.from); along <= sp.to; along++) {
            for (const side of [-1, 1]) {
                const len = leafLength(img, s, along, side, Math.ceil(maxLeaf));
                if (len < minLeaf || len > maxLeaf) continue;
                for (const dir of [-1, 1]) {
                    const other = along + dir * len;
                    if (other < sp.from - 3 || other > sp.to + 3) continue;
                    if (!hasArc(img, s, along, side, dir, len)) continue;
                    // The door fills its frame: out from the leaf's ends to the posts or wall on either side.
                    const lo = Math.min(along, other);
                    const hi = Math.max(along, other);
                    const from = Math.max(sp.from, frameEdge(img, s, lo + 2, -1, ext) ?? lo);
                    const to = Math.min(sp.to, frameEdge(img, s, hi - 2, 1, ext) ?? hi);
                    if (doors.some((d) => from < d.to && d.from < to)) continue;
                    doors.push({
                        wall,
                        kind: 'door',
                        from,
                        to,
                        hingeAtEnd: dir < 0,
                        towardsPositive: side > 0,
                    });
                }
            }
        }
        openings.push(...doors);

        // What is left of the span between doors.
        doors.sort((a, b) => a.from - b.from);
        let cursor = sp.from;
        const rest: [number, number][] = [];
        for (const d of doors) {
            if (d.from - cursor >= ext) rest.push([cursor, d.from]);
            cursor = Math.max(cursor, d.to);
        }
        if (sp.to - cursor >= ext) rest.push([cursor, sp.to]);
        for (const [from, to] of rest) {
            openings.push({
                wall,
                kind: exterior ? 'window' : 'door',
                from,
                to,
                hingeAtEnd: false,
                towardsPositive: true,
            });
        }
    }
    return openings;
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
    const bridged = bridgeOpenings(segs, img, exteriorThickness);
    segs = joinEnds(bridged.segs, minWallPx);
    const kept = segs.map((s, i) => ({ s, i })).filter(({ s }) => s.s1 - s.s0 > 0.5);
    const openings = classifySpans(bridged.spans, segs, img, exteriorThickness)
        .map((o) => ({ ...o, wall: kept.findIndex((k) => k.i === o.wall) }))
        .filter((o) => o.wall >= 0);

    const walls: PxWall[] = kept
        .map(({ s }) => s)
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

    return { width: w, height: h, walls, openings, bounds: { min, max }, exteriorThickness };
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
    const openings: Opening[] = detection.openings.map((o) => {
        const pw = detection.walls[o.wall];
        const horizontal = pw.a.y === pw.b.y;
        const start = horizontal ? pw.a.x : pw.a.y; // walls run a→b along +x or +y
        // A wall's left normal (flip = false) points to +y for a horizontal wall and −x for a vertical one.
        const flip = horizontal ? !o.towardsPositive : o.towardsPositive;
        return {
            id: newId(),
            kind: o.kind,
            wallId: walls[o.wall].id,
            offset: roundCm(((o.from + o.to) / 2 - start) * cmPerPx),
            width: Math.max(1, Math.round((o.to - o.from) * cmPerPx)),
            flip,
            hingeEnd: o.hingeAtEnd,
        };
    });
    const imageRect = {
        x: -min.x * cmPerPx,
        y: -min.y * cmPerPx,
        width: detection.width * cmPerPx,
        height: detection.height * cmPerPx,
    };
    return { walls, openings, imageRect };
};
