import { Cancel01Icon, Delete02Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useLanguage } from '@/context/LanguageContext';
import { MAX_WALL_THICKNESS, MIN_WALL_THICKNESS, type Wall, wallLength } from '@/lib/floor-plan';

/** A centimetre input that commits on blur or Enter and reverts on Escape or invalid input. */
export const CmField = ({
    id,
    label,
    value,
    min,
    max,
    onCommit,
    className,
}: {
    id: string;
    label: string;
    value: number;
    min: number;
    max?: number;
    onCommit: (value: number) => void;
    className?: string;
}) => {
    const shown = String(Math.round(value * 10) / 10);
    const [text, setText] = useState(shown);
    const [prevShown, setPrevShown] = useState(shown);
    if (shown !== prevShown) {
        setPrevShown(shown);
        setText(shown);
    }

    const commit = () => {
        const n = Number(text.replace(',', '.'));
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
                    inputMode="decimal"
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
                <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-xs text-muted-foreground">
                    cm
                </span>
            </div>
        </div>
    );
};

export const FloorPlanInspector = ({
    wall,
    onLengthChange,
    onThicknessChange,
    onDelete,
    onClose,
}: {
    wall: Wall;
    onLengthChange: (cm: number) => void;
    onThicknessChange: (cm: number) => void;
    onDelete: () => void;
    onClose: () => void;
}) => {
    const { t } = useLanguage();

    return (
        <div className="absolute top-3 right-3 w-56 rounded-2xl border border-border bg-background/95 p-3 shadow-sm backdrop-blur-sm">
            <div className="mb-2 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-foreground">{t.editor.wall}</h2>
                <Button variant="ghost" size="icon-xs" aria-label={t.editor.close} onClick={onClose}>
                    <HugeiconsIcon icon={Cancel01Icon} />
                </Button>
            </div>
            <div className="flex flex-col gap-2.5">
                <CmField
                    id="wall-length"
                    label={t.editor.length}
                    value={wallLength(wall)}
                    min={1}
                    onCommit={onLengthChange}
                />
                <CmField
                    id="wall-thickness"
                    label={t.editor.thickness}
                    value={wall.thickness}
                    min={MIN_WALL_THICKNESS}
                    max={MAX_WALL_THICKNESS}
                    onCommit={onThicknessChange}
                />
                <Button variant="destructive" size="sm" onClick={onDelete}>
                    <HugeiconsIcon icon={Delete02Icon} data-icon="inline-start" />
                    {t.editor.deleteWall}
                </Button>
            </div>
        </div>
    );
};
