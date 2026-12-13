import { useCallback, useEffect, useRef, useState } from 'react';

import { storageKey } from '@/lib/app';
import { EMPTY_PLAN, type FloorPlan, parsePlan, withoutOrphans } from '@shared/floor-plan';

const STORAGE_KEY = storageKey('floor_plan');
const HISTORY_LIMIT = 200;

type History = { past: FloorPlan[]; present: FloorPlan; future: FloorPlan[] };

/** Where a plan comes from and goes to, when it is not the anonymous plan kept in localStorage. */
export type PlanSource = {
    initial: FloorPlan;
    onChange: (plan: FloorPlan) => void;
    /**
     * Hands over plans saved elsewhere (an MCP client, another tab) as they arrive. Each one becomes
     * the current plan as one undo step, and is not sent back to `onChange`.
     */
    subscribe?: (receive: (plan: FloorPlan) => void) => () => void;
};

/** The plan an anonymous visitor drew in this browser. */
export const loadLocalPlan = (): FloorPlan => parsePlan(localStorage.getItem(STORAGE_KEY));

/**
 * The plan being edited, with undo/redo. Without a source it is persisted to localStorage on every
 * change, so anonymous visitors keep their work across reloads without an account; with one, every
 * change after the first render goes to `source.onChange` instead (a saved plan's autosave).
 *
 * Interactions that change the plan continuously (dragging) keep their own draft and call `commit`
 * once on release, so a drag is one undo step.
 */
export const useFloorPlan = (source?: PlanSource) => {
    const [history, setHistory] = useState<History>(() => ({
        past: [],
        present: source ? source.initial : loadLocalPlan(),
        future: [],
    }));

    // A ref, so a caller passing a fresh callback each render does not count as a change of plan.
    const onChange = useRef(source?.onChange);
    useEffect(() => {
        onChange.current = source?.onChange;
    });
    const loaded = useRef(history.present);

    const subscribe = source?.subscribe;
    useEffect(() => {
        if (!subscribe) return;
        return subscribe((remote) => {
            // Marked as loaded, so the save effect below does not send it straight back.
            loaded.current = remote;
            setHistory((h) => ({ past: [...h.past, h.present].slice(-HISTORY_LIMIT), present: remote, future: [] }));
        });
    }, [subscribe]);

    useEffect(() => {
        if (!onChange.current) {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(history.present));
        } else if (history.present !== loaded.current) {
            onChange.current(history.present);
        }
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
