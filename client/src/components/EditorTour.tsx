import { Popover as PopoverPrimitive } from '@base-ui/react/popover';
import { useLayoutEffect, useRef, useState } from 'react';

import { Button } from '@/components/ui/button';
import { useLanguage } from '@/context/LanguageContext';

/** The parts of the editor the tour points at, in order. Each is marked there with `data-tour`. */
const STEPS = [
    { id: 'tools', side: 'bottom', align: 'start' },
    { id: 'canvas', side: 'bottom', align: 'center' },
    { id: 'furniture', side: 'right', align: 'start' },
    { id: 'more', side: 'bottom', align: 'center' },
    { id: 'view', side: 'bottom', align: 'start' },
    { id: 'ai', side: 'bottom', align: 'center' },
] as const;

export type TourStep = (typeof STEPS)[number]['id'];

/** Room between a highlighted part and the edge of its highlight. */
const PADDING = 4;

/**
 * A short tour of the editor: one popover after another, with the part it is about lit up and the rest dimmed
 * and out of reach until they click through or skip it. Mounted while it runs, so it always starts at the start.
 */
export const EditorTour = ({
    onStep,
    onClose,
    onShowAi,
}: {
    /** Called as a step begins, to bring what it points at on screen. */
    onStep: (step: TourStep) => void;
    onClose: () => void;
    /** The last step's offer: how to connect an AI assistant. */
    onShowAi: () => void;
}) => {
    const { t } = useLanguage();
    const [index, setIndex] = useState(0);
    const [rect, setRect] = useState<DOMRect | null>(null);
    const nextRef = useRef<HTMLButtonElement>(null);
    const { id, side, align } = STEPS[index];
    const last = index === STEPS.length - 1;
    const copy = t.tour.steps[id];

    // Before paint, so the highlight never shows at the previous step's place.
    useLayoutEffect(() => {
        const target = document.querySelector(`[data-tour="${id}"]`);
        if (!target) return;
        // The toolbar scrolls sideways when the window is narrow.
        target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        const measure = () => setRect(target.getBoundingClientRect());
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(target);
        window.addEventListener('resize', measure);
        return () => {
            observer.disconnect();
            window.removeEventListener('resize', measure);
        };
    }, [id]);

    const go = (to: number) => {
        onStep(STEPS[to].id);
        setIndex(to);
    };

    if (!rect) return null;

    // The canvas is too big to stand beside: its popover goes in it, at the top.
    const anchor = id === 'canvas' ? new DOMRect(rect.x + rect.width / 2, rect.y, 0, 0) : rect;

    return (
        <PopoverPrimitive.Root
            open
            modal
            onOpenChange={(_open, details) => {
                // Clicking beside it does nothing: only its own buttons and Escape end the tour.
                if (details.reason === 'escape-key') onClose();
            }}
        >
            <PopoverPrimitive.Portal>
                <div className="fixed inset-0 z-50" aria-hidden="true">
                    <div
                        className="absolute rounded-xl shadow-[0_0_0_200vmax_rgb(0_0_0/0.5)] ring-2 ring-brand transition-all duration-200 motion-reduce:transition-none"
                        style={{
                            left: rect.x - PADDING,
                            top: rect.y - PADDING,
                            width: rect.width + 2 * PADDING,
                            height: rect.height + 2 * PADDING,
                        }}
                    />
                </div>
                <PopoverPrimitive.Positioner
                    anchor={{ getBoundingClientRect: () => anchor }}
                    side={side}
                    align={align}
                    sideOffset={12}
                    collisionPadding={12}
                    className="isolate z-50"
                >
                    <PopoverPrimitive.Popup
                        initialFocus={nextRef}
                        className="flex w-80 max-w-[calc(100vw-1.5rem)] flex-col gap-4 rounded-2xl bg-popover p-4 text-sm text-popover-foreground shadow-2xl ring-1 ring-foreground/5 outline-hidden"
                    >
                        <div className="flex flex-col gap-1.5">
                            <p className="text-xs text-muted-foreground tabular-nums">
                                {t.tour.progress(index + 1, STEPS.length)}
                            </p>
                            <PopoverPrimitive.Title className="font-heading text-base font-medium">
                                {copy.title}
                            </PopoverPrimitive.Title>
                            <PopoverPrimitive.Description className="text-muted-foreground">
                                {copy.body}
                            </PopoverPrimitive.Description>
                        </div>
                        <div className="flex items-center gap-2">
                            {!last && (
                                <Button variant="ghost" size="sm" onClick={onClose}>
                                    {t.tour.skip}
                                </Button>
                            )}
                            {last && (
                                <Button variant="outline" size="sm" onClick={onShowAi}>
                                    {t.tour.showAi}
                                </Button>
                            )}
                            <div className="ml-auto flex gap-2">
                                {index > 0 && (
                                    <Button variant="outline" size="sm" onClick={() => go(index - 1)}>
                                        {t.tour.back}
                                    </Button>
                                )}
                                <Button ref={nextRef} size="sm" onClick={() => (last ? onClose() : go(index + 1))}>
                                    {last ? t.tour.done : t.tour.next}
                                </Button>
                            </div>
                        </div>
                    </PopoverPrimitive.Popup>
                </PopoverPrimitive.Positioner>
            </PopoverPrimitive.Portal>
        </PopoverPrimitive.Root>
    );
};
