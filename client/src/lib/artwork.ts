// Artwork for paintings in the 3D view, drawn in code: a handful of styles an interior designer would
// hang (colour fields, mid-century shapes, a landscape, soft blobs) in calm, livable colours. Each
// painting's id picks its style and colours, so every painting differs and stays the same.

/** Palettes that sit well in a room: a background and three colours to paint with. */
const PALETTES: [string, string, string, string][] = [
    ['#efe6d8', '#c9734f', '#2f4a4a', '#d9a441'],
    ['#f2ede4', '#7d8c6a', '#c99a7a', '#3d3a36'],
    ['#e9e2d6', '#b4503a', '#e3b86b', '#4f6c7a'],
    ['#f4efe8', '#8aa3b0', '#d8c3a5', '#5a4a3f'],
    ['#ebe4da', '#a85d4a', '#6f8a7a', '#e8d2b0'],
    ['#e5ded3', '#3e5c58', '#c4a47c', '#b86a50'],
    ['#f1e9df', '#d08c60', '#8c6b8f', '#e6c9a8'],
];

/** Seeded random numbers from text. */
const seeded = (text: string) => {
    let s = 2166136261;
    for (let i = 0; i < text.length; i++) s = Math.imul(s ^ text.charCodeAt(i), 16777619);
    return () => {
        s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
        return s / 2 ** 32;
    };
};

type Draw = (g: CanvasRenderingContext2D, w: number, h: number, colors: string[], rnd: () => number) => void;

/** Two or three soft-edged blocks of colour stacked on the ground, like a colour-field painting. */
const colourField: Draw = (g, w, h, [, a, b, c], rnd) => {
    const blocks = rnd() > 0.5 ? [a, b] : [a, c, b];
    const pad = Math.min(w, h) * 0.1;
    const each = (h - pad * (blocks.length + 1)) / blocks.length;
    blocks.forEach((color, i) => {
        g.fillStyle = color!;
        g.filter = `blur(${Math.max(1, w * 0.006)}px)`;
        g.fillRect(pad, pad + i * (each + pad), w - pad * 2, each);
    });
    g.filter = 'none';
};

/** A sun or moon over arches and a ground line: mid-century shapes. */
const shapes: Draw = (g, w, h, [, a, b, c], rnd) => {
    const m = Math.min(w, h);
    g.fillStyle = b!;
    g.fillRect(0, h * (0.62 + rnd() * 0.1), w, h);
    g.fillStyle = a!;
    g.beginPath();
    g.arc(w * (0.3 + rnd() * 0.4), h * (0.3 + rnd() * 0.1), m * (0.14 + rnd() * 0.08), 0, Math.PI * 2);
    g.fill();
    // Nested arches standing on the ground.
    const cx = w * (0.25 + rnd() * 0.5);
    const base = h * 0.75;
    for (let i = 0; i < 3; i++) {
        g.strokeStyle = i % 2 ? c! : a!;
        g.lineWidth = m * 0.05;
        g.beginPath();
        g.arc(cx, base, m * (0.32 - i * 0.08), Math.PI, 0);
        g.stroke();
    }
};

/** Layered hills under a pale sky with a low sun. */
const landscape: Draw = (g, w, h, [bg, a, b, c], rnd) => {
    const sky = g.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, bg!);
    sky.addColorStop(1, c!);
    g.fillStyle = sky;
    g.globalAlpha = 0.55;
    g.fillRect(0, 0, w, h);
    g.globalAlpha = 1;
    g.fillStyle = a!;
    g.beginPath();
    g.arc(w * (0.2 + rnd() * 0.6), h * 0.42, Math.min(w, h) * 0.1, 0, Math.PI * 2);
    g.fill();
    const layers = [c, b, a];
    layers.forEach((color, i) => {
        const y = h * (0.5 + i * 0.14);
        g.fillStyle = color!;
        g.globalAlpha = 0.6 + i * 0.2;
        g.beginPath();
        g.moveTo(0, h);
        g.lineTo(0, y);
        const bumps = 2 + Math.floor(rnd() * 2);
        for (let k = 1; k <= bumps; k++) {
            const x = (w / bumps) * k;
            g.quadraticCurveTo(x - w / bumps / 2, y - h * (0.06 + rnd() * 0.1), x, y + h * (rnd() - 0.5) * 0.04);
        }
        g.lineTo(w, h);
        g.fill();
    });
    g.globalAlpha = 1;
};

/** A few organic blobs and a fine line drifting across: a calm abstract. */
const blobs: Draw = (g, w, h, [, a, b, c], rnd) => {
    const m = Math.min(w, h);
    [a, b, c].forEach((color, i) => {
        g.fillStyle = color!;
        g.globalAlpha = 0.85;
        const cx = w * (0.2 + rnd() * 0.6);
        const cy = h * (0.2 + rnd() * 0.6);
        const r = m * (0.12 + rnd() * 0.12) * (i === 0 ? 1.4 : 1);
        g.beginPath();
        const points = 7;
        for (let k = 0; k <= points; k++) {
            const t = (k / points) * Math.PI * 2;
            const rr = r * (0.8 + rnd() * 0.4);
            const x = cx + Math.cos(t) * rr;
            const y = cy + Math.sin(t) * rr;
            if (k === 0) g.moveTo(x, y);
            else g.quadraticCurveTo(cx + Math.cos(t - 0.45) * rr * 1.15, cy + Math.sin(t - 0.45) * rr * 1.15, x, y);
        }
        g.fill();
    });
    g.globalAlpha = 1;
    g.strokeStyle = '#2f2c28';
    g.lineWidth = Math.max(1, m * 0.008);
    g.beginPath();
    g.moveTo(w * 0.08, h * (0.3 + rnd() * 0.4));
    g.bezierCurveTo(w * 0.35, h * rnd(), w * 0.65, h * rnd(), w * 0.92, h * (0.3 + rnd() * 0.4));
    g.stroke();
};

const STYLES: Draw[] = [colourField, shapes, landscape, blobs];

/** Pixels per cm of artwork, and the most pixels along either side. */
const PX_PER_CM = 4;
const MAX_PX = 1024;

/** The artwork for the painting `id`, `w` × `h` cm, as a canvas. */
export const drawArtwork = (id: string, w: number, h: number): HTMLCanvasElement => {
    const scale = Math.min(PX_PER_CM, MAX_PX / Math.max(w, h));
    const pw = Math.max(16, Math.round(w * scale));
    const ph = Math.max(16, Math.round(h * scale));
    const canvas = document.createElement('canvas');
    canvas.width = pw;
    canvas.height = ph;
    const g = canvas.getContext('2d');
    if (!g) return canvas;
    const rnd = seeded(id);
    const colors = PALETTES[Math.floor(rnd() * PALETTES.length)]!;
    g.fillStyle = colors[0];
    g.fillRect(0, 0, pw, ph);
    STYLES[Math.floor(rnd() * STYLES.length)]!(g, pw, ph, colors, rnd);
    // A faint canvas grain over everything.
    for (let i = 0; i < (pw * ph) / 60; i++) {
        g.fillStyle = rnd() > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.04)';
        g.fillRect(rnd() * pw, rnd() * ph, 1.5, 1.5);
    }
    return canvas;
};
