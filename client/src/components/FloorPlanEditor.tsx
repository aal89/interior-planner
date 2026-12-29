import {
    AlignBoxMiddleCenterIcon,
    ArrowDown01Icon,
    BrickWallIcon,
    Cursor01Icon,
    Delete02Icon,
    DoorOpenIcon,
    GridViewIcon,
    HandGrabIcon,
    Image01Icon,
    ImageDelete01Icon,
    ImageUpload01Icon,
    Presentation01Icon,
    ShoppingCart01Icon,
    SparklesIcon,
    Route01Icon,
    Share08Icon,
    MagnetIcon,
    Menu01Icon,
    Redo02Icon,
    StairsIcon,
    Tree06Icon,
    ArmchairIcon,
    LabelIcon,
    PaintBucketIcon,
    RulerDimensionLineIcon,
    RulerIcon,
    DrawingModeIcon,
    PencilEdit02Icon,
    RotateLeft01Icon,
    RotateRight01Icon,
    Undo02Icon,
    ViewIcon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { Component, lazy, Suspense, useEffect, useState } from 'react';
import { toast } from 'sonner';

import { type FinishStretch, FloorPlanCanvas, type Selection, type Tool } from '@/components/FloorPlanCanvas';
import { AiDialog } from '@/components/AiDialog';
import { EditorTour, type TourStep } from '@/components/EditorTour';
import { DrawingDialog, type ScaledDrawing } from '@/components/DrawingDialog';
import { FloorPlanImportDialog } from '@/components/FloorPlanImportDialog';
import { RescaleDialog } from '@/components/RescaleDialog';
import {
    CmField,
    DrawingInspector,
    FurnitureInspector,
    NoteColorPicker,
    NoteInspector,
    RoomNameInspector,
    OpeningInspector,
    PlanHeightsButton,
    StairInspector,
    WallInspector,
} from '@/components/FloorPlanInspector';
import { FurnitureLibrary, furnitureName } from '@/components/FurnitureLibrary';
import { ItemListDialog } from '@/components/ItemListDialog';
import { PresentationDialog } from '@/components/PresentationDialog';
import { DEFAULT_PAINT, type Paint, PaintPicker } from '@/components/FillPalette';
import { StylePanel } from '@/components/PencilStyle';
import { Button } from '@/components/ui/button';
import {
    DropdownMenu,
    DropdownMenuCheckboxItem,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuShortcut,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Separator } from '@/components/ui/separator';
import { Switch } from '@/components/ui/switch';
import { Spinner } from '@/components/ui/spinner';
import { Toggle } from '@/components/ui/toggle';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useLanguage } from '@/context/LanguageContext';
import { useEditorTour } from '@/hooks/use-editor-tour';
import { type PlanSource, useFloorPlan } from '@/hooks/use-floor-plan';
import { type UnderlaySource, useUnderlay } from '@/hooks/use-underlay';
import { type Underlay, underlaySized } from '@shared/underlay';
import { useShadowStyle } from '@/hooks/use-shadow-style';
import { useSunStyle } from '@/hooks/use-sun-style';
import { useMarkerStyle } from '@/hooks/use-marker-style';
import { useFurnitureDetail } from '@/hooks/use-furniture-detail';
import { type SettingsSource, useEditorSettings } from '@/hooks/use-editor-settings';
import { useSheetSettings } from '@/hooks/use-sheet-settings';
import { useSketchStyle } from '@/hooks/use-sketch-style';
import { useViewRotation } from '@/hooks/use-view-rotation';
import {
    asBuiltWall,
    asOpenEdge,
    add,
    DEFAULT_DOOR_WIDTH,
    DEFAULT_HEIGHTS,
    DEFAULT_WALL_THICKNESS,
    DEFAULT_WINDOW_WIDTH,
    EMPTY_PLAN,
    endpointsAt,
    innerLength,
    type FloorPlan,
    type FurnitureItem,
    MAX_WALL_THICKNESS,
    MIN_OPENING_WIDTH,
    MIN_WALL_THICKNESS,
    newId,
    type Note,
    type NoteColor,
    type Opening,
    openingOverlaps,
    planBounds,
    type PlanHeights,
    planHeights,
    rescalePlan,
    type Stair,
    scale,
    setEndpoints,
    stepsFor,
    sub,
    type Wall,
    type WallFinish,
    type WallSide,
    wallFrame,
    wallLength,
    wallMeasurements,
    withFinishPart,
} from '@shared/floor-plan';
import { allRooms, roomsAlong } from '@shared/rooms';
import { calloutFor, notePoints, noteText } from '@/lib/callouts';

/** The 3D view and three.js load only when someone first switches to 3D. */
const FloorPlan3D = lazy(() => import('@/components/FloorPlan3D').then((m) => ({ default: m.FloorPlan3D })));

/**
 * Shows `fallback` instead of the 3D view when it fails: its code did not load (a new version was
 * deployed, the connection dropped) or the graphics card gave up. The 2D editor keeps working.
 * A class, because only class components can catch render errors.
 */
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

const isTypingTarget = (target: EventTarget | null) =>
    target instanceof HTMLElement &&
    (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));

const TOOL_SHORTCUTS: Record<string, Tool> = {
    v: 'select',
    w: 'wall',
    d: 'door',
    f: 'window',
    s: 'stairs',
    n: 'note',
    b: 'fill',
    t: 'roomName',
    m: 'measure',
    h: 'pan',
};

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

/**
 * The floor plan editor: the top-down 2D plan to draw in, and a 3D view of it to look around in and
 * present (where only the plan's heights can be changed). The source says where the plan, its underlay and its settings
 * come from and go to: the server for a plan in a project, this browser for the demo. `status` sits
 * at the end of the toolbar (save state, or the demo's reset button).
 */
export const FloorPlanEditor = ({
    source,
    status,
    onShare,
    demo = false,
}: {
    source: { plan: PlanSource; underlay: UnderlaySource; settings: SettingsSource };
    status: React.ReactNode;
    /** Offers the plan's view-only link in the More menu (only for a plan saved in a project). */
    onShare?: () => void;
    /** The plan is the demo's, which AI assistants cannot reach. */
    demo?: boolean;
}) => {
    const { t } = useLanguage();
    const { plan, commit, undo, redo, clear, canUndo, canRedo } = useFloorPlan(source.plan);
    const [tool, setTool] = useState<Tool>('wall');
    const [view, setView] = useState<'2d' | '3d'>('2d');
    const [snap, setSnap] = useState(true);
    const [thickness, setThickness] = useState(DEFAULT_WALL_THICKNESS);
    /** The wall tool draws open edges instead of walls. */
    const [openEdge, setOpenEdge] = useState(false);
    const [doorWidth, setDoorWidth] = useState(DEFAULT_DOOR_WIDTH);
    const [windowWidth, setWindowWidth] = useState(DEFAULT_WINDOW_WIDTH);
    const [selection, setSelection] = useState<Selection>(null);
    const {
        underlay,
        setUnderlay,
        visible: underlayVisible,
        setVisible: setUnderlayVisible,
    } = useUnderlay(source.underlay);
    const [importOpen, setImportOpen] = useState(false);
    const [fitRequest, setFitRequest] = useState(0);
    const [centerRequest, setCenterRequest] = useState(0);
    const [listOpen, setListOpen] = useState(false);
    /** The dialog for the drawing under the plan: to choose one, or to set the scale of the one there. */
    const [drawingDialog, setDrawingDialog] = useState<'choose' | 'scale' | null>(null);
    const [sheetOpen, setSheetOpen] = useState(false);
    const [aiOpen, setAiOpen] = useState(false);
    const tour = useEditorTour();
    /** Length (cm) of the distance just measured with the rescale tool, while asking for its real length. */
    const [rescaleMeasured, setRescaleMeasured] = useState<number | null>(null);
    const slot = useEditorSettings(source.settings);
    const { settings: sheet, update: updateSheet } = useSheetSettings(slot('sheet'));
    const [rotation, setRotation] = useViewRotation(slot('rotation'));
    /** The side drawer: the furniture library or the pencil-style settings, one at a time. */
    const [drawer, setDrawer] = useState<'furniture' | 'style' | null>(null);
    /** Catalogue type being placed with the furniture tool or dragged in from the library. */
    const [placing, setPlacing] = useState<string | null>(null);
    const [noteColor, setNoteColor] = useState<NoteColor>('pencil');
    const [smoothNotes, setSmoothNotes] = useState(false);
    const { style: sketch, update: updateSketch, reset: resetSketch } = useSketchStyle(slot('sketch'));
    const { style: shadow, update: updateShadow, reset: resetShadow } = useShadowStyle(slot('shadow'));
    const { style: sun, update: updateSun, reset: resetSun } = useSunStyle(slot('sun'));
    const { style: marker, update: updateMarker, reset: resetMarker } = useMarkerStyle(slot('marker'));
    const { detail, setDetail } = useFurnitureDetail(slot('detail'));
    const [overhead, setOverhead] = slot('overhead');
    const [garden, setGarden] = slot('garden');
    /** What the fill tool paints with; a null colour erases. */
    const [paint, setPaint] = useState<Paint>(DEFAULT_PAINT);

    const walls = plan.walls;
    const selectedWall = selection?.kind === 'wall' ? walls.find((w) => w.id === selection.id) : undefined;
    /** The stretch of the selected wall whose finish picker the pointer is over, marked on the plan. */
    const [finishHighlight, setFinishHighlight] = useState<FinishStretch | null>(null);
    const selectedOpening =
        selection?.kind === 'opening' ? plan.openings.find((o) => o.id === selection.id) : undefined;
    const selectedStair = selection?.kind === 'stair' ? plan.stairs.find((s) => s.id === selection.id) : undefined;
    const selectedItem =
        selection?.kind === 'furniture' ? plan.furniture.find((f) => f.id === selection.id) : undefined;
    const selectedNote = selection?.kind === 'note' ? plan.notes.find((n) => n.id === selection.id) : undefined;
    const selectedRoomName =
        selection?.kind === 'roomName' ? plan.roomNames.find((r) => r.id === selection.id) : undefined;
    /** A room name just placed (or picked) with the room name tool: its panel opens ready to type. */
    const [typeRoomName, setTypeRoomName] = useState<string | null>(null);
    const isEmpty =
        walls.length === 0 && plan.stairs.length === 0 && plan.furniture.length === 0 && plan.notes.length === 0;

    const commitWalls = (next: Wall[]) => commit({ ...plan, walls: next });

    const heights = planHeights(plan);

    /** New plan heights; only those that differ from the defaults are stored. */
    const setPlanHeights = (next: PlanHeights) => {
        const changed: Partial<PlanHeights> = {};
        for (const key of Object.keys(DEFAULT_HEIGHTS) as (keyof PlanHeights)[]) {
            if (next[key] !== DEFAULT_HEIGHTS[key]) changed[key] = next[key];
        }
        const { heights: _old, ...rest } = plan;
        commit(Object.keys(changed).length > 0 ? { ...rest, heights: changed } : rest);
    };

    const setWallHeight = (wall: Wall, cm: number | undefined) =>
        commitWalls(
            walls.map((w) => {
                if (w.id !== wall.id) return w;
                const { height: _old, ...rest } = w;
                return cm === undefined ? rest : { ...rest, height: cm };
            }),
        );

    const switchView = (next: '2d' | '3d') => {
        setView(next);
        if (next === '3d') setSelection(null);
        // Back from 3D, the drawing is found where it always is: in the middle.
        else if (view === '3d') setCenterRequest((n) => n + 1);
    };

    /** The tour shows the library, which is otherwise tucked away in a menu; it stays open to start with. */
    const onTourStep = (step: TourStep) => {
        if (step === 'furniture') setDrawer('furniture');
    };

    const deleteSelected = () => {
        if (!selection) return;
        if (selection.kind === 'wall') commitWalls(walls.filter((w) => w.id !== selection.id));
        if (selection.kind === 'opening')
            commit({ ...plan, openings: plan.openings.filter((o) => o.id !== selection.id) });
        if (selection.kind === 'stair') commit({ ...plan, stairs: plan.stairs.filter((s) => s.id !== selection.id) });
        if (selection.kind === 'furniture')
            commit({ ...plan, furniture: plan.furniture.filter((f) => f.id !== selection.id) });
        if (selection.kind === 'note') commit({ ...plan, notes: plan.notes.filter((n) => n.id !== selection.id) });
        if (selection.kind === 'roomName')
            commit({ ...plan, roomNames: plan.roomNames.filter((r) => r.id !== selection.id) });
        setSelection(null);
    };

    const clearPlan = () => {
        if (isEmpty) return;
        clear();
        setSelection(null);
        toast(t.editor.cleared, { action: { label: t.editor.undo, onClick: undo } });
    };

    /**
     * Make the plan `factor` times as big around its middle, the underlay with it so tracing still
     * lines up. The underlay is not in the undo history, so the toast's undo puts both back.
     */
    const rescale = (factor: number, thickness: boolean) => {
        const bounds = planBounds(plan);
        if (!bounds) return;
        const origin = scale(add(bounds.min, bounds.max), 0.5);
        const before = underlay;
        commit(rescalePlan(plan, factor, origin, { thickness }));
        if (before)
            setUnderlay({
                ...before,
                x: origin.x + (before.x - origin.x) * factor,
                y: origin.y + (before.y - origin.y) * factor,
                width: before.width * factor,
                height: before.height * factor,
            });
        setRescaleMeasured(null);
        changeTool('select');
        setFitRequest((n) => n + 1);
        const percent = Math.round((factor - 1) * 100);
        toast.success(t.rescale.done(`${percent > 0 ? '+' : ''}${percent}%`), {
            action: {
                label: t.editor.undo,
                onClick: () => {
                    undo();
                    setUnderlay(before);
                },
            },
        });
    };

    /** Lays a drawing under the plan (or gives the one there another scale), then lets the user drag it in place. */
    const layDrawing = ({ paper, ...picture }: ScaledDrawing) => {
        const again = drawingDialog === 'scale' && underlay;
        const bounds = planBounds(plan);
        const middle = bounds && scale(add(bounds.min, bounds.max), 0.5);
        const next: Underlay = { ...picture, x: 0, y: 0, ...(paper ? { paper } : {}) };
        setUnderlay(
            again && again.src === picture.src
                ? underlaySized(again, picture.width)
                : middle
                  ? underlaySized(next, picture.width, 0.5, 0.5, middle)
                  : next,
        );
        setUnderlayVisible(true);
        setDrawingDialog(null);
        changeTool('underlay');
        if (!again) setFitRequest((n) => n + 1);
    };

    const removeDrawing = () => {
        const before = underlay;
        setUnderlay(null);
        if (tool === 'underlay') changeTool('select');
        toast(t.drawing.removed, { action: { label: t.editor.undo, onClick: () => setUnderlay(before) } });
    };

    const importDrawing = (
        imported: Pick<FloorPlan, 'walls' | 'openings'>,
        nextUnderlay: Underlay | null,
        scaleGuessed: boolean,
    ) => {
        commit({ ...EMPTY_PLAN, ...imported });
        setUnderlay(nextUnderlay);
        setUnderlayVisible(true);
        setSelection(null);
        setTool('select');
        setImportOpen(false);
        setFitRequest((n) => n + 1);
        if (scaleGuessed)
            toast.warning(t.rescale.importWarning, {
                duration: 20000,
                action: { label: t.rescale.open, onClick: () => changeTool('rescale') },
            });
        else toast.success(t.importer.imported);
    };

    const { labelled } = wallMeasurements(walls);

    const setInnerLength = (wall: Wall, cm: number) => {
        // The inner length changes by as much as the centre-line: keep `a` fixed and slide `b` (and
        // anything joined to it) along the wall's direction.
        const centre = wallLength(wall) + cm - innerLength(wall, labelled);
        if (centre <= 0) return;
        const dir = scale(sub(wall.b, wall.a), 1 / wallLength(wall));
        commitWalls(setEndpoints(walls, endpointsAt(walls, wall.b), add(wall.a, scale(dir, centre))));
    };

    const setWallThickness = (wall: Wall, cm: number) =>
        commitWalls(walls.map((w) => (w.id === wall.id ? { ...w, thickness: cm } : w)));

    /** Turns a wall into an open edge, taking its doors and windows out, or builds a wall on one. */
    const setWallOpen = (wall: Wall, open: boolean) => {
        commitWalls(
            walls.map((w) => (w.id !== wall.id ? w : open ? asOpenEdge(w) : asBuiltWall(w, DEFAULT_WALL_THICKNESS))),
        );
        if (open && plan.openings.some((o) => o.wallId === wall.id))
            toast(t.editor.openEdgeCleared, { action: { label: t.editor.undo, onClick: undo } });
    };

    const updateOpening = (opening: Opening, patch: Partial<Opening>) => {
        const next = { ...opening, ...patch };
        const wall = walls.find((w) => w.id === next.wallId);
        if (!wall) return;
        if (openingOverlaps(next, plan.openings, wall)) {
            toast.error(t.editor.openingOverlap);
            return;
        }
        commit({ ...plan, openings: plan.openings.map((o) => (o.id === opening.id ? next : o)) });
    };

    const updateStair = (stair: Stair, patch: Partial<Stair>) => {
        // A new size or turn implies a new step count, unless the user is setting the steps themselves.
        const next = { ...stair, ...patch };
        const reshaped = ['length', 'width', 'bottomTurn', 'topTurn', 'spiral'].some((k) => k in patch);
        if (reshaped && patch.steps === undefined) next.steps = stepsFor(next);
        commit({ ...plan, stairs: plan.stairs.map((s) => (s.id === stair.id ? next : s)) });
    };

    const updateItem = (item: FurnitureItem, patch: Partial<FurnitureItem>) =>
        commit({ ...plan, furniture: plan.furniture.map((f) => (f.id === item.id ? { ...f, ...patch } : f)) });

    const updateNote = (note: Note, patch: Partial<Note>) => {
        const next = { ...note, ...patch };
        // A note without a line is only its text: clearing the text removes it.
        if (next.points.length === 1 && !next.text) {
            deleteSelected();
            return;
        }
        if (patch.color) setNoteColor(patch.color);
        if (patch.smooth !== undefined) setSmoothNotes(patch.smooth);
        commit({ ...plan, notes: plan.notes.map((n) => (n.id === note.id ? next : n)) });
    };

    const nameOf = (type: string) => furnitureName(t, type);

    /** Name each face of a wall by the way it faces on screen, with the view turned. */
    const wallSideLabels = (wall: Wall): Record<WallSide, string> => {
        const { n } = wallFrame(wall);
        // Turn the left normal with the view (quarter turns clockwise).
        let x = n.x;
        let y = n.y;
        for (let i = 0; i < ((rotation % 4) + 4) % 4; i++) [x, y] = [-y, x];
        const facing = (dx: number, dy: number) =>
            Math.abs(dx) >= Math.abs(dy)
                ? dx > 0
                    ? t.finish.sides.right
                    : t.finish.sides.left
                : dy > 0
                  ? t.finish.sides.bottom
                  : t.finish.sides.top;
        return { left: facing(x, y), right: facing(-x, -y) };
    };

    const setWallFinish = (wall: Wall, side: WallSide, finish: WallFinish | undefined) => {
        const finishes = { ...wall.finishes, [side]: finish };
        if (!finish) delete finishes[side];
        const next: Wall = { ...wall, finishes };
        if (Object.keys(finishes).length === 0) delete next.finishes;
        commit({ ...plan, walls: plan.walls.map((w) => (w.id === wall.id ? next : w)) });
    };

    /**
     * For each side of a wall that runs along more than one room (an outside wall along three), the
     * stretch along each room, in screen order: top to bottom, or left to right.
     */
    const roomStretches = (wall: Wall): Record<WallSide, { from: number; to: number }[]> => {
        const rooms = allRooms(plan.walls);
        const { d } = wallFrame(wall);
        let x = d.x;
        let y = d.y;
        for (let i = 0; i < ((rotation % 4) + 4) % 4; i++) [x, y] = [-y, x];
        const backwards = Math.abs(x) >= Math.abs(y) ? x < 0 : y < 0;
        const along = (side: WallSide) => {
            const stretches = roomsAlong(wall, side, rooms).map(({ from, to }) => ({ from, to }));
            if (stretches.length < 2) return [];
            return backwards ? stretches.reverse() : stretches;
        };
        return { left: along('left'), right: along('right') };
    };

    /** A finish on one stretch of a wall side (the part along one room); undefined: as the whole side. */
    const setFinishPart = (wall: Wall, side: WallSide, from: number, to: number, finish: WallFinish | undefined) => {
        const parts = withFinishPart(wall.finishParts ?? [], side, from, to, finish ?? null);
        const next: Wall = { ...wall, finishParts: parts };
        if (parts.length === 0) delete next.finishParts;
        commit({ ...plan, walls: plan.walls.map((w) => (w.id === wall.id ? next : w)) });
    };

    const removeFinishPart = (wall: Wall, index: number) => {
        const parts = (wall.finishParts ?? []).filter((_, i) => i !== index);
        const next: Wall = { ...wall, finishParts: parts };
        if (parts.length === 0) delete next.finishParts;
        commit({ ...plan, walls: plan.walls.map((w) => (w.id === wall.id ? next : w)) });
    };

    /** What a note's arrow is pinned to, by name, or null. */
    const anchorName = (note: Note): string | null => {
        const anchor = note.anchor;
        if (!anchor) return null;
        if (anchor.kind === 'wall') return plan.walls.some((w) => w.id === anchor.id) ? t.editor.wall : null;
        const item = plan.furniture.find((f) => f.id === anchor.id);
        return item ? item.spec?.name || nameOf(item.type) : null;
    };

    /** Select the item's callout, or add one that shows its specification. */
    const callout = (item: FurnitureItem) => {
        const existing = plan.notes.find((n) => n.fromSpec && n.anchor?.id === item.id);
        if (existing) {
            setSelection({ kind: 'note', id: existing.id });
            return;
        }
        const note = calloutFor(item, plan);
        commit({ ...plan, notes: [...plan.notes, note] });
        setSelection({ kind: 'note', id: note.id });
        // Its text sits outside the plan: bring it into view.
        setFitRequest((n) => n + 1);
    };

    const duplicateItem = (item: FurnitureItem) => {
        const copy = { ...item, id: newId(), x: item.x + 20, y: item.y + 20 };
        commit({ ...plan, furniture: [...plan.furniture, copy] });
        setSelection({ kind: 'furniture', id: copy.id });
    };

    const changeTool = (next: Tool) => {
        setTool(next);
        if (next !== 'select') setSelection(null);
        if (next !== 'furniture') setPlacing(null);
    };

    const pickFurniture = (type: string) => {
        changeTool('furniture');
        setPlacing(type);
    };

    const placedFurniture = (id: string, more: boolean) => {
        if (more) return;
        changeTool('select');
        setSelection({ kind: 'furniture', id });
    };

    useEffect(() => {
        const onKeyDown = (e: KeyboardEvent) => {
            if (isTypingTarget(e.target) || importOpen || aiOpen || tour.open) return;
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
            if (mod && key === 'd' && selectedItem && view === '2d') {
                e.preventDefault();
                duplicateItem(selectedItem);
                return;
            }
            if (mod || e.altKey || view === '3d') return;
            const shortcut = TOOL_SHORTCUTS[key];
            if (shortcut) changeTool(shortcut);
            if (key === 'r' && selectedStair) updateStair(selectedStair, { angle: (selectedStair.angle + 90) % 360 });
            if (key === 'r' && selectedItem)
                updateItem(selectedItem, { angle: (Math.round(selectedItem.angle) + 90) % 360 });
            if (key === 'l') setDrawer((open) => (open === 'furniture' ? null : 'furniture'));
            if (e.key === 'Escape' && (tool === 'furniture' || tool === 'rescale' || tool === 'underlay'))
                changeTool('select');
            if ((e.key === 'Delete' || e.key === 'Backspace') && selection) {
                e.preventDefault();
                deleteSelected();
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    });

    const tools: { value: Tool; label: string; icon: typeof Cursor01Icon }[] = [
        { value: 'select', label: t.editor.toolSelect, icon: Cursor01Icon },
        { value: 'wall', label: t.editor.toolWall, icon: BrickWallIcon },
        { value: 'door', label: t.editor.toolDoor, icon: DoorOpenIcon },
        { value: 'window', label: t.editor.toolWindow, icon: GridViewIcon },
        { value: 'stairs', label: t.editor.toolStairs, icon: StairsIcon },
        { value: 'note', label: t.notes.tool, icon: PencilEdit02Icon },
        { value: 'fill', label: t.fill.tool, icon: PaintBucketIcon },
        { value: 'roomName', label: t.rooms.tool, icon: LabelIcon },
        { value: 'measure', label: t.editor.toolMeasure, icon: RulerIcon },
        { value: 'pan', label: t.editor.toolPan, icon: HandGrabIcon },
    ];
    const shortcutOf = (tool: Tool) =>
        Object.entries(TOOL_SHORTCUTS)
            .find(([, v]) => v === tool)?.[0]
            .toUpperCase();

    // The size field follows the tool: wall thickness, or the width of the next door or window.
    const sizeField =
        tool === 'wall' && !openEdge
            ? {
                  id: 'new-wall-thickness',
                  label: t.editor.thickness,
                  value: thickness,
                  min: MIN_WALL_THICKNESS,
                  max: MAX_WALL_THICKNESS,
                  set: setThickness,
              }
            : tool === 'door'
              ? {
                    id: 'new-door-width',
                    label: t.editor.doorWidth,
                    value: doorWidth,
                    min: MIN_OPENING_WIDTH,
                    max: 500,
                    set: setDoorWidth,
                }
              : tool === 'window'
                ? {
                      id: 'new-window-width',
                      label: t.editor.windowWidth,
                      value: windowWidth,
                      min: MIN_OPENING_WIDTH,
                      max: 1000,
                      set: setWindowWidth,
                  }
                : null;

    return (
        <div className="flex h-full flex-col">
            <div className="flex h-12 shrink-0 items-center gap-2 overflow-x-auto border-b border-border bg-background px-3">
                <div
                    className="flex shrink-0 rounded-4xl border border-border p-0.5"
                    role="group"
                    aria-label={t.view3d.switchView}
                    data-tour="view"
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
                    <>
                        <PlanHeightsButton heights={heights} onChange={setPlanHeights} />
                        <Toggle
                            variant="outline"
                            size="sm"
                            pressed={garden}
                            onPressedChange={(on) => setGarden(() => on)}
                            className="shrink-0 aria-pressed:bg-brand/15 aria-pressed:text-foreground"
                        >
                            <HugeiconsIcon icon={Tree06Icon} />
                            {t.view3d.garden}
                        </Toggle>
                        <Separator orientation="vertical" className="my-3" />
                        <ToolbarButton label={t.editor.undo} shortcut="⌘Z" onClick={undo} disabled={!canUndo}>
                            <HugeiconsIcon icon={Undo02Icon} />
                        </ToolbarButton>
                        <ToolbarButton label={t.editor.redo} shortcut="⇧⌘Z" onClick={redo} disabled={!canRedo}>
                            <HugeiconsIcon icon={Redo02Icon} />
                        </ToolbarButton>
                    </>
                ) : (
                    <>
                        <div
                            className="flex items-center gap-0.5"
                            role="toolbar"
                            aria-label={t.editor.toolWall}
                            data-tour="tools"
                        >
                            {tools.map(({ value, label, icon }) => (
                                <Tooltip key={value}>
                                    <TooltipTrigger
                                        render={
                                            <Toggle
                                                size="sm"
                                                aria-label={label}
                                                pressed={tool === value}
                                                onPressedChange={() => changeTool(value)}
                                                className="aria-pressed:bg-brand/15 aria-pressed:text-foreground"
                                            />
                                        }
                                    >
                                        <HugeiconsIcon icon={icon} />
                                    </TooltipTrigger>
                                    <TooltipContent side="bottom">
                                        {label}
                                        <span className="opacity-60">{shortcutOf(value)}</span>
                                    </TooltipContent>
                                </Tooltip>
                            ))}
                        </div>

                        <Separator orientation="vertical" className="my-3" />

                        {tool === 'wall' && (
                            <label className="flex shrink-0 items-center gap-2 text-xs font-medium whitespace-nowrap text-foreground">
                                <Switch checked={openEdge} onCheckedChange={setOpenEdge} />
                                {t.editor.openEdge}
                            </label>
                        )}
                        {sizeField && (
                            <CmField
                                key={sizeField.id}
                                id={sizeField.id}
                                label={sizeField.label}
                                value={sizeField.value}
                                min={sizeField.min}
                                max={sizeField.max}
                                onCommit={sizeField.set}
                                className="flex shrink-0 items-center gap-2 [&>div]:w-20 [&>label]:mb-0 [&>label]:whitespace-nowrap"
                            />
                        )}

                        {tool === 'fill' && <PaintPicker value={paint} onChange={setPaint} />}
                        {tool === 'note' && (
                            <NoteColorPicker value={noteColor} onChange={setNoteColor} className="shrink-0" />
                        )}

                        <Tooltip>
                            <TooltipTrigger
                                render={
                                    <Toggle
                                        size="sm"
                                        aria-label={t.editor.snap}
                                        pressed={snap}
                                        onPressedChange={setSnap}
                                        className="aria-pressed:bg-brand/15 aria-pressed:text-foreground"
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
                        <ToolbarButton label={t.editor.clear} onClick={clearPlan} disabled={isEmpty}>
                            <HugeiconsIcon icon={Delete02Icon} />
                        </ToolbarButton>

                        <Separator orientation="vertical" className="my-3" />

                        <ToolbarButton label={t.editor.turnViewLeft} onClick={() => setRotation(rotation + 3)}>
                            <HugeiconsIcon icon={RotateLeft01Icon} />
                        </ToolbarButton>
                        <ToolbarButton label={t.editor.turnViewRight} onClick={() => setRotation(rotation + 1)}>
                            <HugeiconsIcon icon={RotateRight01Icon} />
                        </ToolbarButton>
                        <ToolbarButton
                            label={t.editor.center}
                            onClick={() => setCenterRequest((n) => n + 1)}
                            disabled={isEmpty}
                        >
                            <HugeiconsIcon icon={AlignBoxMiddleCenterIcon} />
                        </ToolbarButton>

                        <Separator orientation="vertical" className="my-3" />

                        <DropdownMenu>
                            <DropdownMenuTrigger
                                render={
                                    <Button
                                        variant="outline"
                                        size="sm"
                                        // In sight beside the AI button, however far the toolbar scrolls.
                                        className="sticky right-17 z-10 shrink-0 bg-background dark:bg-background"
                                        data-tour="more"
                                    />
                                }
                            >
                                <HugeiconsIcon icon={Menu01Icon} data-icon="inline-start" />
                                {t.editor.more}
                                <HugeiconsIcon icon={ArrowDown01Icon} data-icon="inline-end" />
                                {drawer !== null && (
                                    <span
                                        className="absolute -top-0.5 -right-0.5 size-2.5 rounded-full border-2 border-background bg-brand"
                                        aria-hidden="true"
                                    />
                                )}
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="start" className="w-56">
                                <DropdownMenuCheckboxItem
                                    closeOnClick
                                    checked={drawer === 'furniture'}
                                    onCheckedChange={(open) => setDrawer(open ? 'furniture' : null)}
                                >
                                    <HugeiconsIcon icon={ArmchairIcon} />
                                    {t.furniture.library}
                                    <DropdownMenuShortcut>L</DropdownMenuShortcut>
                                </DropdownMenuCheckboxItem>
                                <DropdownMenuCheckboxItem
                                    closeOnClick
                                    checked={drawer === 'style'}
                                    onCheckedChange={(open) => setDrawer(open ? 'style' : null)}
                                >
                                    <HugeiconsIcon icon={DrawingModeIcon} />
                                    {t.style.button}
                                    {(sketch.enabled || shadow.enabled || sun.enabled || marker.enabled) && (
                                        <span className="size-2 rounded-full bg-brand" aria-hidden="true" />
                                    )}
                                </DropdownMenuCheckboxItem>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem onClick={() => setListOpen(true)}>
                                    <HugeiconsIcon icon={ShoppingCart01Icon} />
                                    {t.list.button}
                                </DropdownMenuItem>
                                <DropdownMenuItem onClick={() => setSheetOpen(true)}>
                                    <HugeiconsIcon icon={Presentation01Icon} />
                                    {t.sheet.button}
                                </DropdownMenuItem>
                                {onShare && (
                                    <DropdownMenuItem onClick={onShare}>
                                        <HugeiconsIcon icon={Share08Icon} />
                                        {t.share.menu}
                                    </DropdownMenuItem>
                                )}
                                <DropdownMenuItem onClick={() => setImportOpen(true)}>
                                    <HugeiconsIcon icon={ImageUpload01Icon} />
                                    {t.importer.open}
                                </DropdownMenuItem>
                                <DropdownMenuItem onClick={() => changeTool('rescale')} disabled={walls.length === 0}>
                                    <HugeiconsIcon icon={RulerDimensionLineIcon} />
                                    {t.rescale.open}
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                    onClick={() => {
                                        if (!underlay) return setDrawingDialog('choose');
                                        setUnderlayVisible(true);
                                        changeTool('underlay');
                                    }}
                                >
                                    <HugeiconsIcon icon={Image01Icon} />
                                    {t.drawing.menu}
                                </DropdownMenuItem>
                                {underlay && (
                                    <>
                                        <DropdownMenuCheckboxItem
                                            checked={underlayVisible}
                                            onCheckedChange={setUnderlayVisible}
                                        >
                                            <HugeiconsIcon icon={ViewIcon} />
                                            {t.importer.showUnderlay}
                                        </DropdownMenuCheckboxItem>
                                        <DropdownMenuItem onClick={removeDrawing}>
                                            <HugeiconsIcon icon={ImageDelete01Icon} />
                                            {t.importer.removeUnderlay}
                                        </DropdownMenuItem>
                                    </>
                                )}
                                <DropdownMenuSeparator />
                                <DropdownMenuItem onClick={tour.start}>
                                    <HugeiconsIcon icon={Route01Icon} />
                                    {t.tour.menu}
                                </DropdownMenuItem>
                            </DropdownMenuContent>
                        </DropdownMenu>
                    </>
                )}
                <span className="ml-auto hidden shrink-0 items-center gap-2 text-xs text-muted-foreground sm:flex">
                    {status}
                </span>
                {/* Stays in sight: the toolbar is wider than many laptop screens, and scrolls. */}
                <div className="sticky -right-3 z-10 -mr-3 -ml-2 flex h-full shrink-0 items-center bg-background pr-3 pl-1">
                    <Tooltip>
                        <TooltipTrigger
                            render={
                                <Button
                                    variant="outline"
                                    size="sm"
                                    className="border-brand/60 bg-brand/10 hover:bg-brand/20 dark:bg-brand/10 dark:hover:bg-brand/20"
                                    onClick={() => setAiOpen(true)}
                                    data-tour="ai"
                                />
                            }
                        >
                            <HugeiconsIcon icon={SparklesIcon} data-icon="inline-start" />
                            {t.ai.button}
                        </TooltipTrigger>
                        <TooltipContent side="bottom">{t.ai.title}</TooltipContent>
                    </Tooltip>
                </div>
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
                            <FloorPlan3D
                                plan={plan}
                                rotation={rotation}
                                sun={sun}
                                garden={garden}
                                onUseView={(camera3d) => {
                                    updateSheet({ camera3d, view3d: true });
                                    toast.success(t.view3d.viewUsed, {
                                        action: { label: t.sheet.button, onClick: () => setSheetOpen(true) },
                                    });
                                }}
                            />
                        </Suspense>
                    </ViewErrorBoundary>
                </div>
            )}

            <div className={view === '3d' ? 'hidden' : 'flex min-h-0 flex-1'}>
                {drawer === 'furniture' && (
                    <FurnitureLibrary
                        active={tool === 'furniture' ? placing : null}
                        onPick={pickFurniture}
                        onDragStart={setPlacing}
                        onDragEnd={() => {
                            if (tool !== 'furniture') setPlacing(null);
                        }}
                        onClose={() => setDrawer(null)}
                    />
                )}
                {drawer === 'style' && (
                    <StylePanel
                        sketch={sketch}
                        onSketchChange={updateSketch}
                        onSketchReset={resetSketch}
                        shadow={shadow}
                        onShadowChange={updateShadow}
                        onShadowReset={resetShadow}
                        sun={sun}
                        onSunChange={updateSun}
                        onSunReset={resetSun}
                        marker={marker}
                        onMarkerChange={updateMarker}
                        onMarkerReset={resetMarker}
                        detail={detail}
                        onDetailChange={setDetail}
                        overhead={overhead}
                        onOverheadChange={(mode) => setOverhead(() => mode)}
                        onClose={() => setDrawer(null)}
                    />
                )}
                <div className="relative min-w-0 flex-1" data-tour="canvas">
                    <FloorPlanCanvas
                        plan={plan}
                        onCommit={commit}
                        tool={tool}
                        snap={snap}
                        thickness={thickness}
                        openEdge={openEdge}
                        openingWidth={tool === 'window' ? windowWidth : doorWidth}
                        selection={selection}
                        onSelect={setSelection}
                        underlay={underlay && underlayVisible ? underlay : null}
                        onUnderlayMove={setUnderlay}
                        fitRequest={fitRequest}
                        centerRequest={centerRequest}
                        rotation={rotation}
                        placing={placing}
                        onPlaced={placedFurniture}
                        onRoomNamed={(id) => {
                            changeTool('select');
                            setSelection({ kind: 'roomName', id });
                            setTypeRoomName(id);
                        }}
                        noteColor={noteColor}
                        smoothNotes={smoothNotes}
                        onSmoothNotesChange={setSmoothNotes}
                        sketch={sketch}
                        shadow={shadow}
                        sun={sun}
                        marker={marker}
                        detail={detail}
                        overhead={overhead}
                        paint={paint}
                        onRescaleMeasured={setRescaleMeasured}
                        finishHighlight={
                            tool === 'select' && finishHighlight?.wallId === selectedWall?.id ? finishHighlight : null
                        }
                    />
                    {tool === 'select' && selectedWall && (
                        <WallInspector
                            wall={selectedWall}
                            innerLength={innerLength(selectedWall, labelled)}
                            onLengthChange={(cm) => setInnerLength(selectedWall, cm)}
                            onThicknessChange={(cm) => setWallThickness(selectedWall, cm)}
                            onOpenChange={(open) => setWallOpen(selectedWall, open)}
                            sideLabels={wallSideLabels(selectedWall)}
                            onFinishChange={(side, finish) => setWallFinish(selectedWall, side, finish)}
                            roomStretches={roomStretches(selectedWall)}
                            onPartFinishChange={(side, stretch, finish) =>
                                setFinishPart(selectedWall, side, stretch.from, stretch.to, finish)
                            }
                            onHighlightStretch={(side, stretch) =>
                                setFinishHighlight(stretch && { wallId: selectedWall.id, side, ...stretch })
                            }
                            onRemoveFinishPart={(index) => removeFinishPart(selectedWall, index)}
                            heights={heights}
                            onHeightChange={(cm) => setWallHeight(selectedWall, cm)}
                            onDelete={deleteSelected}
                            onClose={() => setSelection(null)}
                        />
                    )}
                    {tool === 'select' && selectedOpening && (
                        <OpeningInspector
                            opening={selectedOpening}
                            wall={walls.find((w) => w.id === selectedOpening.wallId) ?? walls[0]}
                            heights={heights}
                            maxWidth={wallLength(walls.find((w) => w.id === selectedOpening.wallId) ?? walls[0])}
                            onChange={(patch) => updateOpening(selectedOpening, patch)}
                            onDelete={deleteSelected}
                            onClose={() => setSelection(null)}
                        />
                    )}
                    {tool === 'underlay' && underlay && (
                        <DrawingInspector
                            underlay={underlay}
                            onChange={setUnderlay}
                            onScale={() => setDrawingDialog('scale')}
                            onDelete={removeDrawing}
                            onClose={() => changeTool('select')}
                        />
                    )}
                    {tool === 'select' && selectedStair && (
                        <StairInspector
                            stair={selectedStair}
                            onChange={(patch) => updateStair(selectedStair, patch)}
                            onDelete={deleteSelected}
                            onClose={() => setSelection(null)}
                        />
                    )}
                    {tool === 'select' && selectedRoomName && (
                        <RoomNameInspector
                            key={selectedRoomName.id}
                            roomName={selectedRoomName}
                            autoFocus={typeRoomName === selectedRoomName.id}
                            onRename={(name) =>
                                commit({
                                    ...plan,
                                    roomNames: plan.roomNames.map((r) =>
                                        r.id === selectedRoomName.id ? { ...r, name } : r,
                                    ),
                                })
                            }
                            onDelete={deleteSelected}
                            onClose={() => setSelection(null)}
                        />
                    )}
                    {tool === 'select' && selectedNote && (
                        <NoteInspector
                            note={selectedNote}
                            shownText={noteText(selectedNote, plan, nameOf)}
                            attachedTo={anchorName(selectedNote)}
                            onChange={(patch) => updateNote(selectedNote, patch)}
                            onDetach={() =>
                                updateNote(selectedNote, {
                                    anchor: undefined,
                                    fromSpec: undefined,
                                    points: notePoints(selectedNote, plan),
                                    text: noteText(selectedNote, plan, nameOf),
                                })
                            }
                            onDelete={deleteSelected}
                            onClose={() => setSelection(null)}
                        />
                    )}
                    {tool === 'select' && selectedItem && (
                        <FurnitureInspector
                            item={selectedItem}
                            onChange={(patch) => updateItem(selectedItem, patch)}
                            onDuplicate={() => duplicateItem(selectedItem)}
                            hasCallout={plan.notes.some((n) => n.fromSpec && n.anchor?.id === selectedItem.id)}
                            onCallout={() => callout(selectedItem)}
                            onDelete={deleteSelected}
                            onClose={() => setSelection(null)}
                        />
                    )}
                </div>
            </div>

            {/* It points at things of the 2D view. */}
            {tour.open && view === '2d' && (
                <EditorTour
                    onStep={onTourStep}
                    onClose={tour.finish}
                    onShowAi={() => {
                        tour.finish();
                        setAiOpen(true);
                    }}
                />
            )}
            <AiDialog open={aiOpen} onOpenChange={setAiOpen} demo={demo} />
            <FloorPlanImportDialog open={importOpen} onOpenChange={setImportOpen} onImport={importDrawing} />
            <DrawingDialog
                open={drawingDialog !== null}
                existing={drawingDialog === 'scale' ? underlay : null}
                onOpenChange={(open) => !open && setDrawingDialog(null)}
                onUse={layDrawing}
            />
            <RescaleDialog measured={rescaleMeasured} onApply={rescale} onCancel={() => setRescaleMeasured(null)} />
            <PresentationDialog
                open={sheetOpen}
                onOpenChange={setSheetOpen}
                plan={plan}
                look={{ sketch, shadow, sun, marker, detail, overhead, rotation, garden }}
                settings={sheet}
                onSettingsChange={updateSheet}
            />
            <ItemListDialog
                open={listOpen}
                onOpenChange={setListOpen}
                plan={plan}
                title={sheet.project || t.list.title}
                onPick={(id) => {
                    changeTool('select');
                    setSelection({ kind: 'furniture', id });
                }}
            />
        </div>
    );
};
