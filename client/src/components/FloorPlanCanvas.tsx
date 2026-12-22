import { CenterFocusIcon, ZoomInIcon, ZoomOutIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useCallback, useId, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';

import type { Paint } from '@/components/FillPalette';
import { FloorPatternDef, floorFill } from '@/components/FloorPattern';
import { CanopyPosts, FurnitureSymbol, furnitureFill, MaterialPattern, patternId } from '@/components/FurnitureSymbol';
import { PencilFilters, SKETCH_COLOR_CLASS, secondPassOf } from '@/components/PencilStyle';
import { Button } from '@/components/ui/button';
import { Toggle } from '@/components/ui/toggle';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useLanguage } from '@/context/LanguageContext';
import type { ShadowStyle } from '@/hooks/use-shadow-style';
import type { SunStyle } from '@/hooks/use-sun-style';
import type { MarkerStyle } from '@/hooks/use-marker-style';
import { MARKER_ANGLE, MarkerFilter } from '@/components/MarkerFilter';
import type { SketchStyle } from '@/hooks/use-sketch-style';
import { DEFAULT_UNDERLAY_OPACITY, type Underlay, underlayCentre, underlayCorners } from '@shared/underlay';
import {
    asOpenEdge,
    builtWalls,
    add,
    angleFacing,
    DEFAULT_STAIR_LENGTH,
    DEFAULT_STAIR_WIDTH,
    dist,
    endpointsAt,
    type FloorPlan,
    type FurnitureItem,
    formatLength,
    furnitureCorners,
    furnitureFrame,
    hitOpening,
    hitStair,
    hitWall,
    ITEM_SNAP,
    type MeasureSnapKind,
    newId,
    type Note,
    type NoteColor,
    type Opening,
    type OpeningKind,
    offsetEndpoints,
    PAPER_SCALES,
    passageFit,
    pxPerCmAt,
    onFurniture,
    openingCorners,
    openingOverlaps,
    openingSpan,
    placeOpening,
    planBounds,
    type Point,
    pruneWalls,
    type SnapKind,
    type Stair,
    samePoint,
    scale,
    setEndpoints,
    snapMeasurePoint,
    spiralPole,
    snapPoint,
    snapToGrid,
    stairCorners,
    stairOutline,
    stairFromDrag,
    stairGeometry,
    stepsFor,
    sub,
    type Wall,
    type WallEnd,
    wallMeasurements,
    wallPieces,
    wallPolygons,
    type RoomName,
    type WallSide,
    wallFrame,
} from '@shared/floor-plan';
import { type OverheadMode, OVERHEAD_OPACITY } from '@shared/drawing-styles';
import { shade } from '@shared/floor-patterns';
import { canopyOf, catalogItem, furnitureOutline, isCanopy, isOverhead, placeFurniture } from '@shared/furniture';
import { type Region, roomAt } from '@shared/rooms';
import { coveringSymbol, doorSymbol } from '@shared/openings';
import { sunlight } from '@shared/sunlight';
import { finishBands } from '@shared/wall-finish';
import { anchorAt, notePoints, noteText as calloutText } from '@/lib/callouts';
import { furnitureName } from '@/components/FurnitureLibrary';
import { cubicPath, distToPolyline, endDirection, fitCubic, sampleCubic, simplify, smoothPath } from '@/lib/notes';
import { cn } from '@/lib/utils';

export type Tool =
    | 'select'
    | 'wall'
    | 'door'
    | 'window'
    | 'stairs'
    | 'furniture'
    | 'note'
    | 'fill'
    | 'roomName'
    | 'measure'
    | 'rescale'
    | 'underlay'
    | 'pan';
export type Selection = { kind: 'wall' | 'opening' | 'stair' | 'furniture' | 'note' | 'roomName'; id: string } | null;

/** Pencil colours: stroke and text classes, darker on light paper and lighter on dark. */
export const NOTE_COLOR_CLASS: Record<NoteColor, string> = {
    pencil: 'stroke-foreground/85 fill-foreground/85',
    teal: 'stroke-brand-strong fill-brand-strong dark:stroke-brand dark:fill-brand',
    blue: 'stroke-brand-2-strong fill-brand-2-strong dark:stroke-brand-2 dark:fill-brand-2',
    red: 'stroke-destructive fill-destructive',
};
/** A wobbly stroke beside a clean one: the "smooth curve" option. */
export const SmoothCurveIcon = () => (
    <svg viewBox="0 0 24 24" className="size-4" aria-hidden="true">
        <path
            d="M3 17 C 5 15, 6 19, 8 16 S 10 13, 12 14 S 15 9, 17 10"
            className="fill-none stroke-current opacity-40"
            strokeWidth={1.5}
            strokeLinecap="round"
        />
        <path
            d="M3 20 C 9 20, 15 14, 21 5"
            className="fill-none stroke-current"
            strokeWidth={2}
            strokeLinecap="round"
        />
    </svg>
);

/** Width (px) of a line of handwriting; measured with a canvas, estimated where that is unavailable. */
let measureContext: CanvasRenderingContext2D | null | undefined;
const handwritingWidth = (line: string, px = NOTE_FONT_PX) => {
    if (measureContext === undefined) measureContext = document.createElement('canvas').getContext('2d');
    if (!measureContext) return line.length * px * 0.38;
    measureContext.font = `${px}px 'Caveat Variable', cursive`;
    return measureContext.measureText(line).width;
};

/** Room names are written this many cm tall, so they grow and shrink with the plan, but never below a readable size. */
const ROOM_NAME_CM = 30;
const ROOM_NAME_MIN_PX = 13;

const NOTE_TEXT_CLASS: Record<NoteColor, string> = {
    pencil: 'text-foreground/85',
    teal: 'text-brand-strong dark:text-brand',
    blue: 'text-brand-2-strong dark:text-brand-2',
    red: 'text-destructive',
};

/** Drag-and-drop type for furniture dragged in from the library. */
export const FURNITURE_DRAG_TYPE = 'application/x-interior-planner-furniture';

/** Screen = world * s + t. `s` is pixels per centimetre. */
type View = { tx: number; ty: number; s: number };

/** Turns `p` by `quarters` × 90° clockwise on screen (y points down). */
const turn = (p: Point, quarters: number): Point => {
    switch (((quarters % 4) + 4) % 4) {
        case 1:
            return { x: -p.y, y: p.x };
        case 2:
            return { x: -p.x, y: -p.y };
        case 3:
            return { x: p.y, y: -p.x };
        default:
            return p;
    }
};

type Drag =
    | { kind: 'pan'; startScreen: Point; startView: View }
    /** Two fingers on a touch screen with the pan tool: they move and zoom the view together. */
    | { kind: 'pinch'; startMid: Point; startDist: number; startView: View }
    | { kind: 'endpoint'; ends: { id: string; end: WallEnd }[]; anchor: Point; original: FloorPlan }
    | { kind: 'wall'; ends: { id: string; end: WallEnd }[]; startWorld: Point; original: FloorPlan }
    | { kind: 'opening'; id: string; original: FloorPlan }
    | { kind: 'stair'; id: string; startWorld: Point; original: FloorPlan }
    | { kind: 'furniture'; id: string; grab: Point; original: FloorPlan }
    | { kind: 'rotateFurniture'; id: string; original: FloorPlan }
    | { kind: 'newNote'; points: Point[]; lastScreen: Point }
    | { kind: 'note'; id: string; startWorld: Point; original: FloorPlan }
    | { kind: 'roomName'; id: string; startWorld: Point; original: FloorPlan }
    | { kind: 'newStair'; from: Point }
    | { kind: 'measure'; startScreen: Point }
    | { kind: 'underlay'; startWorld: Point; original: Underlay };

/** A distance measured with the measuring tool, from a to b in cm. */
type Measure = { a: Point; b: Point };

/** Walls being drawn: `origin` is the chain's first corner (clicking it again closes the room). */
type Draft = { origin: Point; start: Point; count: number };

/** A new, empty plan opens at the scale it is printed at. */
const DEFAULT_SCALE = pxPerCmAt(PAPER_SCALES[0]);
const MIN_SCALE = 0.05;
const MAX_SCALE = 8;
/** Snap and hit tolerance, in screen pixels. */
const SNAP_PX = 10;
const HANDLE_PX = 6;
const FIT_PADDING_PX = 64;
/** The same, when there are notes whose text may stick out past the plan. */
const FIT_PADDING_NOTES_PX = 140;
/** Room kept around the plan on a printed sheet: 30 mm at the sides, 12 mm above and below. */
const SHEET_PADDING_PX = { x: (30 * 96) / 25.4, y: (12 * 96) / 25.4 };
/** How far from a wall (screen px) the door/window tools still find it. */
const OPENING_REACH_PX = 24;
/** A stair drag smaller than this (cm) is treated as a click and places a default flight. */
const MIN_STAIR_DRAG = 30;
/** Distance (screen px) from an item's back edge to its rotation handle. */
const ROTATE_HANDLE_PX = 22;
/** Rotation steps (degrees) while dragging the rotation handle with snapping on. */
const ROTATE_STEP = 15;
/** Notes: handwriting size and line height (px), and how close (px) a click must be to pick one. */
const NOTE_FONT_PX = 22;
const NOTE_LINE_PX = 22;
const NOTE_HIT_PX = 8;
/** A note stroke shorter than this (px) is a click: a note with text only. */
const NOTE_MIN_STROKE_PX = 12;

const clampScale = (s: number) => Math.min(MAX_SCALE, Math.max(MIN_SCALE, s));

/**
 * How big the plan can be drawn (px per cm, unclamped) to fit a w × h px box turned by `rotation`,
 * and the middle of it in turned coordinates; null for an empty plan.
 */
const fitPlan = (
    plan: FloorPlan,
    rotation: number,
    w: number,
    h: number,
    padding?: { x: number; y: number },
    underlay: Underlay | null = null,
) => {
    // On an empty plan the drawing under it is what there is to see.
    const corners = underlay ? underlayCorners(underlay) : [];
    const xs = corners.map((p) => p.x);
    const ys = corners.map((p) => p.y);
    const bounds =
        planBounds(plan) ??
        (underlay && {
            min: { x: Math.min(...xs), y: Math.min(...ys) },
            max: { x: Math.max(...xs), y: Math.max(...ys) },
        });
    if (!bounds || w === 0 || h === 0) return null;
    // Fit the bounds as they appear on screen, turned with the view.
    const a = turn(bounds.min, rotation);
    const b = turn(bounds.max, rotation);
    const bw = Math.abs(b.x - a.x);
    const bh = Math.abs(b.y - a.y);
    // Note text runs past its line's end by a screen-sized amount: leave room for it, but never more
    // than a fifth of the box, so on a phone the plan itself still gets most of the screen.
    const pad = Math.min(plan.notes.length > 0 ? FIT_PADDING_NOTES_PX : FIT_PADDING_PX, w / 5, h / 5);
    const { x: padX, y: padY } = padding ?? { x: pad, y: pad };
    return {
        s: Math.min((w - padX * 2) / Math.max(bw, 1), (h - padY * 2) / Math.max(bh, 1)),
        cx: (a.x + b.x) / 2,
        cy: (a.y + b.y) / 2,
    };
};

/**
 * The paper scale (the 50 of 1:50) a plan is printed at in a w × h CSS px box: 1:50 when it fits,
 * else the first coarser one that does.
 */
export const sheetScale = (plan: FloorPlan, rotation: number, w: number, h: number) => {
    // Room for note text, which runs sideways from a note's end and is a line or two high.
    const fit = fitPlan(plan, rotation, w, h, SHEET_PADDING_PX);
    return PAPER_SCALES.find((d) => !fit || pxPerCmAt(d) <= fit.s) ?? PAPER_SCALES[PAPER_SCALES.length - 1];
};

const pointsAttr = (pts: Point[], toScreen: (p: Point) => Point) =>
    pts
        .map((p) => {
            const q = toScreen(p);
            return `${q.x},${q.y}`;
        })
        .join(' ');

/** Grid step in cm whose screen spacing is at least `minPx`. */
const gridStep = (s: number, minPx: number) => [10, 100, 1000, 10000].find((step) => step * s >= minPx) ?? 10000;

const isTypingTarget = (target: EventTarget | null) =>
    target instanceof HTMLElement &&
    (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));

const ACCENT = 'stroke-brand';

/** A stretch of one face of a wall, in cm from its `a` end. */
export type FinishStretch = { wallId: string; side: WallSide; from: number; to: number };

export const FloorPlanCanvas = ({
    plan,
    onCommit,
    tool,
    snap,
    thickness,
    openEdge = false,
    openingWidth,
    selection,
    onSelect,
    underlay: placedUnderlay,
    onUnderlayMove,
    fitRequest,
    centerRequest = 0,
    rotation,
    placing,
    onPlaced,
    onRoomNamed,
    noteColor,
    smoothNotes,
    onSmoothNotesChange,
    sketch,
    shadow,
    sun,
    marker,
    detail,
    overhead,
    paint,
    presentation,
    onRescaleMeasured,
    finishHighlight = null,
}: {
    plan: FloorPlan;
    onCommit: (plan: FloorPlan) => void;
    tool: Tool;
    snap: boolean;
    /** Thickness for new walls. */
    thickness: number;
    /** The wall tool draws open edges (a boundary with nothing built on it) instead of walls. */
    openEdge?: boolean;
    /** Width for new doors or windows, depending on the tool. */
    openingWidth: number;
    selection: Selection;
    onSelect: (selection: Selection) => void;
    /** Reference drawing to show under the walls, or null to hide it. */
    underlay: Underlay | null;
    /** With the drawing tool: the drawing was dragged to another place. */
    onUnderlayMove?: (underlay: Underlay) => void;
    /** Bump to fit the view to the plan, e.g. after an import. */
    fitRequest: number;
    /** Bump to move the plan to the middle of the view, at the zoom it has. */
    centerRequest?: number;
    /** How far the view is turned, in quarter turns clockwise. Only the view turns, not the plan. */
    rotation: number;
    /** Catalogue type being placed (furniture tool, or dragged in from the library), or null. */
    placing: string | null;
    /** An item was placed; `more` when the user wants to place another (Shift-click). */
    onPlaced: (id: string, more: boolean) => void;
    /** With the room name tool: a room was clicked; `id` is its name, new or the one it had. */
    onRoomNamed?: (id: string) => void;
    /** Colour for new notes. */
    noteColor: NoteColor;
    /** Whether new notes start with a smoothed curve; the last choice made while writing one. */
    smoothNotes: boolean;
    onSmoothNotesChange: (smooth: boolean) => void;
    /** Pencil style: furniture (and optionally walls) drawn as if by hand. */
    sketch: SketchStyle;
    /** Drop shadows under furniture (and optionally walls). */
    shadow: ShadowStyle;
    /** Sunlight through the windows onto the floor. */
    sun: SunStyle;
    /** Floors coloured in as if with markers. */
    marker: MarkerStyle;
    /** Draw furniture with its finer details. */
    detail: boolean;
    /** How furniture above head height is drawn: a dashed outline, see-through or not at all. */
    overhead: OverheadMode;
    /** What the fill tool paints: floors get colour and pattern, furniture the colour; null colour erases. */
    paint: Paint;
    /**
     * A still picture for a presentation sheet: centred in its box, no grid, hints or controls, and
     * not editable. Drawn at paper scale 1:`scale` when given (the box sized in real CSS px), else
     * fitted to the box. Wall lengths only with `dimensions`.
     */
    presentation?: { dimensions: boolean; scale?: number };
    /** With the rescale tool: a distance was measured, `length` cm long, to tell the real length of. */
    onRescaleMeasured?: (length: number) => void;
    /** A stretch of a wall face to mark (the part along one room, whose finish is being picked). */
    finishHighlight?: FinishStretch | null;
}) => {
    const { t } = useLanguage();
    /** The drawing while it is dragged, before that is saved. */
    const [movedUnderlay, setMovedUnderlay] = useState<Underlay | null>(null);
    const underlay = placedUnderlay && (movedUnderlay ?? placedUnderlay);
    /** Measuring a distance: to read it, or (rescale) to tell its real length. */
    const measuring = tool === 'measure' || tool === 'rescale';
    // Several canvases can share the page (the editor, a sheet preview, a print copy): keep their SVG ids apart.
    const uid = `c${useId().replace(/[^a-zA-Z0-9_-]/g, '')}-`;
    /** The id of the pattern a Studio piece's material is tiled with. */
    const materialId = (type: string) => patternId(`${uid}mat-${type}`);
    const containerRef = useRef<HTMLDivElement>(null);
    const svgRef = useRef<SVGSVGElement>(null);
    const dragRef = useRef<Drag | null>(null);
    /** Where each finger or pen is on screen while down, for pinching with the pan tool. */
    const pointersRef = useRef(new Map<number, Point>());

    const [size, setSize] = useState({ w: 0, h: 0 });
    const [view, setView] = useState<View | null>(null);
    const [draft, setDraft] = useState<Draft | null>(null);
    const [cursor, setCursor] = useState<{ point: Point; kind: SnapKind } | null>(null);
    const [dragPlan, setDragPlan] = useState<FloorPlan | null>(null);
    const [stairDraft, setStairDraft] = useState<Stair | null>(null);
    const [openingPreview, setOpeningPreview] = useState<{ opening: Opening; valid: boolean } | null>(null);
    const [hover, setHover] = useState<Selection>(null);
    const [panning, setPanning] = useState(false);
    const [spaceHeld, setSpaceHeld] = useState(false);
    const [shiftHeld, setShiftHeld] = useState(false);
    const [furniturePreview, setFurniturePreview] = useState<FurnitureItem | null>(null);
    /** Turn (R) of free-standing items being placed, kept between placements so chairs all face one way. */
    const [placeAngle, setPlaceAngle] = useState(0);
    const [noteDraft, setNoteDraft] = useState<Point[] | null>(null);
    /** The area the fill tool would paint, under the cursor. */
    const [fillHover, setFillHover] = useState<Region | null>(null);
    /** The piece of furniture the fill tool would paint, under the cursor. */
    const [paintHoverItem, setPaintHoverItem] = useState<string | null>(null);
    /** Distances measured so far; kept while the measuring tool stays on, never saved in the plan. */
    const [measures, setMeasures] = useState<Measure[]>([]);
    /** The measurement being made: dragged out, or waiting for its second click. */
    const [measureDraft, setMeasureDraft] = useState<Measure | null>(null);
    const [measureCursor, setMeasureCursor] = useState<{ point: Point; kind: MeasureSnapKind } | null>(null);
    /** The note whose text is being typed; a new one is only committed once its text is done. */
    const [editing, setEditing] = useState<{ note: Note; isNew: boolean; text: string } | null>(null);

    const walls = plan.walls;

    // Abandon unfinished work when the user switches tools.
    const [prevTool, setPrevTool] = useState(tool);
    if (tool !== prevTool) {
        setPrevTool(tool);
        setDraft(null);
        setCursor(null);
        setStairDraft(null);
        setOpeningPreview(null);
        setFurniturePreview(null);
        setFillHover(null);
        setPaintHoverItem(null);
        setMeasures([]);
        setMeasureDraft(null);
        setMeasureCursor(null);
    }

    /** The whole plan in a w × h box: as big as fits, or at `paperScale` (1:50 → 50) when given. */
    const fitView = useCallback(
        (w: number, h: number, paperScale?: number): View => {
            const fit = fitPlan(plan, rotation, w, h, undefined, placedUnderlay);
            const s = clampScale(paperScale ? pxPerCmAt(paperScale) : (fit?.s ?? DEFAULT_SCALE));
            if (!fit) return { tx: w / 2, ty: h / 2, s };
            return { tx: w / 2 - fit.cx * s, ty: h / 2 - fit.cy * s, s };
        },
        [plan, rotation, placedUnderlay],
    );

    /** `view` moved so the plan sits in the middle of a w × h box, as big as it was. */
    const centerView = useCallback(
        (view: View, w: number, h: number): View => {
            const fit = fitPlan(plan, rotation, w, h, undefined, placedUnderlay);
            if (!fit) return view;
            return { s: view.s, tx: w / 2 - fit.cx * view.s, ty: h / 2 - fit.cy * view.s };
        },
        [plan, rotation, placedUnderlay],
    );

    // Track the container size; the first measurement also sets the initial view.
    useEffect(() => {
        const el = containerRef.current;
        if (!el) return;
        const observer = new ResizeObserver(([entry]) => {
            const { width, height } = entry.contentRect;
            setSize({ w: width, h: height });
        });
        observer.observe(el);
        return () => observer.disconnect();
    }, []);

    if (view === null && size.w > 0) setView(fitView(size.w, size.h));
    // When the canvas resizes (the library opens, the window changes), keep what was in the middle there.
    // Hidden (behind the 3D view) it measures 0 × 0: that is no size to keep the middle of.
    const [prevSize, setPrevSize] = useState(size);
    if (size.w > 0 && size.h > 0 && (size.w !== prevSize.w || size.h !== prevSize.h)) {
        setPrevSize(size);
        if (view && prevSize.w > 0)
            setView({ ...view, tx: view.tx + (size.w - prevSize.w) / 2, ty: view.ty + (size.h - prevSize.h) / 2 });
    }
    const [prevFitRequest, setPrevFitRequest] = useState(fitRequest);
    if (fitRequest !== prevFitRequest) {
        setPrevFitRequest(fitRequest);
        if (size.w > 0) setView(fitView(size.w, size.h));
    }
    // Waits while hidden, so a request made then is met once the canvas is back on screen.
    const [prevCenterRequest, setPrevCenterRequest] = useState(centerRequest);
    if (centerRequest !== prevCenterRequest && size.w > 0 && size.h > 0) {
        setPrevCenterRequest(centerRequest);
        if (view) setView(centerView(view, size.w, size.h));
    }
    // Turning the view keeps whatever is at the centre of the screen in place.
    const [prevRotation, setPrevRotation] = useState(rotation);
    if (rotation !== prevRotation) {
        setPrevRotation(rotation);
        if (view) {
            const mid = { x: size.w / 2, y: size.h / 2 };
            const world = turn({ x: (mid.x - view.tx) / view.s, y: (mid.y - view.ty) / view.s }, -prevRotation);
            const turned = turn(world, rotation);
            setView({ s: view.s, tx: mid.x - turned.x * view.s, ty: mid.y - turned.y * view.s });
        }
    }
    // A presentation always shows the whole plan, whatever size its box is.
    const v = presentation
        ? fitView(size.w, size.h, presentation.scale)
        : (view ?? { tx: size.w / 2, ty: size.h / 2, s: DEFAULT_SCALE });

    const toScreen = (p: Point): Point => {
        const q = turn(p, rotation);
        return { x: q.x * v.s + v.tx, y: q.y * v.s + v.ty };
    };
    const toWorld = (p: Point): Point => turn({ x: (p.x - v.tx) / v.s, y: (p.y - v.ty) / v.s }, -rotation);
    // The same mapping as an SVG transform, for things drawn in world units (the underlay).
    const unitX = turn({ x: v.s, y: 0 }, rotation);
    const unitY = turn({ x: 0, y: v.s }, rotation);
    const worldTransform = `matrix(${unitX.x} ${unitX.y} ${unitY.x} ${unitY.y} ${v.tx} ${v.ty})`;

    const zoomAt = useCallback((factor: number, screen: Point) => {
        setView((cur) => {
            if (!cur) return cur;
            const s = clampScale(cur.s * factor);
            const k = s / cur.s;
            return { s, tx: screen.x - (screen.x - cur.tx) * k, ty: screen.y - (screen.y - cur.ty) * k };
        });
    }, []);

    // Wheel zoom needs a non-passive listener to stop the page from scrolling.
    useEffect(() => {
        const svg = svgRef.current;
        if (!svg) return;
        const onWheel = (e: WheelEvent) => {
            e.preventDefault();
            const rect = svg.getBoundingClientRect();
            const delta = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
            // Pinch gestures arrive as ctrl+wheel with small deltas.
            const factor = Math.exp(-delta * (e.ctrlKey ? 0.01 : 0.0015));
            zoomAt(factor, { x: e.clientX - rect.left, y: e.clientY - rect.top });
        };
        svg.addEventListener('wheel', onWheel, { passive: false });
        return () => svg.removeEventListener('wheel', onWheel);
    }, [zoomAt]);

    const finishDraft = useCallback(() => setDraft(null), []);

    // Canvas-level keys: finishing a chain, Escape, and Space / Shift as modifiers.
    useEffect(() => {
        const onKeyDown = (e: KeyboardEvent) => {
            if (presentation || isTypingTarget(e.target)) return;
            if (e.key === 'Shift') setShiftHeld(true);
            if (e.code === 'Space') {
                e.preventDefault();
                setSpaceHeld(true);
            }
            if (e.key === 'Escape') {
                if (draft) finishDraft();
                else if (measuring) {
                    // First the measurement being made, then all of them.
                    if (measureDraft) setMeasureDraft(null);
                    else setMeasures([]);
                } else onSelect(null);
            }
            if (e.key === 'Enter' && draft) finishDraft();
            if (e.key.toLowerCase() === 'r' && tool === 'furniture' && !e.metaKey && !e.ctrlKey) {
                setPlaceAngle((a) => (a + 90) % 360);
                setFurniturePreview((p) => (p ? { ...p, angle: (p.angle + 90) % 360 } : p));
            }
        };
        const onKeyUp = (e: KeyboardEvent) => {
            if (e.key === 'Shift') setShiftHeld(false);
            if (e.code === 'Space') setSpaceHeld(false);
        };
        const onBlur = () => {
            setShiftHeld(false);
            setSpaceHeld(false);
        };
        window.addEventListener('keydown', onKeyDown);
        window.addEventListener('keyup', onKeyUp);
        window.addEventListener('blur', onBlur);
        return () => {
            window.removeEventListener('keydown', onKeyDown);
            window.removeEventListener('keyup', onKeyUp);
            window.removeEventListener('blur', onBlur);
        };
    }, [draft, finishDraft, measureDraft, measuring, onSelect, tool]);

    const screenPoint = (e: React.PointerEvent | React.MouseEvent): Point => {
        const rect = svgRef.current?.getBoundingClientRect();
        return { x: e.clientX - (rect?.left ?? 0), y: e.clientY - (rect?.top ?? 0) };
    };

    const newWall = (id: string, a: Point, b: Point): Wall => {
        const wall = { id, a, b, thickness };
        return openEdge ? asOpenEdge(wall) : wall;
    };

    const snapForDrawing = (raw: Point, lockAngle: boolean) =>
        snapPoint(raw, walls, {
            tolerance: SNAP_PX / v.s,
            grid: snap,
            origin: draft?.start,
            lockAngle: lockAngle && !!draft,
        });

    /** Where a door or window would go for the cursor, and whether it fits there. */
    const previewOpening = (world: Point, kind: OpeningKind): { opening: Opening; valid: boolean } | null => {
        const opening = placeOpening(
            world,
            walls,
            OPENING_REACH_PX / v.s,
            { id: '__preview__', kind, width: openingWidth },
            snap ? ITEM_SNAP : null,
        );
        if (!opening) return null;
        const wall = walls.find((w) => w.id === opening.wallId);
        return { opening, valid: !!wall && !openingOverlaps(opening, plan.openings, wall) };
    };

    // Wall faces furniture can stand against.
    const { runs: faceRuns } = wallMeasurements(walls);

    /** Where an item of type `placing` would go with its centre at `world`. */
    const previewFurniture = (world: Point, type: string): FurnitureItem => {
        const entry = catalogItem(type);
        const item = {
            id: '__preview__',
            type,
            x: world.x,
            y: world.y,
            width: entry.width,
            depth: entry.depth,
            angle: placeAngle,
        };
        return placeFurniture(item, world, faceRuns, snap, plan.furniture).item;
    };

    const placeItem = (item: FurnitureItem, more: boolean) => {
        const id = newId();
        onCommit({ ...plan, furniture: [...plan.furniture, { ...item, id }] });
        onPlaced(id, more);
    };

    /**
     * The piece of furniture overhead at a point, unless those are hidden. The smallest one, so the
     * beams under a canopy's roof can be picked too.
     */
    const overheadAt = (world: Point) => {
        if (overhead === 'hidden') return undefined;
        const tol = SNAP_PX / 2 / v.s;
        return plan.furniture
            .filter((f) => isOverhead(f) && onFurniture(world, f, tol))
            .sort((p, q) => p.width * p.depth - q.width * q.depth)[0];
    };

    /** The topmost piece of furniture at a point, then rugs, then what hangs overhead: it is seen through. */
    const furnitureAt = (world: Point) => {
        const tol = SNAP_PX / 2 / v.s;
        const items = plan.furniture.filter((f) => !isOverhead(f)).reverse();
        return (
            items.find((f) => !catalogItem(f.type).flat && onFurniture(world, f, tol)) ??
            items.find((f) => catalogItem(f.type).flat && onFurniture(world, f, tol)) ??
            overheadAt(world)
        );
    };

    /** A room name's size on screen, and the box around its text (for clicking and highlighting). */
    const roomNamePx = () => Math.max(ROOM_NAME_MIN_PX, ROOM_NAME_CM * v.s);
    const roomNameBox = (r: RoomName) => {
        const c = toScreen(r.at);
        const px = roomNamePx();
        const w = handwritingWidth(r.name, px);
        return { x: c.x - w / 2 - 6, y: c.y - px / 2 - 3, w: w + 12, h: px + 6 };
    };

    const hitAt = (world: Point): Selection => {
        const tol = SNAP_PX / 2 / v.s;
        // Notes lie on top of everything.
        const screen = toScreen(world);
        const note = [...plan.notes].reverse().find((n) => {
            const layout = noteLayout(n);
            const b = layout.textBox;
            const inText = b && screen.x >= b.x && screen.x <= b.x + b.w && screen.y >= b.y && screen.y <= b.y + b.h;
            return inText || (n.points.length > 1 && distToPolyline(screen, layout.screen) <= NOTE_HIT_PX);
        });
        if (note) return { kind: 'note', id: note.id };
        const named = [...plan.roomNames].reverse().find((r) => {
            const b = roomNameBox(r);
            return screen.x >= b.x && screen.x <= b.x + b.w && screen.y >= b.y && screen.y <= b.y + b.h;
        });
        if (named) return { kind: 'roomName', id: named.id };
        const opening = hitOpening(world, plan, tol);
        if (opening) return { kind: 'opening', id: opening.id };
        const wall = hitWall(world, walls, tol);
        if (wall) return { kind: 'wall', id: wall.id };
        // Topmost first; rugs only when nothing stands on them, and what hangs overhead last, as the
        // plan shows what is under it.
        const items = plan.furniture.filter((f) => !isOverhead(f)).reverse();
        const isFlat = (f: FurnitureItem) => !!catalogItem(f.type).flat;
        const standing = items.find((f) => !isFlat(f) && onFurniture(world, f, tol));
        if (standing) return { kind: 'furniture', id: standing.id };
        const stair = hitStair(world, plan.stairs, tol);
        if (stair) return { kind: 'stair', id: stair.id };
        const rug = items.find((f) => isFlat(f) && onFurniture(world, f, tol));
        if (rug) return { kind: 'furniture', id: rug.id };
        const above = overheadAt(world);
        return above ? { kind: 'furniture', id: above.id } : null;
    };

    /** Screen position of an item's rotation handle, just behind its back edge. */
    const rotateHandle = (item: FurnitureItem) => {
        const { f } = furnitureFrame(item);
        const back = toScreen(add({ x: item.x, y: item.y }, scale(f, -item.depth / 2)));
        const centre = toScreen(item);
        const len = Math.hypot(back.x - centre.x, back.y - centre.y) || 1;
        const dir = { x: (back.x - centre.x) / len, y: (back.y - centre.y) / len };
        return { back, handle: { x: back.x + dir.x * ROTATE_HANDLE_PX, y: back.y + dir.y * ROTATE_HANDLE_PX } };
    };

    const selectedWall = selection?.kind === 'wall' ? walls.find((w) => w.id === selection.id) : undefined;

    /** Everything a measurement can snap to: wall faces, open edges, door and window jambs, stairs and furniture. */
    const measureOutlines = (): Point[][] => [
        ...wallPolygons(builtWalls(walls)).map((p) => p.points),
        ...walls.filter((w) => w.open).map((w) => [w.a, w.b]),
        ...plan.openings.flatMap((o) => {
            const w = walls.find((wall) => wall.id === o.wallId);
            const span = w && openingSpan(o, w);
            return w && span ? [openingCorners(w, span)] : [];
        }),
        ...plan.stairs.map(stairOutline),
        ...plan.furniture.map(furnitureCorners),
    ];
    const snapMeasure = (world: Point, from: Point | null, lockAngle: boolean) =>
        snapMeasurePoint(world, measureOutlines(), {
            tolerance: SNAP_PX / v.s,
            grid: snap,
            from,
            lockAngle: lockAngle && !!from,
        });

    /** A finished measurement: kept to compare with others, or the one to rescale by. */
    const finishMeasure = (m: Measure) => {
        if (tool === 'rescale') {
            setMeasures([m]);
            onRescaleMeasured?.(dist(m.a, m.b));
        } else setMeasures([...measures, m]);
    };

    const onPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
        const screen = screenPoint(e);
        const world = toWorld(screen);

        if (e.button === 2) {
            finishDraft();
            setMeasureDraft(null);
            return;
        }

        const capture = () => e.currentTarget.setPointerCapture(e.pointerId);
        const startPan = () => {
            dragRef.current = { kind: 'pan', startScreen: screen, startView: v };
            setPanning(true);
            capture();
        };

        if (tool === 'pan' && e.pointerType === 'touch') {
            const pointers = pointersRef.current;
            pointers.set(e.pointerId, screen);
            if (pointers.size === 2) {
                const [p, q] = [...pointers.values()] as [Point, Point];
                dragRef.current = {
                    kind: 'pinch',
                    startMid: { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 },
                    startDist: Math.max(dist(p, q), 1),
                    startView: v,
                };
                setPanning(true);
                capture();
                return;
            }
            if (pointers.size > 2) return;
        }

        if (e.button === 1 || spaceHeld || tool === 'pan') {
            e.preventDefault();
            startPan();
            return;
        }
        if (e.button !== 0) return;

        if (tool === 'underlay') {
            if (!underlay) return;
            dragRef.current = { kind: 'underlay', startWorld: world, original: underlay };
            capture();
            return;
        }
        if (tool === 'wall') {
            const { point } = snapForDrawing(world, e.shiftKey);
            if (!draft) {
                setDraft({ origin: point, start: point, count: 0 });
                return;
            }
            if (samePoint(point, draft.start)) return; // second click of a double-click, or a stray click
            onCommit({ ...plan, walls: [...walls, newWall(newId(), draft.start, point)] });
            if (draft.count > 0 && samePoint(point, draft.origin)) {
                finishDraft(); // closed the room
                return;
            }
            setDraft({ ...draft, start: point, count: draft.count + 1 });
            return;
        }

        if (tool === 'door' || tool === 'window') {
            const preview = previewOpening(world, tool);
            if (preview?.valid)
                onCommit({ ...plan, openings: [...plan.openings, { ...preview.opening, id: newId() }] });
            return;
        }

        if (measuring) {
            // A second click finishes a measurement started with a click; otherwise start one and drag.
            if (measureDraft) {
                const { point } = snapMeasure(world, measureDraft.a, e.shiftKey);
                if (!samePoint(point, measureDraft.a)) finishMeasure({ a: measureDraft.a, b: point });
                setMeasureDraft(null);
                return;
            }
            const { point } = snapMeasure(world, null, false);
            setMeasureDraft({ a: point, b: point });
            dragRef.current = { kind: 'measure', startScreen: screen };
            capture();
            return;
        }

        if (tool === 'stairs') {
            const { point } = snapPoint(world, walls, { tolerance: SNAP_PX / v.s, grid: snap });
            dragRef.current = { kind: 'newStair', from: point };
            capture();
            return;
        }

        if (tool === 'furniture') {
            if (placing) placeItem(previewFurniture(world, placing), e.shiftKey);
            return;
        }

        if (tool === 'fill') {
            // Furniture under the cursor gets the colour; otherwise the floor of the room.
            const item = furnitureAt(world);
            if (item) {
                const { color: _old, ...rest } = item;
                const painted = paint.color === null ? rest : { ...rest, color: paint.color };
                if (paint.color !== (item.color ?? null))
                    onCommit({ ...plan, furniture: plan.furniture.map((f) => (f.id === item.id ? painted : f)) });
                return;
            }
            const region = roomAt(walls, world, false);
            if (region === 'open') {
                toast.error(t.fill.notEnclosed);
                return;
            }
            if (!region) return;
            // Paint over (or erase) the colour already in this area, else add one.
            const existing = plan.fills.find((f) => region.contains(f.seed));
            if (paint.color === null) {
                if (existing) onCommit({ ...plan, fills: plan.fills.filter((f) => f.id !== existing.id) });
                return;
            }
            const look = { color: paint.color, pattern: paint.pattern, patternAngle: paint.patternAngle };
            if (existing) {
                const same =
                    existing.color === look.color &&
                    existing.pattern === look.pattern &&
                    existing.patternAngle === look.patternAngle;
                if (!same)
                    onCommit({
                        ...plan,
                        fills: plan.fills.map((f) => (f.id === existing.id ? { ...f, ...look } : f)),
                    });
                return;
            }
            const seed = { x: Math.round(world.x), y: Math.round(world.y) };
            onCommit({ ...plan, fills: [...plan.fills, { id: newId(), seed, ...look }] });
            return;
        }

        if (tool === 'roomName') {
            const region = roomAt(walls, world);
            if (!region || region === 'open') return;
            // A room has one name: clicking a named room picks its name.
            const existing = plan.roomNames.find((r) => region.contains(r.at));
            if (existing) {
                onRoomNamed?.(existing.id);
                return;
            }
            const named: RoomName = {
                id: newId(),
                at: { x: Math.round(world.x), y: Math.round(world.y) },
                name: t.rooms.defaultName,
            };
            onCommit({ ...plan, roomNames: [...plan.roomNames, named] });
            onRoomNamed?.(named.id);
            return;
        }

        if (tool === 'note') {
            if (editing) return; // the click blurs the text box, which finishes it
            dragRef.current = { kind: 'newNote', points: [world], lastScreen: screen };
            setNoteDraft([world]);
            capture();
            return;
        }

        // Select tool: the rotation handle of the selected item first.
        const selectedItem =
            selection?.kind === 'furniture' ? plan.furniture.find((f) => f.id === selection.id) : undefined;
        if (selectedItem && dist(rotateHandle(selectedItem).handle, screen) <= HANDLE_PX + 4) {
            dragRef.current = { kind: 'rotateFurniture', id: selectedItem.id, original: plan };
            capture();
            return;
        }
        // Then an end-point handle of the selected wall, then whatever is under the cursor.
        if (selectedWall) {
            for (const end of ['a', 'b'] as const) {
                if (dist(selectedWall[end], world) <= (HANDLE_PX + 6) / v.s) {
                    dragRef.current = {
                        kind: 'endpoint',
                        ends: endpointsAt(walls, selectedWall[end]),
                        anchor: selectedWall[end === 'a' ? 'b' : 'a'],
                        original: plan,
                    };
                    capture();
                    return;
                }
            }
        }
        const hit = hitAt(world);
        onSelect(hit);
        if (!hit) {
            startPan();
            return;
        }
        if (hit.kind === 'wall') {
            const wall = walls.find((w) => w.id === hit.id);
            if (!wall) return;
            dragRef.current = {
                kind: 'wall',
                ends: [...endpointsAt(walls, wall.a), ...endpointsAt(walls, wall.b)],
                startWorld: world,
                original: plan,
            };
        } else if (hit.kind === 'opening') {
            dragRef.current = { kind: 'opening', id: hit.id, original: plan };
        } else if (hit.kind === 'note') {
            dragRef.current = { kind: 'note', id: hit.id, startWorld: world, original: plan };
        } else if (hit.kind === 'roomName') {
            dragRef.current = { kind: 'roomName', id: hit.id, startWorld: world, original: plan };
        } else if (hit.kind === 'furniture') {
            const item = plan.furniture.find((f) => f.id === hit.id);
            if (!item) return;
            dragRef.current = { kind: 'furniture', id: hit.id, grab: sub(world, item), original: plan };
        } else {
            dragRef.current = { kind: 'stair', id: hit.id, startWorld: world, original: plan };
        }
        capture();
    };

    const onPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
        const screen = screenPoint(e);
        const world = toWorld(screen);
        const drag = dragRef.current;

        if (pointersRef.current.has(e.pointerId)) pointersRef.current.set(e.pointerId, screen);
        switch (drag?.kind) {
            case 'pinch': {
                const [p, q] = [...pointersRef.current.values()];
                if (!p || !q) return;
                const mid = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
                const s = clampScale((drag.startView.s * dist(p, q)) / drag.startDist);
                const k = s / drag.startView.s;
                // The plan point under the fingers' first midpoint stays under their midpoint now.
                setView({
                    s,
                    tx: mid.x - (drag.startMid.x - drag.startView.tx) * k,
                    ty: mid.y - (drag.startMid.y - drag.startView.ty) * k,
                });
                return;
            }
            case 'pan':
                setView({
                    ...drag.startView,
                    tx: drag.startView.tx + screen.x - drag.startScreen.x,
                    ty: drag.startView.ty + screen.y - drag.startScreen.y,
                });
                return;
            case 'endpoint': {
                const { point } = snapPoint(world, drag.original.walls, {
                    tolerance: SNAP_PX / v.s,
                    grid: snap,
                    origin: drag.anchor,
                    lockAngle: e.shiftKey,
                    exclude: new Set(drag.ends.map((x) => x.id)),
                });
                setDragPlan({ ...drag.original, walls: setEndpoints(drag.original.walls, drag.ends, point) });
                return;
            }
            case 'wall': {
                const raw = sub(world, drag.startWorld);
                const delta = snap ? snapToGrid(raw) : raw;
                setDragPlan({ ...drag.original, walls: offsetEndpoints(drag.original.walls, drag.ends, delta) });
                return;
            }
            case 'opening': {
                const current = drag.original.openings.find((o) => o.id === drag.id);
                if (!current) return;
                const placed = placeOpening(
                    world,
                    drag.original.walls,
                    OPENING_REACH_PX / v.s,
                    current,
                    snap ? ITEM_SNAP : null,
                );
                const wall = placed && drag.original.walls.find((w) => w.id === placed.wallId);
                if (!placed || !wall) return;
                // Keep the swing the user chose; only the inspector flips it.
                const moved = { ...placed, flip: placed.wallId === current.wallId ? current.flip : placed.flip };
                if (openingOverlaps(moved, drag.original.openings, wall)) return;
                setDragPlan({
                    ...drag.original,
                    openings: drag.original.openings.map((o) => (o.id === drag.id ? moved : o)),
                });
                return;
            }
            case 'underlay': {
                const { x, y } = drag.original;
                const by = sub(world, drag.startWorld);
                setMovedUnderlay({ ...drag.original, x: x + by.x, y: y + by.y });
                return;
            }
            case 'stair': {
                const raw = sub(world, drag.startWorld);
                const delta = snap ? snapToGrid(raw, ITEM_SNAP) : raw;
                setDragPlan({
                    ...drag.original,
                    stairs: drag.original.stairs.map((s) =>
                        s.id === drag.id ? { ...s, x: s.x + delta.x, y: s.y + delta.y } : s,
                    ),
                });
                return;
            }
            case 'newStair': {
                const { point } = snapPoint(world, walls, { tolerance: SNAP_PX / v.s, grid: snap });
                setStairDraft(stairFromDrag(drag.from, point, '__draft__'));
                return;
            }
            case 'furniture': {
                const item = drag.original.furniture.find((f) => f.id === drag.id);
                if (!item) return;
                const moved = placeFurniture(item, sub(world, drag.grab), faceRuns, snap, drag.original.furniture).item;
                setDragPlan({
                    ...drag.original,
                    furniture: drag.original.furniture.map((f) => (f.id === drag.id ? moved : f)),
                });
                return;
            }
            case 'newNote': {
                // Sample the stroke every few pixels.
                if (dist(screen, drag.lastScreen) < 3) return;
                drag.points.push(world);
                drag.lastScreen = screen;
                setNoteDraft([...drag.points]);
                return;
            }
            case 'note': {
                const delta = sub(world, drag.startWorld);
                setDragPlan({
                    ...drag.original,
                    notes: drag.original.notes.map((n) =>
                        n.id === drag.id ? { ...n, points: n.points.map((p) => add(p, delta)) } : n,
                    ),
                });
                return;
            }
            case 'roomName': {
                const delta = sub(world, drag.startWorld);
                setDragPlan({
                    ...drag.original,
                    roomNames: drag.original.roomNames.map((r) =>
                        r.id === drag.id
                            ? { ...r, at: { x: Math.round(r.at.x + delta.x), y: Math.round(r.at.y + delta.y) } }
                            : r,
                    ),
                });
                return;
            }
            case 'rotateFurniture': {
                const item = drag.original.furniture.find((f) => f.id === drag.id);
                if (!item) return;
                // The handle sits behind the item, so the back follows the cursor.
                const raw = angleFacing(sub(item, world));
                const angle = snap && !e.shiftKey ? (Math.round(raw / ROTATE_STEP) * ROTATE_STEP) % 360 : raw;
                setDragPlan({
                    ...drag.original,
                    furniture: drag.original.furniture.map((f) => (f.id === drag.id ? { ...f, angle } : f)),
                });
                return;
            }
        }

        if (tool === 'wall') setCursor(snapForDrawing(world, e.shiftKey));
        else if (tool === 'door' || tool === 'window') setOpeningPreview(previewOpening(world, tool));
        else if (tool === 'stairs') setCursor(snapPoint(world, walls, { tolerance: SNAP_PX / v.s, grid: snap }));
        else if (measuring) {
            const snapped = snapMeasure(world, measureDraft?.a ?? null, e.shiftKey);
            setMeasureCursor(snapped);
            if (measureDraft) setMeasureDraft({ a: measureDraft.a, b: snapped.point });
        } else if (tool === 'furniture') setFurniturePreview(placing ? previewFurniture(world, placing) : null);
        else if (tool === 'fill') {
            const item = furnitureAt(world);
            setPaintHoverItem(item?.id ?? null);
            const region = item ? null : roomAt(walls, world, false);
            setFillHover(region && region !== 'open' ? region : null);
        } else if (tool === 'select') setHover(hitAt(world));
    };

    const onPointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
        const drag = dragRef.current;
        const pointers = pointersRef.current;
        pointers.delete(e.pointerId);
        if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
        // One finger of a pinch lifted: the other carries on moving the view from where it is.
        const [rest] = [...pointers.entries()];
        if (drag?.kind === 'pinch' && rest) {
            dragRef.current = { kind: 'pan', startScreen: rest[1], startView: v };
            return;
        }
        dragRef.current = null;
        setPanning(false);

        if (drag?.kind === 'underlay') {
            if (movedUnderlay) onUnderlayMove?.(movedUnderlay);
            setMovedUnderlay(null);
            return;
        }
        if (drag?.kind === 'newNote') {
            const start = drag.points[0];
            const long = drag.points.some((p) => dist(toScreen(p), toScreen(start)) >= NOTE_MIN_STROKE_PX);
            const points = long ? simplify(drag.points, 1.5 / v.s) : [start];
            setNoteDraft(null);
            // An arrow started on furniture or a wall stays pinned to it.
            const anchor = long ? anchorAt(start, plan, SNAP_PX / 2 / v.s) : undefined;
            setEditing({
                note: {
                    id: newId(),
                    points,
                    text: '',
                    color: noteColor,
                    smooth: smoothNotes,
                    ...(anchor && { anchor }),
                },
                isNew: true,
                text: '',
            });
            return;
        }
        if (drag?.kind === 'measure') {
            // A drag makes the measurement; a click leaves it waiting for a second click.
            if (measureDraft && dist(screenPoint(e), drag.startScreen) >= NOTE_MIN_STROKE_PX) {
                if (!samePoint(measureDraft.a, measureDraft.b)) finishMeasure(measureDraft);
                setMeasureDraft(null);
            }
            return;
        }
        if (drag?.kind === 'newStair') {
            const big = stairDraft && stairDraft.width >= MIN_STAIR_DRAG && stairDraft.length >= MIN_STAIR_DRAG;
            const stair: Stair = big
                ? { ...stairDraft, id: newId() }
                : {
                      id: newId(),
                      x: drag.from.x,
                      y: drag.from.y,
                      width: DEFAULT_STAIR_WIDTH,
                      length: DEFAULT_STAIR_LENGTH,
                      angle: 270,
                      steps: stepsFor({
                          length: DEFAULT_STAIR_LENGTH,
                          width: DEFAULT_STAIR_WIDTH,
                          bottomTurn: 'none',
                          topTurn: 'none',
                      }),
                      bottomTurn: 'none',
                      topTurn: 'none',
                  };
            onCommit({ ...plan, stairs: [...plan.stairs, stair] });
            setStairDraft(null);
            return;
        }
        if (drag && drag.kind !== 'pan' && dragPlan) onCommit({ ...dragPlan, walls: pruneWalls(dragPlan.walls) });
        setDragPlan(null);
    };

    const shown = dragPlan ?? plan;
    const wallById = new Map(shown.walls.map((w) => [w.id, w]));
    const polygons = wallPolygons(shown.walls);
    const isSelected = (kind: NonNullable<Selection>['kind'], id: string) =>
        selection?.kind === kind && selection.id === id;
    const isHovered = (kind: NonNullable<Selection>['kind'], id: string) =>
        tool === 'select' && hover?.kind === kind && hover.id === id;

    // Preview of the wall under construction, built as if it were already part of the plan so its
    // joint with the previous wall is mitred too.
    const previewWall: Wall | null =
        tool === 'wall' && draft && cursor && !samePoint(cursor.point, draft.start)
            ? newWall('__preview__', draft.start, cursor.point)
            : null;
    const previewPolygon = previewWall
        ? wallPolygons([...shown.walls, previewWall]).find((p) => p.id === previewWall.id)
        : undefined;

    // Grid lines in screen space so they stay one pixel wide at every zoom.
    const minor = gridStep(v.s, 12);
    const gridLines: { x1: number; y1: number; x2: number; y2: number; major: boolean }[] = [];
    if (size.w > 0) {
        const a = toWorld({ x: 0, y: 0 });
        const b = toWorld({ x: size.w, y: size.h });
        const lo = { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y) };
        const hi = { x: Math.max(a.x, b.x), y: Math.max(a.y, b.y) };
        // A line of constant world x or y is vertical or horizontal on screen, depending on the turn.
        const line = (p: Point, alongX: boolean, major: boolean) => {
            const sp = toScreen(p);
            const vertical = alongX === (rotation % 2 === 0);
            if (vertical) {
                const sx = Math.round(sp.x) + 0.5;
                gridLines.push({ x1: sx, y1: 0, x2: sx, y2: size.h, major });
            } else {
                const sy = Math.round(sp.y) + 0.5;
                gridLines.push({ x1: 0, y1: sy, x2: size.w, y2: sy, major });
            }
        };
        for (let x = Math.ceil(lo.x / minor) * minor; x <= hi.x; x += minor)
            line({ x, y: 0 }, true, Math.round(x / minor) % 10 === 0);
        for (let y = Math.ceil(lo.y / minor) * minor; y <= hi.y; y += minor)
            line({ x: 0, y }, false, Math.round(y / minor) % 10 === 0);
    }

    /** An upright label parallel to a→b, `offsetPx` to the side that reads as "above". */
    const segmentLabel = (a: Point, b: Point, offsetPx: number, text: string) => {
        const sa = toScreen(a);
        const sb = toScreen(b);
        let angle = (Math.atan2(sb.y - sa.y, sb.x - sa.x) * 180) / Math.PI;
        if (angle > 90) angle -= 180;
        if (angle <= -90) angle += 180;
        const rad = (angle * Math.PI) / 180;
        return {
            x: (sa.x + sb.x) / 2 + Math.sin(rad) * offsetPx,
            y: (sa.y + sb.y) / 2 - Math.cos(rad) * offsetPx,
            angle,
            text,
        };
    };

    const labels: { key: string; x: number; y: number; angle: number; text: string; strong: boolean }[] = [];
    // Inner lengths, one per visible stretch of wall face, written just inside the room.
    const { labelled } = wallMeasurements([...shown.walls, ...(previewWall ? [previewWall] : [])]);
    for (const run of labelled) {
        if (run.length * v.s < 40) continue;
        const label = segmentLabel(run.a, run.b, 0, formatLength(run.length));
        labels.push({
            key: `${run.wallId}-${run.side}-${run.a.x.toFixed(1)}-${run.a.y.toFixed(1)}`,
            ...label,
            x: label.x + run.outward.x * 9,
            y: label.y + run.outward.y * 9,
            strong: run.wallId === previewWall?.id || isSelected('wall', run.wallId),
        });
    }
    const labelledOpenings = [
        ...shown.openings.filter((o) => isSelected('opening', o.id)),
        ...(openingPreview ? [openingPreview.opening] : []),
    ];
    for (const o of labelledOpenings) {
        const w = wallById.get(o.wallId);
        const span = w && openingSpan(o, w);
        if (!w || !span) continue;
        const [l0, l1, r1, r0] = openingCorners(w, span);
        // Put the width on the side away from a door's swing, where it does not collide with the arc.
        const [p0, p1] = o.kind === 'door' && !o.flip ? [r0, r1] : [l0, l1];
        const label = segmentLabel(p0, p1, 0, formatLength(o.width));
        const mid = toScreen({ x: (l0.x + l1.x + r0.x + r1.x) / 4, y: (l0.y + l1.y + r0.y + r1.y) / 4 });
        const away = { x: label.x - mid.x, y: label.y - mid.y };
        const len = Math.hypot(away.x, away.y) || 1;
        labels.push({
            key: `o-${o.id}`,
            ...label,
            x: label.x + (away.x / len) * 10,
            y: label.y + (away.y / len) * 10,
            strong: true,
        });
    }
    const labelledStair = stairDraft ?? shown.stairs.find((s) => isSelected('stair', s.id));
    if (labelledStair) {
        const [bl, tl] = stairCorners(labelledStair);
        labels.push({
            key: `s-${labelledStair.id}`,
            ...segmentLabel(
                bl,
                tl,
                12,
                `${labelledStair.spiral ? 'Ø ' : ''}${formatLength(labelledStair.length)} · ${labelledStair.steps}`,
            ),
            strong: true,
        });
    }

    const renderOpening = (o: Opening, state: 'normal' | 'selected' | 'hover' | 'preview' | 'invalid') => {
        const w = wallById.get(o.wallId);
        const span = w && openingSpan(o, w);
        if (!w || !span) return null;
        const corners = openingCorners(w, span);
        const [l0, l1, r1, r0] = corners;
        const stroke =
            state === 'selected'
                ? ACCENT
                : state === 'preview'
                  ? 'stroke-brand-2'
                  : state === 'invalid'
                    ? 'stroke-destructive'
                    : state === 'hover'
                      ? 'stroke-muted-foreground'
                      : 'stroke-foreground';
        const ghost = state === 'preview' || state === 'invalid';
        const symbol = o.kind === 'window' ? coveringSymbol(o, w) : doorSymbol(o, w);
        const drawn = symbol && (
            <>
                {symbol.panels.map((pts, i) => (
                    <polygon
                        key={`p${i}`}
                        points={pointsAttr(pts, toScreen)}
                        className="fill-background"
                        strokeWidth={1}
                    />
                ))}
                {symbol.lines.map(([a, b], i) => {
                    const p = toScreen(a);
                    const q = toScreen(b);
                    return <line key={`l${i}`} x1={p.x} y1={p.y} x2={q.x} y2={q.y} strokeWidth={1} />;
                })}
                {symbol.curves.map((pts, i) => (
                    <polyline
                        key={`c${i}`}
                        points={pointsAttr(pts, toScreen)}
                        className="fill-none"
                        strokeWidth={1.25}
                        strokeLinejoin="round"
                    />
                ))}
                {symbol.leaves.map(([a, b], i) => {
                    const p = toScreen(a);
                    const q = toScreen(b);
                    return (
                        <line key={`f${i}`} x1={p.x} y1={p.y} x2={q.x} y2={q.y} strokeWidth={2} strokeLinecap="round" />
                    );
                })}
                {symbol.arcs.map((arc, i) => {
                    const from = toScreen(arc.from);
                    const to = toScreen(arc.to);
                    const r = arc.radius * v.s;
                    return (
                        <path
                            key={`a${i}`}
                            d={`M ${from.x} ${from.y} A ${r} ${r} 0 0 ${arc.sweep} ${to.x} ${to.y}`}
                            className="fill-none"
                            strokeWidth={1}
                            strokeDasharray="4 3"
                        />
                    );
                })}
                {symbol.dots.map((d, i) => {
                    const c = toScreen(d);
                    return (
                        <circle key={`d${i}`} cx={c.x} cy={c.y} r={3} className="fill-background" strokeWidth={1.25} />
                    );
                })}
            </>
        );
        if (o.kind === 'window') {
            const m0 = toScreen({ x: (l0.x + r0.x) / 2, y: (l0.y + r0.y) / 2 });
            const m1 = toScreen({ x: (l1.x + r1.x) / 2, y: (l1.y + r1.y) / 2 });
            return (
                <g key={o.id} className={cn(stroke, ghost && 'opacity-70')}>
                    <polygon points={pointsAttr(corners, toScreen)} className="fill-background" strokeWidth={1.25} />
                    <line x1={m0.x} y1={m0.y} x2={m1.x} y2={m1.y} strokeWidth={1.25} />
                    {drawn}
                </g>
            );
        }
        if (!symbol) return null;
        return (
            <g key={o.id} className={cn(stroke, 'fill-none', ghost && 'opacity-70')}>
                {ghost && (
                    <polygon points={pointsAttr(corners, toScreen)} className="fill-brand-2/25" strokeWidth={1} />
                )}
                {drawn}
            </g>
        );
    };

    const renderStair = (s: Stair, state: 'normal' | 'selected' | 'hover' | 'preview') => {
        const { treads, walk, arrowHead } = stairGeometry(s);
        const from = toScreen(walk[0]);
        const stroke =
            state === 'selected'
                ? ACCENT
                : state === 'preview'
                  ? 'stroke-brand-2'
                  : state === 'hover'
                    ? 'stroke-muted-foreground'
                    : 'stroke-foreground/70';
        return (
            <g key={s.id} className={stroke}>
                <polygon
                    points={pointsAttr(stairOutline(s), toScreen)}
                    className={state === 'preview' ? 'fill-brand-2/15' : 'fill-background/80'}
                    strokeWidth={1.5}
                />
                {treads.map(([a, b], i) => {
                    const sa = toScreen(a);
                    const sb = toScreen(b);
                    return <line key={i} x1={sa.x} y1={sa.y} x2={sb.x} y2={sb.y} strokeWidth={1} opacity={0.6} />;
                })}
                {s.spiral && (
                    <circle
                        cx={toScreen(s).x}
                        cy={toScreen(s).y}
                        r={Math.max(2, spiralPole(s) * v.s)}
                        className="fill-foreground/70"
                    />
                )}
                <circle cx={from.x} cy={from.y} r={3} className="fill-current" />
                <polyline points={pointsAttr(walk, toScreen)} className="fill-none" strokeWidth={1.25} />
                <polyline points={pointsAttr(arrowHead, toScreen)} className="fill-none" strokeWidth={1.25} />
            </g>
        );
    };

    /** A note's text as shown: a callout's is its item's specification. */
    function noteText(n: Note) {
        return calloutText(n, shown, (type) => furnitureName(t, type));
    }

    /** Where a note's stroke, arrowhead and text go on screen. */
    function noteLayout(n: Note, text = noteText(n)) {
        // The tip follows what it is pinned to.
        const points = notePoints(n, shown);
        // Bézier curves survive the (affine) world-to-screen mapping, so fit once and map the controls.
        const curve = n.smooth ? fitCubic(points) : null;
        const pts = (curve ? sampleCubic(curve) : points).map(toScreen);
        const end = pts[pts.length - 1];
        const lines = text.split('\n');
        let arrow: Point[] | null = null;
        // A pinned tip ends in a dot on what it points at, as designers draw callouts.
        if (pts.length > 1 && !n.anchor) {
            const tip = pts[0];
            const dir = endDirection(pts, 'start', 16);
            const wing = (deg: number) => {
                const r = (deg * Math.PI) / 180;
                const back = { x: -dir.x, y: -dir.y };
                const rot = {
                    x: back.x * Math.cos(r) - back.y * Math.sin(r),
                    y: back.x * Math.sin(r) + back.y * Math.cos(r),
                };
                return { x: tip.x + rot.x * 13, y: tip.y + rot.y * 13 };
            };
            arrow = [wing(-30), tip, wing(26)];
        }
        // Text continues the way the line was heading at its end: beside it, or above or below.
        const out = pts.length > 1 ? endDirection(pts, 'end', 16) : { x: 1, y: 0 };
        const height = lines.length * NOTE_LINE_PX;
        const width = Math.max(...lines.map(handwritingWidth));
        let anchor: 'start' | 'middle' | 'end';
        let x: number;
        let top: number;
        if (pts.length === 1 || Math.abs(out.x) >= Math.abs(out.y) * 0.6) {
            anchor = out.x >= 0 ? 'start' : 'end';
            x = end.x + (pts.length === 1 ? 0 : out.x >= 0 ? 8 : -8);
            top = end.y - height / 2;
        } else {
            anchor = 'middle';
            x = end.x;
            top = out.y > 0 ? end.y + 6 : end.y - 6 - height;
        }
        const left = anchor === 'start' ? x : anchor === 'end' ? x - width : x - width / 2;
        return {
            screen: pts,
            pin: pts.length > 1 && n.anchor ? pts[0] : null,
            path: curve ? cubicPath(curve.map(toScreen) as typeof curve) : smoothPath(pts),
            arrow,
            lines,
            anchor,
            x,
            top,
            textBox: text.trim() ? { x: left - 4, y: top - 2, w: width + 8, h: height + 4 } : null,
        };
    }

    const renderNote = (n: Note, state: 'normal' | 'selected' | 'hover' | 'editing') => {
        const layout = noteLayout(n);
        const highlight = state === 'selected' || state === 'hover';
        return (
            <g key={n.id} className={NOTE_COLOR_CLASS[n.color]}>
                {highlight && n.points.length > 1 && (
                    <path
                        d={layout.path}
                        className={cn('fill-none', state === 'selected' ? 'stroke-brand/35' : 'stroke-foreground/10')}
                        strokeWidth={10}
                        strokeLinecap="round"
                    />
                )}
                {highlight && layout.textBox && (
                    <rect
                        x={layout.textBox.x}
                        y={layout.textBox.y}
                        width={layout.textBox.w}
                        height={layout.textBox.h}
                        rx={6}
                        className={cn('stroke-none', state === 'selected' ? 'fill-brand/20' : 'fill-foreground/5')}
                    />
                )}
                {n.points.length > 1 && (
                    <g filter={`url(#${uid}pencil)`} className="fill-none" strokeLinecap="round" strokeLinejoin="round">
                        <path d={layout.path} strokeWidth={2.2} opacity={0.9} />
                        {/* A second, fainter pass makes it look sketched rather than plotted. */}
                        <path d={layout.path} strokeWidth={0.9} opacity={0.45} transform="translate(0.8 0.6)" />
                        {layout.arrow && <polyline points={pointsAttr(layout.arrow, (p) => p)} strokeWidth={2.2} />}
                    </g>
                )}
                {/* Takes the note's colour from the group around it. */}
                {layout.pin && <circle cx={layout.pin.x} cy={layout.pin.y} r={3.2} className="stroke-none" />}
                {state !== 'editing' && (
                    <text
                        x={layout.x}
                        y={layout.top + NOTE_LINE_PX / 2}
                        textAnchor={layout.anchor}
                        dominantBaseline="central"
                        className="stroke-background font-hand [paint-order:stroke]"
                        style={{ fontSize: NOTE_FONT_PX }}
                        strokeWidth={4}
                        strokeLinejoin="round"
                    >
                        {layout.lines.map((line, i) => (
                            <tspan key={i} x={layout.x} dy={i === 0 ? 0 : NOTE_LINE_PX}>
                                {line || ' '}
                            </tspan>
                        ))}
                    </text>
                )}
            </g>
        );
    };

    /** Finish typing: a new note is committed with its text, an existing one gets the new text. */
    const finishEditing = (keep: boolean) => {
        if (!editing) return;
        const text = keep ? editing.text.trim() : editing.note.text;
        setEditing(null);
        const note: Note = { ...editing.note, text };
        if (editing.isNew) {
            // A click without a line and without text leaves nothing behind.
            if (note.points.length === 1 && !text) return;
            onCommit({ ...plan, notes: [...plan.notes, note] });
            return;
        }
        const original = plan.notes.find((x) => x.id === note.id);
        if (!keep || !original || (text === noteText(original) && note.smooth === original.smooth)) return;
        // Typing over a callout's specification makes it an ordinary note with that text.
        if (note.fromSpec && text !== noteText(original)) delete note.fromSpec;
        if (note.points.length === 1 && !text) {
            onCommit({ ...plan, notes: plan.notes.filter((x) => x.id !== note.id) });
            onSelect(null);
            return;
        }
        onCommit({ ...plan, notes: plan.notes.map((x) => (x.id === note.id ? note : x)) });
    };

    const renderFurniture = (item: FurnitureItem, state: 'normal' | 'selected' | 'hover' | 'preview') => {
        const c = toScreen(item);
        // While the fill tool hovers an item, show it in the paint it would get.
        const painting = tool === 'fill' && paintHoverItem === item.id && !spaceHeld;
        const color = painting ? (paint.color ?? undefined) : item.color;
        const stroke =
            state === 'selected'
                ? ACCENT
                : state === 'preview'
                  ? 'stroke-brand-2 opacity-80'
                  : state === 'hover'
                    ? 'stroke-muted-foreground'
                    : sketch.enabled
                      ? SKETCH_COLOR_CLASS[sketch.color]
                      : 'stroke-foreground/70';
        const transform = `translate(${c.x} ${c.y}) rotate(${item.angle + rotation * 90}) scale(${v.s})`;
        const pass = secondPassOf(sketch);
        const width = sketch.enabled ? sketch.thickness : 1.25;
        const entry = catalogItem(item.type);
        const symbol = (
            <FurnitureSymbol
                shape={entry.shape}
                width={item.width}
                depth={item.depth}
                builtIn={item.builtIn}
                canopy={item.canopy ?? entry.canopy}
                stairwell={item.stairwell ?? entry.stairwell}
                detail={detail}
            />
        );
        return (
            <g
                key={item.id}
                className={cn(stroke, '[&_*]:[vector-effect:non-scaling-stroke]')}
                style={furnitureFill(color, entry, materialId(item.type), (c) => shade(c, 0.55))}
            >
                {/* Sketch style: a second, fainter pass slightly off the first, like a pencil going over it
                    twice. Drawn underneath, so it only shows beside the lines and never through a fill. */}
                {sketch.enabled && pass.opacity > 0 && (
                    <g
                        transform={`translate(${pass.offset.x} ${pass.offset.y}) ${transform}`}
                        strokeWidth={pass.width}
                        opacity={pass.opacity}
                        className="[&_*]:fill-none!"
                    >
                        {symbol}
                    </g>
                )}
                <g transform={transform} strokeWidth={state === 'selected' ? Math.max(1.75, width + 0.4) : width}>
                    {symbol}
                </g>
            </g>
        );
    };
    /** What of a canopy stands on the floor, however its roof is shown: its posts. */
    const renderCanopyPosts = (item: FurnitureItem) => {
        const c = toScreen(item);
        return (
            <g
                key={`${item.id}posts`}
                transform={`translate(${c.x} ${c.y}) rotate(${item.angle + rotation * 90}) scale(${v.s})`}
                className={cn(
                    '[&_*]:[vector-effect:non-scaling-stroke]',
                    sketch.enabled ? SKETCH_COLOR_CLASS[sketch.color] : 'stroke-foreground/70',
                )}
            >
                <CanopyPosts canopy={canopyOf(item)} width={item.width} depth={item.depth} />
            </g>
        );
    };
    /** Furniture above head height, so it does not hide what is under it. A selected one always shows. */
    const renderOverhead = (item: FurnitureItem) => {
        const state = furnitureState(item);
        if (overhead === 'translucent')
            return (
                <g key={item.id} opacity={state === 'selected' ? 0.6 : OVERHEAD_OPACITY}>
                    {renderFurniture(item, state)}
                </g>
            );
        if (overhead === 'hidden' && state !== 'selected') return null;
        const width = sketch.enabled ? sketch.thickness : 1.25;
        return (
            <polygon
                key={item.id}
                points={pointsAttr(furnitureOutline(item), toScreen)}
                strokeWidth={state === 'selected' ? Math.max(1.75, width + 0.4) : width}
                strokeDasharray="7 4"
                strokeLinejoin="round"
                className={cn(
                    'fill-none',
                    state === 'selected'
                        ? ACCENT
                        : state === 'hover'
                          ? 'stroke-muted-foreground'
                          : sketch.enabled
                            ? SKETCH_COLOR_CLASS[sketch.color]
                            : 'stroke-foreground/70',
                )}
            />
        );
    };
    const furnitureState = (f: FurnitureItem) =>
        isSelected('furniture', f.id)
            ? 'selected'
            : isHovered('furniture', f.id) || (tool === 'fill' && paintHoverItem === f.id)
              ? 'hover'
              : 'normal';
    const above = shown.furniture.filter(isOverhead);
    const rugs = shown.furniture.filter((f) => catalogItem(f.type).flat && !isOverhead(f));
    const studioMaterials = [
        ...new Map(
            shown.furniture.flatMap((f) => {
                const swatch = catalogItem(f.type).swatch;
                return swatch ? [[f.type, swatch] as const] : [];
            }),
        ),
    ];
    const sunLayer = (() => {
        if (!sun.enabled) return null;
        // The light keeps its direction on screen, like the drop shadows, so the two always agree.
        const rad = (sun.direction * Math.PI) / 180;
        const light = sunlight(shown, turn({ x: Math.cos(rad), y: Math.sin(rad) }, -rotation), sun.height);
        if (light.patches.length === 0) return null;
        const blur = (sun.softness * v.s) / 2;
        return (
            <g className="pointer-events-none">
                <defs>
                    {light.patches.map(
                        (p, i) =>
                            p.room && (
                                <clipPath key={`clip${i}`} id={`${uid}sun-room-${i}`} clipPathUnits="userSpaceOnUse">
                                    <path d={p.room} transform={worldTransform} clipRule="evenodd" />
                                </clipPath>
                            ),
                    )}
                    <filter id={`${uid}sun-soft`} filterUnits="userSpaceOnUse" x="0" y="0" width="100%" height="100%">
                        <feGaussianBlur stdDeviation={blur} />
                    </filter>
                    <mask id={`${uid}sun-mask`} maskUnits="userSpaceOnUse" x="0" y="0" width="100%" height="100%">
                        <g filter={blur > 0 ? `url(#${uid}sun-soft)` : undefined}>
                            {light.patches.map((p, i) => (
                                <g key={`patch${i}`} clipPath={p.room ? `url(#${uid}sun-room-${i})` : undefined}>
                                    <polygon points={pointsAttr(p.polygon, toScreen)} fill="white" />
                                </g>
                            ))}
                            {light.shadows.map((pts, i) => (
                                <polygon key={`shade${i}`} points={pointsAttr(pts, toScreen)} fill="black" />
                            ))}
                        </g>
                    </mask>
                </defs>
                <rect
                    width="100%"
                    height="100%"
                    mask={`url(#${uid}sun-mask)`}
                    className="fill-[#fff7dc] dark:fill-[#ffe9a8]"
                    opacity={sun.strength}
                />
            </g>
        );
    })();
    const standing = shown.furniture.filter((f) => !catalogItem(f.type).flat && !isOverhead(f));
    const selectedShownItem =
        selection?.kind === 'furniture' ? shown.furniture.find((f) => f.id === selection.id) : undefined;

    const MEASURE_COLOR = {
        narrow: 'fill-red-700 stroke-red-700 dark:fill-red-400 dark:stroke-red-400',
        tight: 'fill-amber-700 stroke-amber-700 dark:fill-amber-400 dark:stroke-amber-400',
        comfortable: 'fill-green-700 stroke-green-700 dark:fill-green-400 dark:stroke-green-400',
    } as const;
    /** A measured distance: a line with end ticks and its length in a tag, coloured by how well people pass. */
    const renderMeasure = (m: Measure, key: number) => {
        const a = toScreen(m.a);
        const b = toScreen(m.b);
        const length = dist(m.a, m.b);
        const px = dist(a, b);
        if (px < 1) return null;
        const u = { x: (b.x - a.x) / px, y: (b.y - a.y) / px };
        const n = { x: -u.y * 6, y: u.x * 6 };
        // Rescaling is about the length, not about walking through: no passage colours there.
        const color = tool === 'rescale' ? 'fill-brand stroke-brand' : MEASURE_COLOR[passageFit(length)];
        const label = segmentLabel(m.a, m.b, 0, formatLength(length));
        const width = label.text.length * 6.6 + 12;
        return (
            <g key={key} className={color}>
                <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} strokeWidth={1.5} />
                {[a, b].map((p) => (
                    <line
                        key={`${p.x},${p.y}`}
                        x1={p.x - n.x}
                        y1={p.y - n.y}
                        x2={p.x + n.x}
                        y2={p.y + n.y}
                        strokeWidth={1.5}
                    />
                ))}
                {px > 24 && (
                    <g transform={`rotate(${label.angle} ${label.x} ${label.y})`}>
                        <rect
                            x={label.x - width / 2}
                            y={label.y - 9}
                            width={width}
                            height={18}
                            rx={4}
                            strokeWidth={0}
                        />
                        <text
                            x={label.x}
                            y={label.y}
                            textAnchor="middle"
                            dominantBaseline="central"
                            className={cn(
                                'stroke-none text-[11px] font-semibold tabular-nums',
                                tool === 'rescale' ? 'fill-primary-foreground' : 'fill-white dark:fill-black',
                            )}
                        >
                            {label.text}
                        </text>
                    </g>
                )}
            </g>
        );
    };

    const hint = (() => {
        switch (tool) {
            case 'wall':
                return draft ? t.editor.hintWallDrawing : t.editor.hintWallIdle;
            case 'door':
                return t.editor.hintDoor;
            case 'window':
                return t.editor.hintWindow;
            case 'stairs':
                return t.editor.hintStairs;
            case 'furniture':
                return t.furniture.hintPlace;
            case 'note':
                return t.notes.hint;
            case 'fill':
                return t.fill.hint;
            case 'roomName':
                return t.rooms.hint;
            case 'measure':
                return measureDraft ? t.editor.hintMeasuring : t.editor.hintMeasure;
            case 'rescale':
                return measureDraft ? t.editor.hintMeasuring : t.rescale.hint;
            case 'underlay':
                return t.drawing.hint;
            case 'pan':
                return t.editor.hintPan;
            default:
                return t.editor.hintSelect;
        }
    })();

    const cursorClass = panning
        ? 'cursor-grabbing'
        : spaceHeld || tool === 'pan'
          ? 'cursor-grab'
          : tool === 'underlay'
            ? 'cursor-move'
            : tool === 'wall' || tool === 'stairs'
              ? 'cursor-crosshair'
              : tool === 'furniture'
                ? 'cursor-copy'
                : tool === 'note' || tool === 'fill' || tool === 'roomName' || measuring
                  ? 'cursor-crosshair'
                  : tool === 'door' || tool === 'window'
                    ? openingPreview && !openingPreview.valid
                        ? 'cursor-not-allowed'
                        : openingPreview
                          ? 'cursor-copy'
                          : 'cursor-crosshair'
                    : hover
                      ? 'cursor-move'
                      : 'cursor-default';

    const center = { x: size.w / 2, y: size.h / 2 };
    const selectedShownWall = selection?.kind === 'wall' ? wallById.get(selection.id) : undefined;
    const isEmpty =
        plan.walls.length === 0 && plan.stairs.length === 0 && plan.furniture.length === 0 && plan.notes.length === 0;

    // Furniture dragged in from the library: preview while over the canvas, place on drop.
    const draggingFurniture = (e: React.DragEvent) => !!placing && e.dataTransfer.types.includes(FURNITURE_DRAG_TYPE);

    return (
        <div
            ref={containerRef}
            className={cn('relative h-full w-full overflow-hidden select-none', !presentation && 'bg-muted/30')}
            onDragOver={(e) => {
                if (!draggingFurniture(e) || !placing) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = 'copy';
                setFurniturePreview(previewFurniture(toWorld(screenPoint(e)), placing));
            }}
            onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFurniturePreview(null);
            }}
            onDrop={(e) => {
                if (!draggingFurniture(e) || !placing) return;
                e.preventDefault();
                placeItem(previewFurniture(toWorld(screenPoint(e)), placing), false);
                setFurniturePreview(null);
            }}
        >
            <svg
                ref={svgRef}
                role="application"
                aria-label={t.editor.emptyTitle}
                className={cn(
                    'absolute inset-0 h-full w-full touch-none',
                    presentation ? 'pointer-events-none' : cursorClass,
                )}
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                onPointerCancel={onPointerUp}
                onPointerLeave={() => {
                    setCursor(null);
                    setHover(null);
                    setOpeningPreview(null);
                    if (tool === 'furniture') setFurniturePreview(null);
                    setFillHover(null);
                    setPaintHoverItem(null);
                }}
                onDoubleClick={(e) => {
                    finishDraft();
                    if (tool !== 'select') return;
                    const hit = hitAt(toWorld(screenPoint(e)));
                    const note = hit?.kind === 'note' ? plan.notes.find((n) => n.id === hit.id) : undefined;
                    if (note) setEditing({ note, isNew: false, text: noteText(note) });
                }}
                onContextMenu={(e) => e.preventDefault()}
            >
                <g display={presentation ? 'none' : undefined}>
                    {gridLines.map((l) => (
                        <line
                            key={`${l.x1}-${l.y1}-${l.x2}-${l.y2}`}
                            x1={l.x1}
                            y1={l.y1}
                            x2={l.x2}
                            y2={l.y2}
                            className={l.major ? 'stroke-foreground/15' : 'stroke-foreground/6'}
                            strokeWidth={1}
                        />
                    ))}
                </g>

                {/* The materials of Studio pieces in the plan, which they tile as their fill. */}
                {studioMaterials.length > 0 && (
                    <defs>
                        {studioMaterials.map(([type, swatch]) => (
                            <MaterialPattern key={type} id={materialId(type)} swatch={swatch} />
                        ))}
                    </defs>
                )}
                {/* Area colours, on the floor under everything; muted in dark mode. */}
                {marker.enabled && (
                    <defs>
                        <MarkerFilter id={`${uid}marker`} style={marker} />
                    </defs>
                )}
                {/* In world cm, so patterns and the marker texture stay with the plan; the marker
                    filter sits on a turned group so its strokes run diagonally. */}
                <g className="dark:opacity-40" transform={worldTransform}>
                    <g
                        transform={marker.enabled ? `rotate(${MARKER_ANGLE})` : undefined}
                        filter={marker.enabled ? `url(#${uid}marker)` : undefined}
                    >
                        <g transform={marker.enabled ? `rotate(${-MARKER_ANGLE})` : undefined}>
                            {shown.fills.map((f) => {
                                const region = roomAt(shown.walls, f.seed);
                                if (!region || region === 'open') return null;
                                const patternId = `${uid}floor-${f.id}`;
                                return (
                                    <g key={f.id}>
                                        <defs>
                                            <FloorPatternDef
                                                id={patternId}
                                                kind={f.pattern}
                                                color={f.color}
                                                angle={f.patternAngle}
                                                origin={region.origin}
                                            />
                                        </defs>
                                        <path
                                            d={region.path}
                                            fill={floorFill(patternId, f.pattern, f.color)}
                                            fillRule="evenodd"
                                        />
                                    </g>
                                );
                            })}
                        </g>
                    </g>
                </g>

                {/* The area the fill tool would paint, on the floor under the furniture */}
                {paint.color && (
                    <defs>
                        <FloorPatternDef
                            id={`${uid}floor-paint-preview`}
                            kind={paint.pattern}
                            color={paint.color}
                            angle={paint.patternAngle}
                            origin={fillHover?.origin}
                        />
                    </defs>
                )}
                {tool === 'fill' && fillHover && !spaceHeld && (
                    <path
                        d={fillHover.path}
                        transform={worldTransform}
                        fill={
                            paint.color === null
                                ? 'none'
                                : floorFill(`${uid}floor-paint-preview`, paint.pattern, paint.color)
                        }
                        fillOpacity={0.6}
                        fillRule="evenodd"
                        className="pointer-events-none stroke-brand [vector-effect:non-scaling-stroke]"
                        strokeWidth={2}
                        strokeDasharray="6 4"
                    />
                )}

                {/* Reference drawing. Inverted in dark mode so its white paper does not glare. */}
                {underlay && (
                    <image
                        href={underlay.src}
                        transform={`${worldTransform} rotate(${underlay.angle ?? 0} ${underlayCentre(underlay).x} ${underlayCentre(underlay).y})`}
                        x={underlay.x}
                        y={underlay.y}
                        width={underlay.width}
                        height={underlay.height}
                        preserveAspectRatio="none"
                        opacity={underlay.opacity ?? DEFAULT_UNDERLAY_OPACITY}
                        className="pointer-events-none dark:hue-rotate-180 dark:invert"
                    />
                )}

                {/* Rugs lie on the floor, under everything else. */}
                {/* In sketch style rugs are drawn freehand: soft, wandering lines suit textiles. */}
                <g filter={sketch.enabled ? `url(#${uid}sketch-freehand)` : undefined}>
                    {rugs.map((f) => renderFurniture(f, furnitureState(f)))}
                </g>

                {/* Sunlight on the floor and rugs, under everything standing on them. */}
                {sunLayer}

                {/* Stairs sit under the walls they run along. */}
                <g>
                    {shown.stairs.map((s) =>
                        renderStair(
                            s,
                            isSelected('stair', s.id) ? 'selected' : isHovered('stair', s.id) ? 'hover' : 'normal',
                        ),
                    )}
                    {stairDraft && renderStair(stairDraft, 'preview')}
                </g>

                {/* Furniture, then the one being placed */}
                <g filter={shadow.enabled ? `url(#${uid}shadow)` : undefined}>
                    {/* In sketch style furniture is drawn as if with a pencil and a ruler: grain, straight lines. */}
                    <g filter={sketch.enabled ? `url(#${uid}sketch-ruler)` : undefined}>
                        {standing.map((f) => renderFurniture(f, furnitureState(f)))}
                        {furniturePreview && !spaceHeld && renderFurniture(furniturePreview, 'preview')}
                    </g>
                </g>

                {/* Wall finishes: a band of colour along each finished face, between the furniture and the walls. */}
                <g className="pointer-events-none">
                    {finishBands(shown.walls, shown.openings).map((band) => {
                        const dark = shade(band.color, 0.55);
                        const edge = shade(band.color, 0.7);
                        return (
                            <g
                                key={band.key}
                                style={{ '--finish': band.color, '--finish-dark': dark } as React.CSSProperties}
                                stroke={edge}
                                strokeWidth={0.75}
                            >
                                <polygon
                                    points={pointsAttr(band.polygon, toScreen)}
                                    className="fill-[var(--finish)] dark:fill-[var(--finish-dark)]"
                                />
                                {band.marks.map(([a, b]) => {
                                    const p = toScreen(a);
                                    const q = toScreen(b);
                                    return <line key={`${a.x},${a.y}`} x1={p.x} y1={p.y} x2={q.x} y2={q.y} />;
                                })}
                                {band.dots.map((d) => {
                                    const c = toScreen(d);
                                    return (
                                        <circle
                                            key={`${d.x},${d.y}`}
                                            cx={c.x}
                                            cy={c.y}
                                            r={Math.max(0.8, v.s * 1.1)}
                                            fill={edge}
                                            stroke="none"
                                        />
                                    );
                                })}
                            </g>
                        );
                    })}
                </g>

                {/* Open edges: a dashed line, as the edge of a canopy is drawn, under the walls it meets. */}
                <g strokeWidth={1.5} strokeDasharray="9 5">
                    {[...shown.walls, ...(previewWall ? [previewWall] : [])].map((w) => {
                        if (!w.open) return null;
                        const p = toScreen(w.a);
                        const q = toScreen(w.b);
                        return (
                            <line
                                key={w.id}
                                x1={p.x}
                                y1={p.y}
                                x2={q.x}
                                y2={q.y}
                                strokeWidth={isSelected('wall', w.id) || isHovered('wall', w.id) ? 2.5 : undefined}
                                className={
                                    w === previewWall
                                        ? 'stroke-brand-2'
                                        : isSelected('wall', w.id)
                                          ? 'stroke-brand'
                                          : isHovered('wall', w.id)
                                            ? 'stroke-muted-foreground'
                                            : 'stroke-foreground'
                                }
                            />
                        );
                    })}
                </g>

                {/* Walls, cut where they have openings. Opaque polygons inside a translucent group, with a
                    hairline stroke of the same colour, so neighbouring pieces merge without seams. */}
                <g filter={shadow.enabled && shadow.walls ? `url(#${uid}shadow)` : undefined}>
                    <g
                        opacity={0.85}
                        strokeWidth={1}
                        strokeLinejoin="round"
                        filter={sketch.enabled && sketch.walls ? `url(#${uid}sketch-ruler)` : undefined}
                    >
                        {polygons.map(({ id, points }) => {
                            const wall = wallById.get(id);
                            if (!wall || wall.open) return null;
                            const colour = isSelected('wall', id)
                                ? 'fill-brand stroke-brand'
                                : isHovered('wall', id)
                                  ? 'fill-muted-foreground stroke-muted-foreground'
                                  : 'fill-foreground stroke-foreground';
                            return wallPieces(wall, points, shown.openings).map((piece, i) => (
                                <polygon key={`${id}-${i}`} points={pointsAttr(piece, toScreen)} className={colour} />
                            ));
                        })}
                    </g>
                </g>
                {previewPolygon && !previewWall?.open && (
                    <polygon points={pointsAttr(previewPolygon.points, toScreen)} className="fill-brand-2/50" />
                )}

                {/* Doors and windows */}
                <g>
                    {shown.openings.map((o) =>
                        renderOpening(
                            o,
                            isSelected('opening', o.id) ? 'selected' : isHovered('opening', o.id) ? 'hover' : 'normal',
                        ),
                    )}
                    {openingPreview &&
                        !spaceHeld &&
                        renderOpening(openingPreview.opening, openingPreview.valid ? 'preview' : 'invalid')}
                </g>

                {/* What hangs above head height (a canopy's roof and beams), over everything it hangs over. */}
                <g filter={sketch.enabled ? `url(#${uid}sketch-ruler)` : undefined}>
                    {above.filter(isCanopy).map(renderCanopyPosts)}
                    {above.map(renderOverhead)}
                </g>

                {/* Labels */}
                <g
                    className="pointer-events-none"
                    display={presentation && !presentation.dimensions ? 'none' : undefined}
                >
                    {labels.map((l) => (
                        <text
                            key={l.key}
                            x={l.x}
                            y={l.y}
                            transform={`rotate(${l.angle} ${l.x} ${l.y})`}
                            textAnchor="middle"
                            dominantBaseline="middle"
                            className={cn(
                                'stroke-background text-[11px] font-medium tabular-nums [paint-order:stroke]',
                                l.strong ? 'fill-foreground' : 'fill-muted-foreground',
                            )}
                            strokeWidth={3}
                            strokeLinejoin="round"
                        >
                            {l.text}
                        </text>
                    ))}
                </g>

                {/* The stretch of wall face whose finish is being picked in the wall panel, over the selected wall. */}
                {finishHighlight &&
                    (() => {
                        const wall = shown.walls.find((w) => w.id === finishHighlight.wallId);
                        if (!wall) return null;
                        const { d, n, half } = wallFrame(wall);
                        const out = finishHighlight.side === 'left' ? n : scale(n, -1);
                        const at = (t: number, off: number) => add(add(wall.a, scale(d, t)), scale(out, off));
                        const { from, to } = finishHighlight;
                        const polygon = [at(from, half), at(to, half), at(to, half + 40), at(from, half + 40)];
                        return (
                            <polygon
                                points={pointsAttr(polygon, toScreen)}
                                className="pointer-events-none fill-brand/35 stroke-brand"
                                strokeWidth={1.5}
                            />
                        );
                    })()}

                {/* Handles of the selected wall */}
                {tool === 'select' && selectedShownWall && (
                    <g>
                        {(['a', 'b'] as const).map((end) => {
                            const p = toScreen(selectedShownWall[end]);
                            return (
                                <circle
                                    key={end}
                                    cx={p.x}
                                    cy={p.y}
                                    r={HANDLE_PX}
                                    className="cursor-grab fill-background stroke-brand"
                                    strokeWidth={2}
                                />
                            );
                        })}
                    </g>
                )}

                <PencilFilters prefix={`${uid}sketch`} style={sketch} />
                <defs>
                    {/* Drop shadow, sized in cm so it keeps its look at every zoom. */}
                    <filter id={`${uid}shadow`} filterUnits="userSpaceOnUse" x="0" y="0" width="100%" height="100%">
                        <feDropShadow
                            dx={Math.cos((shadow.direction * Math.PI) / 180) * shadow.distance * v.s}
                            dy={Math.sin((shadow.direction * Math.PI) / 180) * shadow.distance * v.s}
                            stdDeviation={(shadow.softness * v.s) / 2}
                            floodColor="#000"
                            floodOpacity={shadow.strength}
                        />
                    </filter>
                </defs>

                {/* Room names, over the furniture in them */}
                <g>
                    {shown.roomNames.map((r) => {
                        const state = isSelected('roomName', r.id)
                            ? 'selected'
                            : isHovered('roomName', r.id)
                              ? 'hover'
                              : 'normal';
                        const c = toScreen(r.at);
                        const box = roomNameBox(r);
                        return (
                            <g key={r.id}>
                                {state !== 'normal' && (
                                    <rect
                                        x={box.x}
                                        y={box.y}
                                        width={box.w}
                                        height={box.h}
                                        rx={6}
                                        className={cn(
                                            'stroke-none',
                                            state === 'selected' ? 'fill-brand/20' : 'fill-foreground/5',
                                        )}
                                    />
                                )}
                                <text
                                    x={c.x}
                                    y={c.y}
                                    textAnchor="middle"
                                    dominantBaseline="central"
                                    className="fill-foreground/80 stroke-background font-hand [paint-order:stroke]"
                                    style={{ fontSize: roomNamePx() }}
                                    strokeWidth={4}
                                    strokeLinejoin="round"
                                >
                                    {r.name}
                                </text>
                            </g>
                        );
                    })}
                </g>

                {/* Notes, on top of everything they point at */}
                <defs>
                    {/* Roughens strokes like graphite on paper. */}
                    <filter id={`${uid}pencil`} filterUnits="userSpaceOnUse" x="0" y="0" width="100%" height="100%">
                        <feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves="2" seed="3" result="grain" />
                        <feDisplacementMap in="SourceGraphic" in2="grain" scale="2.2" />
                    </filter>
                </defs>
                <g>
                    {shown.notes.map((n) =>
                        editing && !editing.isNew && editing.note.id === n.id
                            ? renderNote(editing.note, 'editing')
                            : renderNote(
                                  n,
                                  isSelected('note', n.id) ? 'selected' : isHovered('note', n.id) ? 'hover' : 'normal',
                              ),
                    )}
                    {editing?.isNew && renderNote(editing.note, 'editing')}
                    {noteDraft && noteDraft.length > 1 && (
                        <path
                            d={smoothPath(noteDraft.map(toScreen))}
                            filter={`url(#${uid}pencil)`}
                            className={cn('fill-none', NOTE_COLOR_CLASS[noteColor])}
                            strokeWidth={2.2}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                        />
                    )}
                </g>

                {/* Rotation handle of the selected item */}
                {tool === 'select' &&
                    selectedShownItem &&
                    (() => {
                        const { back, handle } = rotateHandle(selectedShownItem);
                        return (
                            <g>
                                <line
                                    x1={back.x}
                                    y1={back.y}
                                    x2={handle.x}
                                    y2={handle.y}
                                    className="stroke-brand"
                                    strokeWidth={1.5}
                                />
                                <circle
                                    cx={handle.x}
                                    cy={handle.y}
                                    r={HANDLE_PX}
                                    className="cursor-grab fill-background stroke-brand"
                                    strokeWidth={2}
                                >
                                    <title>{t.furniture.rotateHandle}</title>
                                </circle>
                            </g>
                        );
                    })()}

                {/* Drawing cursor and chain origin */}
                {tool === 'wall' && draft && draft.count > 0 && (
                    <circle
                        cx={toScreen(draft.origin).x}
                        cy={toScreen(draft.origin).y}
                        r={5}
                        className="fill-none stroke-brand-2"
                        strokeWidth={1.5}
                        strokeDasharray="3 2"
                    />
                )}
                {(tool === 'wall' || (tool === 'stairs' && !stairDraft)) && cursor && !spaceHeld && (
                    <g className="pointer-events-none">
                        <circle
                            cx={toScreen(cursor.point).x}
                            cy={toScreen(cursor.point).y}
                            r={cursor.kind === 'endpoint' ? 7 : 4}
                            className={cn(
                                cursor.kind === 'endpoint' || cursor.kind === 'wall'
                                    ? 'fill-brand-2/20 stroke-brand-2'
                                    : 'fill-background stroke-foreground',
                            )}
                            strokeWidth={1.5}
                        />
                    </g>
                )}

                {/* Measurements */}
                {measuring && (
                    <g className="pointer-events-none">
                        {[...measures, ...(measureDraft ? [measureDraft] : [])].map((m, i) => renderMeasure(m, i))}
                        {measureCursor && !spaceHeld && !panning && (
                            <circle
                                cx={toScreen(measureCursor.point).x}
                                cy={toScreen(measureCursor.point).y}
                                r={measureCursor.kind === 'corner' || measureCursor.kind === 'square' ? 6 : 4}
                                className={cn(
                                    measureCursor.kind === 'grid' || measureCursor.kind === 'none'
                                        ? 'fill-background stroke-foreground'
                                        : 'fill-brand/20 stroke-brand',
                                )}
                                strokeWidth={1.5}
                            />
                        )}
                    </g>
                )}
            </svg>

            {/* Text box for the note being written, where its text will appear */}
            {editing &&
                (() => {
                    const layout = noteLayout(editing.note, editing.text || ' ');
                    const shift = layout.anchor === 'start' ? '0' : layout.anchor === 'end' ? '-100%' : '-50%';
                    return (
                        <div
                            className="absolute flex flex-col items-start gap-1"
                            style={{ left: layout.x, top: layout.top - 3, transform: `translateX(${shift})` }}
                        >
                            <textarea
                                autoFocus
                                value={editing.text}
                                placeholder={t.notes.placeholder}
                                aria-label={t.notes.text}
                                rows={Math.max(1, editing.text.split('\n').length)}
                                onChange={(e) => setEditing({ ...editing, text: e.target.value })}
                                onBlur={() => finishEditing(true)}
                                onKeyDown={(e) => {
                                    e.stopPropagation();
                                    if (e.key === 'Enter' && !e.shiftKey) {
                                        e.preventDefault();
                                        finishEditing(true);
                                    }
                                    if (e.key === 'Escape') finishEditing(false);
                                }}
                                className={cn(
                                    'resize-none overflow-hidden rounded-lg border border-brand bg-background/90 px-1.5 font-hand leading-[22px] shadow-sm outline-none',
                                    NOTE_TEXT_CLASS[editing.note.color],
                                )}
                                style={
                                    {
                                        fontSize: NOTE_FONT_PX,
                                        minWidth: '12rem',
                                        fieldSizing: 'content',
                                    } as React.CSSProperties
                                }
                            />
                            {editing.note.points.length > 2 && (
                                <Toggle
                                    size="sm"
                                    variant="outline"
                                    pressed={editing.note.smooth}
                                    // Keep the text box focused: losing focus would finish the note.
                                    onMouseDown={(e) => e.preventDefault()}
                                    onPressedChange={(smooth) => {
                                        setEditing({ ...editing, note: { ...editing.note, smooth } });
                                        onSmoothNotesChange(smooth);
                                    }}
                                    className="h-7 bg-background/90 px-2.5 text-xs shadow-sm aria-pressed:border-brand aria-pressed:bg-brand/15"
                                >
                                    <SmoothCurveIcon />
                                    {t.notes.smooth}
                                </Toggle>
                            )}
                        </div>
                    );
                })()}

            {/* Empty state */}
            {!presentation && isEmpty && !underlay && !draft && !stairDraft && !editing && !noteDraft && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
                    <div className="max-w-sm rounded-2xl border border-border bg-background/90 p-5 text-center shadow-sm backdrop-blur-sm">
                        <h2 className="mb-1 text-base font-semibold text-foreground">{t.editor.emptyTitle}</h2>
                        <p className="text-sm text-muted-foreground">{t.editor.emptyBody}</p>
                    </div>
                </div>
            )}

            {/* Hint */}
            <div
                hidden={!!presentation}
                className="pointer-events-none absolute bottom-3 left-3 max-w-[calc(100%-13rem)] rounded-xl bg-background/85 px-3 py-1.5 text-xs text-muted-foreground shadow-sm backdrop-blur-sm"
            >
                {hint}
                {shiftHeld && (tool === 'wall' ? draft : measuring && measureDraft) ? ' · 45°' : ''}
            </div>

            {/* Zoom */}
            <div
                hidden={!!presentation}
                className="absolute right-3 bottom-3 flex items-center gap-0.5 rounded-full border border-border bg-background/90 p-0.5 shadow-sm backdrop-blur-sm"
            >
                <Tooltip>
                    <TooltipTrigger
                        render={
                            <Button
                                variant="ghost"
                                size="icon-sm"
                                aria-label={t.editor.zoomOut}
                                onClick={() => zoomAt(1 / 1.25, center)}
                            />
                        }
                    >
                        <HugeiconsIcon icon={ZoomOutIcon} />
                    </TooltipTrigger>
                    <TooltipContent>{t.editor.zoomOut}</TooltipContent>
                </Tooltip>
                <Tooltip>
                    <TooltipTrigger
                        render={
                            <Button
                                variant="ghost"
                                size="sm"
                                className="w-14 px-0 text-xs font-normal tabular-nums text-muted-foreground"
                                aria-label={t.editor.zoomToPaper}
                                onClick={() => zoomAt(pxPerCmAt(PAPER_SCALES[0]) / v.s, center)}
                            />
                        }
                    >
                        1:{Math.round(pxPerCmAt(1) / v.s)}
                    </TooltipTrigger>
                    <TooltipContent>{t.editor.zoomToPaper}</TooltipContent>
                </Tooltip>
                <Tooltip>
                    <TooltipTrigger
                        render={
                            <Button
                                variant="ghost"
                                size="icon-sm"
                                aria-label={t.editor.zoomIn}
                                onClick={() => zoomAt(1.25, center)}
                            />
                        }
                    >
                        <HugeiconsIcon icon={ZoomInIcon} />
                    </TooltipTrigger>
                    <TooltipContent>{t.editor.zoomIn}</TooltipContent>
                </Tooltip>
                <Tooltip>
                    <TooltipTrigger
                        render={
                            <Button
                                variant="ghost"
                                size="icon-sm"
                                aria-label={t.editor.fit}
                                onClick={() => setView(fitView(size.w, size.h))}
                            />
                        }
                    >
                        <HugeiconsIcon icon={CenterFocusIcon} />
                    </TooltipTrigger>
                    <TooltipContent>{t.editor.fit}</TooltipContent>
                </Tooltip>
            </div>
        </div>
    );
};
