import { DEFAULT_SHADOW, type ShadowStyle } from '@shared/drawing-styles';

import type { Slot } from '@/hooks/use-editor-settings';

export {
    SHADOW_LIMITS,
    type ShadowStyle,
    DEFAULT_SHADOW,
    parseShadow,
    LIGHT_DIRECTIONS as SHADOW_DIRECTIONS,
} from '@shared/drawing-styles';

/** Shadow settings: a way of viewing the plan, out of undo history, like the pencil style. */
export const useShadowStyle = (slot: Slot<ShadowStyle>) => {
    const [style, setStyle] = slot;

    const update = (patch: Partial<ShadowStyle>) => setStyle((s) => ({ ...s, ...patch }));
    const reset = () => setStyle((s) => ({ ...DEFAULT_SHADOW, enabled: s.enabled }));

    return { style, update, reset };
};
