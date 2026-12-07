import {
    BrickWallIcon,
    Cursor01Icon,
    Delete02Icon,
    HandGrabIcon,
    Image01Icon,
    ImageDelete01Icon,
    ImageUpload01Icon,
    MagnetIcon,
    Redo02Icon,
    Undo02Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';

import { FloorPlanCanvas, type Tool } from '@/components/FloorPlanCanvas';
import { FloorPlanImportDialog } from '@/components/FloorPlanImportDialog';
import { CmField, FloorPlanInspector } from '@/components/FloorPlanInspector';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { Toggle } from '@/components/ui/toggle';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useLanguage } from '@/context/LanguageContext';
import { useFloorPlan } from '@/hooks/use-floor-plan';
import { type Underlay, useUnderlay } from '@/hooks/use-underlay';
import {
    add,
    DEFAULT_WALL_THICKNESS,
    endpointsAt,
    MAX_WALL_THICKNESS,
    MIN_WALL_THICKNESS,
    scale,
    setEndpoints,
    sub,
    type Wall,
    wallLength,
} from '@/lib/floor-plan';

const isTypingTarget = (target: EventTarget | null) =>
    target instanceof HTMLElement &&
    (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));

const ToolbarButton = ({
    label,
    shortcut,
    children,
    ...props
}: { label: string; shortcut?: string; children: React.ReactNode } & React.ComponentProps<typeof Button>) => (
    <Tooltip>
        <TooltipTrigger render={<Button variant="ghost" size="icon-sm" aria-label={label} {...props} />}>
            {children}
        </TooltipTrigger>
        <TooltipContent side="bottom">
            {label}
            {shortcut && <span className="opacity-60">{shortcut}</span>}
        </TooltipContent>
    </Tooltip>
);

/** The top-down 2D floor plan editor. Works without an account; the plan lives in localStorage. */
export const FloorPlanEditor = () => {
    const { t } = useLanguage();
    const { plan, commit, undo, redo, clear, canUndo, canRedo } = useFloorPlan();
    const [tool, setTool] = useState<Tool>('wall');
    const [snap, setSnap] = useState(true);
    const [thickness, setThickness] = useState(DEFAULT_WALL_THICKNESS);
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const { underlay, setUnderlay, visible: underlayVisible, setVisible: setUnderlayVisible } = useUnderlay();
    const [importOpen, setImportOpen] = useState(false);
    const [fitRequest, setFitRequest] = useState(0);

    const walls = plan.walls;
    const selected = walls.find((w) => w.id === selectedId) ?? null;

    const commitWalls = (next: Wall[]) => commit({ ...plan, walls: next });

    const deleteSelected = () => {
        if (!selected) return;
        commitWalls(walls.filter((w) => w.id !== selected.id));
        setSelectedId(null);
    };

    const clearPlan = () => {
        if (walls.length === 0) return;
        clear();
        setSelectedId(null);
        toast(t.editor.cleared, { action: { label: t.editor.undo, onClick: undo } });
    };

    const importDrawing = (imported: Wall[], nextUnderlay: Underlay | null) => {
        commit({ ...plan, walls: imported });
        setUnderlay(nextUnderlay);
        setUnderlayVisible(true);
        setSelectedId(null);
        setTool('select');
        setImportOpen(false);
        setFitRequest((n) => n + 1);
        toast.success(t.importer.imported);
    };

    const setLength = (wall: Wall, cm: number) => {
        // Keep `a` fixed and slide `b` (and anything joined to it) along the wall's direction.
        const dir = scale(sub(wall.b, wall.a), 1 / wallLength(wall));
        commitWalls(setEndpoints(walls, endpointsAt(walls, wall.b), add(wall.a, scale(dir, cm))));
    };

    const setWallThickness = (wall: Wall, cm: number) =>
        commitWalls(walls.map((w) => (w.id === wall.id ? { ...w, thickness: cm } : w)));

    const changeTool = (next: Tool) => {
        setTool(next);
        if (next !== 'select') setSelectedId(null);
    };

    useEffect(() => {
        const onKeyDown = (e: KeyboardEvent) => {
            if (isTypingTarget(e.target) || importOpen) return;
            const mod = e.metaKey || e.ctrlKey;
            const key = e.key.toLowerCase();
            if (mod && key === 'z') {
                e.preventDefault();
                if (e.shiftKey) redo();
                else undo();
                return;
            }
            if (mod && key === 'y') {
                e.preventDefault();
                redo();
                return;
            }
            if (mod || e.altKey) return;
            if (key === 'v') changeTool('select');
            if (key === 'w') changeTool('wall');
            if (key === 'h') changeTool('pan');
            if ((e.key === 'Delete' || e.key === 'Backspace') && selected) {
                e.preventDefault();
                deleteSelected();
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    });

    const tools: { value: Tool; label: string; shortcut: string; icon: typeof Cursor01Icon }[] = [
        { value: 'select', label: t.editor.toolSelect, shortcut: 'V', icon: Cursor01Icon },
        { value: 'wall', label: t.editor.toolWall, shortcut: 'W', icon: BrickWallIcon },
        { value: 'pan', label: t.editor.toolPan, shortcut: 'H', icon: HandGrabIcon },
    ];

    return (
        <div className="flex h-full flex-col">
            <div className="flex h-12 shrink-0 items-center gap-2 overflow-x-auto border-b border-border bg-background px-3">
                <div className="flex items-center gap-0.5" role="toolbar" aria-label={t.editor.toolWall}>
                    {tools.map(({ value, label, shortcut, icon }) => (
                        <Tooltip key={value}>
                            <TooltipTrigger
                                render={
                                    <Toggle
                                        size="sm"
                                        aria-label={label}
                                        pressed={tool === value}
                                        onPressedChange={() => changeTool(value)}
                                        className="aria-pressed:bg-[#2dd4bf]/15 aria-pressed:text-foreground"
                                    />
                                }
                            >
                                <HugeiconsIcon icon={icon} />
                            </TooltipTrigger>
                            <TooltipContent side="bottom">
                                {label}
                                <span className="opacity-60">{shortcut}</span>
                            </TooltipContent>
                        </Tooltip>
                    ))}
                </div>

                <Separator orientation="vertical" className="my-3" />

                <CmField
                    id="new-wall-thickness"
                    label={t.editor.thickness}
                    value={thickness}
                    min={MIN_WALL_THICKNESS}
                    max={MAX_WALL_THICKNESS}
                    onCommit={setThickness}
                    className="flex w-48 shrink-0 items-center gap-2 [&>div]:w-20 [&>label]:mb-0 [&>label]:whitespace-nowrap"
                />

                <Tooltip>
                    <TooltipTrigger
                        render={
                            <Toggle
                                size="sm"
                                aria-label={t.editor.snap}
                                pressed={snap}
                                onPressedChange={setSnap}
                                className="aria-pressed:bg-[#2dd4bf]/15 aria-pressed:text-foreground"
                            />
                        }
                    >
                        <HugeiconsIcon icon={MagnetIcon} />
                    </TooltipTrigger>
                    <TooltipContent side="bottom">{t.editor.snap}</TooltipContent>
                </Tooltip>

                <Separator orientation="vertical" className="my-3" />

                <ToolbarButton label={t.editor.undo} shortcut="⌘Z" onClick={undo} disabled={!canUndo}>
                    <HugeiconsIcon icon={Undo02Icon} />
                </ToolbarButton>
                <ToolbarButton label={t.editor.redo} shortcut="⇧⌘Z" onClick={redo} disabled={!canRedo}>
                    <HugeiconsIcon icon={Redo02Icon} />
                </ToolbarButton>
                <ToolbarButton label={t.editor.clear} onClick={clearPlan} disabled={walls.length === 0}>
                    <HugeiconsIcon icon={Delete02Icon} />
                </ToolbarButton>

                <Separator orientation="vertical" className="my-3" />

                <Button variant="outline" size="sm" onClick={() => setImportOpen(true)} className="shrink-0">
                    <HugeiconsIcon icon={ImageUpload01Icon} data-icon="inline-start" />
                    {t.importer.open}
                </Button>
                {underlay && (
                    <>
                        <Tooltip>
                            <TooltipTrigger
                                render={
                                    <Toggle
                                        size="sm"
                                        aria-label={t.importer.showUnderlay}
                                        pressed={underlayVisible}
                                        onPressedChange={setUnderlayVisible}
                                        className="aria-pressed:bg-[#2dd4bf]/15 aria-pressed:text-foreground"
                                    />
                                }
                            >
                                <HugeiconsIcon icon={Image01Icon} />
                            </TooltipTrigger>
                            <TooltipContent side="bottom">{t.importer.showUnderlay}</TooltipContent>
                        </Tooltip>
                        <ToolbarButton label={t.importer.removeUnderlay} onClick={() => setUnderlay(null)}>
                            <HugeiconsIcon icon={ImageDelete01Icon} />
                        </ToolbarButton>
                    </>
                )}

                <span className="ml-auto hidden shrink-0 text-xs text-muted-foreground sm:inline">
                    {t.editor.savedLocally}
                </span>
            </div>

            <div className="relative min-h-0 flex-1">
                <FloorPlanCanvas
                    walls={walls}
                    onCommit={commitWalls}
                    tool={tool}
                    snap={snap}
                    thickness={thickness}
                    selectedId={selectedId}
                    onSelect={setSelectedId}
                    underlay={underlay && underlayVisible ? underlay : null}
                    fitRequest={fitRequest}
                />
                {selected && tool === 'select' && (
                    <FloorPlanInspector
                        wall={selected}
                        onLengthChange={(cm) => setLength(selected, cm)}
                        onThicknessChange={(cm) => setWallThickness(selected, cm)}
                        onDelete={deleteSelected}
                        onClose={() => setSelectedId(null)}
                    />
                )}
            </div>

            <FloorPlanImportDialog open={importOpen} onOpenChange={setImportOpen} onImport={importDrawing} />
        </div>
    );
};
