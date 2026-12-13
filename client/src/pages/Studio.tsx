import { ImageUpload01Icon, MoreVerticalIcon, SparklesIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';

import { FurnitureThumbnail } from '@/components/FurnitureSymbol';
import { ConfirmDeleteDialog } from '@/components/ProjectDialogs';
import { Button } from '@/components/ui/button';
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
import { FURNITURE_CATEGORIES, type FurnitureCategory, type FurnitureShape } from '@shared/furniture';
import { http } from '@/lib/http';
import {
    cutSwatch,
    DEFAULT_SWATCH,
    preparePhoto,
    type StudioPiece,
    type StudioSuggestion,
    type SwatchBox,
} from '@/lib/studio';
import { cn } from '@/lib/utils';

/** What the form edits: a new piece from a photo, or one already in the library. */
type Draft = {
    /** Set when editing a piece in the library. */
    id?: string;
    name: string;
    category: FurnitureCategory;
    shape: FurnitureShape;
    width: string;
    depth: string;
    color: string;
    againstWall: boolean;
    material: string;
    /** The material sample tiled as its fill, or null to draw it in its colour. */
    swatch: string | null;
};

/** A new piece's photo, its thumbnail, and where its material sample is cut from. */
type Photo = { photo: string; thumbnail: string; box: SwatchBox; aspect: number };

type Status = 'analysing' | 'analysed' | 'manual' | 'not-furniture';

const BLANK: Draft = {
    name: '',
    category: 'living',
    shape: 'cabinet',
    width: '80',
    depth: '50',
    color: '#c8b8a4',
    againstWall: false,
    material: '',
    swatch: null,
};

const toDraft = (p: StudioPiece): Draft => ({
    id: p.id,
    name: p.name,
    category: p.category,
    shape: p.shape,
    width: String(p.width),
    depth: String(p.depth),
    color: p.color ?? BLANK.color,
    againstWall: p.against_wall,
    material: p.material,
    swatch: p.swatch,
});

/** A size in cm as typed, or null when it is not one the server accepts. */
const cm = (text: string) => {
    const n = Math.round(Number(text));
    return Number.isFinite(n) && n >= 10 && n <= 1000 ? n : null;
};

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
    'toilet',
    'basin',
    'bathtub',
    'shower',
    'plant',
    'lamp',
    'piano',
];

/** Furniture made from photos, shared by everyone: make a new piece, browse and edit the library. */
export const Studio = () => {
    const { t } = useLanguage();
    const [pieces, setPieces] = useState<StudioPiece[] | null>(null);
    const [onlyMine, setOnlyMine] = useState(false);
    const [draft, setDraft] = useState<Draft | null>(null);
    const [photo, setPhoto] = useState<Photo | null>(null);
    const [status, setStatus] = useState<Status>('manual');
    const [removing, setRemoving] = useState<StudioPiece | null>(null);
    const [dragOver, setDragOver] = useState(false);
    const fileInput = useRef<HTMLInputElement>(null);
    // Each upload gets a number, so an analysis that comes back after a newer upload is ignored.
    const upload = useRef(0);

    useEffect(() => {
        http.get<StudioPiece[]>('/api/studio/furniture').then((res) => {
            if (res.ok) setPieces(res.data);
            else {
                setPieces([]);
                toast.error(res.data.message ?? t.studio.loadError);
            }
        });
    }, [t]);

    const close = () => {
        upload.current++;
        setDraft(null);
        setPhoto(null);
    };

    const startFromFile = async (file: File) => {
        const n = ++upload.current;
        let prepared: { photo: string; thumbnail: string };
        try {
            prepared = await preparePhoto(file);
        } catch {
            toast.error(t.studio.unreadable);
            return;
        }
        const aspect = await new Promise<number>((resolve) => {
            const img = new Image();
            img.onload = () => resolve(img.naturalWidth / img.naturalHeight || 1);
            img.onerror = () => resolve(1);
            img.src = prepared.thumbnail;
        });
        if (n !== upload.current) return;
        setPhoto({ ...prepared, box: DEFAULT_SWATCH, aspect });
        setDraft({ ...BLANK });
        setStatus('analysing');

        const res = await http.post<StudioSuggestion>('/api/studio/analyze', { image: prepared.photo });
        if (n !== upload.current) return;
        const box = res.ok ? res.data.swatch : DEFAULT_SWATCH;
        const swatch = await cutSwatch(prepared.photo, box).catch(() => null);
        if (n !== upload.current) return;
        setPhoto({ ...prepared, box, aspect });
        if (res.ok) {
            const s = res.data;
            setDraft({
                name: s.name,
                category: s.category,
                shape: s.shape,
                width: String(s.width),
                depth: String(s.depth),
                color: s.color,
                againstWall: s.against_wall,
                material: s.material,
                swatch,
            });
            setStatus('analysed');
        } else {
            setDraft((d) => d && { ...d, swatch });
            setStatus((res.data as { reason?: string }).reason === 'not-furniture' ? 'not-furniture' : 'manual');
        }
    };

    const pickSwatch = async (box: SwatchBox) => {
        if (!photo) return;
        setPhoto({ ...photo, box });
        const swatch = await cutSwatch(photo.photo, box).catch(() => null);
        setDraft((d) => d && { ...d, swatch });
    };

    const saved = (piece: StudioPiece) => {
        setPieces((list) => {
            const rest = (list ?? []).filter((p) => p.id !== piece.id);
            return draft?.id ? (list ?? []).map((p) => (p.id === piece.id ? piece : p)) : [piece, ...rest];
        });
        close();
    };

    const remove = async (piece: StudioPiece) => {
        const res = await http.delete(`/api/studio/furniture/${piece.id}`);
        if (res.ok) setPieces((list) => list?.map((p) => (p.id === piece.id ? { ...p, deleted: true } : p)) ?? null);
        else toast.error(t.studio.removeError);
    };

    const listed = (pieces ?? []).filter((p) => !p.deleted && (!onlyMine || p.mine));

    return (
        <div className="mx-auto max-w-6xl">
            <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
                <div className="max-w-2xl">
                    <h1 className="text-xl font-semibold text-foreground">{t.studio.title}</h1>
                    <p className="mt-1 text-sm text-muted-foreground">{t.studio.subtitle}</p>
                </div>
                {draft === null && (
                    <Button onClick={() => fileInput.current?.click()}>
                        <HugeiconsIcon icon={ImageUpload01Icon} />
                        {t.studio.upload}
                    </Button>
                )}
                <input
                    ref={fileInput}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (file) startFromFile(file);
                    }}
                />
            </div>

            {draft ? (
                <Composer
                    draft={draft}
                    setDraft={setDraft}
                    photo={photo}
                    status={draft.id ? null : status}
                    onPickSwatch={pickSwatch}
                    onCancel={close}
                    onSaved={saved}
                />
            ) : (
                <button
                    type="button"
                    onClick={() => fileInput.current?.click()}
                    onDragOver={(e) => {
                        e.preventDefault();
                        setDragOver(true);
                    }}
                    onDragLeave={() => setDragOver(false)}
                    onDrop={(e) => {
                        e.preventDefault();
                        setDragOver(false);
                        const file = e.dataTransfer.files[0];
                        if (file) startFromFile(file);
                    }}
                    className={cn(
                        'mb-8 flex w-full flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-border px-6 py-10 text-center transition-colors hover:border-[#2dd4bf]/60 hover:bg-[#2dd4bf]/5',
                        dragOver && 'border-[#2dd4bf] bg-[#2dd4bf]/10',
                    )}
                >
                    <div className="flex size-11 items-center justify-center rounded-xl bg-[#2dd4bf]/12 text-[#0d9488] dark:text-[#2dd4bf]">
                        <HugeiconsIcon icon={ImageUpload01Icon} size={22} />
                    </div>
                    <span className="font-medium text-foreground">{t.studio.dropHere}</span>
                    <span className="max-w-md text-sm text-muted-foreground">{t.studio.uploadHint}</span>
                </button>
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
                            className="h-7 px-2.5 text-xs aria-pressed:border-[#2dd4bf] aria-pressed:bg-[#2dd4bf]/15"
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
                            onEdit={() => {
                                upload.current++;
                                setPhoto(null);
                                setDraft(toDraft(piece));
                                window.scrollTo({ top: 0, behavior: 'smooth' });
                            }}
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
                        swatch={piece.swatch ?? undefined}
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
                        swatch={piece.swatch ?? undefined}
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
                    </p>
                    <p className="mt-0.5 truncate text-xs text-muted-foreground">
                        {piece.mine
                            ? t.studio.byYou
                            : piece.creator_name
                              ? t.studio.by.replace('{name}', piece.creator_name)
                              : t.studio.byUnknown}
                    </p>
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

/** The form for a piece: the photo to pick its material from, its details, and a preview. */
const Composer = ({
    draft,
    setDraft,
    photo,
    status,
    onPickSwatch,
    onCancel,
    onSaved,
}: {
    draft: Draft;
    setDraft: (update: (d: Draft | null) => Draft | null) => void;
    photo: Photo | null;
    /** How the details came about, for a new piece; null when editing. */
    status: Status | null;
    onPickSwatch: (box: SwatchBox) => void;
    onCancel: () => void;
    onSaved: (piece: StudioPiece) => void;
}) => {
    const { t } = useLanguage();
    const [error, setError] = useState<string | null>(null);
    const [loading, setLoading] = useState(false);
    const analysing = status === 'analysing';
    const set = (patch: Partial<Draft>) => setDraft((d) => d && { ...d, ...patch });
    const width = cm(draft.width);
    const depth = cm(draft.depth);

    const save = async () => {
        if (!draft.name.trim() || width === null || depth === null) return;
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
            swatch: draft.swatch,
        };
        const res = draft.id
            ? await http.patch<StudioPiece>(`/api/studio/furniture/${draft.id}`, fields)
            : await http.post<StudioPiece>('/api/studio/furniture', {
                  ...fields,
                  photo: photo?.photo,
                  thumbnail: photo?.thumbnail,
              });
        setLoading(false);
        if (res.ok) onSaved(res.data);
        else setError(res.data.message ?? t.studio.saveError);
    };

    const note =
        status === 'analysing'
            ? t.studio.analysing
            : status === 'analysed'
              ? t.studio.analysed
              : status === 'not-furniture'
                ? t.studio.notFurniture
                : status === 'manual'
                  ? t.studio.manual
                  : null;

    // The swatch square on the photo, in percentages of the shown image.
    const box = photo?.box;
    const short = photo ? Math.min(1, 1 / photo.aspect) : 1; // the shorter side as a fraction of the width
    const boxStyle =
        photo && box
            ? {
                  left: `${(box.x - (box.size * short) / 2) * 100}%`,
                  top: `${(box.y - (box.size * short * photo.aspect) / 2) * 100}%`,
                  width: `${box.size * short * 100}%`,
                  height: `${box.size * short * photo.aspect * 100}%`,
              }
            : undefined;

    return (
        <section className="mb-8 rounded-2xl border border-border bg-card p-4 md:p-5">
            <div className="mb-4 flex items-center justify-between gap-3">
                <h2 className="text-base font-semibold text-foreground">
                    {draft.id ? t.studio.editTitle : t.studio.newTitle}
                </h2>
                {note && (
                    <p
                        className={cn(
                            'flex items-center gap-2 text-sm',
                            status === 'not-furniture' ? 'text-amber-600 dark:text-amber-400' : 'text-muted-foreground',
                        )}
                    >
                        {analysing ? (
                            <Spinner />
                        ) : (
                            status === 'analysed' && <HugeiconsIcon icon={SparklesIcon} size={16} />
                        )}
                        {note}
                    </p>
                )}
            </div>

            <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
                {/* The photo: click it to choose where the material sample is cut from. */}
                <div className="flex flex-col gap-3">
                    {photo ? (
                        <>
                            <div className="flex justify-center rounded-xl bg-muted p-2">
                                <div className="relative">
                                    <img
                                        src={photo.photo}
                                        alt=""
                                        className={cn(
                                            'block max-h-80 max-w-full cursor-crosshair rounded-md',
                                            analysing && 'animate-pulse',
                                        )}
                                        onClick={(e) => {
                                            if (analysing) return;
                                            const r = e.currentTarget.getBoundingClientRect();
                                            onPickSwatch({
                                                ...photo.box,
                                                x: (e.clientX - r.left) / r.width,
                                                y: (e.clientY - r.top) / r.height,
                                            });
                                        }}
                                    />
                                    {!analysing && draft.swatch && (
                                        <div
                                            className="pointer-events-none absolute rounded-sm border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,0.5)]"
                                            style={boxStyle}
                                        />
                                    )}
                                </div>
                            </div>
                            <div className="flex items-center gap-3">
                                <Switch
                                    checked={draft.swatch !== null}
                                    disabled={analysing}
                                    onCheckedChange={(on) => (on ? onPickSwatch(photo.box) : set({ swatch: null }))}
                                    aria-label={t.studio.useSwatch}
                                />
                                <span className="text-sm text-foreground">{t.studio.useSwatch}</span>
                                {draft.swatch && (
                                    <img
                                        src={draft.swatch}
                                        alt={t.studio.swatch}
                                        className="ml-auto size-9 rounded-md border border-border"
                                    />
                                )}
                            </div>
                            {draft.swatch && !analysing && (
                                <>
                                    <p className="text-xs text-muted-foreground">{t.studio.swatchHint}</p>
                                    <label className="flex items-center gap-3 text-sm text-foreground">
                                        <span className="shrink-0">{t.studio.swatchSize}</span>
                                        <input
                                            type="range"
                                            min={0.05}
                                            max={0.5}
                                            step={0.01}
                                            value={photo.box.size}
                                            onChange={(e) =>
                                                onPickSwatch({ ...photo.box, size: Number(e.target.value) })
                                            }
                                            className="w-full accent-[#2dd4bf]"
                                        />
                                    </label>
                                </>
                            )}
                        </>
                    ) : (
                        // Editing: the photo stays as it is; the material can only be switched off.
                        draft.swatch && (
                            <div className="flex items-center gap-3">
                                <Switch
                                    checked
                                    onCheckedChange={() => set({ swatch: null })}
                                    aria-label={t.studio.useSwatch}
                                />
                                <span className="text-sm text-foreground">{t.studio.useSwatch}</span>
                                <img
                                    src={draft.swatch}
                                    alt={t.studio.swatch}
                                    className="ml-auto size-9 rounded-md border border-border"
                                />
                            </div>
                        )
                    )}
                    <div className="rounded-xl border border-border p-3">
                        <p className="mb-1 text-xs font-medium text-muted-foreground">{t.studio.preview}</p>
                        <FurnitureThumbnail
                            shape={draft.shape}
                            width={width ?? 80}
                            depth={depth ?? 50}
                            swatch={draft.swatch ?? undefined}
                            color={draft.color}
                            className="h-40 w-full"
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
                            disabled={analysing}
                            maxLength={80}
                            placeholder={t.studio.namePlaceholder}
                            onChange={(e) => set({ name: e.target.value })}
                        />
                    </Field>
                    <Field label={t.studio.shape}>
                        <Select
                            value={draft.shape}
                            disabled={analysing}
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
                            disabled={analysing}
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
                            disabled={analysing}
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
                            disabled={analysing}
                            aria-invalid={depth === null}
                            onChange={(e) => set({ depth: e.target.value })}
                        />
                    </Field>
                    <Field label={t.studio.material}>
                        <Input
                            value={draft.material}
                            disabled={analysing}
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
                                disabled={analysing}
                                onChange={(e) => set({ color: e.target.value })}
                                className="h-9 w-12 cursor-pointer rounded-md border border-input bg-transparent p-1"
                                aria-label={t.studio.color}
                            />
                            <span className="font-mono text-xs text-muted-foreground uppercase">{draft.color}</span>
                        </div>
                    </Field>
                    <label className="flex items-start gap-3 sm:col-span-2">
                        <Switch
                            checked={draft.againstWall}
                            disabled={analysing}
                            onCheckedChange={(on) => set({ againstWall: on })}
                        />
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
                            disabled={analysing || loading || !draft.name.trim() || width === null || depth === null}
                        >
                            {loading ? t.studio.saving : draft.id ? t.studio.saveChanges : t.studio.save}
                        </Button>
                    </div>
                </form>
            </div>
        </section>
    );
};

const Field = ({ label, className, children }: { label: string; className?: string; children: React.ReactNode }) => (
    <label className={cn('flex flex-col gap-1.5', className)}>
        <span className="text-sm font-medium text-foreground">{label}</span>
        {children}
    </label>
);
