import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';

import { useAuth } from '@/context/AuthContext';
import { useLanguage } from '@/context/LanguageContext';
import {
    SESSION_HEARTBEAT_MS,
    reportPageView,
    reportSessionEnd,
    reportSessionHeartbeat,
    routePatternOf,
} from '@/lib/telemetry';

// Renders nothing. It sits inside BrowserRouter and AuthProvider so it can see both the location
// and whether anyone is logged in: a route change in a SPA never reaches the server, so without
// this the only page view the backend can observe is the initial document load.
export const PageTelemetry = () => {
    const location = useLocation();
    const { state } = useAuth();
    const { lang } = useLanguage();

    const langRef = useRef(lang);
    const authenticatedRef = useRef(state === 'loggedin');

    // Declared first so it has run before the effects below fire for the same render.
    useEffect(() => {
        langRef.current = lang;
        authenticatedRef.current = state === 'loggedin';
    });

    useEffect(() => {
        // Auth resolves from localStorage a tick after mount. Reporting before it settles would
        // label the first page view of every returning user as anonymous.
        if (state === 'unknown') {
            return;
        }

        const route = routePatternOf(location.pathname);
        if (!route) {
            return;
        }

        // lang comes off the ref on purpose: switching language is not a new page view.
        reportPageView(route, state === 'loggedin', langRef.current);
    }, [location.pathname, state]);

    useEffect(() => {
        const heartbeat = window.setInterval(() => {
            // A backgrounded tab is not time spent reading, so it does not count.
            if (document.visibilityState === 'visible') {
                reportSessionHeartbeat(authenticatedRef.current);
            }
        }, SESSION_HEARTBEAT_MS);

        const end = () => reportSessionEnd(authenticatedRef.current);
        const endIfHidden = () => {
            if (document.visibilityState === 'hidden') {
                end();
            }
        };

        // Neither event alone is reliable: desktop browsers fire pagehide on navigation away,
        // mobile ones often only ever report the tab going hidden.
        window.addEventListener('pagehide', end);
        document.addEventListener('visibilitychange', endIfHidden);

        return () => {
            window.clearInterval(heartbeat);
            window.removeEventListener('pagehide', end);
            document.removeEventListener('visibilitychange', endIfHidden);
        };
    }, []);

    return null;
};
