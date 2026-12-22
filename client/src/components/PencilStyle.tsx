import { Cancel01Icon, RefreshIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';

import { FurnitureSymbol } from '@/components/FurnitureSymbol';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Toggle } from '@/components/ui/toggle';
import { useLanguage } from '@/context/LanguageContext';
import { SHADOW_LIMITS, type ShadowStyle } from '@/hooks/use-shadow-style';
import { MARKER_LIMITS, type MarkerStyle } from '@/hooks/use-marker-style';
import { SUN_LIMITS, type SunStyle } from '@/hooks/use-sun-style';
import { SKETCH_COLORS, SKETCH_LIMITS, type SketchColor, type SketchStyle } from '@/hooks/use-sketch-style';
import { cn } from '@/lib/utils';
import { OVERHEAD_MODES, type OverheadMode } from '@shared/drawing-styles';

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

export const Slider = ({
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
            className="w-full accent-brand"
        />
    </div>
);

/** A sofa and a rug drawn with the current settings, at half a pixel per centimetre. */
const Preview = ({ style, shadow }: { style: SketchStyle; shadow: ShadowStyle }) => {
    const pencil = style.enabled;
    const pass = secondPassOf(style);
    const width = pencil ? style.thickness : 1.25;
    const color = pencil ? SKETCH_COLOR_CLASS[style.color] : 'stroke-foreground/70';
    const scale = 0.5;
    const sofa = (strokeWidth: number, opacity = 1, extra = '') => (
        <g
            transform={`${extra} translate(90 36) scale(${scale})`}
            strokeWidth={strokeWidth}
            opacity={opacity}
            className={cn('[&_*]:[vector-effect:non-scaling-stroke]', opacity < 1 && '[&_*]:fill-none!')}
        >
            <FurnitureSymbol shape="sofa" width={220} depth={95} />
        </g>
    );
    const rad = (shadow.direction * Math.PI) / 180;
    return (
        <svg
            viewBox="0 0 180 120"
            className="h-28 w-full rounded-xl border border-border bg-muted/30"
            aria-hidden="true"
        >
            <PencilFilters prefix="style-preview" style={style} />
            <defs>
                <filter id="style-preview-shadow" filterUnits="userSpaceOnUse" x="0" y="0" width="100%" height="100%">
                    <feDropShadow
                        dx={Math.cos(rad) * shadow.distance * scale}
                        dy={Math.sin(rad) * shadow.distance * scale}
                        stdDeviation={(shadow.softness * scale) / 2}
                        floodColor="#000"
                        floodOpacity={shadow.strength}
                    />
                </filter>
            </defs>
            <g filter={pencil ? 'url(#style-preview-freehand)' : undefined} className={color}>
                <g
                    transform={`translate(90 88) scale(${scale})`}
                    strokeWidth={width}
                    className="[&_*]:[vector-effect:non-scaling-stroke]"
                >
                    <FurnitureSymbol shape="rug" width={240} depth={56} />
                </g>
            </g>
            <g filter={shadow.enabled ? 'url(#style-preview-shadow)' : undefined}>
                <g filter={pencil ? 'url(#style-preview-ruler)' : undefined} className={color}>
                    {pencil &&
                        pass.opacity > 0 &&
                        sofa(pass.width, pass.opacity, `translate(${pass.offset.x} ${pass.offset.y})`)}
                    {sofa(width)}
                </g>
            </g>
        </svg>
    );
};

/** A section's on/off switch, in a bordered row. */
const SectionSwitch = ({
    label,
    checked,
    onChange,
}: {
    label: string;
    checked: boolean;
    onChange: (checked: boolean) => void;
}) => (
    <label className="mb-3 flex items-center justify-between rounded-xl border border-border px-3 py-2.5 text-sm text-foreground">
        {label}
        <Switch checked={checked} onCheckedChange={onChange} />
    </label>
);

/** Shadow settings: how dark, how soft, how far and which way they fall. */
const ShadowSection = ({
    style,
    onChange,
    onReset,
}: {
    style: ShadowStyle;
    onChange: (patch: Partial<ShadowStyle>) => void;
    onReset: () => void;
}) => {
    const { t } = useLanguage();
    const cm = (n: number) => `${Math.round(n)} cm`;
    return (
        <section aria-labelledby="style-shadows">
            <h3 id="style-shadows" className="mb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                {t.shadow.title}
            </h3>
            <SectionSwitch
                label={t.shadow.enabled}
                checked={style.enabled}
                onChange={(enabled) => onChange({ enabled })}
            />
            <div className={cn('flex flex-col gap-3.5', !style.enabled && 'opacity-50')}>
                <Slider
                    id="shadow-strength"
                    label={t.shadow.strength}
                    value={style.strength}
                    format={(n) => `${Math.round(n * 100)}%`}
                    limits={SHADOW_LIMITS.strength}
                    onChange={(strength) => onChange({ strength, enabled: true })}
                />
                <Slider
                    id="shadow-softness"
                    label={t.shadow.softness}
                    value={style.softness}
                    format={(n) => (n === 0 ? t.shadow.sharp : cm(n))}
                    limits={SHADOW_LIMITS.softness}
                    onChange={(softness) => onChange({ softness, enabled: true })}
                />
                <Slider
                    id="shadow-distance"
                    label={t.shadow.distance}
                    value={style.distance}
                    format={cm}
                    limits={SHADOW_LIMITS.distance}
                    onChange={(distance) => onChange({ distance, enabled: true })}
                />
                <DirectionPicker
                    label={t.shadow.direction}
                    value={style.direction}
                    names={t.shadow.directions}
                    onChange={(direction) => onChange({ direction, enabled: true })}
                />
                <label className="flex items-center justify-between gap-3 text-sm text-foreground">
                    {t.shadow.walls}
                    <Switch checked={style.walls} onCheckedChange={(walls) => onChange({ walls, enabled: true })} />
                </label>
                <Button variant="outline" size="sm" onClick={onReset}>
                    <HugeiconsIcon icon={RefreshIcon} data-icon="inline-start" />
                    {t.shadow.reset}
                </Button>
            </div>
        </section>
    );
};

/** A 3×3 grid of arrows around the centre, one per direction (degrees clockwise from right). */
const DIRECTION_GRID: (number | null)[] = [225, 270, 315, 180, null, 0, 135, 90, 45];

const DirectionPicker = ({
    label,
    value,
    names,
    onChange,
}: {
    label: string;
    value: number;
    /** Accessible name of each direction, by degrees. */
    names: Record<string, string>;
    onChange: (direction: number) => void;
}) => (
    <div className="flex items-center justify-between gap-3">
        <span className="text-xs text-muted-foreground">{label}</span>
        <div className="grid grid-cols-3 gap-0.5" role="group" aria-label={label}>
            {DIRECTION_GRID.map((deg) =>
                deg === null ? (
                    <span key="centre" className="grid size-7 place-items-center" aria-hidden="true">
                        <span className="size-3 rounded-sm bg-foreground/70" />
                    </span>
                ) : (
                    <Toggle
                        key={deg}
                        size="sm"
                        pressed={value === deg}
                        onPressedChange={() => onChange(deg)}
                        aria-label={names[String(deg)]}
                        className="size-7 min-w-0 p-0 aria-pressed:bg-brand/20"
                    >
                        <svg viewBox="0 0 16 16" className="size-3.5" aria-hidden="true">
                            <path
                                d="M3 8 H12 M9 5 L12 8 L9 11"
                                transform={`rotate(${deg} 8 8)`}
                                className="fill-none stroke-current"
                                strokeWidth={1.6}
                                strokeLinecap="round"
                                strokeLinejoin="round"
                            />
                        </svg>
                    </Toggle>
                ),
            )}
        </div>
    </div>
);

/** Sunlight settings: which way it falls, how high the sun stands, how bright and how soft. */
const SunSection = ({
    style,
    onChange,
    onReset,
}: {
    style: SunStyle;
    onChange: (patch: Partial<SunStyle>) => void;
    onReset: () => void;
}) => {
    const { t } = useLanguage();
    return (
        <section aria-labelledby="style-sun" className="mt-5">
            <h3 id="style-sun" className="mb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                {t.sun.title}
            </h3>
            <SectionSwitch
                label={t.sun.enabled}
                checked={style.enabled}
                onChange={(enabled) => onChange({ enabled })}
            />
            <div className={cn('flex flex-col gap-3.5', !style.enabled && 'opacity-50')}>
                <DirectionPicker
                    label={t.sun.direction}
                    value={style.direction}
                    names={t.sun.directions}
                    onChange={(direction) => onChange({ direction, enabled: true })}
                />
                <Slider
                    id="sun-height"
                    label={t.sun.height}
                    value={style.height}
                    format={(n) => `${Math.round(n)}°`}
                    limits={SUN_LIMITS.height}
                    onChange={(height) => onChange({ height, enabled: true })}
                />
                <Slider
                    id="sun-strength"
                    label={t.sun.strength}
                    value={style.strength}
                    format={(n) => `${Math.round(n * 100)}%`}
                    limits={SUN_LIMITS.strength}
                    onChange={(strength) => onChange({ strength, enabled: true })}
                />
                <Slider
                    id="sun-softness"
                    label={t.sun.softness}
                    value={style.softness}
                    format={(n) => (n === 0 ? t.shadow.sharp : `${Math.round(n)} cm`)}
                    limits={SUN_LIMITS.softness}
                    onChange={(softness) => onChange({ softness, enabled: true })}
                />
                <p className="text-[11px] text-muted-foreground">{t.sun.hint}</p>
                <Button variant="outline" size="sm" onClick={onReset}>
                    <HugeiconsIcon icon={RefreshIcon} data-icon="inline-start" />
                    {t.sun.reset}
                </Button>
            </div>
        </section>
    );
};

/** Marker colouring of floors: how streaky, how much paper shows, how dark the edges get. */
const MarkerSection = ({
    style,
    onChange,
    onReset,
}: {
    style: MarkerStyle;
    onChange: (patch: Partial<MarkerStyle>) => void;
    onReset: () => void;
}) => {
    const { t } = useLanguage();
    const pct = (n: number) => `${Math.round(n * 100)}%`;
    return (
        <section aria-labelledby="style-marker" className="mt-5">
            <h3 id="style-marker" className="mb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                {t.marker.title}
            </h3>
            <SectionSwitch
                label={t.marker.enabled}
                checked={style.enabled}
                onChange={(enabled) => onChange({ enabled })}
            />
            <div className={cn('flex flex-col gap-3.5', !style.enabled && 'opacity-50')}>
                <Slider
                    id="marker-streaks"
                    label={t.marker.streaks}
                    value={style.streaks}
                    format={pct}
                    limits={MARKER_LIMITS.streaks}
                    onChange={(streaks) => onChange({ streaks, enabled: true })}
                />
                <Slider
                    id="marker-paper"
                    label={t.marker.paper}
                    value={style.paper}
                    format={pct}
                    limits={MARKER_LIMITS.paper}
                    onChange={(paper) => onChange({ paper, enabled: true })}
                />
                <Slider
                    id="marker-edges"
                    label={t.marker.edges}
                    value={style.edges}
                    format={pct}
                    limits={MARKER_LIMITS.edges}
                    onChange={(edges) => onChange({ edges, enabled: true })}
                />
                <p className="text-[11px] text-muted-foreground">{t.marker.hint}</p>
                <Button variant="outline" size="sm" onClick={onReset}>
                    <HugeiconsIcon icon={RefreshIcon} data-icon="inline-start" />
                    {t.marker.reset}
                </Button>
            </div>
        </section>
    );
};

/** Side drawer with the drawing style (pencil and shadows), like the furniture library. */
export const StylePanel = ({
    sketch,
    onSketchChange,
    onSketchReset,
    shadow,
    onShadowChange,
    onShadowReset,
    sun,
    onSunChange,
    onSunReset,
    marker,
    onMarkerChange,
    onMarkerReset,
    detail,
    onDetailChange,
    overhead,
    onOverheadChange,
    onClose,
}: {
    sketch: SketchStyle;
    onSketchChange: (patch: Partial<SketchStyle>) => void;
    onSketchReset: () => void;
    shadow: ShadowStyle;
    onShadowChange: (patch: Partial<ShadowStyle>) => void;
    onShadowReset: () => void;
    sun: SunStyle;
    onSunChange: (patch: Partial<SunStyle>) => void;
    onSunReset: () => void;
    marker: MarkerStyle;
    onMarkerChange: (patch: Partial<MarkerStyle>) => void;
    onMarkerReset: () => void;
    detail: boolean;
    onDetailChange: (detail: boolean) => void;
    overhead: OverheadMode;
    onOverheadChange: (mode: OverheadMode) => void;
    onClose: () => void;
}) => {
    const { t } = useLanguage();
    const px = (n: number) => `${n.toFixed(1)} px`;
    const style = sketch;
    const onChange = onSketchChange;
    const onReset = onSketchReset;
    return (
        <aside className="flex w-72 shrink-0 flex-col border-r border-border bg-background" aria-label={t.style.title}>
            <div className="flex items-center justify-between px-3 pt-3">
                <h2 className="text-sm font-semibold text-foreground">{t.style.title}</h2>
                <Button variant="ghost" size="icon-xs" aria-label={t.editor.close} onClick={onClose}>
                    <HugeiconsIcon icon={Cancel01Icon} />
                </Button>
            </div>
            <p className="px-3 pb-3 text-xs text-muted-foreground">{t.style.description}</p>

            <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
                <div className="mb-4">
                    <Preview style={sketch} shadow={shadow} />
                </div>

                <section aria-labelledby="style-pencil" className="mb-5">
                    <h3
                        id="style-pencil"
                        className="mb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase"
                    >
                        {t.pencil.title}
                    </h3>
                    <SectionSwitch
                        label={t.pencil.enabled}
                        checked={style.enabled}
                        onChange={(enabled) => onChange({ enabled })}
                    />

                    <div className={cn('flex flex-col gap-3.5', !style.enabled && 'opacity-50')}>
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
                                        className="justify-start gap-2 text-xs aria-pressed:border-brand aria-pressed:bg-brand/15"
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
                            <Switch
                                checked={style.walls}
                                onCheckedChange={(walls) => onChange({ walls, enabled: true })}
                            />
                        </label>

                        <Button variant="outline" size="sm" onClick={onReset}>
                            <HugeiconsIcon icon={RefreshIcon} data-icon="inline-start" />
                            {t.pencil.reset}
                        </Button>
                    </div>
                </section>

                <ShadowSection style={shadow} onChange={onShadowChange} onReset={onShadowReset} />
                <SunSection style={sun} onChange={onSunChange} onReset={onSunReset} />
                <MarkerSection style={marker} onChange={onMarkerChange} onReset={onMarkerReset} />
                <section aria-labelledby="style-detail" className="mt-5">
                    <h3
                        id="style-detail"
                        className="mb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase"
                    >
                        {t.detail.title}
                    </h3>
                    <SectionSwitch label={t.detail.enabled} checked={detail} onChange={onDetailChange} />
                    <p className="-mt-1 text-[11px] text-muted-foreground">{t.detail.hint}</p>
                </section>
                <section aria-labelledby="style-overhead" className="mt-5">
                    <h3
                        id="style-overhead"
                        className="mb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase"
                    >
                        {t.overhead.title}
                    </h3>
                    <div className="grid grid-cols-3 gap-1" role="group" aria-label={t.overhead.title}>
                        {OVERHEAD_MODES.map((mode) => (
                            <Toggle
                                key={mode}
                                size="sm"
                                variant="outline"
                                pressed={overhead === mode}
                                onPressedChange={() => onOverheadChange(mode)}
                                className="px-1 text-xs aria-pressed:border-brand aria-pressed:bg-brand/15"
                            >
                                {t.overhead.modes[mode]}
                            </Toggle>
                        ))}
                    </div>
                    <p className="mt-1.5 text-[11px] text-muted-foreground">{t.overhead.hint}</p>
                </section>
            </div>
        </aside>
    );
};
