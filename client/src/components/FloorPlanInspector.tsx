import {
    ArrowDataTransferHorizontalIcon,
    Cancel01Icon,
    Comment01Icon,
    Copy01Icon,
    Delete02Icon,
    FlipHorizontalIcon,
    ArrowDown01Icon,
    RefreshIcon,
    RotateClockwiseIcon,
    RulerDimensionLineIcon,
    RulerIcon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useEffect, useRef, useState } from 'react';

import { FurnitureColorPicker, Swatches } from '@/components/FillPalette';
import { furnitureName } from '@/components/FurnitureLibrary';
import { Button } from '@/components/ui/button';
import { NOTE_COLOR_CLASS, SmoothCurveIcon } from '@/components/FloorPlanCanvas';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Toggle } from '@/components/ui/toggle';
import { useLanguage } from '@/context/LanguageContext';
import {
    type FurnitureItem,
    MAX_WALL_THICKNESS,
    DOOR_DESIGNS,
    DOOR_STYLES,
    type FurnitureSpec,
    type WallFinish,
    type WallFinishKind,
    type WallSide,
    WALL_FINISH_KINDS,
    MIN_OPENING_WIDTH,
    SPEC_FIELDS,
    WINDOW_COVERINGS,
    MIN_WALL_THICKNESS,
    DEFAULT_HEIGHTS,
    MAX_WALL_HEIGHT,
    NOTE_COLORS,
    openingHeights,
    type PlanHeights,
    wallHeight,
    type Note,
    type NoteColor,
    type Opening,
    type Stair,
    type StairTurn,
    type Wall,
    wallLength,
    MAX_ROOM_NAME,
    type RoomName,
    asSpiral,
    DEFAULT_SPIRAL,
    DEFAULT_SPIRAL_DIAMETER,
    DEFAULT_STAIR_LENGTH,
    DEFAULT_STAIR_WIDTH,
    MAX_SPIRAL_DIAMETER,
    MAX_SPIRAL_SWEEP,
    MIN_SPIRAL_DIAMETER,
    MIN_SPIRAL_SWEEP,
} from '@shared/floor-plan';
import {
    CANOPY_MATERIAL_LOOK,
    CANOPY_MATERIALS,
    CANOPY_ROOFS,
    type CanopyMaterial,
    type CanopySpec,
    canopyBeams,
    canopyFall,
    canopyPosts,
    MAX_CANOPY_BEAMS,
    MAX_CANOPY_POSTS,
    MAX_CANOPY_SLOPE,
    MIN_CANOPY_BEAMS,
    MIN_CANOPY_HEIGHT,
    MIN_CANOPY_POSTS,
} from '@shared/canopy';
import { RAILING_FILLINGS, type RailingSpec, STAIRWELL_SIDES, type StairwellSpec } from '@shared/railing';
import {
    canBeBuiltIn,
    canopyOf,
    catalogItem,
    furnitureHeight,
    furnitureSpan,
    isCanopy,
    isRailing,
    isStairwell,
    railingOf,
    stairwellOf,
    stairwellType,
    withDepth,
} from '@shared/furniture';
import {
    DEFAULT_UNDERLAY_OPACITY,
    MAX_UNDERLAY_SIZE,
    MIN_UNDERLAY_OPACITY,
    MIN_UNDERLAY_SIZE,
    type Underlay,
    underlaySized,
} from '@shared/underlay';
import { Slider } from '@/components/PencilStyle';
import { cn } from '@/lib/utils';

/** A numeric input that commits on blur or Enter and reverts on Escape or invalid input. */
export const CmField = ({
    id,
    label,
    value,
    min,
    max,
    onCommit,
    className,
    suffix = 'cm',
    integer = false,
}: {
    id: string;
    label: string;
    value: number;
    min: number;
    max?: number;
    onCommit: (value: number) => void;
    className?: string;
    suffix?: string;
    integer?: boolean;
}) => {
    const shown = String(integer ? Math.round(value) : Math.round(value * 10) / 10);
    const [text, setText] = useState(shown);
    const [prevShown, setPrevShown] = useState(shown);
    if (shown !== prevShown) {
        setPrevShown(shown);
        setText(shown);
    }

    const commit = () => {
        const parsed = Number(text.replace(',', '.'));
        const n = integer ? Math.round(parsed) : parsed;
        if (!Number.isFinite(n) || n < min || (max !== undefined && n > max)) {
            setText(shown);
            return;
        }
        if (n !== value) onCommit(n);
    };

    return (
        <div className={className}>
            <label htmlFor={id} className="mb-1 block text-xs text-muted-foreground">
                {label}
            </label>
            <div className="relative">
                <Input
                    id={id}
                    inputMode={integer ? 'numeric' : 'decimal'}
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    onBlur={commit}
                    onKeyDown={(e) => {
                        if (e.key === 'Enter') e.currentTarget.blur();
                        if (e.key === 'Escape') {
                            setText(shown);
                            e.currentTarget.blur();
                        }
                    }}
                    className="h-8 pr-9 tabular-nums"
                />
                {suffix && (
                    <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-xs text-muted-foreground">
                        {suffix}
                    </span>
                )}
            </div>
        </div>
    );
};

/**
 * A height that falls back to a default (the plan's, or the usual one for a piece of furniture):
 * shows what applies, and offers to go back to the default once it has its own.
 */
const HeightField = ({
    id,
    label,
    value,
    fallback,
    min = 1,
    max = MAX_WALL_HEIGHT,
    integer = false,
    resetLabel,
    onChange,
}: {
    id: string;
    label: string;
    /** Its own height, or undefined when it follows the default. */
    value: number | undefined;
    fallback: number;
    min?: number;
    max?: number;
    /** A number of things instead of centimetres. */
    integer?: boolean;
    resetLabel: string;
    onChange: (value: number | undefined) => void;
}) => (
    <div className="flex items-end gap-1">
        <CmField
            id={id}
            label={label}
            value={value ?? fallback}
            min={min}
            max={max}
            integer={integer}
            {...(integer ? { suffix: '' } : {})}
            onCommit={(v) => onChange(v === fallback ? undefined : v)}
            className="min-w-0 flex-1"
        />
        {value !== undefined && (
            <Button
                variant="ghost"
                size="icon-sm"
                aria-label={resetLabel}
                title={resetLabel}
                onClick={() => onChange(undefined)}
            >
                <HugeiconsIcon icon={RefreshIcon} />
            </Button>
        )}
    </div>
);

const Panel = ({
    title,
    onClose,
    onDelete,
    children,
}: {
    title: string;
    onClose: () => void;
    onDelete: () => void;
    children: React.ReactNode;
}) => {
    const { t } = useLanguage();
    return (
        <div className="absolute top-3 right-3 max-h-[calc(100%-1.5rem)] w-60 overflow-y-auto rounded-2xl border border-border bg-background/95 p-3 shadow-sm backdrop-blur-sm">
            <div className="mb-2 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-foreground">{title}</h2>
                <Button variant="ghost" size="icon-xs" aria-label={t.editor.close} onClick={onClose}>
                    <HugeiconsIcon icon={Cancel01Icon} />
                </Button>
            </div>
            <div className="flex flex-col gap-2.5">
                {children}
                <Button variant="destructive" size="sm" onClick={onDelete}>
                    <HugeiconsIcon icon={Delete02Icon} data-icon="inline-start" />
                    {t.editor.delete}
                </Button>
            </div>
        </div>
    );
};

const ActionButton = ({ icon, label, onClick }: { icon: typeof Delete02Icon; label: string; onClick: () => void }) => (
    <Button variant="outline" size="sm" className="justify-start" onClick={onClick}>
        <HugeiconsIcon icon={icon} data-icon="inline-start" />
        {label}
    </Button>
);

/** A starting colour for each finish, before one is picked. */
const FINISH_DEFAULT_COLOR: Record<WallFinishKind, string> = {
    paint: '#d9cbb5',
    wallpaper: '#c9b8a6',
    panelling: '#8a6f52',
    tiles: '#cfd8dc',
};

/** A stretch of a wall face, in cm from the wall's first end. */
type Stretch = { from: number; to: number };

/** The part finish a wall side has at `t` cm along it (the last one laid there), if any. */
const partFinishAt = (wall: Wall, side: WallSide, t: number): WallFinish | undefined => {
    const part = (wall.finishParts ?? []).findLast((p) => p.side === side && p.from <= t && t <= p.to);
    return part && { kind: part.kind, color: part.color };
};

/** One face of a wall: none, paint, wallpaper, panelling or tiles, and its colour. */
const FinishPicker = ({
    label,
    value,
    onChange,
    noneLabel,
}: {
    label: string;
    value: WallFinish | undefined;
    onChange: (finish: WallFinish | undefined) => void;
    /** What to call no finish of its own: for part of a wall, it shows the whole side's finish. */
    noneLabel?: string;
}) => {
    const { t } = useLanguage();
    return (
        <div className="flex flex-col gap-1.5">
            <Segmented
                label={label}
                options={(['none', ...WALL_FINISH_KINDS] as const).map((kind) => ({
                    value: kind,
                    label: kind === 'none' && noneLabel ? noneLabel : t.finish.kinds[kind],
                }))}
                value={value?.kind ?? 'none'}
                onChange={(kind) =>
                    onChange(kind === 'none' ? undefined : { kind, color: value?.color ?? FINISH_DEFAULT_COLOR[kind] })
                }
            />
            {value && <Swatches value={value.color} onChange={(color) => onChange({ ...value, color })} />}
        </div>
    );
};

export const WallInspector = ({
    wall,
    innerLength,
    sideLabels,
    onLengthChange,
    onThicknessChange,
    onOpenChange,
    onFinishChange,
    onRemoveFinishPart,
    roomStretches,
    onPartFinishChange,
    onHighlightStretch,
    heights,
    onHeightChange,
    onDelete,
    onClose,
}: {
    wall: Wall;
    /** The plan's heights: a wall without its own height is as high as the plan says. */
    heights: PlanHeights;
    onHeightChange: (cm: number | undefined) => void;
    /** Measured along the inside face; editing it moves the wall's `b` end. */
    innerLength: number;
    /** What to call each face, by where it faces on screen. */
    sideLabels: Record<WallSide, string>;
    onLengthChange: (cm: number) => void;
    onThicknessChange: (cm: number) => void;
    /** Make it an open edge (nothing built, only a boundary), or a wall again. */
    onOpenChange: (open: boolean) => void;
    onFinishChange: (side: WallSide, finish: WallFinish | undefined) => void;
    /** Removes one of the wall's part finishes (`finishParts`), by its index. */
    onRemoveFinishPart: (index: number) => void;
    /** Per side, the stretch along each room when the side runs along more than one, in screen order. */
    roomStretches: Record<WallSide, Stretch[]>;
    /** A finish for one room's stretch of a side; undefined: as the whole side. */
    onPartFinishChange: (side: WallSide, stretch: Stretch, finish: WallFinish | undefined) => void;
    /** Mark a stretch on the plan while its picker is pointed at, or null to stop. */
    onHighlightStretch: (side: WallSide, stretch: Stretch | null) => void;
    onDelete: () => void;
    onClose: () => void;
}) => {
    const { t } = useLanguage();
    const openSwitch = (
        <label className="flex items-center justify-between gap-3 rounded-xl border border-border px-3 py-2 text-sm text-foreground">
            <span>
                {t.editor.openEdge}
                <span className="block text-[11px] text-muted-foreground">{t.editor.openEdgeHint}</span>
            </span>
            <Switch checked={wall.open === true} onCheckedChange={onOpenChange} />
        </label>
    );
    if (wall.open)
        return (
            <Panel title={t.editor.openEdge} onClose={onClose} onDelete={onDelete}>
                <CmField
                    id="wall-length"
                    label={t.editor.length}
                    value={innerLength}
                    min={1}
                    onCommit={onLengthChange}
                />
                {openSwitch}
            </Panel>
        );
    return (
        <Panel title={t.editor.wall} onClose={onClose} onDelete={onDelete}>
            <div>
                <CmField
                    id="wall-length"
                    label={t.editor.innerLength}
                    value={innerLength}
                    min={1}
                    onCommit={onLengthChange}
                />
                <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                    {t.editor.centreLength}: {Math.round(wallLength(wall) * 10) / 10} cm
                </p>
            </div>
            <CmField
                id="wall-thickness"
                label={t.editor.thickness}
                value={wall.thickness}
                min={MIN_WALL_THICKNESS}
                max={MAX_WALL_THICKNESS}
                onCommit={onThicknessChange}
            />
            <HeightField
                id="wall-height"
                label={t.view3d.height}
                value={wall.height}
                fallback={heights.wall}
                resetLabel={t.view3d.planDefault}
                onChange={onHeightChange}
            />
            {openSwitch}
            <div className="flex flex-col gap-2.5 border-t border-border pt-2.5">
                <span className="text-xs font-medium text-foreground">{t.finish.title}</span>
                {(['left', 'right'] as const).map((side) => (
                    <div key={side} className="flex flex-col gap-1.5">
                        <FinishPicker
                            label={sideLabels[side]}
                            value={wall.finishes?.[side]}
                            onChange={(finish) => onFinishChange(side, finish)}
                        />
                        {roomStretches[side].length > 0 && (
                            <div className="flex flex-col gap-2 border-l-2 border-border pl-2.5">
                                <span className="text-xs text-muted-foreground">{t.finish.perRoom}</span>
                                {roomStretches[side].map((stretch, i) => (
                                    <div
                                        key={`${stretch.from}-${stretch.to}`}
                                        onMouseEnter={() => onHighlightStretch(side, stretch)}
                                        onMouseLeave={() => onHighlightStretch(side, null)}
                                        onFocus={() => onHighlightStretch(side, stretch)}
                                        onBlur={() => onHighlightStretch(side, null)}
                                    >
                                        <FinishPicker
                                            label={`${t.finish.room} ${i + 1} · ${Math.round(stretch.to - stretch.from)} cm`}
                                            value={partFinishAt(wall, side, (stretch.from + stretch.to) / 2)}
                                            noneLabel={t.finish.wholeSide}
                                            onChange={(finish) => onPartFinishChange(side, stretch, finish)}
                                        />
                                    </div>
                                ))}
                            </div>
                        )}
                        {(wall.finishParts ?? []).map((part, i) =>
                            part.side !== side ||
                            roomStretches[side].some(
                                (r) => Math.abs(r.from - part.from) < 1 && Math.abs(r.to - part.to) < 1,
                            ) ? null : (
                                <div
                                    key={i}
                                    className="flex items-center gap-2 text-xs text-muted-foreground tabular-nums"
                                >
                                    <span
                                        className="size-3 shrink-0 rounded-sm border border-border"
                                        style={{ background: part.color }}
                                    />
                                    <span className="flex-1">
                                        {t.finish.kinds[part.kind]} · {Math.round(part.from)}–{Math.round(part.to)} cm
                                    </span>
                                    <Button
                                        variant="ghost"
                                        size="icon-xs"
                                        aria-label={t.finish.removePart}
                                        title={t.finish.removePart}
                                        onClick={() => onRemoveFinishPart(i)}
                                    >
                                        <HugeiconsIcon icon={Cancel01Icon} />
                                    </Button>
                                </div>
                            ),
                        )}
                    </div>
                ))}
            </div>
        </Panel>
    );
};

export const OpeningInspector = ({
    opening,
    wall,
    heights,
    maxWidth,
    onChange,
    onDelete,
    onClose,
}: {
    opening: Opening;
    /** The wall it is in, and the plan's heights: its sill and top follow those unless it has its own. */
    wall: Wall;
    heights: PlanHeights;
    /** The wall's length: an opening cannot be wider. */
    maxWidth: number;
    onChange: (patch: Partial<Opening>) => void;
    onDelete: () => void;
    onClose: () => void;
}) => {
    const { t } = useLanguage();
    const door = opening.kind === 'door';
    const style = opening.style ?? 'swing';
    const covering = opening.covering ?? 'none';
    const flipLabel = style === 'sliding' ? t.editor.hangOtherSide : t.editor.flipSwing;
    const hingeLabel =
        style === 'sliding' ? t.editor.slideOtherWay : style === 'pivot' ? t.editor.pivotOtherEnd : t.editor.flipHinge;
    return (
        <Panel title={door ? t.editor.door : t.editor.window} onClose={onClose} onDelete={onDelete}>
            <CmField
                id="opening-width"
                label={t.editor.width}
                value={opening.width}
                min={MIN_OPENING_WIDTH}
                max={Math.floor(maxWidth)}
                onCommit={(width) => onChange({ width })}
            />
            {door ? (
                <HeightField
                    id="door-head"
                    label={t.view3d.height}
                    value={opening.head}
                    fallback={heights.door}
                    max={Math.floor(wallHeight(wall, heights))}
                    resetLabel={t.view3d.planDefault}
                    onChange={(head) => onChange({ head })}
                />
            ) : (
                <div className="grid grid-cols-2 gap-2">
                    <HeightField
                        id="window-sill"
                        label={t.view3d.sill}
                        value={opening.sill}
                        fallback={heights.windowSill}
                        min={0}
                        max={Math.floor(openingHeights(opening, wall, heights).top - 1)}
                        resetLabel={t.view3d.planDefault}
                        onChange={(sill) => onChange({ sill })}
                    />
                    <HeightField
                        id="window-head"
                        label={t.view3d.head}
                        value={opening.head}
                        fallback={heights.windowHead}
                        min={Math.ceil(openingHeights(opening, wall, heights).bottom + 1)}
                        max={Math.floor(wallHeight(wall, heights))}
                        resetLabel={t.view3d.planDefault}
                        onChange={(head) => onChange({ head })}
                    />
                </div>
            )}
            {door ? (
                <>
                    <Segmented
                        label={t.editor.doorStyle}
                        options={DOOR_STYLES.map((value) => ({ value, label: t.editor.doorStyles[value] }))}
                        value={style}
                        onChange={(next) => onChange({ style: next === 'swing' ? undefined : next })}
                    />
                    <Segmented
                        label={t.editor.doorDesign}
                        options={DOOR_DESIGNS.map((value) => ({ value, label: t.editor.doorDesigns[value] }))}
                        value={opening.design ?? 'flush'}
                        onChange={(next) => onChange({ design: next === 'flush' ? undefined : next })}
                    />
                    <ActionButton
                        icon={FlipHorizontalIcon}
                        label={flipLabel}
                        onClick={() => onChange({ flip: !opening.flip })}
                    />
                    {style !== 'double' && (
                        <ActionButton
                            icon={ArrowDataTransferHorizontalIcon}
                            label={hingeLabel}
                            onClick={() => onChange({ hingeEnd: !opening.hingeEnd })}
                        />
                    )}
                </>
            ) : (
                <>
                    <Segmented
                        label={t.editor.covering}
                        options={WINDOW_COVERINGS.map((value) => ({ value, label: t.editor.coverings[value] }))}
                        value={covering}
                        onChange={(next) => onChange({ covering: next === 'none' ? undefined : next })}
                    />
                    {covering !== 'none' && (
                        <ActionButton
                            icon={FlipHorizontalIcon}
                            label={t.editor.hangOtherSide}
                            onClick={() => onChange({ flip: !opening.flip })}
                        />
                    )}
                </>
            )}
        </Panel>
    );
};

/** One choice out of a few, as a row (or two) of toggles. */
const Segmented = <T extends string>({
    label,
    options,
    value,
    onChange,
}: {
    label: string;
    options: { value: T; label: string }[];
    value: T;
    onChange: (value: T) => void;
}) => (
    <div>
        <span className="mb-1 block text-xs text-muted-foreground">{label}</span>
        <div
            className={cn(
                'grid gap-0.5 rounded-2xl border border-border p-0.5',
                options.length === 4
                    ? 'grid-cols-2'
                    : options.length > 4
                      ? 'grid-cols-3'
                      : 'grid-flow-col auto-cols-fr',
            )}
            role="group"
            aria-label={label}
        >
            {options.map((o) => (
                <Toggle
                    key={o.value}
                    size="sm"
                    pressed={value === o.value}
                    onPressedChange={() => onChange(o.value)}
                    className="h-7 text-xs aria-pressed:bg-brand/15"
                >
                    {o.label}
                </Toggle>
            ))}
        </div>
    </div>
);

/** None / left / right, for one end of a stair. */
const TurnPicker = ({
    label,
    value,
    onChange,
}: {
    label: string;
    value: StairTurn;
    onChange: (turn: StairTurn) => void;
}) => {
    const { t } = useLanguage();
    const options: { value: StairTurn; label: string }[] = [
        { value: 'none', label: t.editor.turnNone },
        { value: 'left', label: t.editor.turnLeft },
        { value: 'right', label: t.editor.turnRight },
    ];
    return (
        <div>
            <span className="mb-1 block text-xs text-muted-foreground">{label}</span>
            <div className="flex rounded-4xl border border-border p-0.5" role="group" aria-label={label}>
                {options.map((o) => (
                    <Toggle
                        key={o.value}
                        size="sm"
                        pressed={value === o.value}
                        onPressedChange={() => onChange(o.value)}
                        className="h-7 flex-1 text-xs aria-pressed:bg-brand/15"
                    >
                        {o.label}
                    </Toggle>
                ))}
            </div>
        </div>
    );
};

/** The drawing under the plan, while it is being put in its place. */
export const DrawingInspector = ({
    underlay,
    onChange,
    onScale,
    onDelete,
    onClose,
}: {
    underlay: Underlay;
    onChange: (underlay: Underlay) => void;
    /** Set its scale again, in the dialog. */
    onScale: () => void;
    onDelete: () => void;
    onClose: () => void;
}) => {
    const { t } = useLanguage();
    const angle = underlay.angle ?? 0;
    const turnTo = (next: number) => onChange({ ...underlay, angle: ((next % 360) + 360) % 360 });
    return (
        <Panel title={t.drawing.menu} onClose={onClose} onDelete={onDelete}>
            <p className="text-xs text-muted-foreground">{t.drawing.hint}</p>
            <CmField
                id="drawing-width"
                label={t.editor.width}
                value={underlay.width}
                min={MIN_UNDERLAY_SIZE}
                max={MAX_UNDERLAY_SIZE}
                onCommit={(width) => onChange(underlaySized(underlay, width))}
            />
            <CmField
                id="drawing-angle"
                label={t.furniture.rotation}
                value={angle}
                min={-360}
                max={360}
                suffix="°"
                onCommit={turnTo}
            />
            <Slider
                id="drawing-opacity"
                label={t.drawing.opacity}
                value={underlay.opacity ?? DEFAULT_UNDERLAY_OPACITY}
                format={(n) => `${Math.round(n * 100)}%`}
                limits={{ min: MIN_UNDERLAY_OPACITY, max: 1, step: 0.05 }}
                onChange={(opacity) => onChange({ ...underlay, opacity })}
            />
            <ActionButton icon={RotateClockwiseIcon} label={t.editor.rotate} onClick={() => turnTo(angle + 90)} />
            <ActionButton icon={RulerDimensionLineIcon} label={t.drawing.setScale} onClick={onScale} />
        </Panel>
    );
};

export const StairInspector = ({
    stair,
    onChange,
    onDelete,
    onClose,
}: {
    stair: Stair;
    onChange: (patch: Partial<Stair>) => void;
    onDelete: () => void;
    onClose: () => void;
}) => {
    const { t } = useLanguage();
    const { spiral } = stair;
    return (
        <Panel title={t.editor.stairs} onClose={onClose} onDelete={onDelete}>
            <Segmented
                label={t.editor.stairShape}
                options={[
                    { value: 'straight', label: t.editor.stairStraight },
                    { value: 'spiral', label: t.editor.stairSpiral },
                ]}
                value={spiral ? 'spiral' : 'straight'}
                onChange={(shape) => {
                    if ((shape === 'spiral') === !!spiral) return;
                    onChange(
                        shape === 'spiral'
                            ? asSpiral(stair, DEFAULT_SPIRAL, DEFAULT_SPIRAL_DIAMETER)
                            : { spiral: undefined, width: DEFAULT_STAIR_WIDTH, length: DEFAULT_STAIR_LENGTH },
                    );
                }}
            />
            {spiral ? (
                <div className="grid grid-cols-2 gap-2">
                    <CmField
                        id="stair-diameter"
                        label={t.editor.diameter}
                        value={stair.width}
                        min={MIN_SPIRAL_DIAMETER}
                        max={MAX_SPIRAL_DIAMETER}
                        onCommit={(diameter) => onChange({ width: diameter, length: diameter })}
                    />
                    <CmField
                        id="stair-sweep"
                        label={t.editor.sweep}
                        value={spiral.sweep}
                        min={MIN_SPIRAL_SWEEP}
                        max={MAX_SPIRAL_SWEEP}
                        suffix="°"
                        onCommit={(sweep) => onChange({ spiral: { ...spiral, sweep } })}
                    />
                </div>
            ) : (
                <div className="grid grid-cols-2 gap-2">
                    <CmField
                        id="stair-width"
                        label={t.editor.width}
                        value={stair.width}
                        min={30}
                        onCommit={(width) => onChange({ width })}
                    />
                    <CmField
                        id="stair-length"
                        label={t.editor.length}
                        value={stair.length}
                        min={30}
                        onCommit={(length) => onChange({ length })}
                    />
                </div>
            )}
            <CmField
                id="stair-steps"
                label={t.editor.steps}
                value={stair.steps}
                min={1}
                max={60}
                integer
                suffix=""
                onCommit={(steps) => onChange({ steps })}
            />
            <Segmented
                label={t.editor.stairKind}
                options={[
                    { value: 'closed', label: t.editor.stairClosed },
                    { value: 'open', label: t.editor.stairOpen },
                ]}
                value={stair.open ? 'open' : 'closed'}
                onChange={(next) => onChange({ open: next === 'open' ? true : undefined })}
            />
            {spiral ? (
                <Segmented
                    label={t.editor.winds}
                    options={[
                        { value: 'left', label: t.editor.turnLeft },
                        { value: 'right', label: t.editor.turnRight },
                    ]}
                    value={spiral.winds}
                    onChange={(winds) => onChange({ spiral: { ...spiral, winds } })}
                />
            ) : (
                <>
                    <TurnPicker
                        label={t.editor.bottomTurn}
                        value={stair.bottomTurn}
                        onChange={(bottomTurn) => onChange({ bottomTurn })}
                    />
                    <TurnPicker
                        label={t.editor.topTurn}
                        value={stair.topTurn}
                        onChange={(topTurn) => onChange({ topTurn })}
                    />
                </>
            )}
            <ActionButton
                icon={RotateClockwiseIcon}
                label={t.editor.rotate}
                onClick={() => onChange({ angle: (stair.angle + 90) % 360 })}
            />
            <ActionButton
                icon={ArrowDataTransferHorizontalIcon}
                label={t.editor.reverse}
                onClick={() => onChange({ angle: (stair.angle + 180) % 360 })}
            />
        </Panel>
    );
};

/** One line (or a few) of text, saved when the field loses focus. */
const TextField = ({
    id,
    label,
    value,
    placeholder,
    multiline = false,
    onCommit,
}: {
    id: string;
    label: string;
    value: string;
    placeholder?: string;
    multiline?: boolean;
    onCommit: (value: string) => void;
}) => {
    const [text, setText] = useState(value);
    const [prev, setPrev] = useState(value);
    if (value !== prev) {
        setPrev(value);
        setText(value);
    }
    const commit = () => text.trim() !== value.trim() && onCommit(text.trim());
    return (
        <div>
            <label htmlFor={id} className="mb-1 block text-xs text-muted-foreground">
                {label}
            </label>
            {multiline ? (
                <Textarea
                    id={id}
                    value={text}
                    rows={2}
                    placeholder={placeholder}
                    onChange={(e) => setText(e.target.value)}
                    onBlur={commit}
                    className="text-sm"
                />
            ) : (
                <Input
                    id={id}
                    value={text}
                    placeholder={placeholder}
                    onChange={(e) => setText(e.target.value)}
                    onBlur={commit}
                    onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                    className="h-8 text-sm"
                />
            )}
        </div>
    );
};

/** The item's product details, as the customer should read them in its callout. */
const SpecFields = ({
    item,
    onChange,
}: {
    item: FurnitureItem;
    onChange: (spec: FurnitureSpec | undefined) => void;
}) => {
    const { t } = useLanguage();
    const set = (key: (typeof SPEC_FIELDS)[number], value: string) => {
        const next: FurnitureSpec = { ...item.spec };
        if (value) next[key] = value;
        else delete next[key];
        onChange(Object.keys(next).length > 0 ? next : undefined);
    };
    return (
        <div className="flex flex-col gap-2 border-t border-border pt-2.5">
            <span className="text-xs font-medium text-foreground">{t.spec.title}</span>
            {SPEC_FIELDS.map((key) => (
                <TextField
                    key={`${item.id}-${key}`}
                    id={`spec-${key}`}
                    label={t.spec.fields[key]}
                    placeholder={key === 'name' ? furnitureName(t, item.type) : t.spec.placeholders[key]}
                    value={item.spec?.[key] ?? ''}
                    multiline={key === 'notes'}
                    onCommit={(value) => set(key, value)}
                />
            ))}
        </div>
    );
};

/** One material for a canopy or railing, as swatches with their name. */
const MaterialPicker = ({
    label,
    value,
    onChange,
}: {
    label: string;
    value: CanopyMaterial;
    onChange: (value: CanopyMaterial) => void;
}) => {
    const { t } = useLanguage();
    return (
        <div>
            <div className="mb-1 flex items-center justify-between text-xs">
                <span className="text-muted-foreground">{label}</span>
                <span className="text-foreground">{t.canopy.materials[value]}</span>
            </div>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label={label}>
                {CANOPY_MATERIALS.map((m) => (
                    <button
                        key={m}
                        type="button"
                        aria-label={t.canopy.materials[m]}
                        title={t.canopy.materials[m]}
                        aria-pressed={m === value}
                        onClick={() => onChange(m)}
                        style={{ background: CANOPY_MATERIAL_LOOK[m].color }}
                        className="size-6 rounded-full border border-border aria-pressed:ring-2 aria-pressed:ring-brand aria-pressed:ring-offset-1 aria-pressed:ring-offset-background"
                    />
                ))}
            </div>
        </div>
    );
};

/** A canopy's roof, slope, posts, beams and materials. */
const CanopyFields = ({
    item,
    onChange,
}: {
    item: FurnitureItem;
    onChange: (patch: Partial<FurnitureItem>) => void;
}) => {
    const { t } = useLanguage();
    const canopy = canopyOf(item);
    const set = (patch: Partial<CanopySpec>) => onChange({ canopy: { ...canopy, ...patch } });
    const front = Math.round(furnitureHeight(item) - canopyFall(canopy, item.depth, furnitureHeight(item)));
    return (
        <>
            <Segmented
                label={t.canopy.roof}
                options={CANOPY_ROOFS.map((value) => ({ value, label: t.canopy.roofs[value] }))}
                value={canopy.roof}
                onChange={(roof) => set({ roof })}
            />
            <div>
                <CmField
                    id="canopy-slope"
                    label={t.canopy.slope}
                    value={canopy.slope}
                    min={0}
                    max={MAX_CANOPY_SLOPE}
                    suffix="°"
                    onCommit={(slope) => set({ slope })}
                />
                <p className="mt-1 text-[11px] text-muted-foreground">
                    {t.canopy.frontHeight.replace('{cm}', String(front))}
                </p>
            </div>
            <div className="grid grid-cols-2 gap-2">
                <HeightField
                    id="canopy-posts"
                    label={t.canopy.posts}
                    value={canopy.posts}
                    fallback={canopyPosts({ ...canopy, posts: undefined }, item.width)}
                    min={MIN_CANOPY_POSTS}
                    max={MAX_CANOPY_POSTS}
                    integer
                    resetLabel={t.canopy.automatic}
                    onChange={(posts) => set({ posts })}
                />
                <HeightField
                    id="canopy-beams"
                    label={t.canopy.beams}
                    value={canopy.beams}
                    fallback={canopyBeams({ ...canopy, beams: undefined }, item.width)}
                    min={MIN_CANOPY_BEAMS}
                    max={MAX_CANOPY_BEAMS}
                    integer
                    resetLabel={t.canopy.automatic}
                    onChange={(beams) => set({ beams })}
                />
            </div>
            <label className="flex items-center justify-between rounded-xl border border-border px-3 py-2 text-sm text-foreground">
                <span>
                    {t.canopy.freestanding}
                    <span className="block text-[11px] text-muted-foreground">{t.canopy.freestandingHint}</span>
                </span>
                <Switch checked={canopy.freestanding} onCheckedChange={(freestanding) => set({ freestanding })} />
            </label>
            <MaterialPicker
                label={t.canopy.frame}
                value={canopy.frame}
                // Paint from the fill tool goes over the material: choosing a material takes it off.
                onChange={(frame) => onChange({ canopy: { ...canopy, frame }, color: undefined })}
            />
            {canopy.roof !== 'glass' && (
                <MaterialPicker
                    label={t.canopy.roofing}
                    value={canopy.roofing}
                    onChange={(roofing) => set({ roofing })}
                />
            )}
        </>
    );
};

/** A railing's filling and material. */
const RailingFields = ({ railing, onChange }: { railing: RailingSpec; onChange: (railing: RailingSpec) => void }) => {
    const { t } = useLanguage();
    return (
        <>
            <Segmented
                label={t.railing.filling}
                options={RAILING_FILLINGS.map((value) => ({ value, label: t.railing.fillings[value] }))}
                value={railing.filling}
                onChange={(filling) => onChange({ ...railing, filling })}
            />
            <MaterialPicker
                label={t.railing.material}
                value={railing.material}
                onChange={(material) => onChange({ ...railing, material })}
            />
        </>
    );
};

/** A stairwell opening's shape, which of its sides have a railing, and that railing. */
const StairwellFields = ({
    item,
    onChange,
}: {
    item: FurnitureItem;
    onChange: (patch: Partial<FurnitureItem>) => void;
}) => {
    const { t } = useLanguage();
    const well = stairwellOf(item);
    const set = (patch: Partial<StairwellSpec>) => onChange({ stairwell: { ...well, ...patch } });
    return (
        <>
            <Segmented
                label={t.railing.shape}
                options={[
                    { value: 'square', label: t.railing.square },
                    { value: 'round', label: t.railing.round },
                ]}
                value={well.round ? 'round' : 'square'}
                onChange={(shape) => {
                    const round = shape === 'round';
                    onChange({ type: stairwellType(round), stairwell: { ...well, round } });
                }}
            />
            <div>
                <p className="mb-1 text-xs text-muted-foreground">{t.railing.sides}</p>
                <div className="grid grid-cols-2 gap-x-2 gap-y-1.5">
                    {STAIRWELL_SIDES.map((side) => (
                        <label key={side} className="flex items-center gap-2 text-sm text-foreground">
                            <Switch
                                checked={well.railed.includes(side)}
                                onCheckedChange={(on) =>
                                    set({
                                        railed: STAIRWELL_SIDES.filter((s) =>
                                            s === side ? on : well.railed.includes(s),
                                        ),
                                    })
                                }
                            />
                            {t.railing.side[side]}
                        </label>
                    ))}
                </div>
                <p className="mt-1 text-[11px] text-muted-foreground">{t.railing.sidesHint}</p>
            </div>
            {well.railed.length > 0 && (
                <RailingFields
                    railing={well.railing}
                    // Paint goes over the material: choosing a material takes it off.
                    onChange={(railing) => onChange({ stairwell: { ...well, railing }, color: undefined })}
                />
            )}
        </>
    );
};

export const FurnitureInspector = ({
    item,
    onChange,
    onDuplicate,
    hasCallout,
    onCallout,
    onDelete,
    onClose,
}: {
    item: FurnitureItem;
    onChange: (patch: Partial<FurnitureItem>) => void;
    onDuplicate: () => void;
    /** Whether the item already has a callout on the plan. */
    hasCallout: boolean;
    /** Add a callout with its specification, or select the one it has. */
    onCallout: () => void;
    onDelete: () => void;
    onClose: () => void;
}) => {
    const { t } = useLanguage();
    const canopy = isCanopy(item);
    const railing = isRailing(item);
    const stairwell = isStairwell(item);
    return (
        <Panel title={furnitureName(t, item.type)} onClose={onClose} onDelete={onDelete}>
            <div className="grid grid-cols-2 gap-2">
                <CmField
                    id="furniture-width"
                    label={t.editor.width}
                    value={item.width}
                    min={5}
                    max={2000}
                    onCommit={(width) => onChange({ width })}
                />
                <CmField
                    id="furniture-depth"
                    label={t.furniture.depth}
                    value={item.depth}
                    min={5}
                    max={2000}
                    onCommit={(depth) => {
                        const { x, y } = withDepth(item, depth);
                        onChange({ depth, x, y });
                    }}
                />
            </div>
            <CmField
                id="furniture-rotation"
                label={t.furniture.rotation}
                value={item.angle}
                min={-360}
                max={360}
                suffix="°"
                onCommit={(angle) => onChange({ angle: ((angle % 360) + 360) % 360 })}
            />
            <HeightField
                id="furniture-height"
                label={stairwell ? t.railing.height : t.view3d.height}
                value={item.height}
                fallback={furnitureHeight({ type: item.type })}
                min={canopy ? MIN_CANOPY_HEIGHT : 0}
                resetLabel={t.view3d.usualHeight}
                onChange={(height) => onChange({ height })}
            />
            {canopy && <CanopyFields item={item} onChange={onChange} />}
            {stairwell && <StairwellFields item={item} onChange={onChange} />}
            {railing && (
                <RailingFields
                    railing={railingOf(item)}
                    onChange={(next) => onChange({ railing: next, color: undefined })}
                />
            )}
            {!canopy && !stairwell && (
                <HeightField
                    id="furniture-elevation"
                    label={t.view3d.elevation}
                    value={item.elevation}
                    fallback={furnitureSpan({ type: item.type, height: item.height }).bottom}
                    min={0}
                    resetLabel={t.view3d.usualElevation}
                    onChange={(elevation) => onChange({ elevation })}
                />
            )}
            <ActionButton
                icon={RotateClockwiseIcon}
                label={t.editor.rotate}
                onClick={() => onChange({ angle: (Math.round(item.angle) + 90) % 360 })}
            />
            {canBeBuiltIn(catalogItem(item.type).shape) && (
                <label className="flex items-center justify-between rounded-xl border border-border px-3 py-2 text-sm text-foreground">
                    <span>
                        {t.furniture.builtIn}
                        <span className="block text-[11px] text-muted-foreground">{t.furniture.builtInHint}</span>
                    </span>
                    <Switch
                        checked={item.builtIn === true}
                        onCheckedChange={(builtIn) => onChange({ builtIn: builtIn || undefined })}
                    />
                </label>
            )}
            {!canopy && !railing && !stairwell && (
                <FurnitureColorPicker value={item.color} onChange={(color) => onChange({ color })} />
            )}
            <ActionButton icon={Copy01Icon} label={t.furniture.duplicate} onClick={onDuplicate} />
            <SpecFields item={item} onChange={(spec) => onChange({ spec })} />
            <ActionButton
                icon={Comment01Icon}
                label={hasCallout ? t.spec.selectCallout : t.spec.addCallout}
                onClick={onCallout}
            />
        </Panel>
    );
};

/** Pencil colour swatches, for new notes (toolbar) or the selected one. */
export const NoteColorPicker = ({
    value,
    onChange,
    className,
}: {
    value: NoteColor;
    onChange: (color: NoteColor) => void;
    className?: string;
}) => {
    const { t } = useLanguage();
    return (
        <div className={cn('flex items-center gap-1', className)} role="group" aria-label={t.notes.color}>
            {NOTE_COLORS.map((c) => (
                <Toggle
                    key={c}
                    size="sm"
                    pressed={value === c}
                    onPressedChange={() => onChange(c)}
                    aria-label={t.notes.colors[c]}
                    title={t.notes.colors[c]}
                    className="size-7 min-w-0 p-0 aria-pressed:bg-brand/15"
                >
                    <svg viewBox="0 0 20 20" className="size-5" aria-hidden="true">
                        <path
                            d="M3 14 C 7 4, 12 18, 17 6"
                            className={cn('fill-none', NOTE_COLOR_CLASS[c])}
                            strokeWidth={2.5}
                            strokeLinecap="round"
                        />
                    </svg>
                </Toggle>
            ))}
        </div>
    );
};

/** A room's name: its text, to type over. */
export const RoomNameInspector = ({
    roomName,
    autoFocus,
    onRename,
    onDelete,
    onClose,
}: {
    roomName: RoomName;
    /** Put the cursor in the name with its text selected: for a name just made with the tool. */
    autoFocus: boolean;
    onRename: (name: string) => void;
    onDelete: () => void;
    onClose: () => void;
}) => {
    const { t } = useLanguage();
    const [text, setText] = useState(roomName.name);
    const [prev, setPrev] = useState(roomName.name);
    if (roomName.name !== prev) {
        setPrev(roomName.name);
        setText(roomName.name);
    }
    // Focused once the click that placed the name is over: focusing while it is still going on loses
    // the focus to the plan again.
    const input = useRef<HTMLInputElement>(null);
    useEffect(() => {
        if (!autoFocus) return;
        const timer = setTimeout(() => input.current?.focus());
        return () => clearTimeout(timer);
    }, [autoFocus]);
    const finish = () => {
        const name = text.trim();
        if (name && name !== roomName.name) onRename(name);
        else setText(roomName.name);
    };
    return (
        <Panel title={t.rooms.title} onClose={onClose} onDelete={onDelete}>
            <div>
                <label htmlFor="room-name" className="mb-1 block text-xs text-muted-foreground">
                    {t.rooms.name}
                </label>
                <Input
                    id="room-name"
                    ref={input}
                    value={text}
                    maxLength={MAX_ROOM_NAME}
                    onFocus={(e) => e.currentTarget.select()}
                    onChange={(e) => setText(e.target.value)}
                    onBlur={finish}
                    onKeyDown={(e) => {
                        if (e.key === 'Enter') e.currentTarget.blur();
                        if (e.key === 'Escape') {
                            setText(roomName.name);
                            setPrev(roomName.name);
                        }
                    }}
                />
            </div>
        </Panel>
    );
};

export const NoteInspector = ({
    note,
    shownText,
    attachedTo,
    onChange,
    onDetach,
    onDelete,
    onClose,
}: {
    note: Note;
    /** The text as shown: for a callout, its item's specification. */
    shownText: string;
    /** Name of what the arrow is pinned to, if anything. */
    attachedTo: string | null;
    onChange: (patch: Partial<Note>) => void;
    onDetach: () => void;
    onDelete: () => void;
    onClose: () => void;
}) => {
    const { t } = useLanguage();
    const [text, setText] = useState(shownText);
    const [prev, setPrev] = useState(shownText);
    if (shownText !== prev) {
        setPrev(shownText);
        setText(shownText);
    }
    return (
        <Panel title={t.notes.note} onClose={onClose} onDelete={onDelete}>
            <div>
                <label htmlFor="note-text" className="mb-1 block text-xs text-muted-foreground">
                    {t.notes.text}
                </label>
                <Textarea
                    id="note-text"
                    value={text}
                    rows={3}
                    onChange={(e) => setText(e.target.value)}
                    onBlur={() => text !== shownText && onChange({ text: text.trim(), fromSpec: undefined })}
                    className="font-hand text-xl md:text-xl"
                />
                {note.fromSpec && <p className="mt-1 text-[11px] text-muted-foreground">{t.spec.fromSpecHint}</p>}
            </div>
            {attachedTo && (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-border px-3 py-2 text-xs text-muted-foreground">
                    <span className="min-w-0 truncate">{t.spec.attachedTo.replace('{name}', attachedTo)}</span>
                    <Button variant="ghost" size="xs" onClick={onDetach}>
                        {t.spec.detach}
                    </Button>
                </div>
            )}
            <div>
                <span className="mb-1 block text-xs text-muted-foreground">{t.notes.color}</span>
                <NoteColorPicker value={note.color} onChange={(color) => onChange({ color })} />
            </div>
            {note.points.length > 2 && (
                <Toggle
                    size="sm"
                    variant="outline"
                    pressed={note.smooth}
                    onPressedChange={(smooth) => onChange({ smooth })}
                    className="justify-start aria-pressed:border-brand aria-pressed:bg-brand/15"
                >
                    <SmoothCurveIcon />
                    {t.notes.smooth}
                </Toggle>
            )}
        </Panel>
    );
};

/**
 * The plan's heights (walls, doors, window sills and tops), in a popover on the toolbar. Single
 * walls, doors, windows and pieces of furniture can override them in their own inspector.
 */
export const PlanHeightsButton = ({
    heights,
    onChange,
}: {
    heights: PlanHeights;
    onChange: (heights: PlanHeights) => void;
}) => {
    const { t } = useLanguage();
    const fields: { key: keyof PlanHeights; label: string; min: number; max: number }[] = [
        { key: 'wall', label: t.view3d.wallHeight, min: 1, max: MAX_WALL_HEIGHT },
        { key: 'door', label: t.view3d.doorHeight, min: 1, max: heights.wall },
        { key: 'windowSill', label: t.view3d.windowSill, min: 0, max: heights.windowHead - 1 },
        { key: 'windowHead', label: t.view3d.windowHead, min: heights.windowSill + 1, max: heights.wall },
    ];
    return (
        <Popover>
            <PopoverTrigger render={<Button variant="outline" size="sm" className="shrink-0" />}>
                <HugeiconsIcon icon={RulerIcon} data-icon="inline-start" />
                {t.view3d.heights}
                <HugeiconsIcon icon={ArrowDown01Icon} data-icon="inline-end" />
            </PopoverTrigger>
            <PopoverContent align="start" className="w-72 gap-3">
                <div className="grid grid-cols-2 gap-2">
                    {fields.map(({ key, label, min, max }) => (
                        <CmField
                            key={key}
                            id={`plan-height-${key}`}
                            label={label}
                            value={heights[key]}
                            min={min}
                            max={max}
                            onCommit={(cm) => onChange({ ...heights, [key]: cm })}
                        />
                    ))}
                </div>
                <p className="text-xs text-muted-foreground">{t.view3d.heightsHint}</p>
                {(Object.keys(DEFAULT_HEIGHTS) as (keyof PlanHeights)[]).some(
                    (k) => heights[k] !== DEFAULT_HEIGHTS[k],
                ) && (
                    <Button variant="ghost" size="sm" className="self-start" onClick={() => onChange(DEFAULT_HEIGHTS)}>
                        <HugeiconsIcon icon={RefreshIcon} data-icon="inline-start" />
                        {t.view3d.resetHeights}
                    </Button>
                )}
            </PopoverContent>
        </Popover>
    );
};
