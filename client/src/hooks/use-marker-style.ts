import { DEFAULT_MARKER, type MarkerStyle } from '@shared/drawing-styles';

import type { Slot } from '@/hooks/use-editor-settings';

export { MARKER_LIMITS, type MarkerStyle, DEFAULT_MARKER, parseMarker } from '@shared/drawing-styles';

/** Marker settings: a way of viewing the plan, saved with it, like the pencil style. */
export const useMarkerStyle = (slot: Slot<MarkerStyle>) => {
    const [style, setStyle] = slot;

    const update = (patch: Partial<MarkerStyle>) => setStyle((s) => ({ ...s, ...patch }));
    const reset = () => setStyle((s) => ({ ...DEFAULT_MARKER, enabled: s.enabled }));

    return { style, update, reset };
};
