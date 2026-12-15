import { ImageUpload01Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useRef, useState } from 'react';

import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { useLanguage } from '@/context/LanguageContext';
import type { Underlay } from '@/hooks/use-underlay';
import { dist, type FloorPlan, formatLength, type Point } from '@shared/floor-plan';
import {
    ASSUMED_EXTERIOR_WALL_CM,
    type Detection,
    detectWalls,
    snapToWallFaces,
    toPlan,
    wallRect,
} from '@/lib/floor-plan-import';
import { cn } from '@/lib/utils';

/** Larger images are scaled down before detection; walls stay well above the minimum size. */
const MAX_ANALYSIS_PX = 3000;
/** The stored background is a downscaled JPEG so it fits comfortably in localStorage. */
const MAX_UNDERLAY_PX = 1600;
/** Measurement clicks snap to a wall face within this many screen pixels. */
const SNAP_SCREEN_PX = 10;

type Loaded = { detection: Detection; src: string };

const loadAndDetect = async (file: File): Promise<Loaded> => {
    const bitmap = await createImageBitmap(file);
    const k = Math.min(1, MAX_ANALYSIS_PX / Math.max(bitmap.width, bitmap.height));
    const width = Math.round(bitmap.width * k);
    const height = Math.round(bitmap.height * k);

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('2D canvas unavailable');
    // Transparent areas become white rather than black, so they are not read as walls.
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();
    const { data } = ctx.getImageData(0, 0, width, height);

    const k2 = Math.min(1, MAX_UNDERLAY_PX / Math.max(width, height));
    const small = document.createElement('canvas');
    small.width = Math.round(width * k2);
    small.height = Math.round(height * k2);
    small.getContext('2d')?.drawImage(canvas, 0, 0, small.width, small.height);
    const src = small.toDataURL('image/jpeg', 0.8);

    // Let the spinner paint before the (synchronous, ~0.3 s) detection runs.
    await new Promise((resolve) => setTimeout(resolve, 0));
    return { detection: detectWalls({ width, height, data }), src };
};

const formatMetres = (cm: number) => `${(cm / 100).toFixed(2)} m`;

const DropZone = ({ onFile, loading }: { onFile: (file: File) => void; loading: boolean }) => {
    const { t } = useLanguage();
    const inputRef = useRef<HTMLInputElement>(null);
    const [over, setOver] = useState(false);

    return (
        <div
            className={cn(
                'flex min-h-0 flex-1 flex-col items-center justify-center gap-3 rounded-3xl border-2 border-dashed border-border p-8 text-center transition-colors',
                over && 'border-brand bg-brand/5',
            )}
            onDragOver={(e) => {
                e.preventDefault();
                setOver(true);
            }}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => {
                e.preventDefault();
                setOver(false);
                const file = e.dataTransfer.files[0];
                if (file) onFile(file);
            }}
        >
            {loading ? (
                <>
                    <Spinner />
                    <p className="text-sm text-muted-foreground">{t.importer.analysing}</p>
                </>
            ) : (
                <>
                    <HugeiconsIcon icon={ImageUpload01Icon} size={32} className="text-muted-foreground" />
                    <p className="text-sm text-foreground">
                        {t.importer.drop}{' '}
                        <button
                            type="button"
                            className="font-medium text-brand-strong underline-offset-4 hover:underline dark:text-brand"
                            onClick={() => inputRef.current?.click()}
                        >
                            {t.importer.choose}
                        </button>
                    </p>
                    <p className="text-xs text-muted-foreground">{t.importer.formats}</p>
                </>
            )}
            <input
                ref={inputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) onFile(file);
                    e.target.value = '';
                }}
            />
        </div>
    );
};

/** `scaleGuessed`: no distance was measured, so the scale is only an estimate from the wall thickness. */
type OnImport = (
    imported: Pick<FloorPlan, 'walls' | 'openings'>,
    underlay: Underlay | null,
    scaleGuessed: boolean,
) => void;

const ImportBody = ({ onImport }: { onImport: OnImport }) => {
    const { t } = useLanguage();
    const [loaded, setLoaded] = useState<Loaded | null>(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [points, setPoints] = useState<Point[]>([]);
    const [hover, setHover] = useState<Point | null>(null);
    const [distanceText, setDistanceText] = useState('');
    const [keepUnderlay, setKeepUnderlay] = useState(true);
    // Image pixels per screen pixel in the preview, refreshed on pointer events.
    const [unit, setUnit] = useState(1);

    const onFile = async (file: File) => {
        setLoading(true);
        setError(null);
        try {
            const result = await loadAndDetect(file);
            setLoaded(result);
            setPoints([]);
            setDistanceText('');
            setUnit(Math.max(result.detection.width, result.detection.height) / 640);
            if (result.detection.walls.length === 0) setError(t.importer.errorNoWalls);
        } catch {
            setError(t.importer.errorRead);
        } finally {
            setLoading(false);
        }
    };

    if (!loaded || loaded.detection.walls.length === 0) {
        return (
            <>
                <DropZone onFile={onFile} loading={loading} />
                {error && <p className="text-sm text-destructive">{error}</p>}
            </>
        );
    }

    const { detection, src } = loaded;
    const measuredPx = points.length === 2 ? dist(points[0], points[1]) : 0;
    const metres = Number(distanceText.replace(',', '.'));
    const measured = measuredPx > 0 && Number.isFinite(metres) && metres > 0;
    const cmPerPx = measured ? (metres * 100) / measuredPx : ASSUMED_EXTERIOR_WALL_CM / detection.exteriorThickness;
    const planW = (detection.bounds.max.x - detection.bounds.min.x) * cmPerPx;
    const planH = (detection.bounds.max.y - detection.bounds.min.y) * cmPerPx;

    const toImage = (e: React.PointerEvent<SVGSVGElement>): Point | null => {
        const svg = e.currentTarget;
        const m = svg.getScreenCTM();
        if (!m) return null;
        const pt = svg.createSVGPoint();
        pt.x = e.clientX;
        pt.y = e.clientY;
        const p = pt.matrixTransform(m.inverse());
        const u = 1 / m.a;
        if (u !== unit) setUnit(u);
        return snapToWallFaces({ x: p.x, y: p.y }, detection.walls, SNAP_SCREEN_PX * u);
    };

    const doors = detection.openings.filter((o) => o.kind === 'door').length;
    const windows = detection.openings.length - doors;
    const lineEnd = points.length === 1 ? hover : points.length === 2 ? points[1] : null;
    const submit = () => {
        const { walls, openings, imageRect } = toPlan(detection, cmPerPx);
        onImport({ walls, openings }, keepUnderlay ? { src, ...imageRect } : null, !measured);
    };

    return (
        <div className="flex min-h-0 flex-1 flex-col gap-4 md:flex-row">
            <div className="relative min-h-64 flex-1 overflow-hidden rounded-3xl border border-border bg-white">
                <svg
                    viewBox={`0 0 ${detection.width} ${detection.height}`}
                    preserveAspectRatio="xMidYMid meet"
                    className="absolute inset-0 h-full w-full cursor-crosshair touch-none"
                    onPointerMove={(e) => setHover(toImage(e))}
                    onPointerLeave={() => setHover(null)}
                    onPointerDown={(e) => {
                        const p = toImage(e);
                        if (p) setPoints((cur) => (cur.length >= 2 ? [p] : [...cur, p]));
                    }}
                >
                    <image href={src} width={detection.width} height={detection.height} />
                    {detection.walls.map((w, i) => {
                        const r = wallRect(w);
                        return (
                            <rect
                                key={i}
                                x={r.x0}
                                y={r.y0}
                                width={r.x1 - r.x0}
                                height={r.y1 - r.y0}
                                fill="#2dd4bf"
                                fillOpacity={0.55}
                            />
                        );
                    })}
                    {detection.openings.map((o) => {
                        const w = detection.walls[o.wall];
                        const horizontal = w.a.y === w.b.y;
                        const c = horizontal ? w.a.y : w.a.x;
                        const half = w.thickness / 2 + 4 * unit;
                        return (
                            <rect
                                key={`${o.wall}-${o.from}`}
                                x={horizontal ? o.from : c - half}
                                y={horizontal ? c - half : o.from}
                                width={horizontal ? o.to - o.from : half * 2}
                                height={horizontal ? half * 2 : o.to - o.from}
                                fill={o.kind === 'door' ? '#f97316' : '#0ea5e9'}
                                fillOpacity={0.6}
                            />
                        );
                    })}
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
                            fill="#fff"
                            stroke="#0ea5e9"
                            strokeWidth={2 * unit}
                        />
                    ))}
                    {hover && points.length < 2 && (
                        <circle cx={hover.x} cy={hover.y} r={3 * unit} fill="#0ea5e9" pointerEvents="none" />
                    )}
                </svg>
            </div>

            <div className="flex w-full shrink-0 flex-col gap-4 md:w-64">
                <ul className="flex flex-col gap-0.5 text-sm text-foreground">
                    {[
                        { n: detection.walls.length, label: t.importer.wallsDetected, swatch: 'bg-[#2dd4bf]' },
                        { n: doors, label: t.importer.doorsDetected, swatch: 'bg-[#f97316]' },
                        { n: windows, label: t.importer.windowsDetected, swatch: 'bg-[#0ea5e9]' },
                    ].map(({ n, label, swatch }) => (
                        <li key={label} className="flex items-center gap-2">
                            <span className={cn('size-2.5 rounded-full', swatch)} />
                            <span className="font-semibold tabular-nums">{n}</span> {label}
                        </li>
                    ))}
                </ul>

                <div className="flex flex-col gap-2">
                    <h3 className="text-sm font-semibold text-foreground">{t.importer.scale}</h3>
                    <p className="text-xs text-muted-foreground">{t.importer.scaleHelp}</p>
                    <label htmlFor="import-distance" className="text-xs text-muted-foreground">
                        {t.importer.distance}
                        {measuredPx > 0 && <span className="tabular-nums"> · {Math.round(measuredPx)} px</span>}
                    </label>
                    <div className="relative">
                        <Input
                            id="import-distance"
                            inputMode="decimal"
                            placeholder="4.92"
                            value={distanceText}
                            onChange={(e) => setDistanceText(e.target.value)}
                            className="h-8 pr-8 tabular-nums"
                        />
                        <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-xs text-muted-foreground">
                            m
                        </span>
                    </div>
                    <p className={cn('text-xs', measured ? 'text-brand-strong' : 'text-muted-foreground')}>
                        {measured ? t.importer.scaleMeasured : t.importer.scaleEstimated}
                    </p>
                    {points.length > 0 && (
                        <Button variant="ghost" size="xs" className="self-start" onClick={() => setPoints([])}>
                            {t.importer.resetPoints}
                        </Button>
                    )}
                </div>

                <div className="text-sm">
                    <span className="text-muted-foreground">{t.importer.planSize}: </span>
                    <span className="font-medium tabular-nums text-foreground">
                        {formatMetres(planW)} × {formatMetres(planH)}
                    </span>
                    <span className="block text-xs text-muted-foreground tabular-nums">
                        {formatLength(detection.exteriorThickness * cmPerPx)} · {t.editor.thickness.toLowerCase()}
                    </span>
                </div>

                <label htmlFor="import-keep-underlay" className="flex items-center gap-2 text-sm text-foreground">
                    <Checkbox
                        id="import-keep-underlay"
                        checked={keepUnderlay}
                        onCheckedChange={(checked) => setKeepUnderlay(checked === true)}
                    />
                    {t.importer.keepUnderlay}
                </label>

                <div className="mt-auto flex flex-col gap-2">
                    <p className="text-xs text-muted-foreground">{t.importer.replaceNote}</p>
                    <div className="flex gap-2">
                        <Button variant="outline" className="flex-1" onClick={() => setLoaded(null)}>
                            {t.importer.otherFile}
                        </Button>
                        <Button className="flex-1" onClick={submit}>
                            {t.importer.import}
                        </Button>
                    </div>
                </div>
            </div>
        </div>
    );
};

/** Import walls from an image of a floor plan drawing. */
export const FloorPlanImportDialog = ({
    open,
    onOpenChange,
    onImport,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onImport: OnImport;
}) => {
    const { t } = useLanguage();

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="flex h-[min(90dvh,52rem)] flex-col sm:max-w-5xl">
                <DialogHeader>
                    <DialogTitle>{t.importer.title}</DialogTitle>
                    <DialogDescription>{t.importer.description}</DialogDescription>
                </DialogHeader>
                {/* Mounted only while open, so every visit starts fresh. */}
                {open && <ImportBody onImport={onImport} />}
            </DialogContent>
        </Dialog>
    );
};
