import {
    ArrowDataTransferHorizontalIcon,
    Cancel01Icon,
    Copy01Icon,
    Delete02Icon,
    FlipHorizontalIcon,
    RotateClockwiseIcon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useState } from 'react';

import { FurnitureColorPicker } from '@/components/FillPalette';
import { furnitureName } from '@/components/FurnitureLibrary';
import { Button } from '@/components/ui/button';
import { NOTE_COLOR_CLASS, SmoothCurveIcon } from '@/components/FloorPlanCanvas';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Toggle } from '@/components/ui/toggle';
import { useLanguage } from '@/context/LanguageContext';
import {
    type FurnitureItem,
    MAX_WALL_THICKNESS,
    DOOR_STYLES,
    MIN_OPENING_WIDTH,
    WINDOW_COVERINGS,
    MIN_WALL_THICKNESS,
    NOTE_COLORS,
    type Note,
    type NoteColor,
    type Opening,
    type Stair,
    type StairTurn,
    type Wall,
    wallLength,
} from '@/lib/floor-plan';
import { canBeBuiltIn, catalogItem } from '@/lib/furniture';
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
        <div className="absolute top-3 right-3 w-60 rounded-2xl border border-border bg-background/95 p-3 shadow-sm backdrop-blur-sm">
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

export const WallInspector = ({
    wall,
    innerLength,
    onLengthChange,
    onThicknessChange,
    onDelete,
    onClose,
}: {
    wall: Wall;
    /** Measured along the inside face; editing it moves the wall's `b` end. */
    innerLength: number;
    onLengthChange: (cm: number) => void;
    onThicknessChange: (cm: number) => void;
    onDelete: () => void;
    onClose: () => void;
}) => {
    const { t } = useLanguage();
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
        </Panel>
    );
};

export const OpeningInspector = ({
    opening,
    maxWidth,
    onChange,
    onDelete,
    onClose,
}: {
    opening: Opening;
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
                <>
                    <Segmented
                        label={t.editor.doorStyle}
                        options={DOOR_STYLES.map((value) => ({ value, label: t.editor.doorStyles[value] }))}
                        value={style}
                        onChange={(next) => onChange({ style: next === 'swing' ? undefined : next })}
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
                options.length === 4 ? 'grid-cols-2' : 'grid-flow-col auto-cols-fr',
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
                    className="h-7 text-xs aria-pressed:bg-[#2dd4bf]/15"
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
                        className="h-7 flex-1 text-xs aria-pressed:bg-[#2dd4bf]/15"
                    >
                        {o.label}
                    </Toggle>
                ))}
            </div>
        </div>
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
    return (
        <Panel title={t.editor.stairs} onClose={onClose} onDelete={onDelete}>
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
            <TurnPicker
                label={t.editor.bottomTurn}
                value={stair.bottomTurn}
                onChange={(bottomTurn) => onChange({ bottomTurn })}
            />
            <TurnPicker label={t.editor.topTurn} value={stair.topTurn} onChange={(topTurn) => onChange({ topTurn })} />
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

export const FurnitureInspector = ({
    item,
    onChange,
    onDuplicate,
    onDelete,
    onClose,
}: {
    item: FurnitureItem;
    onChange: (patch: Partial<FurnitureItem>) => void;
    onDuplicate: () => void;
    onDelete: () => void;
    onClose: () => void;
}) => {
    const { t } = useLanguage();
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
                    onCommit={(depth) => onChange({ depth })}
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
            <FurnitureColorPicker value={item.color} onChange={(color) => onChange({ color })} />
            <ActionButton icon={Copy01Icon} label={t.furniture.duplicate} onClick={onDuplicate} />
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
                    className="size-7 min-w-0 p-0 aria-pressed:bg-[#2dd4bf]/15"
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

export const NoteInspector = ({
    note,
    onChange,
    onDelete,
    onClose,
}: {
    note: Note;
    onChange: (patch: Partial<Note>) => void;
    onDelete: () => void;
    onClose: () => void;
}) => {
    const { t } = useLanguage();
    const [text, setText] = useState(note.text);
    const [prev, setPrev] = useState(note.text);
    if (note.text !== prev) {
        setPrev(note.text);
        setText(note.text);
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
                    onBlur={() => text !== note.text && onChange({ text: text.trim() })}
                    className="font-hand text-xl md:text-xl"
                />
            </div>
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
                    className="justify-start aria-pressed:border-[#2dd4bf] aria-pressed:bg-[#2dd4bf]/15"
                >
                    <SmoothCurveIcon />
                    {t.notes.smooth}
                </Toggle>
            )}
        </Panel>
    );
};
