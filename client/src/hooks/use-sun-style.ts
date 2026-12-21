import { DEFAULT_SUN, type SunStyle } from '@shared/drawing-styles';

import type { Slot } from '@/hooks/use-editor-settings';

export { SUN_LIMITS, type SunStyle, DEFAULT_SUN, parseSun } from '@shared/drawing-styles';

/** Sun settings: a way of viewing the plan, out of undo history, like the shadows. */
export const useSunStyle = (slot: Slot<SunStyle>) => {
    const [style, setStyle] = slot;

    const update = (patch: Partial<SunStyle>) => setStyle((s) => ({ ...s, ...patch }));
    const reset = () => setStyle((s) => ({ ...DEFAULT_SUN, enabled: s.enabled }));

    return { style, update, reset };
};
