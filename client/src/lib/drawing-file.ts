import pdfiumWasm from '@hyzyla/pdfium/pdfium.wasm?url';

// Drawings people open to import or to lay under a plan: a picture, or a page of a PDF. A PDF is drawn
// with the engine Chrome uses (PDFium); it loads the first time someone opens one.

/** What the file pickers accept. */
export const DRAWING_TYPES = 'image/png,image/jpeg,image/webp,application/pdf,.pdf';

export type DrawingFile = {
    pages: number;
    /** A page on white paper, at most `max` px on its longest side; `paper` is its sheet's width in cm, if known. */
    page: (number: number, max: number) => Promise<{ canvas: HTMLCanvasElement; paper: number | null }>;
    close: () => void;
};

const CM_PER_POINT = 2.54 / 72;

const blank = (width: number, height: number) => {
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width));
    canvas.height = Math.max(1, Math.round(height));
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('2D canvas unavailable');
    // Transparent areas become white rather than black, so they are not read as walls.
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    return { canvas, ctx };
};

const openPdf = async (file: File): Promise<DrawingFile> => {
    const { PDFiumLibrary } = await import('@hyzyla/pdfium');
    const library = await PDFiumLibrary.init({ wasmUrl: pdfiumWasm });
    try {
        const doc = await library.loadDocument(new Uint8Array(await file.arrayBuffer()));
        return {
            pages: doc.getPageCount(),
            page: async (number, max) => {
                const page = doc.getPage(number - 1);
                const { originalWidth, originalHeight } = page.getOriginalSize();
                const image = await page.render({
                    scale: max / Math.max(originalWidth, originalHeight),
                    render: 'bitmap',
                });
                const { canvas, ctx } = blank(image.width, image.height);
                ctx.putImageData(new ImageData(new Uint8ClampedArray(image.data), image.width, image.height), 0, 0);
                page.close();
                return { canvas, paper: originalWidth * CM_PER_POINT };
            },
            close: () => {
                doc.destroy();
                library.destroy();
            },
        };
    } catch (err) {
        library.destroy();
        throw err;
    }
};

/** Opens a drawing; throws when it cannot be read. */
export const openDrawing = async (file: File): Promise<DrawingFile> => {
    if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) return openPdf(file);
    const bitmap = await createImageBitmap(file);
    return {
        pages: 1,
        page: async (_number, max) => {
            const k = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
            const { canvas, ctx } = blank(bitmap.width * k, bitmap.height * k);
            ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
            return { canvas, paper: null };
        },
        close: () => bitmap.close(),
    };
};

/** A plan is saved with its drawing as text of at most this many characters (the server allows a little more). */
const MAX_SRC_CHARS = 1_850_000;

/** The canvas as a JPEG data URL to keep with a plan: smaller when it would be too large to save. */
export const drawingSrc = (canvas: HTMLCanvasElement, max: number): string => {
    let src = '';
    for (let size = max; size >= 800; size *= 0.8) {
        const k = Math.min(1, size / Math.max(canvas.width, canvas.height));
        const { canvas: small, ctx } = blank(canvas.width * k, canvas.height * k);
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(canvas, 0, 0, small.width, small.height);
        src = small.toDataURL('image/jpeg', 0.8);
        if (src.length <= MAX_SRC_CHARS) break;
    }
    return src;
};
