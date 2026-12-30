// Furniture catalogue and placement rules. Pure: no React, no DOM.

import { type CanopySpec, canopyParts, DEFAULT_CANOPY } from './canopy';
import {
    DEFAULT_RAILING,
    DEFAULT_STAIRWELL,
    RAILING_HEIGHT,
    RAILING_THICKNESS,
    type RailingSpec,
    type StairwellSide,
    type StairwellSpec,
    stairwellOutline,
    stairwellRails,
} from './railing';
import { type FurnitureModel, paintingBottom } from './furniture-models';

import {
    add,
    angleFacing,
    dist,
    type FaceRun,
    type FurnitureItem,
    furnitureCorners,
    furnitureFrame,
    ITEM_SNAP,
    type Point,
    projectOnSegment,
    scale,
    snapToGrid,
    sub,
} from './floor-plan';

export const FURNITURE_CATEGORIES = [
    'living',
    'dining',
    'kitchen',
    'bedroom',
    'bathroom',
    'office',
    'rugs',
    'decor',
    'outdoor',
    'technical',
    'stairs',
] as const;
export type FurnitureCategory = (typeof FURNITURE_CATEGORIES)[number];

/** How an item is drawn from above; several catalogue entries share a shape. */
export type FurnitureShape =
    | 'sofa'
    | 'cornerSofa'
    | 'armchair'
    | 'table'
    | 'roundTable'
    | 'ovalTable'
    | 'diningSet'
    | 'ovalDiningSet'
    | 'chair'
    | 'stool'
    | 'cabinet'
    | 'tallCabinet'
    | 'shelf'
    | 'tvCabinet'
    | 'sink'
    | 'hob'
    | 'fridge'
    | 'appliance'
    | 'washer'
    | 'heatPump'
    | 'boiler'
    | 'ventilationUnit'
    | 'bed'
    | 'wardrobe'
    | 'toilet'
    | 'basin'
    | 'bathtub'
    | 'shower'
    | 'desk'
    | 'officeChair'
    | 'rug'
    | 'roundRug'
    | 'organicRug'
    | 'island'
    | 'plant'
    | 'lamp'
    | 'piano'
    | 'basket'
    | 'roomDivider'
    | 'painting'
    | 'canopy'
    | 'railing'
    | 'stairwell';

export type CatalogItem = {
    type: string;
    category: FurnitureCategory;
    shape: FurnitureShape;
    /** Default size in cm. */
    width: number;
    depth: number;
    /** Stands with its back against a wall: placing or moving it near one turns it to face the room. */
    againstWall: boolean;
    /** Lies flat on the floor (rugs): drawn under everything else and picked last. */
    flat?: boolean;
    /** Studio pieces only: their own name (catalogue names live in the translations)… */
    name?: string;
    /** …their main colour, the fill when there is no swatch… */
    color?: string;
    /** …and a square of their material (a data: URL), tiled as their fill. */
    swatch?: string;
    /** …and whether their maker took them out of the library (plans that use them still draw them). */
    retired?: boolean;
    /** Its height in cm, when it differs from SHAPE_HEIGHT for its shape. */
    height?: number;
    /** Studio pieces: a 3D model of their own, instead of their shape's. */
    model?: FurnitureModel;
    /** URL of a high-quality model (GLB) an admin made; drawn in 3D in place of `model`, fitted to the item. */
    hqModel?: string;
    /** Canopies: the roof, slope, frame and materials it comes with. */
    canopy?: CanopySpec;
    /** Railings: the filling and material they come with. */
    railing?: RailingSpec;
    /** Stairwell openings: the shape and railing they come with. */
    stairwell?: StairwellSpec;
};

const item = (
    type: string,
    category: FurnitureCategory,
    shape: FurnitureShape,
    width: number,
    depth: number,
    againstWall = false,
    flat = false,
): CatalogItem => ({ type, category, shape, width, depth, againstWall, flat });

/** What each shape looks like, for an AI model choosing one (Studio photo analysis, MCP tools). */
export const SHAPE_DESCRIPTIONS: Record<FurnitureShape, string> = {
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
    heatPump: 'the indoor unit of a heat pump: a tall, closed technical cabinet with a display',
    boiler: 'a boiler or hot water tank: an upright round cylinder',
    ventilationUnit: 'a (heat recovery) ventilation unit: a box with round air ducts on top',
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
    basket: 'a round woven or fabric basket: storage, laundry or a plant basket',
    roomDivider: 'a freestanding room divider or screen: an upright panel of slats on two feet',
    painting: "a framed painting, print or artwork hung on a wall (its height is the artwork's own height)",
    canopy: 'a canopy, veranda or pergola: a roof on posts',
    railing: 'a railing or balustrade: posts with a handrail and a filling',
    stairwell: 'a stairwell: an opening in the floor, with a railing around it',
};

/** Shapes built from choices of their own, which a Studio piece cannot have. */
const PARAMETRIC_SHAPES: FurnitureShape[] = ['canopy', 'railing', 'stairwell'];

/** Every shape furniture can be made in, in the order SHAPE_DESCRIPTIONS lists them. */
export const FURNITURE_SHAPES = (Object.keys(SHAPE_DESCRIPTIONS) as FurnitureShape[]).filter(
    (s) => !PARAMETRIC_SHAPES.includes(s),
);

/** Rough height of each shape in cm: how long a shadow it throws in the sun. Rugs throw none. */
export const SHAPE_HEIGHT: Record<FurnitureShape, number> = {
    sofa: 85,
    cornerSofa: 85,
    armchair: 85,
    table: 75,
    roundTable: 75,
    ovalTable: 75,
    diningSet: 85,
    ovalDiningSet: 85,
    chair: 85,
    stool: 65,
    cabinet: 90,
    tallCabinet: 220,
    shelf: 200,
    tvCabinet: 50,
    sink: 90,
    hob: 90,
    fridge: 190,
    appliance: 85,
    washer: 85,
    heatPump: 185,
    boiler: 150,
    ventilationUnit: 95,
    bed: 55,
    wardrobe: 220,
    toilet: 75,
    basin: 85,
    bathtub: 60,
    shower: 200,
    desk: 75,
    officeChair: 100,
    rug: 0,
    roundRug: 0,
    organicRug: 0,
    island: 90,
    plant: 120,
    lamp: 160,
    piano: 130,
    basket: 45,
    roomDivider: 180,
    painting: 60,
    canopy: 260,
    railing: RAILING_HEIGHT,
    stairwell: RAILING_HEIGHT,
};

/**
 * How tall a placed item stands, in cm: its own height, else its catalogue entry's, else that of the
 * entry's 3D model, else its shape's.
 */
export const furnitureHeight = (item: { type: string; height?: number | undefined }) => {
    if (item.height !== undefined) return item.height;
    const entry = catalogItem(item.type);
    return entry.height ?? entry.model?.height ?? SHAPE_HEIGHT[entry.shape];
};

/**
 * Things hung on a wall instead of standing on the floor (paintings): their height is their own, they
 * hang at eye level, and they throw no shadow on the plan and stand in nobody's way.
 */
export const hangsOnWall = (shape: FurnitureShape) => shape === 'painting';

/**
 * How far below and above the floor a placed item reaches, in cm: from its elevation (on the floor
 * when it has none, a painting at eye level) up by its height.
 */
export const furnitureSpan = (item: { type: string; height?: number | undefined; elevation?: number | undefined }) => {
    const height = furnitureHeight(item);
    const bottom = item.elevation ?? (hangsOnWall(catalogItem(item.type).shape) ? paintingBottom(height) : 0);
    return { bottom, top: bottom + height };
};

/** What hangs with its underside this high (cm) or higher is overhead: people walk and look under it. */
export const HEAD_HEIGHT = 200;

/** Whether a placed item hangs above head height, like a canopy's roof: see OVERHEAD_MODES. */
export const isOverhead = (item: Pick<FurnitureItem, 'type' | 'height' | 'elevation'>) =>
    isCanopy(item) || furnitureSpan(item).bottom >= HEAD_HEIGHT;

/** Canopies, verandas and pergolas: a roof overhead on posts, built from parts (see canopy.ts). */
export const isCanopy = (item: Pick<FurnitureItem, 'type'>) => catalogItem(item.type).shape === 'canopy';

/** What a placed canopy is like: its own choices, else those its type comes with. */
export const canopyOf = (item: Pick<FurnitureItem, 'type' | 'canopy'>): CanopySpec =>
    item.canopy ?? catalogItem(item.type).canopy ?? DEFAULT_CANOPY;

/** Railings and balustrades: a run of posts with a handrail (see railing.ts). */
export const isRailing = (item: Pick<FurnitureItem, 'type'>) => catalogItem(item.type).shape === 'railing';
export const railingOf = (item: Pick<FurnitureItem, 'type' | 'railing'>): RailingSpec =>
    item.railing ?? catalogItem(item.type).railing ?? DEFAULT_RAILING;

/** Stairwells: an opening in the floor, with a railing along some of its sides (see railing.ts). */
export const isStairwell = (item: Pick<FurnitureItem, 'type'>) => catalogItem(item.type).shape === 'stairwell';
export const stairwellOf = (item: Pick<FurnitureItem, 'type' | 'stairwell'>): StairwellSpec =>
    item.stairwell ?? catalogItem(item.type).stairwell ?? DEFAULT_STAIRWELL;

/** The catalogue's type for a stairwell of this shape, so its name says what it is. */
export const stairwellType = (round: boolean) => (round ? 'roundStairwell' : 'stairwell');

/** The way out of a stairwell over one of its sides, on the plan. */
export const stairwellSideNormal = (item: FurnitureItem, side: StairwellSide): Point => {
    const { d, f } = furnitureFrame(item);
    if (side === 'front') return f;
    if (side === 'back') return scale(f, -1);
    return side === 'right' ? d : scale(d, -1);
};

/** The railings around a stairwell as things standing on the floor, piece by piece. */
export const stairwellRailItems = (item: FurnitureItem): FurnitureItem[] => {
    const { d, f } = furnitureFrame(item);
    return stairwellRails(stairwellOf(item), item.width, item.depth).flatMap((line) =>
        line.slice(1).map((b, i) => {
            const a = line[i]!;
            return {
                ...item,
                ...add(item, add(scale(d, (a.x + b.x) / 2), scale(f, (a.y + b.y) / 2))),
                width: Math.hypot(b.x - a.x, b.y - a.y),
                depth: RAILING_THICKNESS,
                angle: item.angle + (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI,
            };
        }),
    );
};

/** An item made this deep. A canopy against a wall keeps its back where it is; the rest grows around its middle. */
export const withDepth = (item: FurnitureItem, depth: number): FurnitureItem => {
    if (!isCanopy(item) || canopyOf(item).freestanding) return { ...item, depth };
    const { f } = furnitureFrame(item);
    return { ...item, ...add(item, scale(f, (depth - item.depth) / 2)), depth };
};

/** The posts of a canopy as things standing on the floor, for what cannot stand or swing there. */
export const canopyPostItems = (item: FurnitureItem): FurnitureItem[] => {
    const { d, f } = furnitureFrame(item);
    return canopyParts(canopyOf(item), item.width, item.depth, furnitureHeight(item)).flatMap((p) =>
        p.kind === 'post'
            ? [
                  {
                      ...item,
                      ...add(item, add(scale(d, (p.x0 + p.x1) / 2), scale(f, (p.y0 + p.y1) / 2))),
                      width: p.x1 - p.x0,
                      depth: p.y1 - p.y0,
                      height: p.top[0],
                  },
              ]
            : [],
    );
};

/** Shapes that are round (or oval) seen from above. */
const ROUND_SHAPES: FurnitureShape[] = [
    'roundTable',
    'ovalTable',
    'roundRug',
    'stool',
    'plant',
    'lamp',
    'basket',
    'boiler',
];

/** An item's outline seen from above, for drawing only that: an ellipse for round things, else its rectangle. */
export const furnitureOutline = (item: FurnitureItem): Point[] => {
    if (isStairwell(item)) {
        const { d, f } = furnitureFrame(item);
        return stairwellOutline(stairwellOf(item), item.width, item.depth).map((p) =>
            add(item, add(scale(d, p.x), scale(f, p.y))),
        );
    }
    if (!ROUND_SHAPES.includes(catalogItem(item.type).shape)) return furnitureCorners(item);
    const { d, f } = furnitureFrame(item);
    return Array.from({ length: 48 }, (_, i) => {
        const a = (i / 48) * Math.PI * 2;
        return add(item, add(scale(d, (Math.cos(a) * item.width) / 2), scale(f, (Math.sin(a) * item.depth) / 2)));
    });
};

/** Storage that can be marked as built in, drawn the way designers draw fitted cupboards: a cross per unit. */
const BUILT_IN_SHAPES: FurnitureShape[] = ['cabinet', 'tallCabinet', 'wardrobe', 'shelf', 'tvCabinet'];
export const canBeBuiltIn = (shape: FurnitureShape) => BUILT_IN_SHAPES.includes(shape);

/** Everything the library offers, in the order it lists them. Names live in the translations. */
export const CATALOG: CatalogItem[] = [
    item('sofa2', 'living', 'sofa', 170, 90, true),
    item('sofa3', 'living', 'sofa', 220, 95, true),
    item('cornerSofa', 'living', 'cornerSofa', 270, 200, true),
    item('armchair', 'living', 'armchair', 85, 85),
    { ...item('coffeeTable', 'living', 'table', 110, 60), height: 42 },
    { ...item('sideTable', 'living', 'roundTable', 50, 50), height: 55 },
    item('tvCabinet', 'living', 'tvCabinet', 180, 45, true),
    item('bookcase', 'living', 'shelf', 100, 35, true),
    item('piano', 'living', 'piano', 150, 60, true),

    item('diningSet4', 'dining', 'diningSet', 140, 170),
    item('diningSet6', 'dining', 'diningSet', 200, 180),
    item('ovalDiningSet8', 'dining', 'ovalDiningSet', 300, 180),
    item('diningTable', 'dining', 'table', 180, 90),
    item('roundDiningTable', 'dining', 'roundTable', 110, 110),
    item('ovalDiningTable', 'dining', 'ovalTable', 240, 100),
    item('chair', 'dining', 'chair', 45, 52),
    { ...item('stool', 'dining', 'stool', 35, 35), height: 46 },
    { ...item('barStool', 'dining', 'stool', 40, 40), height: 75 },
    { ...item('sideboard', 'dining', 'cabinet', 180, 45, true), height: 80 },

    item('baseCabinet', 'kitchen', 'cabinet', 60, 60, true),
    item('wideCabinet', 'kitchen', 'cabinet', 90, 60, true),
    item('tallCabinet', 'kitchen', 'tallCabinet', 60, 60, true),
    item('sinkUnit', 'kitchen', 'sink', 90, 60, true),
    item('hob', 'kitchen', 'hob', 60, 60, true),
    item('fridge', 'kitchen', 'fridge', 60, 65, true),
    item('dishwasher', 'kitchen', 'appliance', 60, 60, true),
    item('kitchenIsland', 'kitchen', 'island', 240, 100),

    item('doubleBed', 'bedroom', 'bed', 160, 210, true),
    item('kingBed', 'bedroom', 'bed', 180, 210, true),
    item('singleBed', 'bedroom', 'bed', 90, 210, true),
    item('wardrobe', 'bedroom', 'wardrobe', 150, 60, true),
    { ...item('nightstand', 'bedroom', 'cabinet', 45, 40, true), height: 55 },
    { ...item('dresser', 'bedroom', 'cabinet', 120, 50, true), height: 85 },

    item('toilet', 'bathroom', 'toilet', 40, 65, true),
    item('washbasin', 'bathroom', 'basin', 60, 45, true),
    item('bathtub', 'bathroom', 'bathtub', 170, 75, true),
    item('shower', 'bathroom', 'shower', 90, 90, true),
    item('washingMachine', 'bathroom', 'washer', 60, 60, true),
    item('dryer', 'bathroom', 'washer', 60, 60, true),

    item('desk', 'office', 'desk', 140, 70, true),
    item('officeChair', 'office', 'officeChair', 60, 60),
    { ...item('filingCabinet', 'office', 'cabinet', 45, 60, true), height: 72 },

    item('rug', 'rugs', 'rug', 200, 140, false, true),
    item('largeRug', 'rugs', 'rug', 300, 200, false, true),
    item('roundRug', 'rugs', 'roundRug', 160, 160, false, true),
    item('ovalRug', 'rugs', 'roundRug', 300, 200, false, true),
    item('organicRug', 'rugs', 'organicRug', 300, 220, false, true),
    item('runner', 'rugs', 'rug', 250, 80, false, true),

    item('plant', 'decor', 'plant', 50, 50),
    item('floorLamp', 'decor', 'lamp', 40, 40),
    item('basket', 'decor', 'basket', 40, 40),
    item('laundryBasket', 'decor', 'basket', 50, 38),
    item('roomDivider', 'living', 'roomDivider', 180, 40),
    { ...item('painting', 'decor', 'painting', 80, 4, true), height: 60 },
    { ...item('portraitPainting', 'decor', 'painting', 50, 4, true), height: 70 },
    { ...item('largeArtwork', 'decor', 'painting', 160, 5, true), height: 100 },
    { ...item('artPrint', 'decor', 'painting', 40, 3, true), height: 50 },

    { ...item('veranda', 'outdoor', 'canopy', 500, 300, true), canopy: DEFAULT_CANOPY },
    {
        ...item('canopy', 'outdoor', 'canopy', 400, 300),
        canopy: { roof: 'solid', slope: 3, freestanding: true, frame: 'douglas', roofing: 'bitumen' },
    },
    {
        ...item('pergola', 'outdoor', 'canopy', 400, 300),
        height: 240,
        canopy: { roof: 'slats', slope: 0, freestanding: true, frame: 'oak', roofing: 'oak' },
    },

    item('heatPump', 'technical', 'heatPump', 60, 65, true),
    item('boiler', 'technical', 'boiler', 60, 60, true),
    item('ventilationUnit', 'technical', 'ventilationUnit', 75, 55, true),

    { ...item('stairwell', 'stairs', 'stairwell', 220, 100), flat: true, stairwell: DEFAULT_STAIRWELL },
    {
        ...item('roundStairwell', 'stairs', 'stairwell', 180, 180),
        flat: true,
        stairwell: { ...DEFAULT_STAIRWELL, round: true },
    },
    { ...item('railing', 'stairs', 'railing', 200, RAILING_THICKNESS), railing: DEFAULT_RAILING },
    {
        ...item('glassRailing', 'stairs', 'railing', 200, RAILING_THICKNESS),
        railing: { filling: 'glass', material: 'aluminium' },
    },
];

const BY_TYPE = new Map(CATALOG.map((c) => [c.type, c]));

/** Furniture people made in the Studio is placed as the type `studio:<id>`. */
export const STUDIO_TYPE_PREFIX = 'studio:';
export const isStudioType = (type: string) => type.startsWith(STUDIO_TYPE_PREFIX);

/** Studio pieces, loaded from the server before the editor opens (see use-studio-furniture). */
let studio = new Map<string, CatalogItem>();
export const setStudioCatalog = (items: CatalogItem[]) => {
    studio = new Map(items.map((c) => [c.type, c]));
};

/** Studio pieces the library offers. */
export const studioCatalog = () => [...studio.values()].filter((c) => !c.retired);

/** Whether a type is in the catalogue or the Studio (also pieces taken out of the library). */
export const isKnownType = (type: string) => BY_TYPE.has(type) || studio.has(type);

/** The catalogue entry for a type; unknown types (from a newer version, say) get a plain box. */
export const catalogItem = (type: string): CatalogItem =>
    BY_TYPE.get(type) ??
    studio.get(type) ?? { type, category: 'decor', shape: 'cabinet', width: 60, depth: 60, againstWall: false };

/** The smallest turn (degrees, 0–180) from one angle to another. */
const turnBetween = (a: number, b: number) => Math.abs(((((a - b) % 360) + 540) % 360) - 180);

/** How far (cm) an item's back may be from a wall face and still be pulled against it. */
const WALL_REACH = 25;
/** Within this distance (cm) of the end of a face, an item slides into the corner. */
const CORNER_REACH = 15;

/**
 * Where an item centred at `centre` goes. Wall-standing items whose back would come near a wall face
 * (or past it) turn to face the room and sit flush against the nearest one, sliding into a corner or
 * up against a neighbour on the same wall when close; everything else just snaps to the item grid
 * (when `snap` is on). `runs` are the visible wall faces from `wallMeasurements`; `others` is the
 * rest of the furniture. With `keepAngle` the item keeps its turn and only goes against a wall
 * that is behind it (its back towards that wall).
 */
export const placeFurniture = (
    item: FurnitureItem,
    centre: Point,
    runs: FaceRun[],
    snap: boolean,
    others: FurnitureItem[],
    { keepAngle = false }: { keepAngle?: boolean } = {},
): { item: FurnitureItem; wallId: string | null } => {
    const free = { item: { ...item, ...(snap ? snapToGrid(centre, ITEM_SNAP) : centre) }, wallId: null };
    if (!snap || !catalogItem(item.type).againstWall) return free;

    // The nearest face in front of the cursor whose wall the item's back would reach.
    let best: { run: FaceRun; foot: Point; ahead: number } | null = null;
    for (const run of runs) {
        // Furniture stands inside, a veranda outside.
        if (run.exterior !== isCanopy(item) || run.cavity) continue;
        if (keepAngle && turnBetween(item.angle, angleFacing(run.outward)) > 1) continue;
        const { point: foot, t } = projectOnSegment(centre, run.a, run.b);
        if (t <= 0 || t >= 1) continue;
        const rel = sub(centre, foot);
        const ahead = rel.x * run.outward.x + rel.y * run.outward.y;
        if (ahead < 0) continue; // behind the face, inside the wall or the room beyond
        if (ahead > item.depth / 2 + WALL_REACH || (best && ahead >= best.ahead)) continue;
        best = { run, foot, ahead };
    }
    if (!best) return free;

    const { run } = best;
    const along = sub(run.b, run.a);
    const length = dist(run.a, run.b);
    const dir = scale(along, 1 / length);
    const half = item.width / 2;
    const angle = angleFacing(run.outward);
    const dot = (p: Point, q: Point) => p.x * q.x + p.y * q.y;
    let t = dot(sub(best.foot, run.a), dir);
    t = Math.round(t / ITEM_SNAP) * ITEM_SNAP;
    if (length >= item.width) {
        // Into a corner when close…
        if (t - half < CORNER_REACH) t = half;
        if (length - (t + half) < CORNER_REACH) t = length - half;
        // …or up against a neighbour standing against the same face, so cabinets line up.
        for (const o of others) {
            if (o.id === item.id) continue;
            const turn = turnBetween(o.angle, angle);
            const back = dot(sub(o, run.a), run.outward) - o.depth / 2;
            if (turn > 1 || Math.abs(back) > 1) continue;
            const mid = dot(sub(o, run.a), dir);
            const [lo, hi] = [mid - o.width / 2, mid + o.width / 2];
            if (Math.abs(t - half - hi) < CORNER_REACH) t = hi + half;
            else if (Math.abs(t + half - lo) < CORNER_REACH) t = lo - half;
        }
        // …and never past the end of the face.
        t = Math.min(length - half, Math.max(half, t));
    }
    const foot = add(run.a, scale(dir, t));
    const c = add(foot, scale(run.outward, item.depth / 2));
    return { item: { ...item, x: c.x, y: c.y, angle }, wallId: run.wallId };
};
