import { useEffect, useState } from 'react';

import { useAuth } from '@/context/AuthContext';
import { setStudioCatalog } from '@shared/furniture';
import { http } from '@/lib/http';
import { type StudioPiece, toCatalogItem } from '@/lib/studio';

/**
 * Loads everyone's Studio furniture into the catalogue, so plans can place and draw it. `ready` turns
 * true once it is in (or failed to load, or nobody is logged in): open the editor only then, because
 * the catalogue is not React state and what is drawn before it arrives would not update.
 */
export const useStudioFurniture = () => {
    const { state } = useAuth();
    const [ready, setReady] = useState(false);

    useEffect(() => {
        if (state === 'unknown') return;
        if (state === 'loggedout') {
            setReady(true);
            return;
        }
        let cancelled = false;
        http.get<StudioPiece[]>('/api/studio/furniture').then((res) => {
            if (cancelled) return;
            if (res.ok) setStudioCatalog(res.data.map(toCatalogItem));
            setReady(true);
        });
        return () => {
            cancelled = true;
        };
    }, [state]);

    return { ready };
};
