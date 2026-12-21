import { DEFAULT_SKETCH, type SketchStyle } from '@shared/drawing-styles';

import type { Slot } from '@/hooks/use-editor-settings';

export {
    SKETCH_COLORS,
    SKETCH_LIMITS,
    type SketchColor,
    type SketchStyle,
    DEFAULT_SKETCH,
    parseSketch,
} from '@shared/drawing-styles';

/**
 * The pencil-style settings. A way of looking at the plan, not part of it: out of undo history and
 * saved with the plan's settings.
 */
export const useSketchStyle = (slot: Slot<SketchStyle>) => {
    const [style, setStyle] = slot;

    const update = (patch: Partial<SketchStyle>) => setStyle((s) => ({ ...s, ...patch }));
    // Resetting keeps the style switched on or off as it was.
    const reset = () => setStyle((s) => ({ ...DEFAULT_SKETCH, enabled: s.enabled }));

    return { style, update, reset };
};
