import { Cancel01Icon, RefreshIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';

import { FurnitureSymbol } from '@/components/FurnitureSymbol';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Toggle } from '@/components/ui/toggle';
import { useLanguage } from '@/context/LanguageContext';
import { SKETCH_COLORS, SKETCH_LIMITS, type SketchColor, type SketchStyle } from '@/hooks/use-sketch-style';
import { cn } from '@/lib/utils';

/** Stroke colour of furniture drawn in each pencil, lighter on dark paper. */
export const SKETCH_COLOR_CLASS: Record<SketchColor, string> = {
    graphite: 'stroke-foreground/70',
    charcoal: 'stroke-foreground',
    sepia: 'stroke-[#8b5a2b] dark:stroke-[#d9a66c]',
    blue: 'stroke-[#0369a1] dark:stroke-[#7dd3fc]',
};

/**
 * The two filters of the pencil style, with ids `${prefix}-ruler` (grain only: a pencil along a
 * ruler) and `${prefix}-freehand` (lines that also wander, for rugs).
 */
export const PencilFilters = ({ prefix, style }: { prefix: string; style: SketchStyle }) => (
    <defs>
        <filter id={`${prefix}-ruler`} filterUnits="userSpaceOnUse" x="0" y="0" width="100%" height="100%">
            <feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves="2" seed="3" result="grain" />
            <feDisplacementMap in="SourceGraphic" in2="grain" scale={style.grain} />
        </filter>
        <filter id={`${prefix}-freehand`} filterUnits="userSpaceOnUse" x="0" y="0" width="100%" height="100%">
            <feTurbulence type="fractalNoise" baseFrequency="0.012" numOctaves="2" seed="7" result="wander" />
            <feDisplacementMap in="SourceGraphic" in2="wander" scale={style.rugWander} result="freehand" />
            <feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves="2" seed="3" result="grain" />
            <feDisplacementMap in="freehand" in2="grain" scale={style.grain} />
        </filter>
    </defs>
);

/** Width and offset of the faint second pass for a style. */
export const secondPassOf = (style: SketchStyle) => ({
    width: Math.max(0.4, style.thickness * 0.55),
    opacity: style.secondPass,
    offset: { x: style.offset, y: style.offset * 0.75 },
});

const Slider = ({
    id,
    label,
    value,
    format,
    limits,
    onChange,
}: {
    id: string;
    label: string;
    value: number;
    format: (n: number) => string;
    limits: { min: number; max: number; step: number };
    onChange: (n: number) => void;
}) => (
    <div>
        <div className="mb-1 flex items-center justify-between text-xs">
            <label htmlFor={id} className="text-muted-foreground">
                {label}
            </label>
            <span className="tabular-nums text-foreground">{format(value)}</span>
        </div>
        <input
            id={id}
            type="range"
            min={limits.min}
            max={limits.max}
            step={limits.step}
            value={value}
            onChange={(e) => onChange(Number(e.target.value))}
            className="w-full accent-[#2dd4bf]"
        />
    </div>
);

/** A sofa and a rug drawn with the current settings. */
const Preview = ({ style }: { style: SketchStyle }) => {
    const pass = secondPassOf(style);
    const sofa = (strokeWidth: number, opacity = 1, extra = '') => (
        <g
            transform={`${extra} translate(90 36) scale(0.5)`}
            strokeWidth={strokeWidth}
            opacity={opacity}
            className={cn('[&_*]:[vector-effect:non-scaling-stroke]', opacity < 1 && '[&_*]:fill-none!')}
        >
            <FurnitureSymbol shape="sofa" width={220} depth={95} />
        </g>
    );
    return (
        <svg
            viewBox="0 0 180 120"
            className="h-28 w-full rounded-xl border border-border bg-muted/30"
            aria-hidden="true"
        >
            <PencilFilters prefix="pencil-preview" style={style} />
            <g filter="url(#pencil-preview-freehand)" className={SKETCH_COLOR_CLASS[style.color]}>
                <g
                    transform="translate(90 88) scale(0.5)"
                    strokeWidth={style.thickness}
                    className="[&_*]:[vector-effect:non-scaling-stroke]"
                >
                    <FurnitureSymbol shape="rug" width={240} depth={56} />
                </g>
            </g>
            <g filter="url(#pencil-preview-ruler)" className={SKETCH_COLOR_CLASS[style.color]}>
                {pass.opacity > 0 && sofa(pass.width, pass.opacity, `translate(${pass.offset.x} ${pass.offset.y})`)}
                {sofa(style.thickness)}
            </g>
        </svg>
    );
};

/** Side drawer with the pencil-style settings, like the furniture library. */
export const PencilStylePanel = ({
    style,
    onChange,
    onReset,
    onClose,
}: {
    style: SketchStyle;
    onChange: (patch: Partial<SketchStyle>) => void;
    onReset: () => void;
    onClose: () => void;
}) => {
    const { t } = useLanguage();
    const px = (n: number) => `${n.toFixed(1)} px`;
    return (
        <aside className="flex w-72 shrink-0 flex-col border-r border-border bg-background" aria-label={t.pencil.title}>
            <div className="flex items-center justify-between px-3 pt-3">
                <h2 className="text-sm font-semibold text-foreground">{t.pencil.title}</h2>
                <Button variant="ghost" size="icon-xs" aria-label={t.editor.close} onClick={onClose}>
                    <HugeiconsIcon icon={Cancel01Icon} />
                </Button>
            </div>
            <p className="px-3 pb-3 text-xs text-muted-foreground">{t.pencil.description}</p>

            <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
                <label className="mb-3 flex items-center justify-between rounded-xl border border-border px-3 py-2.5 text-sm text-foreground">
                    {t.pencil.enabled}
                    <Switch checked={style.enabled} onCheckedChange={(enabled) => onChange({ enabled })} />
                </label>

                <div className={cn('flex flex-col gap-3.5', !style.enabled && 'opacity-50')}>
                    <Preview style={style} />

                    <Slider
                        id="pencil-thickness"
                        label={t.pencil.thickness}
                        value={style.thickness}
                        format={px}
                        limits={SKETCH_LIMITS.thickness}
                        onChange={(thickness) => onChange({ thickness, enabled: true })}
                    />
                    <Slider
                        id="pencil-grain"
                        label={t.pencil.grain}
                        value={style.grain}
                        format={px}
                        limits={SKETCH_LIMITS.grain}
                        onChange={(grain) => onChange({ grain, enabled: true })}
                    />
                    <Slider
                        id="pencil-second-pass"
                        label={t.pencil.secondPass}
                        value={style.secondPass}
                        format={(n) => (n === 0 ? t.pencil.off : `${Math.round(n * 100)}%`)}
                        limits={SKETCH_LIMITS.secondPass}
                        onChange={(secondPass) => onChange({ secondPass, enabled: true })}
                    />
                    <Slider
                        id="pencil-offset"
                        label={t.pencil.offset}
                        value={style.offset}
                        format={px}
                        limits={SKETCH_LIMITS.offset}
                        onChange={(offset) => onChange({ offset, enabled: true })}
                    />
                    <Slider
                        id="pencil-rug-wander"
                        label={t.pencil.rugWander}
                        value={style.rugWander}
                        format={(n) => (n === 0 ? t.pencil.straight : px(n))}
                        limits={SKETCH_LIMITS.rugWander}
                        onChange={(rugWander) => onChange({ rugWander, enabled: true })}
                    />

                    <div>
                        <span className="mb-1 block text-xs text-muted-foreground">{t.pencil.color}</span>
                        <div className="grid grid-cols-2 gap-1" role="group" aria-label={t.pencil.color}>
                            {SKETCH_COLORS.map((c) => (
                                <Toggle
                                    key={c}
                                    size="sm"
                                    variant="outline"
                                    pressed={style.color === c}
                                    onPressedChange={() => onChange({ color: c, enabled: true })}
                                    className="justify-start gap-2 text-xs aria-pressed:border-[#2dd4bf] aria-pressed:bg-[#2dd4bf]/15"
                                >
                                    <svg viewBox="0 0 20 20" className="size-4" aria-hidden="true">
                                        <path
                                            d="M3 15 L 17 5"
                                            className={cn('fill-none', SKETCH_COLOR_CLASS[c])}
                                            strokeWidth={3}
                                            strokeLinecap="round"
                                        />
                                    </svg>
                                    {t.pencil.colors[c]}
                                </Toggle>
                            ))}
                        </div>
                    </div>

                    <label className="flex items-center justify-between gap-3 text-sm text-foreground">
                        <span>
                            {t.pencil.walls}
                            <span className="block text-xs text-muted-foreground">{t.pencil.wallsHint}</span>
                        </span>
                        <Switch checked={style.walls} onCheckedChange={(walls) => onChange({ walls, enabled: true })} />
                    </label>

                    <Button variant="outline" size="sm" onClick={onReset}>
                        <HugeiconsIcon icon={RefreshIcon} data-icon="inline-start" />
                        {t.pencil.reset}
                    </Button>
                </div>
            </div>
        </aside>
    );
};
