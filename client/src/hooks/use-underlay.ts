import { useCallback, useEffect, useRef, useState } from 'react';

import type { Underlay } from '@shared/underlay';

export type UnderlaySource = {
    initial: Underlay | null;
    onChange: (underlay: Underlay | null) => void;
    /** Hands over drawings placed elsewhere (an AI assistant, another tab). */
    subscribe?: (receive: (underlay: Underlay | null) => void) => () => void;
};

/**
 * The drawing shown faintly under the walls, for checking and tracing. Kept apart from the
 * plan: it is not part of undo history, and it is saved separately so a large image never slows
 * down saving the plan.
 */
export const useUnderlay = (source: UnderlaySource) => {
    const [underlay, setUnderlay] = useState<Underlay | null>(source.initial);
    const [visible, setVisible] = useState(true);

    const onChange = useRef(source.onChange);
    useEffect(() => {
        onChange.current = source.onChange;
    });
    /** What is saved already, or came from elsewhere: not to be saved again. */
    const known = useRef(underlay);

    useEffect(() => {
        if (underlay === known.current) return;
        known.current = underlay;
        onChange.current(underlay);
    }, [underlay]);

    const { subscribe } = source;
    const receive = useCallback((remote: Underlay | null) => {
        known.current = remote;
        setUnderlay(remote);
    }, []);
    useEffect(() => subscribe?.(receive), [subscribe, receive]);

    return { underlay, setUnderlay, visible, setVisible };
};
