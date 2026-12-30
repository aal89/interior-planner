import {
    AiChat02Icon,
    CheckmarkCircle02Icon,
    InformationCircleIcon,
    Link01Icon,
    MoreVerticalIcon,
    Plug01Icon,
    SparklesIcon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';

import { FurnitureThumbnail } from '@/components/FurnitureSymbol';
import { ConfirmDeleteDialog } from '@/components/ProjectDialogs';
import { Button, buttonVariants } from '@/components/ui/button';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';
import { Switch } from '@/components/ui/switch';
import { Toggle } from '@/components/ui/toggle';
import { useLanguage } from '@/context/LanguageContext';
import {
    type CatalogItem,
    FURNITURE_CATEGORIES,
    type FurnitureCategory,
    type FurnitureShape,
    SHAPE_HEIGHT,
} from '@shared/furniture';
import { http } from '@/lib/http';
import { pieceSwatch, sourceUrl, type StudioPiece } from '@/lib/studio';
import type { HqModelInfo } from '@shared/furniture-models';
import { FINISHES, type Finish } from '@shared/materials';
import { cn } from '@/lib/utils';

/** What the form edits: a piece already in the library. */
type Draft = {
    id: string;
    name: string;
    category: FurnitureCategory;
    shape: FurnitureShape;
    width: string;
    depth: string;
    color: string;
    againstWall: boolean;
    material: string;
    /** Where it came from: a product link or words; empty when not known. */
    source: string;
    /** How its body is filled: a finish, its photo sample, or its plain colour. */
    look: Finish | 'photo' | 'plain';
    accentColor: string | null;
    /** The sample cut from its photo, for pieces made before the Studio moved to AI assistants. */
    photoSwatch: string | null;
    /** Its height as typed; empty for the usual height of its shape. */
    height: string;
    /** Its 3D model, made by an AI assistant (not edited here). */
    model: StudioPiece['model'];
    /** Its 3D HQ model's URL and what the server measured, uploaded here or by an AI assistant. */
    hqModel: string | null;
    hqInfo: HqModelInfo | null;
};

/** An AI assistant connected to the account (Settings › AI assistants). */
type Connection = { client_id: string; name: string };

const DEFAULT_COLOR = '#c8b8a4';

/** How often the library is fetched again, so pieces an assistant makes show up on their own. */
const REFRESH_MS = 10_000;

const toDraft = (p: StudioPiece): Draft => ({
    id: p.id,
    name: p.name,
    category: p.category,
    shape: p.shape,
    width: String(p.width),
    depth: String(p.depth),
    color: p.color ?? DEFAULT_COLOR,
    againstWall: p.against_wall,
    material: p.material,
    source: p.source ?? '',
    look: p.finish ?? (p.swatch ? 'photo' : 'plain'),
    accentColor: p.accent_color,
    photoSwatch: p.swatch,
    height: p.height === null ? '' : String(p.height),
    model: p.model,
    hqModel: p.hq_model_url,
    hqInfo: p.hq_model_info,
});

/** The draft as the server stores it: which of finish and photo sample it is drawn with. */
const lookFields = (d: Draft) => ({
    finish: d.look === 'photo' || d.look === 'plain' ? null : d.look,
    accent_color: d.look === 'photo' || d.look === 'plain' ? null : d.accentColor,
    swatch: d.look === 'photo' ? d.photoSwatch : null,
});

/** A size in cm as typed, or null when it is not one the server accepts. */
const cm = (text: string) => {
    const n = Math.round(Number(text));
    return Number.isFinite(n) && n >= 10 && n <= 1000 ? n : null;
};

/** A height in cm as typed: null for the usual height (empty), undefined when it is not one the server accepts. */
const heightCm = (text: string) => {
    if (!text.trim()) return null;
    const n = Math.round(Number(text));
    return Number.isFinite(n) && n >= 1 && n <= 400 ? n : undefined;
};

/** The 3D preview loads three.js only when the form opens. */
const FurniturePreview3D = lazy(() =>
    import('@/components/FloorPlan3D').then((m) => ({ default: m.FurniturePreview3D })),
);

const SHAPES: FurnitureShape[] = [
    'sofa',
    'cornerSofa',
    'armchair',
    'chair',
    'stool',
    'officeChair',
    'table',
    'roundTable',
    'ovalTable',
    'diningSet',
    'ovalDiningSet',
    'desk',
    'cabinet',
    'tallCabinet',
    'shelf',
    'tvCabinet',
    'wardrobe',
    'bed',
    'rug',
    'roundRug',
    'organicRug',
    'island',
    'sink',
    'hob',
    'fridge',
    'appliance',
    'washer',
    'heatPump',
    'boiler',
    'ventilationUnit',
    'toilet',
    'basin',
    'bathtub',
    'shower',
    'plant',
    'lamp',
    'piano',
    'basket',
    'roomDivider',
    'painting',
];

/**
 * The shared furniture library. New pieces come from the user's own AI assistant (the MCP tool
 * create_furniture), so the page explains how to connect one, and picks up new pieces as they arrive.
 */
export const Studio = () => {
    const { t } = useLanguage();
    const [pieces, setPieces] = useState<StudioPiece[] | null>(null);
    const [connections, setConnections] = useState<Connection[] | null>(null);
    const [onlyMine, setOnlyMine] = useState(false);
    const [draft, setDraft] = useState<Draft | null>(null);
    const [removing, setRemoving] = useState<StudioPiece | null>(null);

    const load = useCallback(
        async (quiet: boolean) => {
            const res = await http.get<StudioPiece[]>('/api/studio/furniture');
            if (res.ok) setPieces(res.data);
            else if (!quiet) {
                setPieces([]);
                toast.error(res.data.message ?? t.studio.loadError);
            }
        },
        [t],
    );

    useEffect(() => {
        void load(false);
        http.get<Connection[]>('/api/oauth/connections').then((res) => setConnections(res.ok ? res.data : []));
        // Pieces made in a chat arrive while the page is open: look again now and then, and on return.
        const again = () => document.visibilityState === 'visible' && void load(true);
        const timer = window.setInterval(again, REFRESH_MS);
        document.addEventListener('visibilitychange', again);
        return () => {
            window.clearInterval(timer);
            document.removeEventListener('visibilitychange', again);
        };
    }, [load]);

    const saved = (piece: StudioPiece) => {
        setPieces((list) => (list ?? []).map((p) => (p.id === piece.id ? piece : p)));
        setDraft(null);
    };

    /** A new or removed 3D HQ model: the piece changes in the library, and the form stays open. */
    const modelChanged = (id: string, hq: HqFields) => {
        setPieces((list) => (list ?? []).map((p) => (p.id === id ? { ...p, ...hq } : p)));
        setDraft((d) => d && { ...d, hqModel: hq.hq_model_url, hqInfo: hq.hq_model_info });
    };

    const remove = async (piece: StudioPiece) => {
        const res = await http.delete(`/api/studio/furniture/${piece.id}`);
        if (res.ok) setPieces((list) => list?.map((p) => (p.id === piece.id ? { ...p, deleted: true } : p)) ?? null);
        else toast.error(t.studio.removeError);
    };

    const listed = (pieces ?? []).filter((p) => !p.deleted && (!onlyMine || p.mine));

    return (
        <div className="mx-auto max-w-6xl">
            <div className="mb-6 max-w-2xl">
                <h1 className="text-xl font-semibold text-foreground">{t.studio.title}</h1>
                <p className="mt-1 text-sm text-muted-foreground">{t.studio.subtitle}</p>
            </div>

            {connections === null ? (
                <Skeleton className="mb-6 h-20 rounded-2xl" />
            ) : connections.length === 0 ? (
                <ConnectBanner />
            ) : (
                <ConnectedNote names={connections.map((c) => c.name)} />
            )}

            <HowItWorks />

            {draft && (
                <Composer
                    draft={draft}
                    setDraft={setDraft}
                    onCancel={() => setDraft(null)}
                    onSaved={saved}
                    onModelChanged={modelChanged}
                />
            )}

            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-foreground">{t.studio.library}</h2>
                <div className="flex gap-1" role="group">
                    {[false, true].map((mine) => (
                        <Toggle
                            key={String(mine)}
                            size="sm"
                            variant="outline"
                            pressed={onlyMine === mine}
                            onPressedChange={() => setOnlyMine(mine)}
                            className="h-7 px-2.5 text-xs aria-pressed:border-brand aria-pressed:bg-brand/15"
                        >
                            {mine ? t.studio.mine : t.studio.all}
                        </Toggle>
                    ))}
                </div>
            </div>
            <p className="mb-4 text-xs text-muted-foreground">{t.studio.inEditor}</p>

            {pieces === null ? (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    {[0, 1, 2, 3].map((i) => (
                        <Skeleton key={i} className="aspect-[4/5] rounded-2xl" />
                    ))}
                </div>
            ) : listed.length === 0 ? (
                <Empty className="border border-dashed border-border">
                    <EmptyHeader>
                        <EmptyMedia variant="icon">
                            <HugeiconsIcon icon={SparklesIcon} />
                        </EmptyMedia>
                        <EmptyTitle>{t.studio.emptyTitle}</EmptyTitle>
                        <EmptyDescription>{onlyMine ? t.studio.emptyMine : t.studio.emptyBody}</EmptyDescription>
                    </EmptyHeader>
                </Empty>
            ) : (
                <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    {listed.map((piece) => (
                        <PieceCard
                            key={piece.id}
                            piece={piece}
                            onEdit={() => setDraft(toDraft(piece))}
                            onRemove={() => setRemoving(piece)}
                        />
                    ))}
                </ul>
            )}

            <ConfirmDeleteDialog
                open={removing !== null}
                onOpenChange={(open) => !open && setRemoving(null)}
                title={t.studio.removeTitle}
                description={t.studio.removeBody.replace('{name}', removing?.name ?? '')}
                onConfirm={() => removing && remove(removing)}
            />
        </div>
    );
};

/** No assistant connected yet: nothing can be made until one is. */
const ConnectBanner = () => {
    const { t } = useLanguage();
    return (
        <div
            role="status"
            className="mb-6 flex flex-col gap-3 rounded-2xl border border-sky-300/70 bg-sky-50 p-4 sm:flex-row sm:items-center dark:border-sky-500/40 dark:bg-sky-500/10"
        >
            <HugeiconsIcon icon={InformationCircleIcon} size={22} className="shrink-0 text-sky-600 dark:text-sky-400" />
            <div className="min-w-0 flex-1">
                <p className="font-medium text-foreground">{t.studio.connectTitle}</p>
                <p className="mt-0.5 text-sm text-muted-foreground">{t.studio.connectBody}</p>
            </div>
            <Link
                to="/dashboard/settings"
                className={buttonVariants({ className: 'shrink-0 self-start sm:self-center' })}
            >
                <HugeiconsIcon icon={Plug01Icon} />
                {t.studio.connectAction}
            </Link>
        </div>
    );
};

/** An assistant is connected: say which, and that it is ready. */
const ConnectedNote = ({ names }: { names: string[] }) => {
    const { t } = useLanguage();
    return (
        <div className="mb-6 flex items-center gap-3 rounded-2xl border border-brand/50 bg-brand/8 px-4 py-3">
            <HugeiconsIcon
                icon={CheckmarkCircle02Icon}
                size={20}
                className="shrink-0 text-brand-strong dark:text-brand"
            />
            <p className="text-sm text-foreground">
                {t.studio.connectedAs.replace('{names}', [...new Set(names)].join(', '))}
            </p>
        </div>
    );
};

/** The three steps from a connected assistant to a piece in the library. */
const HowItWorks = () => {
    const { t } = useLanguage();
    const [copied, setCopied] = useState(false);
    const steps = [
        { icon: Plug01Icon, title: t.studio.step1Title, body: t.studio.step1Body },
        { icon: AiChat02Icon, title: t.studio.step2Title, body: t.studio.step2Body },
        { icon: SparklesIcon, title: t.studio.step3Title, body: t.studio.step3Body },
    ];
    return (
        <section className="mb-8">
            <h2 className="mb-3 text-base font-semibold text-foreground">{t.studio.howTitle}</h2>
            <ol className="grid gap-4 md:grid-cols-3">
                {steps.map((step, i) => (
                    <li key={step.title} className="flex flex-col gap-2 rounded-2xl border border-border bg-card p-4">
                        <div className="flex items-center gap-3">
                            <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-brand/12 text-brand-strong dark:text-brand">
                                <HugeiconsIcon icon={step.icon} size={18} />
                            </div>
                            <p className="font-medium text-foreground">
                                <span className="mr-1.5 text-muted-foreground tabular-nums">{i + 1}.</span>
                                {step.title}
                            </p>
                        </div>
                        <p className="text-sm text-muted-foreground">{step.body}</p>
                        {i === 1 && (
                            <div className="mt-auto flex items-start gap-2 rounded-lg bg-muted p-2.5">
                                <p className="flex-1 text-xs text-foreground italic">“{t.studio.examplePrompt}”</p>
                                <Button
                                    variant="ghost"
                                    size="sm"
                                    className="-my-1 h-6 shrink-0 px-2 text-xs"
                                    onClick={() => {
                                        void navigator.clipboard.writeText(t.studio.examplePrompt);
                                        setCopied(true);
                                        setTimeout(() => setCopied(false), 1500);
                                    }}
                                >
                                    {copied ? t.studio.copied : t.studio.copy}
                                </Button>
                            </div>
                        )}
                    </li>
                ))}
            </ol>
        </section>
    );
};

/** One piece in the library: its photo, how it looks on the plan, and who made it. */
const PieceCard = ({ piece, onEdit, onRemove }: { piece: StudioPiece; onEdit: () => void; onRemove: () => void }) => {
    const { t } = useLanguage();
    return (
        <li className="flex flex-col overflow-hidden rounded-2xl border border-border bg-card">
            <div className="relative aspect-[4/3] bg-muted">
                {piece.thumbnail ? (
                    <img src={piece.thumbnail} alt="" className="size-full object-contain" />
                ) : (
                    // Made without a photo: the plan symbol is the picture.
                    <FurnitureThumbnail
                        shape={piece.shape}
                        width={piece.width}
                        depth={piece.depth}
                        swatch={pieceSwatch(piece)}
                        color={piece.color ?? undefined}
                        className="size-full p-6"
                    />
                )}
                <div
                    className={cn(
                        'absolute right-2 bottom-2 rounded-lg border border-border bg-background/95 p-1 shadow-sm',
                        !piece.thumbnail && 'hidden',
                    )}
                >
                    <FurnitureThumbnail
                        shape={piece.shape}
                        width={piece.width}
                        depth={piece.depth}
                        swatch={pieceSwatch(piece)}
                        color={piece.color ?? undefined}
                        className="size-14"
                    />
                </div>
            </div>
            <div className="flex items-start gap-2 p-3">
                <div className="min-w-0 flex-1">
                    <p className="truncate font-medium text-foreground" title={piece.name}>
                        {piece.name}
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
                        {piece.width} × {piece.depth} cm · {t.studio.shapes[piece.shape]}
                        {piece.hq_model_url ? (
                            <span
                                className="ml-1.5 inline-flex items-center gap-0.5 rounded-md bg-foreground px-1.5 py-px text-[10px] font-semibold text-background"
                                title={t.studio.hasHq3d}
                            >
                                <HugeiconsIcon icon={SparklesIcon} className="size-2.5" />
                                3D HQ
                            </span>
                        ) : (
                            piece.model && (
                                <span
                                    className="ml-1.5 rounded-md bg-brand/15 px-1.5 py-px text-[10px] font-semibold text-foreground"
                                    title={t.studio.has3d}
                                >
                                    3D
                                </span>
                            )
                        )}
                    </p>
                    <p className="mt-0.5 truncate text-xs text-muted-foreground">
                        {piece.mine
                            ? t.studio.byYou
                            : piece.creator_name
                              ? t.studio.by.replace('{name}', piece.creator_name)
                              : t.studio.byUnknown}
                    </p>
                    {piece.source && <SourceLine source={piece.source} />}
                </div>
                {piece.can_edit && (
                    <DropdownMenu>
                        <DropdownMenuTrigger
                            render={
                                <Button
                                    variant="ghost"
                                    size="icon-sm"
                                    className="-mt-1 -mr-1"
                                    aria-label={t.studio.actions}
                                />
                            }
                        >
                            <HugeiconsIcon icon={MoreVerticalIcon} />
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-48">
                            <DropdownMenuItem onClick={onEdit}>{t.studio.edit}</DropdownMenuItem>
                            <DropdownMenuItem variant="destructive" onClick={onRemove}>
                                {t.studio.remove}
                            </DropdownMenuItem>
                        </DropdownMenuContent>
                    </DropdownMenu>
                )}
            </div>
        </li>
    );
};

/** The form to correct a piece in the library: its details, and a preview. */
const Composer = ({
    draft,
    setDraft,
    onCancel,
    onSaved,
    onModelChanged,
}: {
    draft: Draft;
    setDraft: (update: (d: Draft | null) => Draft | null) => void;
    onCancel: () => void;
    onSaved: (piece: StudioPiece) => void;
    onModelChanged: (id: string, hq: HqFields) => void;
}) => {
    const { t } = useLanguage();
    const [error, setError] = useState<string | null>(null);
    const [loading, setLoading] = useState(false);
    const set = (patch: Partial<Draft>) => setDraft((d) => d && { ...d, ...patch });
    const width = cm(draft.width);
    const depth = cm(draft.depth);
    // A photo sample is only offered to pieces that have one.
    const looks: Draft['look'][] = [...(draft.photoSwatch ? (['photo'] as const) : []), 'plain', ...FINISHES];
    const lookLabel = (l: Draft['look']) =>
        l === 'photo' ? t.studio.photoSample : l === 'plain' ? t.studio.plainColor : t.studio.finishes[l];
    const section = useRef<HTMLElement>(null);

    // Picked from the library below: bring the form into view.
    useEffect(() => {
        section.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, [draft.id]);

    const height = heightCm(draft.height);
    /** The draft as the catalogue would hold it, for the 3D preview. */
    const previewEntry: CatalogItem = {
        type: 'preview',
        category: draft.category,
        shape: draft.shape,
        width: width ?? 80,
        depth: depth ?? 50,
        againstWall: draft.againstWall,
        flat: ['rug', 'roundRug', 'organicRug'].includes(draft.shape),
        color: draft.color,
        ...(pieceSwatch({ ...lookFields(draft), color: draft.color })
            ? { swatch: pieceSwatch({ ...lookFields(draft), color: draft.color }) }
            : {}),
        ...(height ? { height } : {}),
        ...(draft.model ? { model: draft.model } : {}),
        ...(draft.hqModel ? { hqModel: draft.hqModel } : {}),
    };

    const save = async () => {
        if (!draft.name.trim() || width === null || depth === null || height === undefined) return;
        setLoading(true);
        setError(null);
        const fields = {
            name: draft.name.trim(),
            category: draft.category,
            shape: draft.shape,
            width,
            depth,
            color: draft.color,
            against_wall: draft.againstWall,
            material: draft.material.trim(),
            source: draft.source.trim() || null,
            ...lookFields(draft),
            height,
        };
        const res = await http.patch<StudioPiece>(`/api/studio/furniture/${draft.id}`, fields);
        setLoading(false);
        if (res.ok) onSaved(res.data);
        else setError(res.data.message ?? t.studio.saveError);
    };

    return (
        <section ref={section} className="mb-8 scroll-mt-4 rounded-2xl border border-border bg-card p-4 md:p-5">
            <h2 className="mb-4 text-base font-semibold text-foreground">{t.studio.editTitle}</h2>

            <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
                <div className="flex flex-col gap-3">
                    <div className="rounded-xl border border-border p-3">
                        <p className="mb-1 text-xs font-medium text-muted-foreground">{t.studio.preview}</p>
                        <FurnitureThumbnail
                            shape={draft.shape}
                            width={width ?? 80}
                            depth={depth ?? 50}
                            swatch={pieceSwatch({ ...lookFields(draft), color: draft.color })}
                            color={draft.color}
                            className="h-40 w-full"
                        />
                    </div>
                    <div className="rounded-xl border border-border p-3">
                        <p className="mb-1 text-xs font-medium text-muted-foreground">
                            {draft.hqModel
                                ? t.studio.preview3dHq
                                : draft.model
                                  ? t.studio.preview3dOwn
                                  : t.studio.preview3dShape}
                        </p>
                        <Suspense fallback={<div className="h-56" />}>
                            <FurniturePreview3D entry={previewEntry} className="h-56 w-full cursor-grab" />
                        </Suspense>
                        <HqModelPanel
                            pieceId={draft.id}
                            info={draft.hqInfo}
                            onChanged={(hq) => onModelChanged(draft.id, hq)}
                        />
                    </div>
                </div>

                <form
                    className="grid content-start gap-4 sm:grid-cols-2"
                    onSubmit={(e) => {
                        e.preventDefault();
                        save();
                    }}
                >
                    <Field label={t.studio.name} className="sm:col-span-2">
                        <Input
                            value={draft.name}
                            maxLength={80}
                            placeholder={t.studio.namePlaceholder}
                            onChange={(e) => set({ name: e.target.value })}
                        />
                    </Field>
                    <Field label={t.studio.shape}>
                        <Select
                            value={draft.shape}
                            items={SHAPES.map((s) => ({ value: s, label: t.studio.shapes[s] }))}
                            onValueChange={(v) => v && set({ shape: v as FurnitureShape })}
                        >
                            <SelectTrigger className="w-full">
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                {SHAPES.map((s) => (
                                    <SelectItem key={s} value={s}>
                                        {t.studio.shapes[s]}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </Field>
                    <Field label={t.studio.category}>
                        <Select
                            value={draft.category}
                            items={FURNITURE_CATEGORIES.map((c) => ({ value: c, label: t.furniture.categories[c] }))}
                            onValueChange={(v) => v && set({ category: v as FurnitureCategory })}
                        >
                            <SelectTrigger className="w-full">
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                {FURNITURE_CATEGORIES.map((c) => (
                                    <SelectItem key={c} value={c}>
                                        {t.furniture.categories[c]}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </Field>
                    <Field label={t.studio.width}>
                        <Input
                            type="number"
                            min={10}
                            max={1000}
                            value={draft.width}
                            aria-invalid={width === null}
                            onChange={(e) => set({ width: e.target.value })}
                        />
                    </Field>
                    <Field label={t.studio.depth}>
                        <Input
                            type="number"
                            min={10}
                            max={1000}
                            value={draft.depth}
                            aria-invalid={depth === null}
                            onChange={(e) => set({ depth: e.target.value })}
                        />
                    </Field>
                    <Field label={t.studio.height}>
                        <Input
                            type="number"
                            min={1}
                            max={400}
                            value={draft.height}
                            placeholder={String(draft.model?.height ?? SHAPE_HEIGHT[draft.shape])}
                            aria-invalid={height === undefined}
                            onChange={(e) => set({ height: e.target.value })}
                        />
                    </Field>
                    <Field label={t.studio.material}>
                        <Input
                            value={draft.material}
                            maxLength={80}
                            placeholder={t.studio.materialPlaceholder}
                            onChange={(e) => set({ material: e.target.value })}
                        />
                    </Field>
                    <Field label={t.studio.color}>
                        <div className="flex items-center gap-2">
                            <input
                                type="color"
                                value={draft.color}
                                onChange={(e) => set({ color: e.target.value })}
                                className="h-9 w-12 cursor-pointer rounded-md border border-input bg-transparent p-1"
                                aria-label={t.studio.color}
                            />
                            <span className="font-mono text-xs text-muted-foreground uppercase">{draft.color}</span>
                        </div>
                    </Field>
                    <Field label={t.studio.finish}>
                        <Select
                            value={draft.look}
                            items={looks.map((l) => ({ value: l, label: lookLabel(l) }))}
                            onValueChange={(v) => v && set({ look: v as Draft['look'] })}
                        >
                            <SelectTrigger className="w-full">
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                {looks.map((l) => (
                                    <SelectItem key={l} value={l}>
                                        {lookLabel(l)}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </Field>
                    {draft.look !== 'photo' && draft.look !== 'plain' && (
                        <Field label={t.studio.accent}>
                            <div className="flex items-center gap-2">
                                <input
                                    type="color"
                                    value={draft.accentColor ?? '#808080'}
                                    onChange={(e) => set({ accentColor: e.target.value })}
                                    className="h-9 w-12 cursor-pointer rounded-md border border-input bg-transparent p-1"
                                    aria-label={t.studio.accent}
                                />
                                {draft.accentColor ? (
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        size="sm"
                                        onClick={() => set({ accentColor: null })}
                                    >
                                        {t.studio.accentAuto}
                                    </Button>
                                ) : (
                                    <span className="text-xs text-muted-foreground">{t.studio.accentIsAuto}</span>
                                )}
                            </div>
                        </Field>
                    )}
                    <Field label={t.studio.source} className="sm:col-span-2">
                        <Input
                            value={draft.source}
                            maxLength={500}
                            placeholder={t.studio.sourcePlaceholder}
                            onChange={(e) => set({ source: e.target.value })}
                        />
                        <span className="text-xs text-muted-foreground">{t.studio.sourceHint}</span>
                    </Field>
                    <label className="flex items-start gap-3 sm:col-span-2">
                        <Switch checked={draft.againstWall} onCheckedChange={(on) => set({ againstWall: on })} />
                        <span>
                            <span className="block text-sm text-foreground">{t.studio.againstWall}</span>
                            <span className="block text-xs text-muted-foreground">{t.studio.againstWallHint}</span>
                        </span>
                    </label>

                    {error && <p className="text-sm text-destructive sm:col-span-2">{error}</p>}
                    <div className="flex justify-end gap-2 sm:col-span-2">
                        <Button type="button" variant="outline" onClick={onCancel}>
                            {t.studio.cancel}
                        </Button>
                        <Button
                            type="submit"
                            disabled={loading || !draft.name.trim() || width === null || depth === null}
                        >
                            {loading ? t.studio.saving : t.studio.saveChanges}
                        </Button>
                    </div>
                </form>
            </div>
        </section>
    );
};

/** Where a piece came from: a link to the product page, or the words its maker gave. */
const SourceLine = ({ source }: { source: string }) => {
    const { t } = useLanguage();
    const url = sourceUrl(source);
    return (
        <p className="mt-0.5 flex min-w-0 items-center gap-1 text-xs text-muted-foreground" title={source}>
            <HugeiconsIcon icon={Link01Icon} className="size-3 shrink-0" aria-label={t.studio.source} />
            {url ? (
                <a
                    href={url.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="truncate underline underline-offset-2 hover:text-foreground"
                >
                    {url.hostname.replace(/^www\./, '')}
                </a>
            ) : (
                <span className="truncate">{source}</span>
            )}
        </p>
    );
};

const Field = ({ label, className, children }: { label: string; className?: string; children: React.ReactNode }) => (
    <label className={cn('flex flex-col gap-1.5', className)}>
        <span className="text-sm font-medium text-foreground">{label}</span>
        {children}
    </label>
);

const MB = 1024 * 1024;

type HqFields = Pick<StudioPiece, 'hq_model_url' | 'hq_model_info'>;

/**
 * A piece's 3D HQ model in the edit form: upload a .glb (when the AI assistant could not upload it
 * itself and gave the file instead), replace it, or remove it.
 */
const HqModelPanel = ({
    pieceId,
    info,
    onChanged,
}: {
    pieceId: string;
    info: HqModelInfo | null;
    onChanged: (hq: HqFields) => void;
}) => {
    const { t } = useLanguage();
    const input = useRef<HTMLInputElement>(null);
    const [busy, setBusy] = useState(false);
    const [confirming, setConfirming] = useState(false);

    const upload = async (file: File) => {
        if (file.size > 15 * MB) {
            toast.error(t.studio.hqTooLarge);
            return;
        }
        setBusy(true);
        const res = await http.upload<{ piece: StudioPiece; warnings: string[] }>(
            `/api/studio/furniture/${pieceId}/hq-model`,
            file,
        );
        setBusy(false);
        if (!res.ok) {
            toast.error(res.data.message ?? t.studio.hqUploadError);
            return;
        }
        onChanged({ hq_model_url: res.data.piece.hq_model_url, hq_model_info: res.data.piece.hq_model_info });
        if (res.data.warnings.length) toast.warning(t.studio.hqUploaded, { description: res.data.warnings.join(' ') });
        else toast.success(t.studio.hqUploaded);
    };

    const remove = async () => {
        setBusy(true);
        const res = await http.delete(`/api/studio/furniture/${pieceId}/hq-model`);
        setBusy(false);
        if (res.ok) onChanged({ hq_model_url: null, hq_model_info: null });
        else toast.error(t.studio.hqRemoveError);
    };

    return (
        <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-border pt-2 text-xs">
            <input
                ref={input}
                type="file"
                accept=".glb,model/gltf-binary"
                className="hidden"
                onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (file) upload(file);
                }}
            />
            <p className="min-w-0 flex-1 text-muted-foreground">
                {info ? (
                    <>
                        <span className="font-medium text-foreground">3D HQ</span> ·{' '}
                        {t.studio.hqDetails(
                            info.triangles.toLocaleString(),
                            info.bytes < MB
                                ? `${Math.max(1, Math.round(info.bytes / 1024))} KB`
                                : `${(info.bytes / MB).toFixed(1)} MB`,
                        )}
                    </>
                ) : (
                    t.studio.hqNone
                )}
            </p>
            <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => input.current?.click()}>
                {busy ? <Spinner /> : null}
                {info ? t.studio.hqReplace : t.studio.hqUpload}
            </Button>
            {info && (
                <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setConfirming(true)}>
                    {t.studio.hqRemove}
                </Button>
            )}
            <ConfirmDeleteDialog
                open={confirming}
                onOpenChange={setConfirming}
                title={t.studio.hqRemoveTitle}
                description={t.studio.hqRemoveBody}
                onConfirm={remove}
            />
        </div>
    );
};
