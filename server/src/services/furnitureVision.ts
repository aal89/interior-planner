import Anthropic from '@anthropic-ai/sdk';
import config from '../config';

// Mirrors of FURNITURE_CATEGORIES and FurnitureShape in the client's lib/furniture.ts: keep in sync.
export const FURNITURE_CATEGORIES = [
    'living',
    'dining',
    'kitchen',
    'bedroom',
    'bathroom',
    'office',
    'rugs',
    'decor',
] as const;

/** Each shape the plan can draw, with what it looks like, so Claude can pick the closest. */
const SHAPES = {
    sofa: 'a straight sofa or bench seat with back and arms',
    cornerSofa: 'an L-shaped corner sofa',
    armchair: 'a single armchair or lounge chair',
    table: 'a rectangular table: coffee, dining or side table',
    roundTable: 'a round table',
    ovalTable: 'an oval table',
    diningSet: 'a rectangular dining table with chairs around it',
    ovalDiningSet: 'an oval dining table with chairs around it',
    chair: 'a dining or side chair',
    stool: 'a stool or bar stool',
    cabinet: 'a low cabinet, sideboard, dresser, chest of drawers or nightstand',
    tallCabinet: 'a tall cabinet or column unit',
    shelf: 'a bookcase or open shelving',
    tvCabinet: 'a low TV or media unit',
    sink: 'a kitchen sink unit',
    hob: 'a cooktop or hob unit',
    fridge: 'a fridge or freezer',
    appliance: 'a built-in appliance such as a dishwasher or oven',
    washer: 'a washing machine or dryer',
    bed: 'a bed',
    wardrobe: 'a wardrobe or closet',
    toilet: 'a toilet',
    basin: 'a washbasin or vanity',
    bathtub: 'a bathtub',
    shower: 'a shower tray or enclosure',
    desk: 'a desk',
    officeChair: 'an office chair',
    rug: 'a rectangular rug or runner',
    roundRug: 'a round or oval rug',
    organicRug: 'an irregular, free-form rug',
    island: 'a kitchen island',
    plant: 'a potted plant',
    lamp: 'a floor lamp',
    piano: 'a piano',
} as const;
export const FURNITURE_SHAPES = Object.keys(SHAPES) as (keyof typeof SHAPES)[];

export type FurnitureSuggestion = {
    name: string;
    category: (typeof FURNITURE_CATEGORIES)[number];
    shape: keyof typeof SHAPES;
    width: number;
    depth: number;
    color: string;
    against_wall: boolean;
    material: string;
    /** Where the photo shows the material best: centre as fractions of the image, side as a fraction of its shorter side. */
    swatch: { x: number; y: number; size: number };
};

/** Why a photo gave no suggestion, for the router to turn into a status. */
export class VisionError extends Error {
    constructor(
        readonly reason: 'unavailable' | 'busy' | 'failed' | 'not-furniture',
        message: string,
    ) {
        super(message);
    }
}

const SCHEMA = {
    type: 'object',
    additionalProperties: false,
    required: [
        'is_furniture',
        'name',
        'category',
        'shape',
        'width_cm',
        'depth_cm',
        'color',
        'against_wall',
        'material',
        'swatch',
    ],
    properties: {
        is_furniture: {
            type: 'boolean',
            description: 'False when the photo shows no furniture, rug, lamp, plant or appliance to draw.',
        },
        name: { type: 'string', description: 'A short product-style name, e.g. "Cognac leather armchair".' },
        category: { type: 'string', enum: [...FURNITURE_CATEGORIES] },
        shape: {
            type: 'string',
            enum: FURNITURE_SHAPES,
            description: `The closest top-down symbol: ${Object.entries(SHAPES)
                .map(([k, v]) => `${k} = ${v}`)
                .join('; ')}.`,
        },
        width_cm: {
            type: 'integer',
            description:
                'Side to side, as it faces you, in cm. Use a typical size for its kind when the photo gives no scale.',
        },
        depth_cm: { type: 'integer', description: 'Front to back, in cm.' },
        color: { type: 'string', description: 'Its main body colour as #rrggbb.' },
        against_wall: {
            type: 'boolean',
            description: 'True when it normally stands with its back to a wall (sofas, beds, cabinets).',
        },
        material: { type: 'string', description: 'Its main material and finish in a few words.' },
        swatch: {
            type: 'object',
            additionalProperties: false,
            required: ['x', 'y', 'size'],
            description:
                'A square patch of the photo showing the main material at its clearest: on the object, evenly lit, without edges, seams, shadows or background. x and y are its centre as fractions (0 to 1) of the image width and height; size is its side as a fraction of the shorter image side, between 0.05 and 0.4.',
            properties: { x: { type: 'number' }, y: { type: 'number' }, size: { type: 'number' } },
        },
    },
} as const;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));

let client: Anthropic | null = null;

/**
 * Reads a photo of a piece of furniture and suggests how to draw it on a plan. `image` is a JPEG,
 * base64 without the data: prefix. Throws a VisionError.
 */
export const suggestFurniture = async (image: string, language: 'en' | 'nl'): Promise<FurnitureSuggestion> => {
    let response: Anthropic.Beta.BetaMessage;
    try {
        // Without credentials of any kind, the call throws and the router answers 503.
        const apiKey = config.get('anthropic.apiKey');
        client ??= apiKey ? new Anthropic({ apiKey }) : new Anthropic();
        response = await client.beta.messages.create({
            model: 'claude-opus-5-5',
            max_tokens: 4000,
            betas: ['server-side-fallback-2026-07-01'],
            fallbacks: 'default',
            output_config: { effort: 'medium', format: { type: 'json_schema', schema: SCHEMA } },
            system:
                "You help interior designers draw floor plans. From a photo of one piece of furniture, describe how to draw it seen from above, in the designer's own catalogue. " +
                (language === 'nl'
                    ? 'Write the name and material in Dutch.'
                    : 'Write the name and material in English.'),
            messages: [
                {
                    role: 'user',
                    content: [
                        { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: image } },
                        { type: 'text', text: 'Describe this piece for the floor plan.' },
                    ],
                },
            ],
        });
    } catch (err) {
        if (err instanceof Anthropic.RateLimitError) throw new VisionError('busy', 'Photo analysis is busy');
        if (
            err instanceof Anthropic.APIError &&
            !(err instanceof Anthropic.AuthenticationError) &&
            !(err instanceof Anthropic.PermissionDeniedError) &&
            !(err instanceof Anthropic.APIConnectionError)
        ) {
            throw new VisionError('failed', `Photo analysis failed: ${err.message}`);
        }
        // No or bad credentials, or no way to reach the API: the server is not set up for it.
        throw new VisionError('unavailable', `Photo analysis is unavailable: ${(err as Error).message}`);
    }

    if (response.stop_reason === 'refusal') throw new VisionError('failed', 'Photo analysis was declined');
    const text = response.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('');
    let out: Record<string, unknown>;
    try {
        out = JSON.parse(text);
    } catch {
        throw new VisionError('failed', `Photo analysis returned no usable answer (${response.stop_reason})`);
    }
    if (out.is_furniture === false) throw new VisionError('not-furniture', 'No furniture in the photo');

    // Structured output keeps the shape; the values still get checked and kept in range.
    const swatch = (out.swatch ?? {}) as Record<string, number>;
    return {
        name:
            String(out.name ?? '')
                .trim()
                .slice(0, 80) || 'Piece of furniture',
        category: (FURNITURE_CATEGORIES as readonly unknown[]).includes(out.category)
            ? (out.category as FurnitureSuggestion['category'])
            : 'decor',
        shape: (FURNITURE_SHAPES as unknown[]).includes(out.shape)
            ? (out.shape as FurnitureSuggestion['shape'])
            : 'cabinet',
        width: Math.round(clamp(Number(out.width_cm), 10, 1000)),
        depth: Math.round(clamp(Number(out.depth_cm), 10, 1000)),
        color: typeof out.color === 'string' && /^#[0-9a-f]{6}$/i.test(out.color) ? out.color.toLowerCase() : '#c8b8a4',
        against_wall: out.against_wall === true,
        material: String(out.material ?? '')
            .trim()
            .slice(0, 80),
        swatch: {
            x: clamp(Number(swatch.x), 0, 1),
            y: clamp(Number(swatch.y), 0, 1),
            size: clamp(Number(swatch.size), 0.05, 0.5),
        },
    };
};
