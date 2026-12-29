import { InformationCircleIcon, RefreshIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';

import { FloorPlanEditor } from '@/components/FloorPlanEditor';
import { PublicNav } from '@/components/PublicNav';
import { PlanViewer } from '@/components/PlanViewer';
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button, buttonVariants } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { useAuth } from '@/context/AuthContext';
import { useLanguage } from '@/context/LanguageContext';
import { useIsMobile } from '@/hooks/use-mobile';
import { useStudioFurniture } from '@/hooks/use-studio-furniture';
import {
    type DemoState,
    demoChanged,
    loadDemo,
    loadOriginalDemo,
    resetDemo,
    saveDemoPlan,
    saveDemoSettings,
    saveDemoUnderlay,
} from '@/lib/demo';

/**
 * Says what the demo is not: saved to an account, or reachable by AI assistants. On a phone, where the
 * demo is view-only, that a bigger screen lets you try the editing.
 */
const DemoBanner = ({ viewOnly }: { viewOnly: boolean }) => {
    const { t } = useLanguage();
    const { state } = useAuth();
    const loggedIn = state === 'loggedin';
    return (
        <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-amber-500/30 bg-amber-500/10 px-4 py-2 text-sm">
            <HugeiconsIcon icon={InformationCircleIcon} size={16} className="shrink-0 text-amber-600" />
            <p className={`min-w-0 flex-1 text-foreground ${viewOnly ? 'text-xs' : ''}`}>
                {viewOnly ? t.demo.bannerMobile : loggedIn ? t.demo.bannerLoggedIn : t.demo.banner}
            </p>
            <Link
                to={loggedIn ? '/dashboard' : '/signup'}
                className={buttonVariants({ size: 'sm', className: 'shrink-0' })}
            >
                {loggedIn ? t.demo.ctaProjects : t.demo.ctaSignup}
            </Link>
        </div>
    );
};

/**
 * The demo at /editor: a finished plan to look around in and change, without an account. Changes are
 * kept in this browser only, and the reset button brings back the original. On a phone, where the
 * editor does not fit, the plan is shown view-only.
 */
export const Editor = () => {
    const { t } = useLanguage();
    const studio = useStudioFurniture();
    const isMobile = useIsMobile();
    const [demo, setDemo] = useState<DemoState | null>(null);
    const [failed, setFailed] = useState(false);
    const [changed, setChanged] = useState(demoChanged);
    const [confirming, setConfirming] = useState(false);
    /** Bumped on reset, so the editor starts over from the original. */
    const [generation, setGeneration] = useState(0);

    useEffect(() => {
        loadDemo()
            .then(setDemo)
            .catch(() => setFailed(true));
    }, []);

    // Built once per load: the editor reads `initial` only on its first render.
    const source = useMemo(
        () =>
            demo && {
                plan: {
                    initial: demo.plan,
                    onChange: (plan: DemoState['plan']) => {
                        saveDemoPlan(plan);
                        setChanged(true);
                    },
                },
                underlay: {
                    initial: demo.underlay,
                    onChange: (underlay: DemoState['underlay']) => {
                        saveDemoUnderlay(underlay);
                        setChanged(true);
                    },
                },
                settings: {
                    initial: demo.settings,
                    onChange: (settings: DemoState['settings']) => {
                        saveDemoSettings(settings);
                        setChanged(true);
                    },
                },
            },
        [demo],
    );

    const reset = async () => {
        resetDemo();
        setChanged(false);
        setDemo(await loadOriginalDemo());
        setGeneration((n) => n + 1);
    };

    const status = (
        <>
            <span>{t.demo.savedLocally}</span>
            <Button variant="outline" size="xs" disabled={!changed} onClick={() => setConfirming(true)}>
                <HugeiconsIcon icon={RefreshIcon} />
                {t.demo.reset}
            </Button>
        </>
    );

    return (
        <div className="flex h-dvh flex-col bg-background">
            <PublicNav fluid />
            <DemoBanner viewOnly={isMobile} />
            <main className="min-h-0 flex-1">
                {failed ? (
                    <p className="p-6 text-sm text-muted-foreground">{t.demo.loadError}</p>
                ) : demo && source && studio.ready ? (
                    isMobile ? (
                        <PlanViewer key={generation} plan={demo.plan} settings={demo.settings} />
                    ) : (
                        <FloorPlanEditor key={generation} source={source} status={status} demo />
                    )
                ) : (
                    <div className="flex h-full items-center justify-center">
                        <Spinner />
                    </div>
                )}
            </main>
            <AlertDialog open={confirming} onOpenChange={setConfirming}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>{t.demo.resetTitle}</AlertDialogTitle>
                        <AlertDialogDescription>{t.demo.resetBody}</AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>{t.projects.cancel}</AlertDialogCancel>
                        <AlertDialogAction
                            variant="destructive"
                            onClick={() => {
                                setConfirming(false);
                                void reset();
                            }}
                        >
                            {t.demo.reset}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    );
};
