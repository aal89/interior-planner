import { Alert02Icon, ArrowLeft01Icon, CheckmarkCircle02Icon, Loading03Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { toast } from 'sonner';

import { AppMark } from '@/components/AppLogo';
import { FloorPlanEditor } from '@/components/FloorPlanEditor';
import { useStudioFurniture } from '@/hooks/use-studio-furniture';
import { LanguageSelector } from '@/components/LanguageSelector';
import { PlanViewer } from '@/components/PlanViewer';
import { NameDialog } from '@/components/ProjectDialogs';
import { ShareDialog } from '@/components/ShareDialog';
import { ThemeSelector } from '@/components/ThemeSelector';
import { buttonVariants } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useLanguage } from '@/context/LanguageContext';
import { type EditorSettings, parseSettings } from '@/hooks/use-editor-settings';
import type { PlanSource } from '@/hooks/use-floor-plan';
import { useIsMobile } from '@/hooks/use-mobile';
import type { Underlay } from '@/hooks/use-underlay';
import { type FloorPlan, parsePlan } from '@shared/floor-plan';
import { http } from '@/lib/http';
import type { Project, SavedPlan } from '@/lib/projects';
import { cn } from '@/lib/utils';

const SAVE_DELAY_MS = 800;
const RETRY_DELAY_MS = 5000;
/** How often an open plan asks whether it was changed elsewhere (an MCP client, another tab). */
const POLL_MS = 3000;

type SaveStatus = 'saved' | 'saving' | 'error';

type Conflict = { message?: string; plan?: { data: unknown; revision: number } };

/**
 * Keeps an open plan in step with the server. Saves a moment after the last change, one request at a
 * time, retrying when a save fails; whatever is still pending is sent when the page unmounts, and the
 * browser asks before closing the tab while a change has not reached the server.
 *
 * Every save says which revision it was based on. When the plan was changed elsewhere in the meantime
 * the server refuses it and sends the newer plan, which replaces the local one. While nothing is
 * waiting to be saved, the hook also polls for newer revisions and hands those plans over in the same
 * way, through `subscribe` (see PlanSource in use-floor-plan).
 */
const usePlanSync = (planId: string) => {
    const [status, setStatus] = useState<SaveStatus>('saved');
    const pending = useRef<FloorPlan | null>(null);
    const inFlight = useRef(false);
    const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
    const warned = useRef(false);
    /** The revision the editor's plan is based on; null until the plan has loaded. */
    const revision = useRef<number | null>(null);
    const receivers = useRef(new Set<(plan: FloorPlan) => void>());
    const { t } = useLanguage();

    const receive = useCallback((data: unknown, rev: number) => {
        revision.current = rev;
        const plan = parsePlan(JSON.stringify(data));
        for (const r of receivers.current) r(plan);
    }, []);

    const flush = useCallback(async () => {
        clearTimeout(timer.current);
        if (inFlight.current || !pending.current || revision.current === null) return;
        const data = pending.current;
        pending.current = null;
        inFlight.current = true;
        setStatus('saving');

        let ok = false;
        let message: string | undefined;
        try {
            const res = await http.patch<{ updated_at: number; revision: number }>(`/api/plans/${planId}`, {
                data,
                base_revision: revision.current,
            });
            ok = res.ok;
            if (res.ok) {
                revision.current = res.data.revision;
            } else if (res.status === 409) {
                // Changed elsewhere meanwhile: show that version; what was typed since is based on the old one.
                const remote = (res.data as Conflict).plan;
                inFlight.current = false;
                pending.current = null;
                if (remote) receive(remote.data, remote.revision);
                setStatus('saved');
                toast.warning(t.plans.conflict);
                return;
            } else {
                message = res.data.message;
            }
        } catch {
            // Offline or the server is down: retried below like any other failure.
        }
        inFlight.current = false;

        if (ok) {
            warned.current = false;
            if (pending.current) void flush();
            else setStatus('saved');
            return;
        }
        // A newer change supersedes this one; otherwise keep it for the retry.
        pending.current ??= data;
        setStatus('error');
        if (!warned.current) {
            warned.current = true;
            toast.error(message ?? t.plans.saveError);
        }
        timer.current = setTimeout(() => void flush(), RETRY_DELAY_MS);
    }, [planId, t, receive]);

    const schedule = useCallback(
        (plan: FloorPlan) => {
            pending.current = plan;
            setStatus('saving');
            clearTimeout(timer.current);
            timer.current = setTimeout(() => void flush(), SAVE_DELAY_MS);
        },
        [flush],
    );

    const subscribe = useCallback((r: (plan: FloorPlan) => void) => {
        receivers.current.add(r);
        return () => {
            receivers.current.delete(r);
        };
    }, []);

    // Poll for changes made elsewhere, only while this tab is visible and has nothing of its own to save.
    useEffect(() => {
        const idle = () => !document.hidden && !pending.current && !inFlight.current && revision.current !== null;
        const poll = async () => {
            if (!idle()) return;
            const res = await http.get<{ revision: number }>(`/api/plans/${planId}/revision`).catch(() => null);
            if (!res?.ok || res.data.revision === revision.current || !idle()) return;
            const full = await http.get<{ plan: SavedPlan }>(`/api/plans/${planId}`).catch(() => null);
            if (!full?.ok || !idle() || full.data.plan.revision === revision.current) return;
            receive(full.data.plan.data, full.data.plan.revision);
            toast.info(t.plans.updatedElsewhere);
        };
        const interval = setInterval(() => void poll(), POLL_MS);
        return () => clearInterval(interval);
    }, [planId, receive, t]);

    useEffect(() => {
        const beforeUnload = (e: BeforeUnloadEvent) => {
            if (pending.current || inFlight.current) e.preventDefault();
        };
        window.addEventListener('beforeunload', beforeUnload);
        return () => {
            window.removeEventListener('beforeunload', beforeUnload);
            void flush();
        };
    }, [flush]);

    /** Call once the plan has loaded, with the revision it is at. */
    const track = useCallback((rev: number) => {
        revision.current = rev;
    }, []);

    return { status, schedule, subscribe, track };
};

const SaveStatusLabel = ({ status }: { status: SaveStatus }) => {
    const { t } = useLanguage();
    const [icon, label, className] =
        status === 'saving'
            ? [Loading03Icon, t.plans.saving, 'animate-spin']
            : status === 'error'
              ? [Alert02Icon, t.plans.saveFailed, 'text-destructive']
              : [CheckmarkCircle02Icon, t.plans.saved, 'text-brand-strong dark:text-brand'];
    return (
        <span className="inline-flex items-center gap-1.5" role="status">
            <HugeiconsIcon icon={icon} size={14} className={className} />
            {label}
        </span>
    );
};

/** The plan on a phone: to look at, following changes made elsewhere (an AI assistant, a computer). */
const PhonePlan = ({ source, settings }: { source: PlanSource; settings: EditorSettings }) => {
    const [plan, setPlan] = useState(source.initial);
    useEffect(() => source.subscribe?.(setPlan), [source]);
    return <PlanViewer plan={plan} settings={settings} />;
};

/** A plan saved in one of the user's projects, full screen in the editor. */
export const PlanEditor = () => {
    const { id = '' } = useParams();
    const { t } = useLanguage();
    const [loaded, setLoaded] = useState<{ plan: SavedPlan; project: Project } | null>(null);
    const [notFound, setNotFound] = useState(false);
    const [name, setName] = useState('');
    const [renaming, setRenaming] = useState(false);
    const [sharing, setSharing] = useState(false);
    const [shareToken, setShareToken] = useState<string | null>(null);
    const { status, schedule, subscribe, track } = usePlanSync(id);

    useEffect(() => {
        http.get<{ plan: SavedPlan; project: Project }>(`/api/plans/${id}`).then((res) => {
            if (res.ok) {
                track(res.data.plan.revision);
                setLoaded(res.data);
                setName(res.data.plan.name);
                setShareToken(res.data.plan.share_token ?? null);
            } else if (res.status === 404 || res.status === 400) {
                setNotFound(true);
            } else {
                toast.error(res.data.message ?? t.plans.notFound);
            }
        });
    }, [id, t, track]);

    const saveUnderlay = useCallback(
        async (underlay: Underlay | null) => {
            const res = await http.patch(`/api/plans/${id}`, { underlay }).catch(() => null);
            if (!res?.ok) toast.error((res && !res.ok && res.data.message) || t.plans.saveError);
        },
        [id, t],
    );

    // Settings change continuously while a slider moves: save the last of them once it rests, and
    // whatever is still waiting when the editor closes.
    const pendingSettings = useRef<EditorSettings | null>(null);
    const settingsTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
    const flushSettings = useCallback(async () => {
        clearTimeout(settingsTimer.current);
        const settings = pendingSettings.current;
        if (!settings) return;
        pendingSettings.current = null;
        const res = await http.patch(`/api/plans/${id}`, { settings }).catch(() => null);
        if (!res?.ok) toast.error((res && !res.ok && res.data.message) || t.plans.saveError);
    }, [id, t]);
    const saveSettings = useCallback(
        (settings: EditorSettings) => {
            pendingSettings.current = settings;
            clearTimeout(settingsTimer.current);
            settingsTimer.current = setTimeout(flushSettings, 800);
        },
        [flushSettings],
    );
    useEffect(() => () => void flushSettings(), [flushSettings]);

    // Built once per loaded plan: the editor reads `initial` only on its first render.
    const source = useMemo(
        () =>
            loaded && {
                plan: { initial: parsePlan(JSON.stringify(loaded.plan.data)), onChange: schedule, subscribe },
                underlay: { initial: loaded.plan.underlay, onChange: saveUnderlay },
                settings: { initial: parseSettings(loaded.plan.settings), onChange: saveSettings },
            },
        [loaded, schedule, subscribe, saveUnderlay, saveSettings],
    );

    const studio = useStudioFurniture();
    const isMobile = useIsMobile();

    const rename = async (next: string) => {
        const res = await http.patch(`/api/plans/${id}`, { name: next });
        if (!res.ok) return res.data.message ?? t.plans.saveError;
        setName(next);
        return null;
    };

    return (
        <div className="flex h-dvh flex-col bg-background">
            <header className="flex h-14 shrink-0 items-center gap-2 border-b border-border px-3">
                <Link
                    to={loaded ? `/dashboard/projects/${loaded.project.id}` : '/dashboard'}
                    className={cn(buttonVariants({ variant: 'ghost', size: 'icon-sm' }))}
                    aria-label={t.projects.back}
                >
                    <HugeiconsIcon icon={ArrowLeft01Icon} />
                </Link>
                <Link to="/dashboard" aria-label={t.projects.title}>
                    <AppMark />
                </Link>
                {loaded ? (
                    <nav className="flex min-w-0 items-center gap-1.5 text-sm">
                        <Link
                            to={`/dashboard/projects/${loaded.project.id}`}
                            className="hidden truncate text-muted-foreground hover:text-foreground sm:inline"
                        >
                            {loaded.project.name}
                        </Link>
                        <span className="hidden text-muted-foreground sm:inline">/</span>
                        <button
                            type="button"
                            className="truncate rounded-md px-1 font-medium text-foreground hover:bg-muted"
                            title={t.plans.rename}
                            onClick={() => setRenaming(true)}
                        >
                            {name}
                        </button>
                    </nav>
                ) : (
                    !notFound && <Skeleton className="h-5 w-40" />
                )}
                <div className="ml-auto hidden items-center gap-2 md:flex">
                    <ThemeSelector />
                    <LanguageSelector />
                </div>
            </header>

            <main className="min-h-0 flex-1">
                {notFound ? (
                    <p className="p-6 text-sm text-muted-foreground">{t.plans.notFound}</p>
                ) : isMobile ? (
                    // No room to draw on a phone: the plan to look at, as a view-only link shows it.
                    source &&
                    studio.ready && <PhonePlan key={id} source={source.plan} settings={source.settings.initial} />
                ) : (
                    source &&
                    studio.ready && (
                        <FloorPlanEditor
                            key={id}
                            source={source}
                            status={<SaveStatusLabel status={status} />}
                            onShare={() => setSharing(true)}
                        />
                    )
                )}
            </main>

            <ShareDialog
                open={sharing}
                onOpenChange={setSharing}
                planId={id}
                token={shareToken}
                onTokenChange={setShareToken}
            />
            <NameDialog
                open={renaming}
                onOpenChange={setRenaming}
                title={t.plans.renameTitle}
                initial={name}
                submitLabel={t.projects.save}
                onSubmit={rename}
            />
        </div>
    );
};
