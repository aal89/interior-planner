import { AlignBoxMiddleCenterIcon, RotateLeft01Icon, RotateRight01Icon, Tree06Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { Component, lazy, Suspense, useState } from 'react';

import { FloorPlanCanvas } from '@/components/FloorPlanCanvas';
import { DEFAULT_PAINT } from '@/components/FillPalette';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { Spinner } from '@/components/ui/spinner';
import { Toggle } from '@/components/ui/toggle';
import { useLanguage } from '@/context/LanguageContext';
import type { EditorSettings } from '@/hooks/use-editor-settings';
import type { FloorPlan } from '@shared/floor-plan';

/** The 3D view and three.js load only when someone first switches to 3D. */
const FloorPlan3D = lazy(() => import('@/components/FloorPlan3D').then((m) => ({ default: m.FloorPlan3D })));

/** Shows `fallback` in place of the 3D view when it fails (its code did not load, or WebGL gave up). */
class ViewErrorBoundary extends Component<
    { fallback: React.ReactNode; children: React.ReactNode },
    { failed: boolean }
> {
    state = { failed: false };

    static getDerivedStateFromError() {
        return { failed: true };
    }

    render() {
        return this.state.failed ? this.props.fallback : this.props.children;
    }
}

const noop = () => {};

/**
 * A plan to look at but not change: the 2D drawing in the plan's own styles, to move and zoom (also
 * with fingers), and the 3D view to look around in. For view-only links and for phones, where the
 * editor does not fit. Turning the view or switching the garden off is not saved.
 */
export const PlanViewer = ({ plan, settings }: { plan: FloorPlan; settings: EditorSettings }) => {
    const { t } = useLanguage();
    const [view, setView] = useState<'2d' | '3d'>('2d');
    const [rotation, setRotation] = useState(settings.rotation);
    const [garden, setGarden] = useState(settings.garden);
    const [centerRequest, setCenterRequest] = useState(0);
    const empty = plan.walls.length === 0 && plan.furniture.length === 0 && plan.stairs.length === 0;

    const switchView = (next: '2d' | '3d') => {
        if (next === '2d' && view === '3d') setCenterRequest((n) => n + 1);
        setView(next);
    };

    return (
        <div className="flex h-full flex-col">
            <div className="flex h-12 shrink-0 items-center gap-1.5 overflow-x-auto border-b border-border bg-background px-3">
                <div
                    className="flex shrink-0 rounded-4xl border border-border p-0.5"
                    role="group"
                    aria-label={t.view3d.switchView}
                >
                    {(['2d', '3d'] as const).map((value) => (
                        <Toggle
                            key={value}
                            size="sm"
                            pressed={view === value}
                            onPressedChange={() => switchView(value)}
                            className="h-7 px-2.5 text-xs font-semibold aria-pressed:bg-brand/15 aria-pressed:text-foreground"
                        >
                            {value === '2d' ? t.view3d.view2d : t.view3d.view3d}
                        </Toggle>
                    ))}
                </div>

                <Separator orientation="vertical" className="my-3" />

                {view === '3d' ? (
                    <Toggle
                        variant="outline"
                        size="sm"
                        pressed={garden}
                        onPressedChange={setGarden}
                        className="shrink-0 aria-pressed:bg-brand/15 aria-pressed:text-foreground"
                    >
                        <HugeiconsIcon icon={Tree06Icon} />
                        {t.view3d.garden}
                    </Toggle>
                ) : (
                    <>
                        <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label={t.editor.turnViewLeft}
                            title={t.editor.turnViewLeft}
                            onClick={() => setRotation((r) => r + 3)}
                        >
                            <HugeiconsIcon icon={RotateLeft01Icon} />
                        </Button>
                        <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label={t.editor.turnViewRight}
                            title={t.editor.turnViewRight}
                            onClick={() => setRotation((r) => r + 1)}
                        >
                            <HugeiconsIcon icon={RotateRight01Icon} />
                        </Button>
                        <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label={t.editor.center}
                            title={t.editor.center}
                            disabled={empty}
                            onClick={() => setCenterRequest((n) => n + 1)}
                        >
                            <HugeiconsIcon icon={AlignBoxMiddleCenterIcon} />
                        </Button>
                    </>
                )}
            </div>

            {view === '3d' && (
                <div className="min-h-0 flex-1">
                    <ViewErrorBoundary
                        fallback={
                            <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center text-sm text-muted-foreground">
                                {t.view3d.failed}
                                <div className="flex gap-2">
                                    <Button variant="outline" size="sm" onClick={() => switchView('2d')}>
                                        {t.view3d.backTo2d}
                                    </Button>
                                    <Button variant="outline" size="sm" onClick={() => window.location.reload()}>
                                        {t.view3d.reload}
                                    </Button>
                                </div>
                            </div>
                        }
                    >
                        <Suspense
                            fallback={
                                <div className="flex h-full items-center justify-center gap-2 text-sm text-muted-foreground">
                                    <Spinner />
                                    {t.view3d.loading}
                                </div>
                            }
                        >
                            <FloorPlan3D plan={plan} rotation={rotation} sun={settings.sun} garden={garden} />
                        </Suspense>
                    </ViewErrorBoundary>
                </div>
            )}

            {/* Kept mounted in 3D, like the editor, so the 2D view is where it was when coming back. */}
            <div className={view === '3d' ? 'hidden' : 'relative min-h-0 flex-1'}>
                <FloorPlanCanvas
                    plan={plan}
                    onCommit={noop}
                    tool="pan"
                    snap={false}
                    thickness={0}
                    openingWidth={0}
                    selection={null}
                    onSelect={noop}
                    underlay={null}
                    fitRequest={0}
                    centerRequest={centerRequest}
                    rotation={rotation}
                    placing={null}
                    onPlaced={noop}
                    noteColor="pencil"
                    smoothNotes={false}
                    onSmoothNotesChange={noop}
                    sketch={settings.sketch}
                    shadow={settings.shadow}
                    sun={settings.sun}
                    marker={settings.marker}
                    detail={settings.detail}
                    overhead={settings.overhead}
                    paint={DEFAULT_PAINT}
                />
            </div>
        </div>
    );
};
