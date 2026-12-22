import { Delete02Icon, ImageUpload01Icon, PrinterIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';

import { DEFAULT_PAINT } from '@/components/FillPalette';
import { FloorPlanCanvas, sheetScale } from '@/components/FloorPlanCanvas';
import { furnitureName } from '@/components/FurnitureLibrary';
import { ItemTable } from '@/components/ItemListDialog';
import { PrintArea, printPage } from '@/components/PrintArea';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { useLanguage } from '@/context/LanguageContext';
import type { MarkerStyle } from '@/hooks/use-marker-style';
import type { ShadowStyle } from '@/hooks/use-shadow-style';
import { readLogo, type SheetSettings } from '@/hooks/use-sheet-settings';
import type { SketchStyle } from '@/hooks/use-sketch-style';
import type { SunStyle } from '@/hooks/use-sun-style';
import type { OverheadMode } from '@shared/drawing-styles';
import { type FloorPlan, PAPER_SCALES } from '@shared/floor-plan';
import { itemList } from '@/lib/item-list';

// three.js only loads when a sheet has a 3D page.
const Snapshot3D = lazy(() => import('@/components/FloorPlan3D').then((m) => ({ default: m.Snapshot3D })));

/** A3 landscape, in mm and in CSS px (96 per inch). */
const PAGE_MM = { w: 420, h: 297 };
const PX_PER_MM = 96 / 25.4;
/** The page's margin and the height of its title block, in mm. */
const MARGIN_MM = 10;
const TITLE_BLOCK_MM = 34;
/** The box the plan is drawn in, in CSS px: the page less its margins, frame and title block. */
const PLAN_BOX_PX = {
    w: (PAGE_MM.w - 2 * MARGIN_MM) * PX_PER_MM - 2,
    h: (PAGE_MM.h - 1 - 2 * MARGIN_MM - TITLE_BLOCK_MM) * PX_PER_MM - 3,
};

/** The paper scale (50 for 1:50) the plan is printed at on the sheet. */
const planScale = (plan: FloorPlan, look: SheetLook) => sheetScale(plan, look.rotation, PLAN_BOX_PX.w, PLAN_BOX_PX.h);

/** A scale bar 100 mm long, in five black and white blocks, with its length in metres. */
const ScaleBar = ({ denominator }: { denominator: number }) => {
    const metres = denominator / 10;
    const blocks = 5;
    return (
        <div className="absolute" style={{ left: '5mm', bottom: '5mm' }}>
            <div className="flex border border-black" style={{ width: '100mm', height: '1.6mm' }}>
                {Array.from({ length: blocks }, (_, i) => (
                    <div key={i} className={i % 2 === 0 ? 'flex-1 bg-black' : 'flex-1 bg-white'} />
                ))}
            </div>
            <div className="relative text-[7pt] leading-none" style={{ width: '100mm', height: '3.5mm' }}>
                {[0, metres / 2, metres].map((m, i) => (
                    <span
                        key={m}
                        className="absolute whitespace-nowrap"
                        style={{
                            top: '1mm',
                            left: `${(m / metres) * 100}%`,
                            transform: i === 0 ? undefined : i === 1 ? 'translateX(-50%)' : 'translateX(-100%)',
                        }}
                    >
                        {i === 2 ? `${m} m` : m}
                    </span>
                ))}
            </div>
        </div>
    );
};

/** How the plan is drawn on the sheet: the editor's look, without its tools. */
export type SheetLook = {
    sketch: SketchStyle;
    shadow: ShadowStyle;
    sun: SunStyle;
    marker: MarkerStyle;
    detail: boolean;
    overhead: OverheadMode;
    rotation: number;
    /** The 3D page stands the house in its garden. */
    garden: boolean;
};

const noop = () => {};

/** The plan as a still picture filling its box. */
const PlanPicture = ({
    plan,
    look,
    dimensions,
    scale,
}: {
    plan: FloorPlan;
    look: SheetLook;
    dimensions: boolean;
    /** Paper scale, 50 for 1:50. */
    scale: number;
}) => (
    <FloorPlanCanvas
        plan={plan}
        onCommit={noop}
        tool="select"
        snap={false}
        thickness={10}
        openingWidth={90}
        selection={null}
        onSelect={noop}
        underlay={null}
        fitRequest={0}
        rotation={look.rotation}
        placing={null}
        onPlaced={noop}
        noteColor="pencil"
        smoothNotes={false}
        onSmoothNotesChange={noop}
        sketch={look.sketch}
        shadow={look.shadow}
        sun={look.sun}
        marker={look.marker}
        detail={look.detail}
        overhead={look.overhead}
        paint={DEFAULT_PAINT}
        presentation={{ dimensions, scale }}
    />
);

/** One framed A3 page with a title block along the bottom. */
const Page = ({
    settings,
    date,
    subtitle,
    children,
}: {
    settings: SheetSettings;
    date: string;
    subtitle: string;
    children: React.ReactNode;
}) => {
    const { t } = useLanguage();
    const rows: [string, string][] = [
        [t.sheet.fields.client, settings.client],
        [t.sheet.fields.address, settings.address],
        [t.sheet.fields.designer, settings.designer],
        [t.sheet.fields.date, date],
    ];
    return (
        <div
            className="sheet-page box-border overflow-hidden bg-white text-black"
            style={{ width: `${PAGE_MM.w}mm`, height: `${PAGE_MM.h - 1}mm`, padding: `${MARGIN_MM}mm` }}
        >
            <div className="flex h-full flex-col border border-black">
                <div className="relative min-h-0 flex-1">{children}</div>
                <div className="flex border-t border-black" style={{ height: `${TITLE_BLOCK_MM}mm` }}>
                    <div
                        className="min-w-0 flex-1 overflow-hidden whitespace-pre-line text-[9pt] leading-snug"
                        style={{ padding: '4mm' }}
                    >
                        {settings.remarks}
                    </div>
                    <div className="flex border-l border-black" style={{ width: '135mm' }}>
                        {settings.logo && (
                            <div
                                className="flex items-center justify-center border-r border-black"
                                style={{ width: '42mm', padding: '3mm' }}
                            >
                                <img src={settings.logo} alt="" className="max-h-full max-w-full object-contain" />
                            </div>
                        )}
                        <div className="flex min-w-0 flex-1 flex-col justify-between" style={{ padding: '3mm 4mm' }}>
                            <div>
                                <div className="truncate text-[14pt] leading-tight font-semibold">
                                    {settings.project || t.sheet.untitled}
                                </div>
                                <div className="text-[9pt] text-neutral-600">{subtitle}</div>
                            </div>
                            <dl className="grid grid-cols-[auto_1fr] gap-x-3 text-[8.5pt] leading-snug">
                                {rows
                                    .filter(([, value]) => value.trim())
                                    .map(([label, value]) => (
                                        <div key={label} className="contents">
                                            <dt className="text-neutral-500">{label}</dt>
                                            <dd className="truncate">{value}</dd>
                                        </div>
                                    ))}
                            </dl>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
};

/** The 3D page's picture is drawn this many times the size of its box, sharp enough to print. */
const PICTURE_SCALE = 1.5;

/** How many pages the sheet has: the plan, and the 3D view and item list when asked for. */
const pageCount = (plan: FloorPlan, settings: SheetSettings) =>
    1 + (settings.view3d ? 1 : 0) + (settings.itemList && plan.furniture.length > 0 ? 1 : 0);

/** The sheet's pages: the plan, then the 3D view and the item list if asked for. */
const SheetPages = ({
    plan,
    look,
    settings,
    picture,
}: {
    plan: FloorPlan;
    look: SheetLook;
    settings: SheetSettings;
    /** The 3D page's picture, once drawn. */
    picture: string | null;
}) => {
    const { t, lang: language } = useLanguage();
    const date = settings.date.trim() || new Date().toLocaleDateString(language, { dateStyle: 'long' });
    const rows = itemList(plan, (type) => furnitureName(t, type));
    const scale = planScale(plan, look);
    return (
        <>
            <Page settings={settings} date={date} subtitle={`${t.sheet.planSubtitle} · ${t.sheet.scale(scale)}`}>
                <PlanPicture plan={plan} look={look} dimensions={settings.dimensions} scale={scale} />
                <ScaleBar denominator={scale} />
            </Page>
            {settings.view3d && (
                <Page settings={settings} date={date} subtitle={t.sheet.view3dSubtitle}>
                    {picture ? (
                        <img src={picture} alt="" className="absolute inset-0 size-full object-cover" />
                    ) : (
                        <div className="flex h-full items-center justify-center text-[10pt] text-neutral-500">
                            {t.sheet.view3dRendering}
                        </div>
                    )}
                </Page>
            )}
            {settings.itemList && rows.length > 0 && (
                <Page settings={settings} date={date} subtitle={t.list.title}>
                    <div className="h-full overflow-hidden" style={{ padding: '8mm' }}>
                        <ItemTable rows={rows} paper />
                    </div>
                </Page>
            )}
        </>
    );
};

/** Scales its fixed-size content down to fit the width it is given. */
const Fit = ({ width, height, children }: { width: number; height: number; children: React.ReactNode }) => {
    const ref = useRef<HTMLDivElement>(null);
    const [scale, setScale] = useState(0.4);
    useEffect(() => {
        const el = ref.current;
        if (!el) return;
        const observer = new ResizeObserver(([entry]) => setScale(entry.contentRect.width / width));
        observer.observe(el);
        return () => observer.disconnect();
    }, [width]);
    return (
        <div ref={ref} className="w-full">
            <div style={{ height: height * scale }} className="overflow-hidden">
                <div style={{ width, transform: `scale(${scale})`, transformOrigin: 'top left' }}>{children}</div>
            </div>
        </div>
    );
};

const Field = ({
    id,
    label,
    value,
    placeholder,
    onChange,
}: {
    id: string;
    label: string;
    value: string;
    placeholder?: string;
    onChange: (value: string) => void;
}) => (
    <div>
        <label htmlFor={id} className="mb-1 block text-xs text-muted-foreground">
            {label}
        </label>
        <Input
            id={id}
            value={value}
            placeholder={placeholder}
            onChange={(e) => onChange(e.target.value)}
            className="h-8"
        />
    </div>
);

/** The plan on an A3 sheet with a title block, to check, print or save as PDF. */
export const PresentationDialog = ({
    open,
    onOpenChange,
    plan,
    look,
    settings,
    onSettingsChange,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    plan: FloorPlan;
    look: SheetLook;
    settings: SheetSettings;
    onSettingsChange: (patch: Partial<SheetSettings>) => void;
}) => {
    const { t, lang: language } = useLanguage();
    const fileRef = useRef<HTMLInputElement>(null);
    const pageW = PAGE_MM.w * PX_PER_MM;
    const pageH = PAGE_MM.h * PX_PER_MM;
    const pages = pageCount(plan, settings);
    const scale = planScale(plan, look);
    const [picture, setPicture] = useState<string | null>(null);
    // A new view is drawn afresh: the old picture would show the wrong one meanwhile.
    const [prevCamera, setPrevCamera] = useState(settings.camera3d);
    if (prevCamera !== settings.camera3d) {
        setPrevCamera(settings.camera3d);
        setPicture(null);
    }

    const uploadLogo = async (file: File | undefined) => {
        if (!file) return;
        try {
            onSettingsChange({ logo: await readLogo(file) });
        } catch {
            toast.error(t.sheet.logoError);
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="flex h-[min(92dvh,56rem)] flex-col sm:max-w-6xl">
                <DialogHeader>
                    <DialogTitle>{t.sheet.title}</DialogTitle>
                    <DialogDescription>{t.sheet.description}</DialogDescription>
                </DialogHeader>
                <div className="flex min-h-0 flex-1 gap-5">
                    <div className="flex w-64 shrink-0 flex-col gap-2.5 overflow-y-auto pr-1">
                        <Field
                            id="sheet-project"
                            label={t.sheet.fields.project}
                            value={settings.project}
                            placeholder={t.sheet.untitled}
                            onChange={(project) => onSettingsChange({ project })}
                        />
                        <Field
                            id="sheet-client"
                            label={t.sheet.fields.client}
                            value={settings.client}
                            onChange={(client) => onSettingsChange({ client })}
                        />
                        <Field
                            id="sheet-address"
                            label={t.sheet.fields.address}
                            value={settings.address}
                            onChange={(address) => onSettingsChange({ address })}
                        />
                        <Field
                            id="sheet-designer"
                            label={t.sheet.fields.designer}
                            value={settings.designer}
                            onChange={(designer) => onSettingsChange({ designer })}
                        />
                        <Field
                            id="sheet-date"
                            label={t.sheet.fields.date}
                            value={settings.date}
                            placeholder={new Date().toLocaleDateString(language, { dateStyle: 'long' })}
                            onChange={(date) => onSettingsChange({ date })}
                        />
                        <div>
                            <label htmlFor="sheet-remarks" className="mb-1 block text-xs text-muted-foreground">
                                {t.sheet.fields.remarks}
                            </label>
                            <Textarea
                                id="sheet-remarks"
                                value={settings.remarks}
                                rows={3}
                                placeholder={t.sheet.remarksPlaceholder}
                                onChange={(e) => onSettingsChange({ remarks: e.target.value })}
                                className="text-sm"
                            />
                        </div>
                        <div>
                            <span className="mb-1 block text-xs text-muted-foreground">{t.sheet.fields.logo}</span>
                            <div className="flex gap-1.5">
                                <Button
                                    variant="outline"
                                    size="sm"
                                    className="flex-1"
                                    onClick={() => fileRef.current?.click()}
                                >
                                    <HugeiconsIcon icon={ImageUpload01Icon} data-icon="inline-start" />
                                    {settings.logo ? t.sheet.replaceLogo : t.sheet.uploadLogo}
                                </Button>
                                {settings.logo && (
                                    <Button
                                        variant="ghost"
                                        size="icon-sm"
                                        aria-label={t.sheet.removeLogo}
                                        onClick={() => onSettingsChange({ logo: null })}
                                    >
                                        <HugeiconsIcon icon={Delete02Icon} />
                                    </Button>
                                )}
                            </div>
                            <input
                                ref={fileRef}
                                type="file"
                                accept="image/*"
                                className="hidden"
                                onChange={(e) => {
                                    void uploadLogo(e.target.files?.[0]);
                                    e.target.value = '';
                                }}
                            />
                        </div>
                        <label className="flex items-center justify-between gap-2 text-sm">
                            {t.sheet.dimensions}
                            <Switch
                                checked={settings.dimensions}
                                onCheckedChange={(dimensions) => onSettingsChange({ dimensions })}
                            />
                        </label>
                        <label className="flex items-center justify-between gap-2 text-sm">
                            {t.sheet.view3d}
                            <Switch
                                checked={settings.view3d}
                                onCheckedChange={(view3d) => onSettingsChange({ view3d })}
                            />
                        </label>
                        {settings.view3d && (
                            <p className="text-[11px] text-muted-foreground">
                                {settings.camera3d ? t.sheet.view3dChosen : t.sheet.view3dDefault}
                                {settings.camera3d && (
                                    <>
                                        {' '}
                                        <button
                                            type="button"
                                            className="font-medium text-foreground underline underline-offset-2"
                                            onClick={() => onSettingsChange({ camera3d: null })}
                                        >
                                            {t.sheet.view3dReset}
                                        </button>
                                    </>
                                )}
                            </p>
                        )}
                        <label className="flex items-center justify-between gap-2 text-sm">
                            {t.sheet.itemList}
                            <Switch
                                checked={settings.itemList}
                                onCheckedChange={(itemList) => onSettingsChange({ itemList })}
                            />
                        </label>
                        <Button className="mt-1" onClick={() => printPage('A3 landscape')}>
                            <HugeiconsIcon icon={PrinterIcon} data-icon="inline-start" />
                            {t.sheet.print}
                        </Button>
                        <p className="text-[11px] text-muted-foreground">{t.sheet.printHint}</p>
                        <p className="text-[11px] text-muted-foreground">
                            <span className="font-medium text-foreground">{t.sheet.scale(scale)}.</span>{' '}
                            {t.sheet.scaleHint}
                        </p>
                        {scale !== PAPER_SCALES[0] && (
                            <p className="rounded-md bg-amber-500/10 px-2 py-1.5 text-[11px] text-amber-800 dark:text-amber-300">
                                {t.sheet.scaleTooBig(scale)}
                            </p>
                        )}
                    </div>
                    <div className="min-w-0 flex-1 overflow-y-auto rounded-2xl bg-muted/40 p-4">
                        <p className="mb-2 text-xs text-muted-foreground">
                            {t.sheet.pages.replace('{count}', String(pages))}
                        </p>
                        <Fit width={pageW} height={pageH * pages + 16 * (pages - 1)}>
                            <div className="flex flex-col gap-4 [&_.sheet-page]:shadow-md">
                                <SheetPages plan={plan} look={look} settings={settings} picture={picture} />
                            </div>
                        </Fit>
                    </div>
                </div>
                {open && (
                    <PrintArea width={`${PAGE_MM.w}mm`}>
                        <div className="[&_.sheet-page]:break-after-page [&_.sheet-page:last-child]:break-after-auto">
                            <SheetPages plan={plan} look={look} settings={settings} picture={picture} />
                        </div>
                    </PrintArea>
                )}
                {open && settings.view3d && (
                    <Suspense fallback={null}>
                        <Snapshot3D
                            plan={plan}
                            rotation={look.rotation}
                            sun={look.sun}
                            garden={look.garden}
                            camera={settings.camera3d}
                            width={Math.round(PLAN_BOX_PX.w * PICTURE_SCALE)}
                            height={Math.round(PLAN_BOX_PX.h * PICTURE_SCALE)}
                            onPicture={setPicture}
                        />
                    </Suspense>
                )}
            </DialogContent>
        </Dialog>
    );
};
