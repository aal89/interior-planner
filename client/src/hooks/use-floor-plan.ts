import { useCallback, useEffect, useState } from 'react';

import { storageKey } from '@/lib/app';
import { EMPTY_PLAN, type FloorPlan, parsePlan, withoutOrphans } from '@/lib/floor-plan';

const STORAGE_KEY = storageKey('floor_plan');
const HISTORY_LIMIT = 200;

type History = { past: FloorPlan[]; present: FloorPlan; future: FloorPlan[] };

/**
 * The plan being edited, with undo/redo. Persisted to localStorage on every change so anonymous
 * visitors keep their work across reloads without an account.
 *
 * Interactions that change the plan continuously (dragging) keep their own draft and call `commit`
 * once on release, so a drag is one undo step.
 */
export const useFloorPlan = () => {
    const [history, setHistory] = useState<History>(() => ({
        past: [],
        present: parsePlan(localStorage.getItem(STORAGE_KEY)),
        future: [],
    }));

    useEffect(() => {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(history.present));
    }, [history.present]);

    const commit = useCallback((next: FloorPlan) => {
        setHistory((h) =>
            next === h.present
                ? h
                : { past: [...h.past, h.present].slice(-HISTORY_LIMIT), present: withoutOrphans(next), future: [] },
        );
    }, []);

    const undo = useCallback(() => {
        setHistory((h) => {
            const prev = h.past.at(-1);
            if (!prev) return h;
            return { past: h.past.slice(0, -1), present: prev, future: [h.present, ...h.future] };
        });
    }, []);

    const redo = useCallback(() => {
        setHistory((h) => {
            const [next, ...rest] = h.future;
            if (!next) return h;
            return { past: [...h.past, h.present], present: next, future: rest };
        });
    }, []);

    const clear = useCallback(() => commit(EMPTY_PLAN), [commit]);

    return {
        plan: history.present,
        commit,
        undo,
        redo,
        clear,
        canUndo: history.past.length > 0,
        canRedo: history.future.length > 0,
    };
};
