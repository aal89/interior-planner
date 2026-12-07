import { CenterFocusIcon, ZoomInIcon, ZoomOutIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useCallback, useEffect, useRef, useState } from 'react';

import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useLanguage } from '@/context/LanguageContext';
import type { Underlay } from '@/hooks/use-underlay';
import {
    dist,
    endpointsAt,
    formatLength,
    hitWall,
    newId,
    offsetEndpoints,
    planBounds,
    type Point,
    pruneWalls,
    type SnapKind,
    samePoint,
    setEndpoints,
    snapPoint,
    snapToGrid,
    sub,
    type Wall,
    type WallEnd,
    wallLength,
    wallPolygons,
} from '@/lib/floor-plan';
import { cn } from '@/lib/utils';

export type Tool = 'select' | 'wall' | 'pan';

/** Screen = world * s + t. `s` is pixels per centimetre. */
type View = { tx: number; ty: number; s: number };

type Drag =
    | { kind: 'pan'; startScreen: Point; startView: View }
    | { kind: 'endpoint'; ends: { id: string; end: WallEnd }[]; anchor: Point; original: Wall[] }
    | { kind: 'wall'; ends: { id: string; end: WallEnd }[]; startWorld: Point; original: Wall[] };

/** Walls being drawn: `origin` is the chain's first corner (clicking it again closes the room). */
type Draft = { origin: Point; start: Point; count: number };

const DEFAULT_SCALE = 0.6;
const MIN_SCALE = 0.05;
const MAX_SCALE = 8;
/** Snap and hit tolerance, in screen pixels. */
const SNAP_PX = 10;
const HANDLE_PX = 6;
const FIT_PADDING_PX = 64;

const clampScale = (s: number) => Math.min(MAX_SCALE, Math.max(MIN_SCALE, s));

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

export const FloorPlanCanvas = ({
    walls,
    onCommit,
    tool,
    snap,
    thickness,
    selectedId,
    onSelect,
    underlay,
    fitRequest,
}: {
    walls: Wall[];
    onCommit: (walls: Wall[]) => void;
    tool: Tool;
    snap: boolean;
    thickness: number;
    selectedId: string | null;
    onSelect: (id: string | null) => void;
    /** Reference drawing to show under the walls, or null to hide it. */
    underlay: Underlay | null;
    /** Bump to fit the view to the plan, e.g. after an import. */
    fitRequest: number;
}) => {
    const { t } = useLanguage();
    const containerRef = useRef<HTMLDivElement>(null);
    const svgRef = useRef<SVGSVGElement>(null);
    const dragRef = useRef<Drag | null>(null);

    const [size, setSize] = useState({ w: 0, h: 0 });
    const [view, setView] = useState<View | null>(null);
    const [draft, setDraft] = useState<Draft | null>(null);
    const [cursor, setCursor] = useState<{ point: Point; kind: SnapKind } | null>(null);
    const [dragWalls, setDragWalls] = useState<Wall[] | null>(null);
    const [hoverId, setHoverId] = useState<string | null>(null);
    const [panning, setPanning] = useState(false);
    const [spaceHeld, setSpaceHeld] = useState(false);
    const [shiftHeld, setShiftHeld] = useState(false);

    // Abandon an unfinished chain when the user switches tools.
    const [prevTool, setPrevTool] = useState(tool);
    if (tool !== prevTool) {
        setPrevTool(tool);
        setDraft(null);
        setCursor(null);
    }

    const fitView = useCallback(
        (w: number, h: number): View => {
            const bounds = planBounds(walls);
            if (!bounds || w === 0 || h === 0) return { tx: w / 2, ty: h / 2, s: DEFAULT_SCALE };
            const bw = bounds.max.x - bounds.min.x;
            const bh = bounds.max.y - bounds.min.y;
            const s = clampScale(
                Math.min((w - FIT_PADDING_PX * 2) / Math.max(bw, 1), (h - FIT_PADDING_PX * 2) / Math.max(bh, 1)),
            );
            const cx = (bounds.min.x + bounds.max.x) / 2;
            const cy = (bounds.min.y + bounds.max.y) / 2;
            return { tx: w / 2 - cx * s, ty: h / 2 - cy * s, s };
        },
        [walls],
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
    const [prevFitRequest, setPrevFitRequest] = useState(fitRequest);
    if (fitRequest !== prevFitRequest) {
        setPrevFitRequest(fitRequest);
        if (size.w > 0) setView(fitView(size.w, size.h));
    }
    const v = view ?? { tx: size.w / 2, ty: size.h / 2, s: DEFAULT_SCALE };

    const toScreen = (p: Point): Point => ({ x: p.x * v.s + v.tx, y: p.y * v.s + v.ty });
    const toWorld = (p: Point): Point => ({ x: (p.x - v.tx) / v.s, y: (p.y - v.ty) / v.s });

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
            if (isTypingTarget(e.target)) return;
            if (e.key === 'Shift') setShiftHeld(true);
            if (e.code === 'Space') {
                e.preventDefault();
                setSpaceHeld(true);
            }
            if (e.key === 'Escape') {
                if (draft) finishDraft();
                else onSelect(null);
            }
            if (e.key === 'Enter' && draft) finishDraft();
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
    }, [draft, finishDraft, onSelect]);

    const screenPoint = (e: React.PointerEvent | React.MouseEvent): Point => {
        const rect = svgRef.current?.getBoundingClientRect();
        return { x: e.clientX - (rect?.left ?? 0), y: e.clientY - (rect?.top ?? 0) };
    };

    const snapForDrawing = (raw: Point, lockAngle: boolean) =>
        snapPoint(raw, walls, {
            tolerance: SNAP_PX / v.s,
            grid: snap,
            origin: draft?.start,
            lockAngle: lockAngle && !!draft,
        });

    const selected = walls.find((w) => w.id === selectedId) ?? null;

    const onPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
        const screen = screenPoint(e);
        const world = toWorld(screen);

        if (e.button === 2) {
            finishDraft();
            return;
        }

        const startPan = () => {
            dragRef.current = { kind: 'pan', startScreen: screen, startView: v };
            setPanning(true);
            e.currentTarget.setPointerCapture(e.pointerId);
        };

        if (e.button === 1 || spaceHeld || tool === 'pan') {
            e.preventDefault();
            startPan();
            return;
        }
        if (e.button !== 0) return;

        if (tool === 'wall') {
            const { point } = snapForDrawing(world, e.shiftKey);
            if (!draft) {
                setDraft({ origin: point, start: point, count: 0 });
                return;
            }
            if (samePoint(point, draft.start)) return; // second click of a double-click, or a stray click
            onCommit([...walls, { id: newId(), a: draft.start, b: point, thickness }]);
            if (draft.count > 0 && samePoint(point, draft.origin)) {
                finishDraft(); // closed the room
                return;
            }
            setDraft({ ...draft, start: point, count: draft.count + 1 });
            return;
        }

        // Select tool: an end-point handle of the selected wall, then any wall body, else pan.
        const tolerance = HANDLE_PX / v.s + 2 / v.s;
        if (selected) {
            for (const end of ['a', 'b'] as const) {
                if (dist(selected[end], world) <= tolerance + 4 / v.s) {
                    dragRef.current = {
                        kind: 'endpoint',
                        ends: endpointsAt(walls, selected[end]),
                        anchor: selected[end === 'a' ? 'b' : 'a'],
                        original: walls,
                    };
                    e.currentTarget.setPointerCapture(e.pointerId);
                    return;
                }
            }
        }
        const hit = hitWall(world, walls, SNAP_PX / 2 / v.s);
        if (hit) {
            onSelect(hit.id);
            dragRef.current = {
                kind: 'wall',
                ends: [...endpointsAt(walls, hit.a), ...endpointsAt(walls, hit.b)],
                startWorld: world,
                original: walls,
            };
            e.currentTarget.setPointerCapture(e.pointerId);
            return;
        }
        onSelect(null);
        startPan();
    };

    const onPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
        const screen = screenPoint(e);
        const world = toWorld(screen);
        const drag = dragRef.current;

        if (drag?.kind === 'pan') {
            setView({
                ...drag.startView,
                tx: drag.startView.tx + screen.x - drag.startScreen.x,
                ty: drag.startView.ty + screen.y - drag.startScreen.y,
            });
            return;
        }
        if (drag?.kind === 'endpoint') {
            const moving = new Set(drag.ends.map((x) => x.id));
            const { point } = snapPoint(world, drag.original, {
                tolerance: SNAP_PX / v.s,
                grid: snap,
                origin: drag.anchor,
                lockAngle: e.shiftKey,
                exclude: moving,
            });
            setDragWalls(setEndpoints(drag.original, drag.ends, point));
            return;
        }
        if (drag?.kind === 'wall') {
            const raw = sub(world, drag.startWorld);
            const delta = snap ? snapToGrid(raw) : raw;
            setDragWalls(offsetEndpoints(drag.original, drag.ends, delta));
            return;
        }

        if (tool === 'wall') setCursor(snapForDrawing(world, e.shiftKey));
        else if (tool === 'select') setHoverId(hitWall(world, walls, SNAP_PX / 2 / v.s)?.id ?? null);
    };

    const onPointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
        const drag = dragRef.current;
        dragRef.current = null;
        if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
        setPanning(false);
        if (drag && drag.kind !== 'pan' && dragWalls) onCommit(pruneWalls(dragWalls));
        setDragWalls(null);
    };

    const shownWalls = dragWalls ?? walls;
    const polygons = wallPolygons(shownWalls);

    // Preview of the wall under construction, built as if it were already part of the plan so its
    // joint with the previous wall is mitred too.
    const previewWall: Wall | null =
        tool === 'wall' && draft && cursor && !samePoint(cursor.point, draft.start)
            ? { id: '__preview__', a: draft.start, b: cursor.point, thickness }
            : null;
    const previewPolygon = previewWall
        ? wallPolygons([...shownWalls, previewWall]).find((p) => p.id === previewWall.id)
        : undefined;

    // Grid lines in screen space so they stay one pixel wide at every zoom.
    const minor = gridStep(v.s, 12);
    const gridLines: { x1: number; y1: number; x2: number; y2: number; major: boolean }[] = [];
    if (size.w > 0) {
        const tl = toWorld({ x: 0, y: 0 });
        const br = toWorld({ x: size.w, y: size.h });
        for (let x = Math.ceil(tl.x / minor) * minor; x <= br.x; x += minor) {
            const sx = Math.round(x * v.s + v.tx) + 0.5;
            gridLines.push({ x1: sx, y1: 0, x2: sx, y2: size.h, major: Math.round(x / minor) % 10 === 0 });
        }
        for (let y = Math.ceil(tl.y / minor) * minor; y <= br.y; y += minor) {
            const sy = Math.round(y * v.s + v.ty) + 0.5;
            gridLines.push({ x1: 0, y1: sy, x2: size.w, y2: sy, major: Math.round(y / minor) % 10 === 0 });
        }
    }

    const labelFor = (w: Wall) => {
        const len = wallLength(w);
        if (len * v.s < 48) return null;
        const a = toScreen(w.a);
        const b = toScreen(w.b);
        let angle = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
        if (angle > 90) angle -= 180;
        if (angle <= -90) angle += 180;
        // Offset to the wall's "above" side relative to the upright text.
        const rad = (angle * Math.PI) / 180;
        const offset = (w.thickness / 2) * v.s + 10;
        const x = (a.x + b.x) / 2 + Math.sin(rad) * offset;
        const y = (a.y + b.y) / 2 - Math.cos(rad) * offset;
        return { x, y, angle, text: formatLength(len) };
    };

    const hint =
        tool === 'wall'
            ? draft
                ? t.editor.hintWallDrawing
                : t.editor.hintWallIdle
            : tool === 'pan'
              ? t.editor.hintPan
              : t.editor.hintSelect;

    const cursorClass = panning
        ? 'cursor-grabbing'
        : spaceHeld || tool === 'pan'
          ? 'cursor-grab'
          : tool === 'wall'
            ? 'cursor-crosshair'
            : hoverId
              ? 'cursor-move'
              : 'cursor-default';

    const center = { x: size.w / 2, y: size.h / 2 };
    const selectedShown = shownWalls.find((w) => w.id === selectedId) ?? null;

    return (
        <div ref={containerRef} className="relative h-full w-full overflow-hidden bg-muted/30 select-none">
            <svg
                ref={svgRef}
                role="application"
                aria-label={t.editor.emptyTitle}
                className={cn('absolute inset-0 h-full w-full touch-none', cursorClass)}
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                onPointerCancel={onPointerUp}
                onPointerLeave={() => {
                    setCursor(null);
                    setHoverId(null);
                }}
                onDoubleClick={() => finishDraft()}
                onContextMenu={(e) => e.preventDefault()}
            >
                <g>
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

                {/* Reference drawing. Inverted in dark mode so its white paper does not glare. */}
                {underlay && (
                    <image
                        href={underlay.src}
                        x={underlay.x * v.s + v.tx}
                        y={underlay.y * v.s + v.ty}
                        width={underlay.width * v.s}
                        height={underlay.height * v.s}
                        preserveAspectRatio="none"
                        opacity={0.4}
                        className="pointer-events-none dark:hue-rotate-180 dark:invert"
                    />
                )}

                {/* Walls. Opaque polygons inside a translucent group, with a hairline stroke of the same
                    colour, so neighbouring polygons merge without seams or darker overlaps. */}
                <g opacity={0.85} strokeWidth={1} strokeLinejoin="round">
                    {polygons.map(({ id, points }) => (
                        <polygon
                            key={id}
                            points={pointsAttr(points, toScreen)}
                            className={cn(
                                id === selectedId
                                    ? 'fill-[#2dd4bf] stroke-[#2dd4bf]'
                                    : id === hoverId && tool === 'select'
                                      ? 'fill-muted-foreground stroke-muted-foreground'
                                      : 'fill-foreground stroke-foreground',
                            )}
                        />
                    ))}
                </g>
                {previewPolygon && (
                    <polygon points={pointsAttr(previewPolygon.points, toScreen)} className="fill-[#38bdf8]/50" />
                )}

                {/* Length labels */}
                <g className="pointer-events-none">
                    {[...shownWalls, ...(previewWall ? [previewWall] : [])].map((w) => {
                        const label = labelFor(w);
                        if (!label) return null;
                        return (
                            <text
                                key={w.id}
                                x={label.x}
                                y={label.y}
                                transform={`rotate(${label.angle} ${label.x} ${label.y})`}
                                textAnchor="middle"
                                dominantBaseline="middle"
                                className={cn(
                                    'stroke-background text-[11px] font-medium tabular-nums [paint-order:stroke]',
                                    w.id === previewWall?.id || w.id === selectedId
                                        ? 'fill-foreground'
                                        : 'fill-muted-foreground',
                                )}
                                strokeWidth={3}
                                strokeLinejoin="round"
                            >
                                {label.text}
                            </text>
                        );
                    })}
                </g>

                {/* Handles of the selected wall */}
                {tool === 'select' && selectedShown && (
                    <g>
                        {(['a', 'b'] as const).map((end) => {
                            const p = toScreen(selectedShown[end]);
                            return (
                                <circle
                                    key={end}
                                    cx={p.x}
                                    cy={p.y}
                                    r={HANDLE_PX}
                                    className="cursor-grab fill-background stroke-[#2dd4bf]"
                                    strokeWidth={2}
                                />
                            );
                        })}
                    </g>
                )}

                {/* Drawing cursor and chain origin */}
                {tool === 'wall' && draft && draft.count > 0 && (
                    <circle
                        cx={toScreen(draft.origin).x}
                        cy={toScreen(draft.origin).y}
                        r={5}
                        className="fill-none stroke-[#38bdf8]"
                        strokeWidth={1.5}
                        strokeDasharray="3 2"
                    />
                )}
                {tool === 'wall' && cursor && !spaceHeld && (
                    <g className="pointer-events-none">
                        <circle
                            cx={toScreen(cursor.point).x}
                            cy={toScreen(cursor.point).y}
                            r={cursor.kind === 'endpoint' ? 7 : 4}
                            className={cn(
                                cursor.kind === 'endpoint' || cursor.kind === 'wall'
                                    ? 'fill-[#38bdf8]/20 stroke-[#38bdf8]'
                                    : 'fill-background stroke-foreground',
                            )}
                            strokeWidth={1.5}
                        />
                    </g>
                )}
            </svg>

            {/* Empty state */}
            {walls.length === 0 && !draft && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
                    <div className="max-w-sm rounded-2xl border border-border bg-background/90 p-5 text-center shadow-sm backdrop-blur-sm">
                        <h2 className="mb-1 text-base font-semibold text-foreground">{t.editor.emptyTitle}</h2>
                        <p className="text-sm text-muted-foreground">{t.editor.emptyBody}</p>
                    </div>
                </div>
            )}

            {/* Hint */}
            <div className="pointer-events-none absolute bottom-3 left-3 max-w-[calc(100%-13rem)] rounded-xl bg-background/85 px-3 py-1.5 text-xs text-muted-foreground shadow-sm backdrop-blur-sm">
                {hint}
                {shiftHeld && tool === 'wall' && draft ? ' · 45°' : ''}
            </div>

            {/* Zoom */}
            <div className="absolute right-3 bottom-3 flex items-center gap-0.5 rounded-full border border-border bg-background/90 p-0.5 shadow-sm backdrop-blur-sm">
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
                <span className="w-12 text-center text-xs tabular-nums text-muted-foreground">
                    {Math.round((v.s / DEFAULT_SCALE) * 100)}%
                </span>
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
