import { useEffect, useRef, useState } from 'react';

import { DrawingDropZone, PagePicker } from '@/components/DrawingDropZone';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { useLanguage } from '@/context/LanguageContext';
import { type DrawingFile, drawingSrc, openDrawing } from '@/lib/drawing-file';
import { cn } from '@/lib/utils';
import { dist, type Point } from '@shared/floor-plan';
import { DRAWING_SCALES, MAX_UNDERLAY_SIZE, MIN_UNDERLAY_SIZE, type Underlay } from '@shared/underlay';

/** The stored drawing's longest side: enough to read its dimensions when zoomed in. */
const MAX_DRAWING_PX = 2600;
/** A drawing without a scale starts this wide, in cm. */
const FIRST_WIDTH = 1000;

type Picture = { src: string; width: number; height: number; paper: number | null };

/** A drawing's picture and how wide it is on the plan, in cm. */
export type ScaledDrawing = { src: string; width: number; height: number; paper: number | null };

const numberOf = (text: string) => Number(text.trim().replace(',', '.'));

const DrawingBody = ({ existing, onUse }: { existing: Underlay | null; onUse: (drawing: ScaledDrawing) => void }) => {
    const { t } = useLanguage();
    const [picture, setPicture] = useState<Picture | null>(
        existing && {
            src: existing.src,
            width: 1000,
            height: (1000 * existing.height) / existing.width,
            paper: existing.paper ?? null,
        },
    );
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(false);
    const [pages, setPages] = useState({ page: 1, count: 1 });
    const [points, setPoints] = useState<Point[]>([]);
    const [hover, setHover] = useState<Point | null>(null);
    const [distance, setDistance] = useState('');
    const [scaleText, setScaleText] = useState(
        existing?.paper ? String(Math.round(existing.width / existing.paper)) : '50',
    );
    // Picture pixels per screen pixel in the preview, refreshed on pointer events.
    const [unit, setUnit] = useState(1.5);
    const file = useRef<DrawingFile | null>(null);
    useEffect(() => () => file.current?.close(), []);

    const show = async (page: number) => {
        const opened = file.current;
        if (!opened) return;
        setBusy(true);
        try {
            const { canvas, paper } = await opened.page(page, MAX_DRAWING_PX);
            setPicture({ src: drawingSrc(canvas, MAX_DRAWING_PX), width: canvas.width, height: canvas.height, paper });
            setPages({ page, count: opened.pages });
            setPoints([]);
            setDistance('');
            setUnit(Math.max(canvas.width, canvas.height) / 640);
        } catch {
            setError(true);
        }
        setBusy(false);
    };

    const onFile = async (chosen: File) => {
        setBusy(true);
        setError(false);
        try {
            file.current?.close();
            file.current = null;
            file.current = await openDrawing(chosen);
            await show(1);
        } catch {
            setError(true);
            setBusy(false);
        }
    };

    if (!picture) {
        return (
            <>
                <DrawingDropZone onFile={onFile} busy={busy ? t.drawing.opening : null} />
                {error && <p className="text-sm text-destructive">{t.importer.errorRead}</p>}
            </>
        );
    }

    const measuredPx = points.length === 2 ? dist(points[0], points[1]) : 0;
    const metres = numberOf(distance);
    const measured = measuredPx > 0 && metres > 0;
    const scale = numberOf(scaleText);
    // A measured distance is the surest; then the scale of a PDF, whose paper size is known.
    const width = measured
        ? ((metres * 100) / measuredPx) * picture.width
        : picture.paper && scale > 0
          ? picture.paper * scale
          : (existing?.width ?? FIRST_WIDTH);
    const height = (width * picture.height) / picture.width;
    const valid = width >= MIN_UNDERLAY_SIZE && Math.max(width, height) <= MAX_UNDERLAY_SIZE;

    const toPicture = (e: React.PointerEvent<SVGSVGElement>): Point | null => {
        const svg = e.currentTarget;
        const m = svg.getScreenCTM();
        if (!m) return null;
        const pt = svg.createSVGPoint();
        pt.x = e.clientX;
        pt.y = e.clientY;
        const p = pt.matrixTransform(m.inverse());
        if (1 / m.a !== unit) setUnit(1 / m.a);
        // Shift keeps the line level or upright, like the dimension lines it follows.
        const from = points.length === 1 ? points[0] : null;
        if (from && e.shiftKey)
            return Math.abs(p.x - from.x) > Math.abs(p.y - from.y) ? { x: p.x, y: from.y } : { x: from.x, y: p.y };
        return { x: p.x, y: p.y };
    };
    const lineEnd = points.length === 1 ? hover : points.length === 2 ? points[1] : null;

    return (
        <div className="flex min-h-0 flex-1 flex-col gap-4 md:flex-row">
            <div className="relative min-h-64 flex-1 overflow-hidden rounded-3xl border border-border bg-white">
                <svg
                    viewBox={`0 0 ${picture.width} ${picture.height}`}
                    preserveAspectRatio="xMidYMid meet"
                    className={cn(
                        'absolute inset-0 h-full w-full cursor-crosshair touch-none',
                        busy && 'pointer-events-none opacity-50',
                    )}
                    onPointerMove={(e) => setHover(toPicture(e))}
                    onPointerLeave={() => setHover(null)}
                    onPointerDown={(e) => {
                        const p = toPicture(e);
                        if (p) setPoints((cur) => (cur.length >= 2 ? [p] : [...cur, p]));
                    }}
                >
                    <image href={picture.src} width={picture.width} height={picture.height} />
                    {points[0] && lineEnd && (
                        <line
                            x1={points[0].x}
                            y1={points[0].y}
                            x2={lineEnd.x}
                            y2={lineEnd.y}
                            stroke="#0ea5e9"
                            strokeWidth={2 * unit}
                            strokeDasharray={`${6 * unit} ${4 * unit}`}
                        />
                    )}
                    {points.map((p, i) => (
                        <circle
                            key={i}
                            cx={p.x}
                            cy={p.y}
                            r={5 * unit}
                            fill="none"
                            stroke="#0ea5e9"
                            strokeWidth={2 * unit}
                        />
                    ))}
                </svg>
            </div>

            <div className="flex w-full shrink-0 flex-col gap-4 md:w-64">
                <PagePicker page={pages.page} pages={pages.count} disabled={busy} onChange={show} />
                <div className="flex flex-col gap-2">
                    <h3 className="text-sm font-semibold text-foreground">{t.importer.scale}</h3>
                    {picture.paper !== null && (
                        <>
                            <p className="text-xs text-muted-foreground">{t.drawing.scaleHelp}</p>
                            <div className={cn('flex flex-wrap gap-1', measured && 'opacity-50')}>
                                {DRAWING_SCALES.map((n) => (
                                    <Button
                                        key={n}
                                        size="xs"
                                        variant={scale === n ? 'default' : 'outline'}
                                        aria-pressed={scale === n}
                                        onClick={() => setScaleText(String(n))}
                                    >
                                        1:{n}
                                    </Button>
                                ))}
                            </div>
                            <label
                                htmlFor="drawing-scale"
                                className="flex items-center gap-2 text-xs text-muted-foreground"
                            >
                                {t.drawing.otherScale} 1:
                                <Input
                                    id="drawing-scale"
                                    inputMode="decimal"
                                    value={scaleText}
                                    onChange={(e) => setScaleText(e.target.value)}
                                    className="h-8 w-20 tabular-nums"
                                />
                            </label>
                        </>
                    )}
                    <p className="text-xs text-muted-foreground">
                        {picture.paper !== null ? t.drawing.orMeasure : t.importer.scaleHelp}
                    </p>
                    <label htmlFor="drawing-distance" className="text-xs text-muted-foreground">
                        {t.importer.distance}
                    </label>
                    <div className="relative">
                        <Input
                            id="drawing-distance"
                            inputMode="decimal"
                            placeholder="4.92"
                            value={distance}
                            disabled={points.length < 2}
                            onChange={(e) => setDistance(e.target.value)}
                            className="h-8 pr-8 tabular-nums"
                        />
                        <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-xs text-muted-foreground">
                            m
                        </span>
                    </div>
                    {points.length > 0 && (
                        <Button variant="ghost" size="xs" className="self-start" onClick={() => setPoints([])}>
                            {t.importer.resetPoints}
                        </Button>
                    )}
                    <p className={cn('text-xs', measured ? 'text-brand-strong' : 'text-muted-foreground')}>
                        {measured
                            ? t.importer.scaleMeasured
                            : picture.paper !== null || existing
                              ? null
                              : t.drawing.noScale}
                    </p>
                </div>
                <div className="text-sm">
                    <span className="text-muted-foreground">{t.drawing.size}: </span>
                    <span className={cn('font-medium tabular-nums', valid ? 'text-foreground' : 'text-destructive')}>
                        {(width / 100).toFixed(2)} × {(height / 100).toFixed(2)} m
                    </span>
                </div>
                {error && <p className="text-sm text-destructive">{t.importer.errorRead}</p>}
                <div className="mt-auto flex gap-2">
                    <Button
                        variant="outline"
                        className="flex-1"
                        onClick={() => {
                            setPicture(null);
                            setPages({ page: 1, count: 1 });
                        }}
                    >
                        {t.importer.otherFile}
                    </Button>
                    <Button
                        className="flex-1"
                        disabled={!valid || busy}
                        onClick={() => onUse({ src: picture.src, width, height, paper: picture.paper })}
                    >
                        {t.drawing.use}
                    </Button>
                </div>
            </div>
        </div>
    );
};

/** Choose a drawing to lay under the plan and set its scale; with `existing`, set that one's scale again. */
export const DrawingDialog = ({
    open,
    existing,
    onOpenChange,
    onUse,
}: {
    open: boolean;
    existing: Underlay | null;
    onOpenChange: (open: boolean) => void;
    onUse: (drawing: ScaledDrawing) => void;
}) => {
    const { t } = useLanguage();
    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="flex h-[min(90dvh,52rem)] flex-col sm:max-w-5xl">
                <DialogHeader>
                    <DialogTitle>{t.drawing.title}</DialogTitle>
                    <DialogDescription>{t.drawing.description}</DialogDescription>
                </DialogHeader>
                {/* Mounted only while open, so every visit starts fresh. */}
                {open && <DrawingBody existing={existing} onUse={onUse} />}
            </DialogContent>
        </Dialog>
    );
};
