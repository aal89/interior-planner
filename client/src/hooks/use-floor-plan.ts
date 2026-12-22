import { useCallback, useEffect, useRef, useState } from 'react';

import { EMPTY_PLAN, type FloorPlan, withoutOrphans } from '@shared/floor-plan';

const HISTORY_LIMIT = 200;

type History = { past: FloorPlan[]; present: FloorPlan; future: FloorPlan[] };

/** Where a plan comes from and goes to: the server for a plan in a project, this browser for the demo. */
export type PlanSource = {
    initial: FloorPlan;
    onChange: (plan: FloorPlan) => void;
    /**
     * Hands over plans saved elsewhere (an MCP client, another tab) as they arrive. Each one becomes
     * the current plan as one undo step, and is not sent back to `onChange`.
     */
    subscribe?: (receive: (plan: FloorPlan) => void) => () => void;
};

/**
 * The plan being edited, with undo/redo. Every change after the first render goes to
 * `source.onChange` (a saved plan's autosave, or the demo's copy in this browser).
 *
 * Interactions that change the plan continuously (dragging) keep their own draft and call `commit`
 * once on release, so a drag is one undo step.
 */
export const useFloorPlan = (source: PlanSource) => {
    const [history, setHistory] = useState<History>(() => ({
        past: [],
        present: source.initial,
        future: [],
    }));

    // A ref, so a caller passing a fresh callback each render does not count as a change of plan.
    const onChange = useRef(source.onChange);
    useEffect(() => {
        onChange.current = source.onChange;
    });
    // The plan the source has: the last one it gave us or we handed to it. Not just the one it loaded,
    // or undoing back to that would look like nothing to save while the source still has the undone change.
    const synced = useRef(history.present);

    const subscribe = source.subscribe;
    useEffect(() => {
        if (!subscribe) return;
        return subscribe((remote) => {
            // The source already has it, so the save effect below does not send it straight back.
            synced.current = remote;
            setHistory((h) => ({ past: [...h.past, h.present].slice(-HISTORY_LIMIT), present: remote, future: [] }));
        });
    }, [subscribe]);

    useEffect(() => {
        if (history.present !== synced.current) {
            synced.current = history.present;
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
