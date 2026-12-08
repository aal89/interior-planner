import { Eraser01Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';

import { Toggle } from '@/components/ui/toggle';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useLanguage } from '@/context/LanguageContext';
import { cn } from '@/lib/utils';

/** Floor and area colours: soft enough to sit under furniture and notes. */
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
} as const;

export const DEFAULT_FILL_COLOR = FILL_COLORS.sand;

/** Swatches for the fill tool, a custom colour, and an eraser (`null`). */
export const FillPalette = ({
    value,
    onChange,
    className,
}: {
    value: string | null;
    onChange: (color: string | null) => void;
    className?: string;
}) => {
    const { t } = useLanguage();
    const presets = Object.values(FILL_COLORS) as string[];
    const custom = value !== null && !presets.includes(value);
    return (
        <div className={cn('flex items-center gap-0.5', className)} role="group" aria-label={t.fill.color}>
            {(Object.entries(FILL_COLORS) as [keyof typeof FILL_COLORS, string][]).map(([name, color]) => (
                <Tooltip key={name}>
                    <TooltipTrigger
                        render={
                            <button
                                type="button"
                                aria-label={t.fill.colors[name]}
                                aria-pressed={value === color}
                                onClick={() => onChange(color)}
                                className={cn(
                                    'size-6 shrink-0 rounded-full border border-foreground/15 transition-transform hover:scale-110',
                                    value === color && 'ring-2 ring-[#2dd4bf] ring-offset-1 ring-offset-background',
                                )}
                                style={{ backgroundColor: color }}
                            />
                        }
                    />
                    <TooltipContent side="bottom">{t.fill.colors[name]}</TooltipContent>
                </Tooltip>
            ))}
            <Tooltip>
                <TooltipTrigger
                    render={
                        <label
                            className={cn(
                                'relative ml-1 size-6 shrink-0 cursor-pointer overflow-hidden rounded-full border border-foreground/15 bg-[conic-gradient(#f87171,#fbbf24,#4ade80,#38bdf8,#a78bfa,#f87171)]',
                                custom && 'ring-2 ring-[#2dd4bf] ring-offset-1 ring-offset-background',
                            )}
                            style={custom ? { background: value } : undefined}
                        />
                    }
                >
                    <input
                        type="color"
                        aria-label={t.fill.custom}
                        value={value ?? DEFAULT_FILL_COLOR}
                        onChange={(e) => onChange(e.target.value)}
                        className="absolute inset-0 cursor-pointer opacity-0"
                    />
                </TooltipTrigger>
                <TooltipContent side="bottom">{t.fill.custom}</TooltipContent>
            </Tooltip>
            <Tooltip>
                <TooltipTrigger
                    render={
                        <Toggle
                            size="sm"
                            aria-label={t.fill.erase}
                            pressed={value === null}
                            onPressedChange={() => onChange(null)}
                            className="ml-1 aria-pressed:bg-[#2dd4bf]/15 aria-pressed:text-foreground"
                        />
                    }
                >
                    <HugeiconsIcon icon={Eraser01Icon} />
                </TooltipTrigger>
                <TooltipContent side="bottom">{t.fill.erase}</TooltipContent>
            </Tooltip>
        </div>
    );
};
