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

import { newId, OPEN_EDGE_THICKNESS, type Opening, type Point, type Wall } from '@shared/floor-plan';

export type RasterImage = { width: number; height: number; data: Uint8ClampedArray };

/** An axis-aligned wall in image pixels: centre-line a→b plus thickness. */
export type PxWall = { a: Point; b: Point; thickness: number };

/** A door, window or open passage found in a wall, as an interval along that wall's axis in image pixels. */
export type PxOpening = {
    wall: number;
    /** 'passage': a doorway without a door in it. */
    kind: 'door' | 'window' | 'passage';
    from: number;
    to: number;
    /** Doors: the hinge is at `to` rather than `from`. */
    hingeAtEnd: boolean;
    /** Doors: swings towards +x / +y (image axes) rather than −x / −y. */
    towardsPositive: boolean;
    /** Doors too wide to swing: sliding closet doors, mostly. */
    sliding?: boolean;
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

/** Segments among deep colours belong to symbols (a hob's red rings), not walls. Floors are light, however bright. */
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
            const lum = 0.299 * red + 0.587 * green + 0.114 * blue;
            return lum < 150 && Math.max(red, green, blue) - Math.min(red, green, blue) > 120;
        },
    );
    return colourful > 0.03;
};

/**
 * Drop groups of touching segments whose overall extent is small: arrows, markers and posts. Real
 * walls, even short free-standing ones, span more than a wall-and-a-half. `isPost` saves what holds up a
 * window: the corner between two of them is often all there is of the wall.
 */
const dropSmallClusters = (
    segs: Segment[],
    tolerance: number,
    minExtent: number,
    isPost: (s: Segment) => boolean,
): Segment[] => {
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
        for (const m of members) keep[m] = big || isPost(segs[m]);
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
// In these drawings most openings, door or window, are drawn as a light "frame": thin grey lines
// running along the wall inside the wall's width, where the solid black stops. Doors usually add a
// leaf (a long thin line from the wall into the room, straight or at an angle) and a swing arc. So:
//
//   1. From every free wall end, walk along the wall's axis to the next wall. If most of the way is
//      framed, or a door swings in it, it is an opening: the wall is continued across it.
//   2. Inside each opening, look for door leaves; whatever framed stretch is left is a window when the
//      outside is on one side of it, and else a door drawn without its leaf, or an open passage when
//      nothing is drawn in it.

/** A drawing with the brightness (0–255) of each pixel worked out: the search for doors looks at each many times. */
type Drawing = RasterImage & { grey: Uint8Array };

const withGrey = (img: RasterImage): Drawing => {
    const grey = new Uint8Array(img.width * img.height);
    for (let i = 0; i < grey.length; i++)
        grey[i] = 0.299 * img.data[i * 4] + 0.587 * img.data[i * 4 + 1] + 0.114 * img.data[i * 4 + 2];
    return { width: img.width, height: img.height, data: img.data, grey };
};

const luminance = (img: Drawing, x: number, y: number) => {
    const xi = Math.round(x);
    const yi = Math.round(y);
    return xi < 0 || yi < 0 || xi >= img.width || yi >= img.height ? 255 : img.grey[yi * img.width + xi];
};

/** `luminance` at a point given along and across a wall's axis. */
const lumAt = (img: Drawing, o: 'h' | 'v', along: number, across: number) =>
    o === 'h' ? luminance(img, along, across) : luminance(img, across, along);

/** A point on a segment's axis: `along` on its long axis, `across` on its short one. */
const axisPoint = (o: 'h' | 'v', along: number, across: number) =>
    o === 'h' ? { x: along, y: across } : { x: across, y: along };

const insideRect = (p: Point, r: { x0: number; y0: number; x1: number; y1: number }, pad: number) =>
    p.x >= r.x0 - pad && p.x <= r.x1 + pad && p.y >= r.y0 - pad && p.y <= r.y1 + pad;

/** How many thin dark lines run along the wall band here: two or more make a frame. */
const frameLines = (img: Drawing, o: 'h' | 'v', along: number, c: number, t: number) => {
    let runs = 0;
    let inDark = false;
    for (let q = Math.floor(c - t / 2); q <= Math.ceil(c + t / 2); q++) {
        const dark = lumAt(img, o, along, q) < 170;
        if (dark && !inDark) runs++;
        inDark = dark;
    }
    return runs;
};

/** The angles (degrees from the wall) a door leaf is drawn at: open at a right angle, or part of the way. */
const LEAF_ANGLES = Array.from({ length: 26 }, (_, i) => 90 - i * 2.5);
/** How far (px) inside and outside a swing arc the drawing must be lighter, for it to be a thin line. */
const ARC_CLEARANCE_PX = 5;
/** How much lighter (luminance) it must be there: floors are tinted, so compare rather than ask for white. */
const ARC_CONTRAST = 40;

type Swing = { from: number; to: number; hingeAtEnd: boolean; towardsPositive: boolean };

/**
 * Door leaves in a stretch of wall: a thin line from the wall into a room, with an arc from its tip back
 * to the wall. `t` is how thick the wall is there.
 */
const findSwings = (img: Drawing, sp: Span, minLeaf: number, maxLeaf: number): Swing[] => {
    const found: (Swing & { score: number })[] = [];
    const slack = 3;
    for (const side of [-1, 1]) {
        const face = sp.c + side * (sp.t / 2 + 2);
        for (let along = Math.ceil(sp.from) - 2; along <= sp.to + 2; along++) {
            for (const dir of [-1, 1]) {
                for (const degrees of LEAF_ANGLES) {
                    const angle = (degrees * Math.PI) / 180;
                    const [ca, sa] = [dir * Math.cos(angle), side * Math.sin(angle)];
                    const steep = degrees > 45;
                    // Whether the leaf is there, `k` px from the wall, with one px of play across it.
                    const onLeaf = (k: number) => {
                        const [a, q] = [along + ca * k, face + sa * k];
                        for (let d = -1; d <= 1; d++)
                            if (lumAt(img, sp.o, steep ? a + d : a, steep ? q : q + d) < 150) return true;
                        return false;
                    };
                    // Nearly always there is none, which a few looks tell.
                    if ([0.3, 0.5, 0.7].filter((f) => onLeaf(minLeaf * f)).length < 2) continue;
                    let len = 0;
                    let misses = 0;
                    let hits = 0;
                    for (let k = 0; k < maxLeaf && misses <= 2; k++) {
                        if (onLeaf(k)) {
                            len = k + 1;
                            hits++;
                            misses = 0;
                        } else misses++;
                    }
                    if (len < minLeaf * 0.8 || len >= maxLeaf || hits < len * 0.9) continue;
                    // The hinge is on this line: at the wall's face, or further back in its frame.
                    for (let back = 0; back <= (sp.t + 4) / Math.sin(angle); back += 2) {
                        const radius = len + back;
                        if (radius < minLeaf || radius > maxLeaf) continue;
                        const hinge = { along: along - ca * back, across: face - sa * back };
                        const other = hinge.along + dir * radius;
                        if (
                            Math.min(hinge.along, other) < sp.from - slack ||
                            Math.max(hinge.along, other) > sp.to + slack
                        )
                            continue;
                        const score = arcScore(img, sp.o, hinge, side, dir, radius, angle);
                        if (score < 0.75) continue;
                        found.push({
                            from: Math.min(hinge.along, other),
                            to: Math.max(hinge.along, other),
                            hingeAtEnd: dir < 0,
                            towardsPositive: side > 0,
                            // Near the leaf's tip a shorter door has nearly the same arc: the longest that fits is it.
                            score: score + (radius / maxLeaf) * 0.5,
                        });
                    }
                }
            }
        }
    }
    found.sort((a, b) => b.score - a.score);
    const out: Swing[] = [];
    for (const f of found) if (!out.some((q) => f.from < q.to - slack && q.from < f.to - slack)) out.push(f);
    return out;
};

/** How much (0–1) of the arc from a leaf's tip back to the wall is there, as a thin line. */
const arcScore = (
    img: Drawing,
    o: 'h' | 'v',
    hinge: { along: number; across: number },
    side: number,
    dir: number,
    radius: number,
    angle: number,
) => {
    const samples = 9;
    let hits = 0;
    for (let i = 0; i < samples; i++) {
        // Not at the tip, where the leaf is, nor at the wall.
        const a = angle * (0.3 + (0.6 * i) / (samples - 1));
        const [ca, sa] = [dir * Math.cos(a), side * Math.sin(a)];
        const lum = (r: number) => lumAt(img, o, hinge.along + r * ca, hinge.across + r * sa);
        for (let r = radius - 2; r <= radius + 2; r++) {
            const around = Math.min(lum(r - ARC_CLEARANCE_PX), lum(r + ARC_CLEARANCE_PX));
            // A swing is a thin line: lighter just inside and outside it, unlike a grey cupboard or floor.
            if (lum(r) < 190 && around - lum(r) >= ARC_CONTRAST) {
                hits++;
                break;
            }
        }
    }
    return hits / samples;
};

/** Share of the wall band that must be dark for a line across it: a frame post, or where the wall resumes. */
const FRAME_LINE_SHARE = 0.4;

/**
 * Walk along the wall band from `from` in `dir` (±1), at most `limit` px, to the first line across
 * the band: a frame post or the end of the opening. That is where a door's frame stops; its leaf
 * is drawn a little shorter. Null when there is none within reach.
 */
const frameEdge = (img: Drawing, s: Span, from: number, dir: number, limit: number) => {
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
 * Tells whether a point is outside the building: what can be reached from the edge of the drawing without
 * squeezing through a gap narrower than about a metre, so an opening that was missed does not let the
 * outside in.
 */
const outsideOf = (segs: Segment[], w: number, h: number, ext: number) => {
    const cell = Math.max(1, ext / 5);
    const pad = 12;
    const reach = ext * 1.7;
    const cols = Math.ceil(w / cell) + pad * 2;
    const rows = Math.ceil(h / cell) + pad * 2;
    // Walls in line with each other count as one, in case the window between them was missed.
    const missed = segs.flatMap((s) =>
        segs
            .filter((q) => q.o === s.o && sameLine(q, s) && q.s0 > s.s1 && q.s0 - s.s1 < ext * 8)
            .map((q) => ({ ...s, s0: s.s1, s1: q.s0 })),
    );
    const rects = [...segs, ...missed].map(segRect);
    // 1: too close to a wall to pass.
    const cells = new Uint8Array(cols * rows);
    for (const r of rects) {
        const x0 = Math.max(0, Math.floor((r.x0 - reach) / cell) + pad);
        const x1 = Math.min(cols - 1, Math.floor((r.x1 + reach) / cell) + pad);
        const y0 = Math.max(0, Math.floor((r.y0 - reach) / cell) + pad);
        const y1 = Math.min(rows - 1, Math.floor((r.y1 + reach) / cell) + pad);
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) cells[y * cols + x] = 1;
    }
    const { labels } = components(cells.map((v) => 1 - v) as Uint8Array, cols, rows);
    const outside = labels[0];
    return (p: Point) => {
        // The outside comes right up to the walls again: whatever is within reach of it.
        const n = Math.ceil(reach / cell);
        const cx = Math.floor(p.x / cell) + pad;
        const cy = Math.floor(p.y / cell) + pad;
        for (let y = Math.max(0, cy - n); y <= Math.min(rows - 1, cy + n); y++)
            for (let x = Math.max(0, cx - n); x <= Math.min(cols - 1, cx + n); x++)
                if (labels[y * cols + x] === outside) return true;
        return false;
    };
};

/** Whether a span of wall has the outside on one of its sides: a window rather than a doorway. */
const facesOutside = (sp: Span, isOutside: (p: Point) => boolean, ext: number) =>
    [-1, 1].some((side) => {
        const at = [0.25, 0.5, 0.75].map((f) =>
            axisPoint(sp.o, sp.from + (sp.to - sp.from) * f, sp.c + side * (sp.t / 2 + ext * 0.4)),
        );
        return at.filter(isOutside).length >= 2;
    });

/**
 * Find a frame band running sideways from a wall end: thin dark lines parallel to the would-be wall,
 * just past the end's side. Returns its centre and width on `s`'s long axis, or null.
 */
const sideBand = (img: Drawing, s: Segment, endAlong: number, side: number, ext: number) => {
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
    if (width < ext * 0.2 || width > ext * 1.6) return null;
    return { c: (b0 + b1) / 2, t: width, probe };
};

/**
 * Walk from `start` along `o` at cross-position `c` until another wall. Says how much of the way is framed,
 * and how much has something drawn between the frame's outer lines.
 */
const walkFramed = (
    img: Drawing,
    o: 'h' | 'v',
    c: number,
    t: number,
    start: number,
    dir: number,
    others: Segment[],
    maxGap: number,
) => {
    let framed = 0;
    let filled = 0;
    for (let k = 1; k <= maxGap; k++) {
        const p = axisPoint(o, start + dir * k, c);
        const hit = others.find((x) => insideRect(p, segRect(x), 0));
        if (hit) return { hit, k, framed: framed / k, filled: filled / k };
        const lines = frameLines(img, o, start + dir * k, c, Math.max(t, 6));
        if (lines >= 2) framed++;
        if (lines >= 3) filled++;
    }
    return null;
};
type Walk = NonNullable<ReturnType<typeof walkFramed>>;

/** Share of the way that must be framed for an opening. */
const MIN_FRAMED = 0.6;

/** Whether a small dark block is a post: a window or door frame runs from it to a wall. */
const isFramePost = (s: Segment, segs: Segment[], img: Drawing, ext: number) => {
    const length = s.s1 - s.s0;
    if (Math.min(length, s.t) < ext * 0.35 || Math.max(length, s.t) > ext * 1.6) return false;
    const others = segs.filter((o) => o !== s && o.s1 - o.s0 >= ext * 1.5);
    const across = { o: s.o === 'h' ? 'v' : 'h', c: (s.s0 + s.s1) / 2, t: length } as const;
    return [-1, 1].some((dir) =>
        [
            walkFramed(img, s.o, s.c, s.t, dir < 0 ? s.s0 : s.s1, dir, others, ext * 20),
            walkFramed(img, across.o, across.c, across.t, s.c + (dir * s.t) / 2, dir, others, ext * 20),
        ].some((walk) => walk && walk.k >= ext * 1.2 && walk.framed >= 0.85 && walk.filled >= 0.5),
    );
};

const sameLine = (a: { c: number; t: number }, b: { c: number; t: number }) =>
    Math.abs(a.c - b.c) < Math.max(a.t, b.t) / 2;

/** How long a door leaf can be (px): from half a double closet door to a wide front door. */
const leafSizes = (ext: number) => ({ minLeaf: ext * 1.1, maxLeaf: ext * 4.5 });

/** Find framed gaps at wall ends, and continue (or create) walls across them. */
const bridgeOpenings = (segs: Segment[], img: Drawing, ext: number): { segs: Segment[]; spans: Span[] } => {
    const out = segs.map((x) => ({ ...x }));
    const spans: Span[] = [];
    const minGap = ext * 1.2;
    const maxGap = ext * 20;
    // An interior opening wider than this without a wall beyond it is a counter or a pass-through.
    // Unless its frame is filled in: a row of closet doors, or windows in a thin outside wall.
    const maxInteriorGap = ext * 4.5;
    const isOpening = (walk: Walk, t: number) =>
        walk.k >= minGap &&
        walk.framed >= MIN_FRAMED &&
        (t >= ext * 0.75 || walk.k <= maxInteriorGap || (walk.framed >= 0.85 && walk.filled >= 0.6));
    /** A gap without a frame is a door only when one swings in it, filling it. */
    const hasDoor = (walk: Walk, sp: Span) => {
        if (walk.k < minGap || walk.k > ext * 9) return false;
        const { minLeaf, maxLeaf } = leafSizes(ext);
        const wide = findSwings(img, sp, minLeaf, maxLeaf).reduce((sum, d) => sum + d.to - d.from, 0);
        return wide >= walk.k * 0.8;
    };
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
            if (walk) {
                const span: Span = {
                    o: s.o,
                    c: s.c,
                    t: s.t,
                    from: Math.min(start, start + dir * walk.k),
                    to: Math.max(start, start + dir * walk.k),
                };
                if (!covered(span) && (isOpening(walk, s.t) || hasDoor(walk, span))) {
                    spans.push(span);
                    const hit = walk.hit;
                    if (hit.o === s.o && sameLine(hit, s)) {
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
                if (!w2 || !isOpening(w2, band.t)) continue;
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
                // A window up to a wall in line with it is part of that wall, and drawn as thick.
                if (w2.hit.o === o2 && sameLine(w2.hit, { c: band.c, t: band.t })) {
                    const hit = w2.hit;
                    span.c = hit.c;
                    span.t = hit.t;
                    if (side > 0) hit.s0 = s.c;
                    else hit.s1 = s.c;
                    if (dir < 0) s.s0 = hit.c;
                    else s.s1 = hit.c;
                    break;
                }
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

/** Split each span into doors that swing, and what is left between them: windows, other doors, passages. */
const classifySpans = (
    spans: Span[],
    segs: Segment[],
    img: Drawing,
    ext: number,
    isOutside: (p: Point) => boolean,
): PxOpening[] => {
    const openings: PxOpening[] = [];
    const { minLeaf, maxLeaf } = leafSizes(ext);
    for (const sp of spans) {
        const wall = segs.findIndex(
            (s) => s.o === sp.o && Math.abs(s.c - sp.c) <= s.t / 2 + 1 && sp.from >= s.s0 - 2 && sp.to <= s.s1 + 2,
        );
        if (wall < 0) continue;
        const band = { ...sp, c: segs[wall].c, t: segs[wall].t };

        const doors: PxOpening[] = [];
        for (const d of findSwings(img, band, minLeaf, maxLeaf).sort((a, b) => a.from - b.from)) {
            // The door fills its frame: out from the leaf's ends to the posts or wall on either side.
            const from = Math.max(sp.from, frameEdge(img, band, Math.max(sp.from, d.from + 2), -1, ext) ?? d.from);
            const to = Math.min(sp.to, frameEdge(img, band, Math.min(sp.to, d.to - 2), 1, ext) ?? d.to);
            const before = doors.at(-1)?.to ?? sp.from;
            doors.push({ ...d, wall, kind: 'door', from: Math.max(from, before), to });
        }
        for (const { from, to, hingeAtEnd, towardsPositive } of doors)
            openings.push({ wall, kind: 'door', from, to, hingeAtEnd, towardsPositive });

        // What is left of the span between doors.
        let cursor = sp.from;
        const rest: [number, number][] = [];
        for (const d of doors) {
            if (d.from - cursor >= ext) rest.push([cursor, d.from]);
            cursor = Math.max(cursor, d.to);
        }
        if (sp.to - cursor >= ext) rest.push([cursor, sp.to]);
        const outside = facesOutside(band, isOutside, ext);
        for (const [from, to] of rest) {
            const base = { wall, from, to, hingeAtEnd: false, towardsPositive: true };
            if (outside) openings.push({ ...base, kind: 'window' });
            else if (isEmptyFrame(img, band, from, to)) openings.push({ ...base, kind: 'passage' });
            else openings.push({ ...base, kind: 'door', ...(to - from > maxLeaf ? { sliding: true } : {}) });
        }
    }
    return openings;
};

/** Whether there is nothing between the outer lines of a frame: a doorway without a door. */
const isEmptyFrame = (img: Drawing, sp: Span, from: number, to: number) => {
    let filled = 0;
    let total = 0;
    for (let along = Math.ceil(from) + 4; along < to - 4; along++, total++)
        if (frameLines(img, sp.o, along, sp.c, sp.t) >= 3) filled++;
    return total > 0 && filled / total < 0.1;
};

export const detectWalls = (source: RasterImage): Detection => {
    const img = withGrey(source);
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
    const all = segs;
    segs = dropSmallClusters(segs, minWallPx, exteriorThickness * 1.5, (s) =>
        isFramePost(s, all, img, exteriorThickness),
    );
    segs = joinEnds(segs, minWallPx);
    const bridged = bridgeOpenings(segs, img, exteriorThickness);
    segs = joinEnds(bridged.segs, minWallPx);
    const kept = segs.map((s, i) => ({ s, i })).filter(({ s }) => s.s1 - s.s0 > 0.5);
    const isOutside = outsideOf(segs, w, h, exteriorThickness);
    const openings = classifySpans(bridged.spans, segs, img, exteriorThickness, isOutside)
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
    const openings: Opening[] = [];
    for (const o of detection.openings) {
        if (o.kind === 'passage') continue;
        const pw = detection.walls[o.wall];
        const horizontal = pw.a.y === pw.b.y;
        const start = horizontal ? pw.a.x : pw.a.y; // walls run a→b along +x or +y
        // A wall's left normal (flip = false) points to +y for a horizontal wall and −x for a vertical one.
        const flip = horizontal ? !o.towardsPositive : o.towardsPositive;
        openings.push({
            id: newId(),
            kind: o.kind,
            wallId: walls[o.wall].id,
            offset: roundCm(((o.from + o.to) / 2 - start) * cmPerPx),
            width: Math.max(1, Math.round((o.to - o.from) * cmPerPx)),
            flip,
            hingeEnd: o.hingeAtEnd,
            ...(o.sliding ? { style: 'sliding' as const } : {}),
        });
    }

    // A passage is a gap in its wall, with an open edge across so the rooms on either side stay apart.
    for (const o of detection.openings) {
        if (o.kind !== 'passage') continue;
        const pw = detection.walls[o.wall];
        const horizontal = pw.a.y === pw.b.y;
        const along = (p: Point) => (horizontal ? p.x : p.y);
        const at = (px: number) => toCm(horizontal ? { x: px, y: pw.a.y } : { x: pw.a.x, y: px });
        const [from, to] = [at(o.from), at(o.to)];
        // The piece of the wall it is in: an earlier passage may have cut the wall already.
        const line = walls[o.wall];
        const piece = walls.find(
            (w) =>
                !w.open &&
                (w === line || w.id.startsWith(`${line.id}-`)) &&
                along(w.a) <= along(from) + 1 &&
                along(w.b) >= along(to) - 1,
        );
        if (!piece) continue;
        const rest: Wall = { ...piece, id: `${line.id}-${newId()}`, a: to };
        const cut = along(to) - along(piece.a);
        for (const op of openings)
            if (op.wallId === piece.id && op.offset > cut) {
                op.wallId = rest.id;
                op.offset = roundCm(op.offset - cut);
            }
        piece.b = from;
        walls.push({ id: newId(), a: from, b: to, thickness: OPEN_EDGE_THICKNESS, open: true }, rest);
    }
    const built = walls.filter((w) => Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y) > 0.5);
    const imageRect = {
        x: -min.x * cmPerPx,
        y: -min.y * cmPerPx,
        width: detection.width * cmPerPx,
        height: detection.height * cmPerPx,
    };
    return { walls: built, openings, imageRect };
};
