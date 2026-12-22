// Material finishes for Studio furniture: a named finish and its colours become a seamless texture,
// the same kind of swatch a photo used to give, but drawn as SVG so an AI assistant can choose it by
// name. Pure: the swatch is a data: URL string. Unlike a photo swatch it tiles as it is, without
// mirroring (see isSeamlessSwatch): everything in it continues across the tile's edges.

export const FINISHES = [
    'wood',
    'leather',
    'linen',
    'boucle',
    'velvet',
    'wool',
    'rattan',
    'jute',
    'marble',
    'terrazzo',
    'concrete',
    'metal',
    'stripes',
    'check',
] as const;
export type Finish = (typeof FINISHES)[number];

/** What each finish looks like and is for, for AI assistants choosing one. */
export const FINISH_DESCRIPTIONS: Record<Finish, string> = {
    wood: 'wood grain running side to side (tables, cabinets, sideboards, bed frames); color is the wood tone, accent the grain',
    leather: 'smooth leather with a soft mottle (sofas, armchairs)',
    linen: 'woven fabric with a fine slubby weave: linen, cotton, most upholstery and bedding',
    boucle: 'bouclé, a nubby looped fabric',
    velvet: 'velvet or mohair, with a soft sheen',
    wool: 'chunky knit or thick wool (rugs, throws, poufs)',
    rattan: 'rattan or cane webbing (chairs, headboards, cabinet doors)',
    jute: 'jute, sisal or seagrass basket weave (rugs, baskets)',
    marble: 'marble with veins (table tops, islands); accent is the vein colour',
    terrazzo: 'terrazzo with stone chips; accent is the chip colour',
    concrete: 'concrete, plaster, travertine or other matte stone',
    metal: 'brushed metal: steel, aluminium, brass, bronze',
    stripes: 'a striped textile (rugs, upholstery); accent is the stripe colour',
    check: 'a checked or gingham textile; accent is the check colour',
};

export const isFinish = (v: unknown): v is Finish => (FINISHES as readonly unknown[]).includes(v);

/** How many cm of the plan one tile of a swatch covers. */
export const SWATCH_TILE_CM = 45;

/** A swatch drawn from a finish, which tiles as it is; photo swatches are tiled mirrored. */
export const isSeamlessSwatch = (swatch: string) => swatch.startsWith('data:image/svg+xml');

// ---- Colour --------------------------------------------------------------------------------------

type Rgb = [number, number, number];

const toRgb = (hex: string): Rgb => {
    const n = Number.parseInt(hex.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

const toHex = ([r, g, b]: Rgb) =>
    `#${[r, g, b]
        .map((v) =>
            Math.round(Math.min(255, Math.max(0, v)))
                .toString(16)
                .padStart(2, '0'),
        )
        .join('')}`;

/** `hex` moved a fraction `t` towards `to`. */
const mix = (hex: string, to: string, t: number) => {
    const a = toRgb(hex);
    const b = toRgb(to);
    return toHex([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
};
const darker = (hex: string, t: number) => mix(hex, '#000000', t);
const lighter = (hex: string, t: number) => mix(hex, '#ffffff', t);

/** 0 (black) to 1 (white). */
const lightness = (hex: string) => {
    const [r, g, b] = toRgb(hex);
    return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
};

/** A colour that shows on `hex`: darker on light colours, lighter on dark ones. */
const contrast = (hex: string, t: number) => (lightness(hex) > 0.35 ? darker(hex, t) : lighter(hex, t));

// ---- Drawing -------------------------------------------------------------------------------------

/** Seeded random numbers, so a finish always comes out the same. */
const random = (seedText: string) => {
    let seed = 2166136261;
    for (const ch of seedText) seed = Math.imul(seed ^ ch.charCodeAt(0), 16777619);
    return () => {
        seed = (seed + 0x6d2b79f5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
};

const r1 = (v: number) => Math.round(v * 10) / 10;

/** A mark drawn at (x, y), repeated across the edges it overlaps, so tiles join without seams. */
const wrapped = (x: number, y: number, reach: number, draw: (x: number, y: number) => string) => {
    let out = '';
    for (const dx of [-100, 0, 100]) {
        for (const dy of [-100, 0, 100]) {
            const nx = x + dx;
            const ny = y + dy;
            if (nx > -reach && nx < 100 + reach && ny > -reach && ny < 100 + reach) out += draw(nx, ny);
        }
    }
    return out;
};

/** The colour matrix that paints a filter's result in `color`, with the noise as its opacity. */
const paint = (color: string, gain: number, bias: number) => {
    const [r, g, b] = toRgb(color).map((v) => Math.round((v / 255) * 1000) / 1000) as Rgb;
    return `<feColorMatrix values="0 0 0 0 ${r} 0 0 0 0 ${g} 0 0 0 0 ${b} ${gain} 0 0 0 ${bias}"/>`;
};

const turbulence = (freq: string, octaves: number, seed: number) =>
    `<feTurbulence type="fractalNoise" baseFrequency="${freq}" numOctaves="${octaves}" seed="${seed}" stitchTiles="stitch"/>`;

const layer = (id: string, filter: string) =>
    `<filter id="${id}" x="0" y="0" width="100%" height="100%">${filter}</filter><rect width="100" height="100" filter="url(#${id})"/>`;

/**
 * A noise layer: SVG turbulence in `color`, its opacity following the noise. `gain` and `bias` map
 * the noise (0 to 1) to opacity; stitched tiles keep it seamless.
 */
const noise = (
    id: string,
    color: string,
    {
        freq,
        octaves = 3,
        gain,
        bias = 0,
        seed = 1,
    }: { freq: string; octaves?: number; gain: number; bias?: number; seed?: number },
) => layer(id, turbulence(freq, octaves, seed) + paint(color, gain, bias));

/**
 * Veins: thin, meandering lines where a noise field crosses its middle value, like the contour lines
 * of a map. `strength` is how dark they get, 0 to 1.
 */
const veins = (
    id: string,
    color: string,
    { freq, octaves, strength, seed }: { freq: string; octaves: number; strength: number; seed: number },
) => {
    // Opaque only in a narrow band around the middle: the more entries, the thinner the line.
    const table = Array.from({ length: 25 }, (_, i) =>
        i === 12 ? strength : i === 11 || i === 13 ? r1(strength * 0.3) : 0,
    ).join(' ');
    return layer(
        id,
        turbulence(freq, octaves, seed) +
            paint(color, 1, 0) +
            `<feComponentTransfer><feFuncA type="table" tableValues="${table}"/></feComponentTransfer>`,
    );
};

type Draw = (color: string, accent: string, rand: () => number) => string;

const DRAW: Record<Finish, Draw> = {
    wood: (color, accent, rand) => {
        let grain = '';
        for (let y = 2; y < 100; y += 2 + rand() * 5) {
            const d1 = (rand() - 0.5) * 6;
            const d2 = (rand() - 0.5) * 6;
            const w = r1(0.3 + rand() * 0.9);
            const o = r1(0.25 + rand() * 0.35);
            grain += `<path d="M0 ${r1(y)}C33 ${r1(y + d1)} 66 ${r1(y + d2)} 100 ${r1(y)}" stroke="${accent}" stroke-width="${w}" stroke-opacity="${o}" fill="none"/>`;
        }
        return noise('w', darker(color, 0.25), { freq: '0.008 0.25', octaves: 2, gain: 0.7, bias: -0.15 }) + grain;
    },
    leather: (color) =>
        noise('m', darker(color, 0.3), { freq: '0.035', octaves: 3, gain: 0.4, bias: -0.12 }) +
        noise('h', lighter(color, 0.3), { freq: '0.02', octaves: 2, gain: 0.35, bias: -0.12, seed: 7 }) +
        noise('g', darker(color, 0.4), { freq: '0.9', octaves: 1, gain: 0.35, bias: -0.08, seed: 3 }),
    linen: (color, accent) => {
        let threads = '';
        for (let i = 0; i < 100; i += 2.5) {
            threads += `<path d="M0 ${i}H100M${i} 0V100" stroke="${accent}" stroke-width="0.5" stroke-opacity="0.18"/>`;
        }
        return (
            threads +
            noise('s', darker(color, 0.3), { freq: '0.6 0.03', octaves: 2, gain: 0.6, bias: -0.2 }) +
            noise('t', lighter(color, 0.35), { freq: '0.03 0.6', octaves: 2, gain: 0.5, bias: -0.2, seed: 5 })
        );
    },
    boucle: (color, accent, rand) => {
        let loops = '';
        const light = lighter(color, 0.3);
        for (let i = 0; i < 900; i++) {
            const rad = r1(0.5 + rand() * 0.7);
            const c = rand() < 0.6 ? light : accent;
            const o = r1(0.25 + rand() * 0.35);
            loops += wrapped(
                rand() * 100,
                rand() * 100,
                2,
                (x, y) =>
                    `<circle cx="${r1(x)}" cy="${r1(y)}" r="${rad}" fill="none" stroke="${c}" stroke-width="0.6" stroke-opacity="${o}"/>`,
            );
        }
        return noise('b', darker(color, 0.25), { freq: '0.35', octaves: 2, gain: 0.7, bias: -0.2 }) + loops;
    },
    velvet: (color) =>
        noise('s', lighter(color, 0.2), { freq: '0.015 0.03', octaves: 2, gain: 0.6, bias: -0.2, seed: 2 }) +
        noise('d', darker(color, 0.2), { freq: '0.02 0.05', octaves: 3, gain: 0.45, bias: -0.15, seed: 5 }) +
        noise('f', lighter(color, 0.3), { freq: '1.2', octaves: 1, gain: 0.25, bias: -0.05, seed: 9 }),
    wool: (color, accent) => {
        let stitches = '';
        const light = lighter(color, 0.25);
        for (let y = 0; y < 100; y += 6.25) {
            for (let x = 0; x < 100; x += 10) {
                stitches +=
                    `<path d="M${x + 0.8} ${y + 0.6}Q${x + 2} ${y + 5.6} ${x + 5} ${y + 6}" stroke="${light}" stroke-width="2.4" stroke-linecap="round" fill="none" stroke-opacity="0.8"/>` +
                    `<path d="M${x + 9.2} ${y + 0.6}Q${x + 8} ${y + 5.6} ${x + 5} ${y + 6}" stroke="${accent}" stroke-width="2.4" stroke-linecap="round" fill="none" stroke-opacity="0.45"/>`;
            }
        }
        return stitches + noise('k', darker(color, 0.3), { freq: '0.5', octaves: 2, gain: 0.4, bias: -0.1 });
    },
    rattan: (color, accent) => {
        let web = '';
        const strand = lighter(color, 0.2);
        for (let i = 0; i <= 100; i += 10) {
            web += `<path d="M0 ${i}H100M${i} 0V100" stroke="${strand}" stroke-width="1.6"/>`;
        }
        for (let i = -100; i <= 100; i += 10) {
            web += `<path d="M${i} 0L${i + 100} 100M${i + 100} 0L${i} 100" stroke="${strand}" stroke-width="1.2" stroke-opacity="0.85"/>`;
        }
        let holes = '';
        for (let y = 5; y < 100; y += 10) {
            for (let x = 5; x < 100; x += 10) holes += `<circle cx="${x}" cy="${y}" r="2.6" fill="${accent}"/>`;
        }
        return holes + web + noise('r', darker(color, 0.3), { freq: '0.8 0.1', octaves: 2, gain: 0.4, bias: -0.1 });
    },
    jute: (color, accent) => {
        let weave = '';
        for (let by = 0; by < 100; by += 12.5) {
            for (let bx = 0; bx < 100; bx += 12.5) {
                const across = (bx + by) % 25 === 0;
                for (let k = 2; k < 12.5; k += 4) {
                    weave += across
                        ? `<path d="M${bx} ${by + k}h12.5" stroke="${accent}" stroke-width="1.1" stroke-opacity="0.5"/>`
                        : `<path d="M${bx + k} ${by}v12.5" stroke="${accent}" stroke-width="1.1" stroke-opacity="0.5"/>`;
                }
            }
        }
        return weave + noise('j', darker(color, 0.3), { freq: '0.7', octaves: 2, gain: 0.5, bias: -0.15 });
    },
    marble: (color, accent) =>
        noise('c', darker(color, 0.08), { freq: '0.02', octaves: 3, gain: 0.6, bias: -0.15 }) +
        veins('v', accent, { freq: '0.012 0.022', octaves: 5, strength: 0.85, seed: 4 }) +
        veins('x', accent, { freq: '0.03 0.02', octaves: 4, strength: 0.4, seed: 11 }),
    terrazzo: (color, accent, rand) => {
        let chips = '';
        const tones = [accent, lighter(accent, 0.35), darker(color, 0.25), contrast(color, 0.45)];
        for (let i = 0; i < 70; i++) {
            const cx = rand() * 100;
            const cy = rand() * 100;
            const size = 1 + rand() * 3.5;
            const sides = 4 + Math.floor(rand() * 3);
            const corners: [number, number][] = [];
            for (let s = 0; s < sides; s++) {
                const a = (s / sides) * Math.PI * 2 + rand() * 0.6;
                const d = size * (0.6 + rand() * 0.5);
                corners.push([Math.cos(a) * d, Math.sin(a) * d]);
            }
            const fill = tones[i % tones.length];
            chips += wrapped(cx, cy, 6, (x, y) => {
                const points = corners.map(([dx, dy]) => `${r1(x + dx)},${r1(y + dy)}`).join(' ');
                return `<polygon points="${points}" fill="${fill}"/>`;
            });
        }
        return noise('t', darker(color, 0.15), { freq: '0.6', octaves: 2, gain: 0.4, bias: -0.1 }) + chips;
    },
    concrete: (color) =>
        noise('c', darker(color, 0.25), { freq: '0.03', octaves: 4, gain: 0.55, bias: -0.15 }) +
        noise('s', darker(color, 0.4), { freq: '0.8', octaves: 2, gain: 0.5, bias: -0.2, seed: 6 }) +
        noise('l', lighter(color, 0.3), { freq: '0.9', octaves: 1, gain: 0.4, bias: -0.15, seed: 8 }),
    metal: (color, _accent, rand) => {
        let lines = '';
        for (let y = 0; y < 100; y += 0.8 + rand() * 1.5) {
            const c = rand() < 0.5 ? lighter(color, 0.35) : darker(color, 0.25);
            const w = r1(0.2 + rand() * 0.4);
            const o = r1(0.3 + rand() * 0.4);
            lines += `<path d="M0 ${r1(y)}H100" stroke="${c}" stroke-width="${w}" stroke-opacity="${o}"/>`;
        }
        // Dark at both sides and light in the middle, so neighbouring tiles meet in the same tone.
        return (
            `<defs><linearGradient id="g"><stop offset="0" stop-color="${darker(color, 0.12)}"/><stop offset="0.5" stop-color="${lighter(color, 0.18)}"/><stop offset="1" stop-color="${darker(color, 0.12)}"/></linearGradient></defs>` +
            `<rect width="100" height="100" fill="url(#g)"/>${lines}`
        );
    },
    stripes: (color, accent) =>
        `<path d="M0 0H100V9H0ZM0 91H100V100H0ZM0 47H100V53H0Z" fill="${accent}"/>` +
        `<path d="M0 24H100V26H0ZM0 74H100V76H0Z" fill="${accent}" opacity="0.6"/>` +
        noise('w', darker(color, 0.3), { freq: '0.5 0.05', octaves: 2, gain: 0.45, bias: -0.12 }),
    check: (color, accent) => {
        let bands = '';
        for (let i = 0; i <= 100; i += 25) {
            bands += `<rect x="0" y="${i - 6.25}" width="100" height="12.5" fill="${accent}" opacity="0.5"/>`;
            bands += `<rect x="${i - 6.25}" y="0" width="12.5" height="100" fill="${accent}" opacity="0.5"/>`;
        }
        return bands + noise('w', darker(color, 0.3), { freq: '0.6', octaves: 2, gain: 0.4, bias: -0.12 });
    },
};

/** The accent a finish uses when none is given: a grain, vein or chip colour that goes with `color`. */
const defaultAccent = (finish: Finish, color: string) => {
    switch (finish) {
        case 'marble':
            return lightness(color) > 0.6 ? '#7d7a78' : '#e9e4dc';
        case 'terrazzo':
            return contrast(color, 0.45);
        case 'stripes':
        case 'check':
            return contrast(color, 0.55);
        default:
            return darker(color, 0.35);
    }
};

const HEX = /^#[0-9a-f]{6}$/i;

/**
 * A finish as a seamless swatch: an SVG data: URL, square, to tile across a piece on the plan.
 * `color` is its main colour and `accent` the grain, veins, chips or stripes, both #rrggbb.
 */
export const finishSwatch = (finish: Finish, color: string, accent?: string | null): string => {
    const base = HEX.test(color) ? color.toLowerCase() : '#c8b8a4';
    const second = accent && HEX.test(accent) ? accent.toLowerCase() : defaultAccent(finish, base);
    const body = DRAW[finish](base, second, random(`${finish}${base}${second}`));
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="160" height="160"><rect width="100" height="100" fill="${base}"/>${body}</svg>`;
    return `data:image/svg+xml,${encodeURIComponent(svg)}`;
};
