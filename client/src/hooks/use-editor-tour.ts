import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';

import { useAuth } from '@/context/AuthContext';
import { storageKey } from '@/lib/app';
import { http } from '@/lib/http';

const DONE_KEY = storageKey('editor_tour_done');

/** Opens the editor with its tour, also for someone who has seen it. In the demo, so nobody's plan is in the way. */
export const TOUR_PATH = '/editor?tour';

/**
 * Whether the tour of the editor is showing. It opens by itself once: remembered in the account, and in
 * this browser for visitors of the demo (who then do not get it again after signing up).
 */
export const useEditorTour = () => {
    const { state } = useAuth();
    const [params, setParams] = useSearchParams();
    const asked = params.has('tour');
    const [open, setOpen] = useState(false);

    useEffect(() => {
        if (asked) {
            setOpen(true);
            // Out of the address, so a reload or a bookmark does not start it again.
            setParams(
                (p) => {
                    p.delete('tour');
                    return p;
                },
                { replace: true },
            );
            return;
        }
        if (state === 'unknown' || localStorage.getItem(DONE_KEY)) return;
        if (state === 'loggedout') {
            setOpen(true);
            return;
        }
        let gone = false;
        http.get<{ editor_tour_done: boolean }>('/api/settings')
            .then((res) => {
                // Looked at again: they may have closed a tour they asked for in the meantime.
                if (!gone && res.ok && !res.data.editor_tour_done && !localStorage.getItem(DONE_KEY)) setOpen(true);
            })
            // Not knowing is no reason to show it to someone who has seen it.
            .catch(() => undefined);
        return () => {
            gone = true;
        };
    }, [asked, state, setParams]);

    const start = () => setOpen(true);

    /** Finished or skipped: either way it does not open by itself again. */
    const finish = () => {
        setOpen(false);
        localStorage.setItem(DONE_KEY, '1');
        if (state === 'loggedin') http.patch('/api/settings', { editor_tour_done: true }).catch(() => undefined);
    };

    return { open, start, finish };
};
