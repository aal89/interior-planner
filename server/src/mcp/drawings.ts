import { randomBytes } from 'node:crypto';
import { type PDFiumLibrary as Pdfium, PDFiumLibrary } from '@hyzyla/pdfium';
import pdfiumWasm from '@hyzyla/pdfium/pdfium.wasm' with { type: 'file' };
import jpeg from 'jpeg-js';
import { PNG } from 'pngjs';
import { parsePlan, planBounds } from '../../../shared/floor-plan';
import { parseUnderlay, type Underlay, underlaySized } from '../../../shared/underlay';
import { getPlan, updatePlan } from '../db/data/projects';

// Drawings placed under a plan by an AI assistant: a PDF, PNG or JPEG it sends to a one-time link (so
// the file never passes through the conversation), kept as one JPEG with the plan like the editor does.

export const MAX_DRAWING_BYTES = 25 * 1024 * 1024;
/** What is stored: large enough to read the dimensions on, small enough to save with the plan. */
const MAX_STORED_PX = 2600;
export const MAX_UNDERLAY_CHARS = 1_900_000;
/** A picture is unpacked in memory: refuse what would take too much of it. */
const MAX_PIXELS = 50_000_000;
const TICKET_MINUTES = 60;
/** A drawing nothing is known about starts this wide, in cm. */
const FIRST_WIDTH = 1000;

export type Pixels = { width: number; height: number /** RGBA */; data: Uint8Array };

export class DrawingError extends Error {}

type Ticket = { planId: string; userId: string; page: number; scale: number | null; expires: number };
const tickets = new Map<string, Ticket>();

/** A one-time link for sending a plan's drawing, valid for an hour. */
export const createDrawingTicket = (planId: string, userId: string, page: number, scale: number | null) => {
    const now = Date.now();
    for (const [token, t] of tickets) if (t.expires < now) tickets.delete(token);
    const token = randomBytes(24).toString('base64url');
    tickets.set(token, { planId, userId, page, scale, expires: now + TICKET_MINUTES * 60_000 });
    return { token, expiresInMinutes: TICKET_MINUTES };
};

let pdfium: Promise<Pdfium> | null = null;
/** The PDF engine, started when the first PDF comes in. */
const pdfEngine = () => {
    pdfium ??= Bun.file(pdfiumWasm)
        .arrayBuffer()
        .then((wasmBinary) => PDFiumLibrary.init({ wasmBinary }))
        .catch((err) => {
            pdfium = null;
            throw err;
        });
    return pdfium;
};

const CM_PER_POINT = 2.54 / 72;

const readPdf = async (file: Uint8Array, page: number) => {
    const engine = await pdfEngine();
    const doc = await engine.loadDocument(file).catch(() => {
        throw new DrawingError('This PDF could not be opened: it is damaged or has a password.');
    });
    try {
        const pages = doc.getPageCount();
        if (page > pages)
            throw new DrawingError(`The PDF has ${pages} page${pages === 1 ? '' : 's'}, no page ${page}.`);
        const sheet = doc.getPage(page - 1);
        const { originalWidth: w, originalHeight: h } = sheet.getOriginalSize();
        if (!(w > 0 && h > 0)) throw new DrawingError('This page of the PDF is empty.');
        const image = await sheet.render({ scale: MAX_STORED_PX / Math.max(w, h), render: 'bitmap' });
        return { pixels: image as Pixels, paper: w * CM_PER_POINT, pages };
    } finally {
        doc.destroy();
    }
};

const tooLarge = (width: number, height: number) => {
    if (width * height > MAX_PIXELS)
        throw new DrawingError(`The picture is ${width} × ${height} px, more than can be read: send a smaller one.`);
};

const readPng = (file: Uint8Array): Pixels => {
    const buffer = Buffer.from(file.buffer, file.byteOffset, file.byteLength);
    // Its size stands at the start, so a picture that unpacks far too large is never unpacked.
    if (buffer.length < 33) throw new DrawingError('This PNG could not be read.');
    tooLarge(buffer.readUInt32BE(16), buffer.readUInt32BE(20));
    try {
        const { width, height, data } = PNG.sync.read(buffer);
        return { width, height, data };
    } catch {
        throw new DrawingError('This PNG could not be read.');
    }
};

export const readJpeg = (file: Uint8Array): Pixels => {
    try {
        return jpeg.decode(file, {
            useTArray: true,
            maxResolutionInMP: MAX_PIXELS / 1e6,
            maxMemoryUsageInMB: 1024,
        });
    } catch {
        throw new DrawingError(`This JPEG could not be read, or is larger than ${MAX_PIXELS / 1e6} megapixels.`);
    }
};

const startsWith = (file: Uint8Array, bytes: number[]) => bytes.every((b, i) => file[i] === b);

const readDrawing = async (
    file: Uint8Array,
    page: number,
): Promise<{ pixels: Pixels; paper: number | null; pages: number }> => {
    // A PDF may have some bytes before its header.
    if (Buffer.from(file.subarray(0, 1024)).includes('%PDF-')) return readPdf(file, page);
    if (page !== 1) throw new DrawingError('Only a PDF has pages.');
    if (startsWith(file, [0x89, 0x50, 0x4e, 0x47])) return { pixels: readPng(file), paper: null, pages: 1 };
    if (startsWith(file, [0xff, 0xd8])) return { pixels: readJpeg(file), paper: null, pages: 1 };
    throw new DrawingError('Send a PDF, a PNG or a JPEG.');
};

/** Part of a picture (all of it by default) on white paper, at most `max` px on its longest side. */
export const resized = (from: Pixels, max: number, area = { x: 0, y: 0, width: from.width, height: from.height }) => {
    const k = Math.min(1, max / Math.max(area.width, area.height));
    const width = Math.max(1, Math.round(area.width * k));
    const height = Math.max(1, Math.round(area.height * k));
    const data = new Uint8Array(width * height * 4);
    for (let y = 0; y < height; y++) {
        const y0 = area.y + Math.floor((y * area.height) / height);
        const y1 = Math.max(y0 + 1, area.y + Math.floor(((y + 1) * area.height) / height));
        for (let x = 0; x < width; x++) {
            const x0 = area.x + Math.floor((x * area.width) / width);
            const x1 = Math.max(x0 + 1, area.x + Math.floor(((x + 1) * area.width) / width));
            let [r, g, b] = [0, 0, 0];
            for (let v = y0; v < y1; v++)
                for (let u = x0; u < x1; u++) {
                    const i = (v * from.width + u) * 4;
                    const a = from.data[i + 3]! / 255;
                    const paper = 255 * (1 - a);
                    r += from.data[i]! * a + paper;
                    g += from.data[i + 1]! * a + paper;
                    b += from.data[i + 2]! * a + paper;
                }
            const n = (y1 - y0) * (x1 - x0);
            const o = (y * width + x) * 4;
            data[o] = r / n;
            data[o + 1] = g / n;
            data[o + 2] = b / n;
            data[o + 3] = 255;
        }
    }
    return { width, height, data };
};

export const jpegOf = (p: Pixels, quality: number) => jpeg.encode(p, quality).data;

/** The picture as a data URL that fits in the plan's record: smaller when it would not. */
const stored = (pixels: Pixels) => {
    for (const [max, quality] of [
        [MAX_STORED_PX, 80],
        [2200, 72],
        [1800, 65],
        [1400, 60],
        [1000, 50],
    ] as const) {
        const image = resized(pixels, max);
        const src = `data:image/jpeg;base64,${jpegOf(image, quality).toString('base64')}`;
        if (src.length < MAX_UNDERLAY_CHARS - 1000) return { src, width: image.width, height: image.height };
    }
    throw new DrawingError('This drawing is too large to keep, even made smaller.');
};

/** A plan's stored drawing with its picture unpacked, or null when it has none or one of another kind. */
export const underlayPixels = (underlay: Underlay): Pixels | null => {
    const comma = underlay.src.indexOf(',');
    const head = underlay.src.slice(0, comma);
    if (!head.endsWith(';base64')) return null;
    const file = Buffer.from(underlay.src.slice(comma + 1), 'base64');
    if (head.startsWith('data:image/jpeg')) return readJpeg(file);
    return head.startsWith('data:image/png') ? readPng(file) : null;
};

export const planUnderlay = (stored: string | null): Underlay | null => {
    if (!stored) return null;
    try {
        return parseUnderlay(JSON.parse(stored));
    } catch {
        return null;
    }
};

export type DrawingResult =
    | { ok: true; data: Record<string, unknown> }
    | { ok: false; status: number; message: string };

/** Takes a drawing sent to a one-time link and lays it under its plan. */
export const receiveDrawing = async (token: string, file: Uint8Array): Promise<DrawingResult> => {
    const ticket = tickets.get(token);
    if (!ticket || ticket.expires < Date.now())
        return {
            ok: false,
            status: 404,
            message: 'This link is unknown or has expired: get a new one with get_drawing_upload_link.',
        };
    try {
        if (file.byteLength > MAX_DRAWING_BYTES)
            throw new DrawingError(`The file may be at most ${MAX_DRAWING_BYTES / 1024 / 1024} MB.`);
        const { pixels, paper, pages } = await readDrawing(file, ticket.page);
        const { src, width, height } = stored(pixels);
        const plan = getPlan(ticket.planId, ticket.userId);
        if (!plan) return { ok: false, status: 404, message: 'Plan not found' };
        const bounds = planBounds(parsePlan(plan.data));
        const toScale = paper !== null && ticket.scale !== null;
        const wide = toScale
            ? paper * ticket.scale!
            : bounds
              ? Math.max(bounds.max.x - bounds.min.x, FIRST_WIDTH / 4)
              : FIRST_WIDTH;
        const start: Underlay = { src, x: 0, y: 0, width, height, ...(paper ? { paper } : {}) };
        const middle = bounds && { x: (bounds.min.x + bounds.max.x) / 2, y: (bounds.min.y + bounds.max.y) / 2 };
        const underlay = middle ? underlaySized(start, wide, 0.5, 0.5, middle) : underlaySized(start, wide, 0, 0);
        if (!updatePlan(ticket.planId, ticket.userId, { underlay: JSON.stringify(underlay) }))
            return { ok: false, status: 404, message: 'Plan not found' };
        // A link is spent once a drawing is in; after a rejected file it can be tried again.
        tickets.delete(token);
        return {
            ok: true,
            data: {
                pixels: { width, height },
                pages,
                to_scale: toScale,
                next: `${toScale ? 'It has the scale asked for, but still has to be put in its place' : 'It is not to scale yet'}: look at it with get_drawing, then place it with place_drawing.`,
            },
        };
    } catch (err) {
        if (err instanceof DrawingError) return { ok: false, status: 422, message: err.message };
        throw err;
    }
};
