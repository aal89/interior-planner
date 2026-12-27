import { useEffect, useState } from 'react';

import { http } from '@/lib/http';
import { onSupportChanged, pollWhileVisible } from '@/lib/support';

type SupportCounts = { unread: number; waiting: number };

/** For the menu: tickets with an answer this user has not read and, for an admin, those waiting for one. */
export const useSupportCounts = (): SupportCounts => {
    const [counts, setCounts] = useState<SupportCounts>({ unread: 0, waiting: 0 });

    useEffect(() => {
        const load = () => {
            http.get<SupportCounts>('/api/support/counts')
                .then((res) => {
                    if (res.ok) setCounts(res.data);
                })
                // Offline for a moment: keep the last numbers, the next poll tries again.
                .catch(() => undefined);
        };
        load();
        const stopPolling = pollWhileVisible(load, 60_000);
        const stopListening = onSupportChanged(load);
        return () => {
            stopPolling();
            stopListening();
        };
    }, []);

    return counts;
};
