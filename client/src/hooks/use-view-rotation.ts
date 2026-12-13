import type { Slot } from '@/hooks/use-editor-settings';

export const parseRotation = (raw: unknown) => {
    const n = Number(raw);
    return Number.isInteger(n) ? ((n % 4) + 4) % 4 : 0;
};

/**
 * How far the editor's view is turned, in quarter turns clockwise (0–3). Drawings are often upright
 * while a screen is landscape; this turns only what you see, never the plan itself, so it stays out of
 * undo history (it is saved with the plan's settings).
 */
export const useViewRotation = ([rotation, set]: Slot<number>) =>
    [rotation, (quarters: number) => set(() => ((quarters % 4) + 4) % 4)] as const;
