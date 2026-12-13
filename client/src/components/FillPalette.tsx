import { ArrowDown01Icon, Eraser01Icon, RotateClockwiseIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';

import { FloorSwatch } from '@/components/FloorPattern';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Toggle } from '@/components/ui/toggle';
import { useLanguage } from '@/context/LanguageContext';
import { FLOOR_PATTERNS, type FloorPatternKind } from '@shared/floor-plan';
import { cn } from '@/lib/utils';

/** Soft colours for floors and areas, then deeper ones that suit furniture. */
export const FILL_COLORS = {
    linen: '#f3ece0',
    sand: '#e8d5b5',
    oak: '#d9b98b',
    walnut: '#b08968',
    sage: '#cfdcc7',
    mint: '#c6e5d9',
    sky: '#cfe3f1',
    lavender: '#ddd5ee',
    blush: '#f2d5cf',
    terracotta: '#e2b49a',
    stone: '#d9d6d3',
    slate: '#b9c2cb',
    white: '#ffffff',
    charcoal: '#4a4a4a',
    navy: '#2f4766',
    forest: '#3f5e4a',
    mustard: '#d9a53a',
    rust: '#b5562f',
} as const;

export const DEFAULT_FILL_COLOR = FILL_COLORS.sand;

/** What the paint tool puts down: a colour (or nothing: erase) and, on floors, a pattern. */
export type Paint = { color: string | null; pattern: FloorPatternKind; patternAngle: number };

export const DEFAULT_PAINT: Paint = { color: DEFAULT_FILL_COLOR, pattern: 'solid', patternAngle: 0 };

/** Patterns whose direction can be turned. */
const DIRECTIONAL: FloorPatternKind[] = ['planks', 'parquet', 'herringbone', 'chevron'];

export const Swatches = ({ value, onChange }: { value: string | null; onChange: (color: string) => void }) => {
    const { t } = useLanguage();
    const presets = Object.values(FILL_COLORS) as string[];
    const custom = value !== null && !presets.includes(value);
    return (
        <div
            className="grid grid-cols-[repeat(auto-fill,minmax(1.75rem,1fr))] gap-1.5"
            role="group"
            aria-label={t.fill.color}
        >
            {(Object.entries(FILL_COLORS) as [keyof typeof FILL_COLORS, string][]).map(([name, color]) => (
                <button
                    key={name}
                    type="button"
                    title={t.fill.colors[name]}
                    aria-label={t.fill.colors[name]}
                    aria-pressed={value === color}
                    onClick={() => onChange(color)}
                    className={cn(
                        'size-7 rounded-full border border-foreground/15 transition-transform hover:scale-110',
                        value === color && 'ring-2 ring-[#2dd4bf] ring-offset-2 ring-offset-popover',
                    )}
                    style={{ backgroundColor: color }}
                />
            ))}
            <label
                title={t.fill.custom}
                className={cn(
                    'relative size-7 cursor-pointer overflow-hidden rounded-full border border-foreground/15 bg-[conic-gradient(#f87171,#fbbf24,#4ade80,#38bdf8,#a78bfa,#f87171)]',
                    custom && 'ring-2 ring-[#2dd4bf] ring-offset-2 ring-offset-popover',
                )}
                style={custom ? { background: value } : undefined}
            >
                <input
                    type="color"
                    aria-label={t.fill.custom}
                    value={value ?? DEFAULT_FILL_COLOR}
                    onChange={(e) => onChange(e.target.value)}
                    className="absolute inset-0 cursor-pointer opacity-0"
                />
            </label>
        </div>
    );
};

/** The current paint, as a little floor swatch (or an eraser). */
const PaintChip = ({ paint }: { paint: Paint }) =>
    paint.color === null ? (
        <HugeiconsIcon icon={Eraser01Icon} />
    ) : (
        <FloorSwatch
            kind={paint.pattern}
            color={paint.color}
            angle={paint.patternAngle}
            className="size-5 rounded-full border border-foreground/20"
        />
    );

/** The fill tool's paint: colour, floor pattern and its direction, or the eraser. */
export const PaintPicker = ({
    value,
    onChange,
    className,
}: {
    value: Paint;
    onChange: (paint: Paint) => void;
    className?: string;
}) => {
    const { t } = useLanguage();
    const previewColor = value.color ?? DEFAULT_FILL_COLOR;
    return (
        <Popover>
            <PopoverTrigger
                render={<Button variant="outline" size="sm" className={cn('shrink-0 gap-1.5', className)} />}
            >
                <PaintChip paint={value} />
                {value.color === null ? t.fill.erase : t.fill.patterns[value.pattern]}
                <HugeiconsIcon icon={ArrowDown01Icon} className="opacity-60" />
            </PopoverTrigger>
            <PopoverContent align="start" className="w-80 gap-3">
                <div>
                    <h3 className="mb-2 text-xs font-medium text-muted-foreground">{t.fill.color}</h3>
                    <Swatches value={value.color} onChange={(color) => onChange({ ...value, color })} />
                </div>
                <div>
                    <h3 className="mb-2 text-xs font-medium text-muted-foreground">{t.fill.pattern}</h3>
                    <div className="grid grid-cols-4 gap-1.5" role="group" aria-label={t.fill.pattern}>
                        {FLOOR_PATTERNS.map((kind) => (
                            <button
                                key={kind}
                                type="button"
                                aria-pressed={value.pattern === kind}
                                onClick={() =>
                                    onChange({ ...value, pattern: kind, color: value.color ?? previewColor })
                                }
                                className={cn(
                                    'flex flex-col items-center gap-1 rounded-lg border border-border p-1 text-[11px] text-foreground hover:bg-muted',
                                    value.pattern === kind &&
                                        value.color !== null &&
                                        'border-[#2dd4bf] bg-[#2dd4bf]/10',
                                )}
                            >
                                <FloorSwatch
                                    kind={kind}
                                    color={previewColor}
                                    angle={DIRECTIONAL.includes(kind) ? value.patternAngle : 0}
                                    className="aspect-square w-full rounded-md"
                                />
                                {t.fill.patterns[kind]}
                            </button>
                        ))}
                    </div>
                    <p className="mt-1.5 text-[11px] text-muted-foreground">{t.fill.patternHint}</p>
                </div>
                <div className="flex gap-1.5">
                    <Toggle
                        size="sm"
                        variant="outline"
                        disabled={!DIRECTIONAL.includes(value.pattern)}
                        pressed={value.patternAngle === 90}
                        onPressedChange={(turned) => onChange({ ...value, patternAngle: turned ? 90 : 0 })}
                        className="flex-1 text-xs aria-pressed:border-[#2dd4bf] aria-pressed:bg-[#2dd4bf]/15"
                    >
                        <HugeiconsIcon icon={RotateClockwiseIcon} />
                        {t.fill.turnPattern}
                    </Toggle>
                    <Toggle
                        size="sm"
                        variant="outline"
                        pressed={value.color === null}
                        onPressedChange={(erase) => onChange({ ...value, color: erase ? null : DEFAULT_FILL_COLOR })}
                        className="flex-1 text-xs aria-pressed:border-[#2dd4bf] aria-pressed:bg-[#2dd4bf]/15"
                    >
                        <HugeiconsIcon icon={Eraser01Icon} />
                        {t.fill.erase}
                    </Toggle>
                </div>
            </PopoverContent>
        </Popover>
    );
};

/** Colour for one piece of furniture, in its inspector: swatches and "no colour". */
export const FurnitureColorPicker = ({
    value,
    onChange,
}: {
    value: string | undefined;
    onChange: (color: string | undefined) => void;
}) => {
    const { t } = useLanguage();
    return (
        <div>
            <div className="mb-1 flex items-center justify-between">
                <span className="text-xs text-muted-foreground">{t.fill.color}</span>
                {value && (
                    <button
                        type="button"
                        onClick={() => onChange(undefined)}
                        className="text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                    >
                        {t.furniture.noColor}
                    </button>
                )}
            </div>
            <Swatches value={value ?? null} onChange={onChange} />
        </div>
    );
};
