// Plan symbols for doors and window coverings, in world centimetres. Pure: no React, no DOM.

import { add, cross, type Opening, openingSpan, type Point, scale, sub, type Wall, wallFrame } from './floor-plan';

export type Arc = { from: Point; to: Point; radius: number; sweep: 0 | 1 };

/** What to draw for a door or a window's covering. The canvas turns each part into SVG. */
export type OpeningSymbol = {
    /** Door leaves: thick lines. */
    leaves: [Point, Point][];
    /** Swing paths: dashed arcs. */
    arcs: Arc[];
    /** Sliding panels and blind rails: filled outlines. */
    panels: Point[][];
    /** Thin details: arrows, slats. */
    lines: [Point, Point][];
    /** Pivot points. */
    dots: Point[];
    /** Smooth lines through many points: curtains. */
    curves: Point[][];
};

const empty = (): OpeningSymbol => ({ leaves: [], arcs: [], panels: [], lines: [], dots: [], curves: [] });

/** An arc around `centre` from `from` to `to`, sweeping the short way. */
const arcAround = (centre: Point, from: Point, to: Point, radius: number): Arc => ({
    from,
    to,
    radius,
    // SVG arc sweep: 1 when turning from `from` to `to` is a positive angle (clockwise on screen).
    sweep: cross(sub(from, centre), sub(to, centre)) > 0 ? 1 : 0,
});

/** Points along an opening's wall: `t` cm from the wall's `a` end, `off` cm out from its centre line on the opening's side. */
const frameOf = (o: Opening, w: Wall) => {
    const { len, d, n, half } = wallFrame(w);
    const side = o.flip ? -1 : 1;
    const at = (t: number, off: number) => add(add(w.a, scale(d, t)), scale(n, side * off));
    return { len, half, side, at };
};

/** Width of a sliding panel's rail and how far past the jambs the panel reaches, in cm. */
const PANEL = 4;
const PANEL_OVERLAP = 5;
/** A pivot door turns on a point this share of its width in from the jamb. */
const PIVOT_INSET = 0.18;

export const doorSymbol = (o: Opening, w: Wall): OpeningSymbol | null => {
    const span = openingSpan(o, w);
    if (!span) return null;
    const { half, at } = frameOf(o, w);
    const sym = empty();
    const { t0, t1 } = span;
    const hingeT = o.hingeEnd ? t1 : t0;
    const closedT = o.hingeEnd ? t0 : t1;
    const toward = Math.sign(closedT - hingeT);

    /** A leaf hinged on the wall face at `hT`, closing onto the face at `cT`. */
    const leaf = (hT: number, cT: number) => {
        const r = Math.abs(cT - hT);
        const hinge = at(hT, half);
        const open = at(hT, half + r);
        sym.leaves.push([hinge, open]);
        sym.arcs.push(arcAround(hinge, open, at(cT, half), r));
    };

    switch (o.style ?? 'swing') {
        case 'swing':
            leaf(hingeT, closedT);
            break;
        case 'double': {
            const mid = (t0 + t1) / 2;
            leaf(t0, mid);
            leaf(t1, mid);
            break;
        }
        case 'pivot': {
            // The leaf turns on a point in the wall's middle, a little in from the jamb: the long
            // part swings out on this side, the short part a little way to the other.
            const width = t1 - t0;
            const inset = width * PIVOT_INSET;
            const pivotT = hingeT + toward * inset;
            const pivot = at(pivotT, 0);
            const longTip = at(pivotT, width - inset);
            const shortTip = at(pivotT, -inset);
            sym.leaves.push([shortTip, longTip]);
            sym.arcs.push(arcAround(pivot, longTip, at(closedT, 0), width - inset));
            sym.arcs.push(arcAround(pivot, shortTip, at(hingeT, 0), inset));
            sym.dots.push(pivot);
            break;
        }
        case 'sliding': {
            // A panel hanging on the wall face across the opening, with an arrow the way it slides.
            const inner = half + 1;
            const outer = inner + PANEL;
            const p0 = t0 - PANEL_OVERLAP;
            const p1 = t1 + PANEL_OVERLAP;
            sym.panels.push([at(p0, inner), at(p1, inner), at(p1, outer), at(p0, outer)]);
            const dir = o.hingeEnd ? 1 : -1;
            const mid = (t0 + t1) / 2;
            const reach = Math.min(30, (t1 - t0) * 0.3);
            const arrowOff = outer + 16;
            const tail = at(mid - dir * reach, arrowOff);
            const tip = at(mid + dir * reach, arrowOff);
            const head = Math.min(6, reach * 0.5);
            sym.lines.push(
                [tail, tip],
                [tip, at(mid + dir * (reach - head), arrowOff + head * 0.6)],
                [tip, at(mid + dir * (reach - head), arrowOff - head * 0.6)],
            );
            break;
        }
    }
    return sym;
};

/** Curtains stack this far past each side of the window, hang this far out, and wave this much. */
const CURTAIN_STACK = 15;
const CURTAIN_GAP = 9;
const CURTAIN_WAVE = 22;
const CURTAIN_DEPTH = 7;
/** Blinds: a rail this deep, this far out, with slats this far apart. */
const BLIND_GAP = 2;
const BLIND_DEPTH = 4;
const BLIND_SLAT = 8;
/** Shoji over a window: panels this thick, reaching this far past the window and over each other. */
const SHOJI_PANEL = 3;
const SHOJI_LAP = 4;

export const coveringSymbol = (o: Opening, w: Wall): OpeningSymbol | null => {
    const span = openingSpan(o, w);
    if (!span || !o.covering || o.covering === 'none') return null;
    const { len, half, at } = frameOf(o, w);
    const sym = empty();
    if (o.covering === 'curtain') {
        // A wave-fold curtain: a soft wave just in front of the window, reaching past both sides.
        const from = Math.max(0, span.t0 - CURTAIN_STACK);
        const to = Math.min(len, span.t1 + CURTAIN_STACK);
        const steps = Math.max(8, Math.ceil((to - from) / 1.5));
        const pts: Point[] = [];
        for (let i = 0; i <= steps; i++) {
            const t = from + ((to - from) * i) / steps;
            const wave = Math.sin(((t - from) / CURTAIN_WAVE) * Math.PI * 2) * (CURTAIN_DEPTH / 2);
            pts.push(at(t, half + CURTAIN_GAP + wave));
        }
        sym.curves.push(pts);
    } else if (o.covering === 'shoji') {
        // Two shoji panels on two tracks, each a little over half the window, overlapping in the middle.
        const from = Math.max(0, span.t0 - SHOJI_LAP);
        const to = Math.min(len, span.t1 + SHOJI_LAP);
        const mid = (span.t0 + span.t1) / 2;
        const inner = half + BLIND_GAP;
        const outer = inner + SHOJI_PANEL;
        sym.panels.push(
            [at(from, inner), at(mid + SHOJI_LAP, inner), at(mid + SHOJI_LAP, outer), at(from, outer)],
            [
                at(mid - SHOJI_LAP, outer),
                at(to, outer),
                at(to, outer + SHOJI_PANEL),
                at(mid - SHOJI_LAP, outer + SHOJI_PANEL),
            ],
        );
    } else {
        const inner = half + BLIND_GAP;
        const outer = inner + BLIND_DEPTH;
        sym.panels.push([at(span.t0, inner), at(span.t1, inner), at(span.t1, outer), at(span.t0, outer)]);
        for (let t = span.t0 + BLIND_SLAT; t < span.t1 - 1; t += BLIND_SLAT) {
            sym.lines.push([at(t, inner), at(t, outer)]);
        }
    }
    return sym;
};
