import type { Slot } from '@/hooks/use-editor-settings';

/** Whether furniture is drawn with its finer details (cushions, wood grain, fringes): a way of viewing, saved with the plan. */
export const useFurnitureDetail = ([detail, set]: Slot<boolean>) => ({
    detail,
    setDetail: (on: boolean) => set(() => on),
});
