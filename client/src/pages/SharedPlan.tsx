import { LinkBackwardIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { toast } from 'sonner';

import { AppMark } from '@/components/AppLogo';
import { LanguageSelector } from '@/components/LanguageSelector';
import { PlanViewer } from '@/components/PlanViewer';
import { ThemeSelector } from '@/components/ThemeSelector';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';
import { useLanguage } from '@/context/LanguageContext';
import { type EditorSettings, parseSettings } from '@/hooks/use-editor-settings';
import { APP_NAME } from '@/lib/app';
import { http } from '@/lib/http';
import { type StudioPiece, toCatalogItem } from '@/lib/studio';
import { setStudioCatalog } from '@shared/furniture';
import { type FloorPlan, parsePlan } from '@shared/floor-plan';

/** How often an open view-only page asks whether the designer changed the plan. */
const POLL_MS = 10_000;

type Shared = {
    name: string;
    project_name: string;
    data: unknown;
    revision: number;
    settings: unknown;
    /** Goes up with every change to the settings, such as the drawing style. */
    settings_revision: number;
    updated_at: number;
    /** The Studio pieces the plan uses, to draw them. */
    studio: StudioPiece[];
};

type Loaded = {
    name: string;
    projectName: string;
    plan: FloorPlan;
    settings: EditorSettings;
    revision: number;
    settingsRevision: number;
};

/** The catalogue is not React state: it is filled before the plan that needs it is rendered. */
const toLoaded = (shared: Shared): Loaded => {
    setStudioCatalog(shared.studio.map(toCatalogItem));
    return {
        name: shared.name,
        projectName: shared.project_name,
        plan: parsePlan(JSON.stringify(shared.data)),
        settings: parseSettings(shared.settings),
        revision: shared.revision,
        settingsRevision: shared.settings_revision,
    };
};

/** Keeps search engines away from shared plans, for as long as the page is open. */
const useNoIndex = () => {
    useEffect(() => {
        const meta = document.createElement('meta');
        meta.name = 'robots';
        meta.content = 'noindex, nofollow';
        document.head.appendChild(meta);
        return () => meta.remove();
    }, []);
};

/**
 * A plan shared with a view-only link, at /view/:token: for anyone with the link, logged in or not,
 * on any screen. It follows the designer's changes while it is open.
 */
export const SharedPlan = () => {
    const { token = '' } = useParams();
    const { t, homePath } = useLanguage();
    const [loaded, setLoaded] = useState<Loaded | null>(null);
    const [notFound, setNotFound] = useState(false);
    useNoIndex();

    useEffect(() => {
        let cancelled = false;
        http.get<Shared>(`/api/shared/${encodeURIComponent(token)}`)
            .then((res) => {
                if (cancelled) return;
                if (res.ok) setLoaded(toLoaded(res.data));
                else if (res.status === 404 || res.status === 400) setNotFound(true);
                else toast.error(res.data.message ?? t.viewer.loadError);
            })
            .catch(() => !cancelled && toast.error(t.viewer.loadError));
        return () => {
            cancelled = true;
        };
    }, [token, t]);

    const revision = loaded?.revision ?? null;
    const settingsRevision = loaded?.settingsRevision ?? null;
    useEffect(() => {
        if (revision === null) return;
        const poll = async () => {
            if (document.hidden) return;
            const res = await http
                .get<{ revision: number; settings_revision: number }>(
                    `/api/shared/${encodeURIComponent(token)}/revision`,
                )
                .catch(() => null);
            if (res && !res.ok && res.status === 404) {
                setNotFound(true);
                return;
            }
            if (!res?.ok) return;
            const planChanged = res.data.revision !== revision;
            // The drawing style (or the sheet, not shown here) changed: drawn in place, without a toast.
            if (!planChanged && res.data.settings_revision === settingsRevision) return;
            const full = await http.get<Shared>(`/api/shared/${encodeURIComponent(token)}`).catch(() => null);
            if (!full?.ok) return;
            setLoaded(toLoaded(full.data));
            if (planChanged) toast.info(t.viewer.updated);
        };
        const interval = setInterval(() => void poll(), POLL_MS);
        return () => clearInterval(interval);
    }, [token, revision, settingsRevision, t]);

    useEffect(() => {
        if (!loaded) return;
        const before = document.title;
        document.title = `${loaded.name} · ${APP_NAME}`;
        return () => {
            document.title = before;
        };
    }, [loaded]);

    return (
        <div className="flex h-dvh flex-col bg-background">
            <header className="flex h-14 shrink-0 items-center gap-2.5 border-b border-border px-3">
                <Link to={homePath} aria-label={APP_NAME} className="shrink-0">
                    <AppMark />
                </Link>
                {loaded ? (
                    <div className="flex min-w-0 items-center gap-1.5 text-sm">
                        <span className="hidden truncate text-muted-foreground sm:inline">{loaded.projectName}</span>
                        <span className="hidden text-muted-foreground sm:inline">/</span>
                        <h1 className="truncate font-medium text-foreground">{loaded.name}</h1>
                    </div>
                ) : (
                    !notFound && <Skeleton className="h-5 w-40" />
                )}
                {loaded && (
                    <Badge variant="secondary" className="shrink-0">
                        {t.viewer.viewOnly}
                    </Badge>
                )}
                <div className="ml-auto hidden items-center gap-2 md:flex">
                    <ThemeSelector />
                    <LanguageSelector />
                </div>
            </header>

            <main className="min-h-0 flex-1">
                {notFound ? (
                    <div className="flex h-full flex-col items-center justify-center gap-4 p-6 text-center">
                        <div className="max-w-sm space-y-1.5">
                            <h2 className="text-base font-semibold text-foreground">{t.viewer.notFoundTitle}</h2>
                            <p className="text-sm text-muted-foreground">{t.viewer.notFoundBody}</p>
                        </div>
                        <Link
                            to={homePath}
                            className="inline-flex items-center gap-1.5 text-sm text-primary hover:underline"
                        >
                            <HugeiconsIcon icon={LinkBackwardIcon} size={16} />
                            {t.smallScreen.home}
                        </Link>
                    </div>
                ) : loaded ? (
                    // Not keyed on the revision: a newer plan is drawn in place, the view stays where it is.
                    <PlanViewer plan={loaded.plan} settings={loaded.settings} />
                ) : (
                    <div className="flex h-full items-center justify-center">
                        <Spinner />
                    </div>
                )}
            </main>

            <footer className="flex h-8 shrink-0 items-center justify-end border-t border-border px-3 text-xs text-muted-foreground">
                {t.viewer.madeWith}&nbsp;
                <Link to={homePath} className="font-medium text-foreground hover:underline">
                    {APP_NAME}
                </Link>
            </footer>
        </div>
    );
};
