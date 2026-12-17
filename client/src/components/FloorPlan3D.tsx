import {
    BrickWallIcon,
    CenterFocusIcon,
    FullScreenIcon,
    MinimizeScreenIcon,
    RotateClockwiseIcon,
    SquareIcon,
    WalkingIcon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { PointerLockControls } from 'three/examples/jsm/controls/PointerLockControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

import { Toggle } from '@/components/ui/toggle';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useLanguage } from '@/context/LanguageContext';
import { DEFAULT_SUN, type SunStyle } from '@/hooks/use-sun-style';
import { drawFloor } from '@/lib/floor-texture';
import { buildPlanScene, FLOOR_MARGIN, LOW_WALL_HEIGHT } from '@/lib/plan-3d';
import { EYE_HEIGHT, moveWalker, walkColliders, walkStart } from '@/lib/walk';
import { EMPTY_PLAN, type FloorPlan, type Point, planBounds, planHeights } from '@shared/floor-plan';
import { type CatalogItem, SHAPE_HEIGHT } from '@shared/furniture';

/** An empty plan still gets a floor to look at, this big (cm). */
const EMPTY_BOUNDS = { min: { x: -300, y: -300 }, max: { x: 300, y: 300 } };
const FOV = 40;

type Bounds = { min: Point; max: Point };
/** Where the camera was last asked to go, with the plan's extent at that moment (each request a new object). */
type View = {
    kind: 'overview' | 'top';
    bounds: Bounds;
    /** How tall what is built stands (cm), so a small room with tall walls still fits in view. */
    height: number;
};

const webglAvailable = () => {
    try {
        const canvas = document.createElement('canvas');
        return !!(canvas.getContext('webgl2') ?? canvas.getContext('webgl'));
    } catch {
        return false;
    }
};

/** The 2D view's quarter turns undone: a direction on screen as a direction in the plan. */
const unturn = (v: Point, rotation: number): Point => {
    let { x, y } = v;
    for (let i = 0; i < ((rotation % 4) + 4) % 4; i++) [x, y] = [y, -x];
    return { x, y };
};

/** The plan, its lights and its floor. Rebuilt when the plan or the wall cut changes. */
const PlanModel = ({
    plan,
    bounds,
    cut,
    sun,
    rotation,
    entryOf,
    walking = false,
    outdoor = false,
}: {
    plan: FloorPlan;
    bounds: Bounds;
    cut: number | null;
    sun: SunStyle;
    rotation: number;
    entryOf?: (type: string) => CatalogItem;
    /** Walking through the rooms: every wall stands full height. */
    walking?: boolean;
    /** Stand the plan in a garden (not for a single piece of furniture). */
    outdoor?: boolean;
}) => {
    const invalidate = useThree((s) => s.invalidate);
    const gl = useThree((s) => s.gl);
    const scene = useMemo(
        () =>
            buildPlanScene(plan, bounds, {
                cut,
                outdoor,
                onTextureLoad: () => invalidate(),
                ...(entryOf ? { entryOf } : {}),
            }),
        [plan, bounds, cut, invalidate, entryOf, outdoor],
    );
    useEffect(() => () => scene.dispose(), [scene]);
    // Walls between the camera and the rooms go low, as the view turns (not when walking among them).
    useFrame(({ camera }) =>
        scene.cutaway(walking ? null : { x: camera.position.x * 100, y: camera.position.z * 100 }),
    );

    // The floor's rooms and fills, drawn as a picture once the scene stands.
    useEffect(() => {
        let cancelled = false;
        const min = { x: bounds.min.x - FLOOR_MARGIN, y: bounds.min.y - FLOOR_MARGIN };
        const max = { x: bounds.max.x + FLOOR_MARGIN, y: bounds.max.y + FLOOR_MARGIN };
        drawFloor(plan, min, max, { terrace: outdoor })
            .then((canvas) => {
                if (cancelled) return;
                const texture = new THREE.CanvasTexture(canvas);
                texture.colorSpace = THREE.SRGBColorSpace;
                texture.anisotropy = gl.capabilities.getMaxAnisotropy();
                const material = scene.floor.material;
                material.map?.dispose();
                material.map = texture;
                material.color.set('#ffffff');
                material.needsUpdate = true;
                invalidate();
            })
            .catch(() => {
                // The plain floor colour stays: the view still works without the picture.
            });
        return () => {
            cancelled = true;
        };
    }, [plan, bounds, scene, gl, invalidate, outdoor]);

    // The sun comes from the same side as the plan's sunlight, at its height (or a pleasant 50°).
    const centre = { x: (bounds.min.x + bounds.max.x) / 200, z: (bounds.min.y + bounds.max.y) / 200 };
    const radius = Math.max(bounds.max.x - bounds.min.x, bounds.max.y - bounds.min.y) / 200 + FLOOR_MARGIN / 100;
    const rad = (sun.direction * Math.PI) / 180;
    const travel = unturn({ x: Math.cos(rad), y: Math.sin(rad) }, rotation);
    const elevation = ((sun.enabled ? sun.height : 50) * Math.PI) / 180;
    const reach = radius * 3;
    const target = useMemo(() => {
        const object = new THREE.Object3D();
        object.position.set(centre.x, 0, centre.z);
        return object;
    }, [centre.x, centre.z]);

    return (
        <>
            <primitive object={scene.root} />
            <primitive object={target} />
            <hemisphereLight args={['#ffffff', '#d9d3c9', 0.9]} />
            <directionalLight
                castShadow
                target={target}
                intensity={2.4}
                color="#fff7ec"
                position={[
                    centre.x - travel.x * reach * Math.cos(elevation),
                    reach * Math.sin(elevation),
                    centre.z - travel.y * reach * Math.cos(elevation),
                ]}
                shadow-mapSize={[2048, 2048]}
                shadow-bias={-0.0004}
                shadow-normalBias={0.02}
                shadow-camera-left={-radius * 1.2}
                shadow-camera-right={radius * 1.2}
                shadow-camera-top={radius * 1.2}
                shadow-camera-bottom={-radius * 1.2}
                shadow-camera-near={0.1}
                shadow-camera-far={reach * 3}
            />
        </>
    );
};

/** Soft reflections and fill light from a built-in studio room (no download). */
const Environment = () => {
    const gl = useThree((s) => s.gl);
    const scene = useThree((s) => s.scene);
    useEffect(() => {
        const pmrem = new THREE.PMREMGenerator(gl);
        const room = new RoomEnvironment();
        const texture = pmrem.fromScene(room, 0.04).texture;
        scene.environment = texture;
        scene.environmentIntensity = 0.45;
        return () => {
            scene.environment = null;
            texture.dispose();
            room.dispose();
            pmrem.dispose();
        };
    }, [gl, scene]);
    return null;
};

/**
 * Drag to turn, right-drag to move, scroll to zoom: three's OrbitControls, registered as the scene's
 * controls. It glides to a stop (damping) and can turn slowly on its own.
 */
const Controls = ({ spin }: { spin: boolean }) => {
    const camera = useThree((s) => s.camera);
    const domElement = useThree((s) => s.gl.domElement);
    const set = useThree((s) => s.set);
    const invalidate = useThree((s) => s.invalidate);
    const controls = useMemo(() => new OrbitControls(camera, domElement), [camera, domElement]);
    useEffect(() => {
        controls.enableDamping = true;
        controls.minDistance = 0.5;
        controls.maxDistance = 200;
        // Never below the floor.
        controls.maxPolarAngle = Math.PI / 2 - 0.02;
        controls.autoRotateSpeed = 0.6;
        const onChange = () => invalidate();
        controls.addEventListener('change', onChange);
        set({ controls });
        return () => {
            controls.removeEventListener('change', onChange);
            controls.dispose();
            set({ controls: null });
        };
    }, [controls, set, invalidate]);
    useEffect(() => {
        controls.autoRotate = spin;
    }, [controls, spin]);
    // Damping and turning need updates every frame; on a scene drawn on demand, each update that
    // moves the camera asks for the next frame through `change`.
    useFrame(() => controls.update(), -1);
    return null;
};

/** Walking speed and running speed (cm/s), turning speed with the arrow keys (rad/s). */
const WALK_SPEED = 140;
const RUN_SPEED = 320;
const TURN_SPEED = 1.8;
/** A wider lens when walking, closer to how a room looks standing in it. */
const WALK_FOV = 70;

const isTyping = (target: EventTarget | null) =>
    target instanceof HTMLElement &&
    (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));

/**
 * First-person walking at eye height: click to look around with the mouse (Esc lets go), W A S D
 * or the arrow keys to walk, Shift to run. Walls, window sills, furniture and stairs stop the walker;
 * it slides along them. Esc when the mouse is free stops walking.
 */
const Walker = ({
    plan,
    onLockChange,
    onExit,
}: {
    plan: FloorPlan;
    onLockChange: (locked: boolean) => void;
    onExit: () => void;
}) => {
    const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
    const domElement = useThree((s) => s.gl.domElement);
    const colliders = useMemo(() => walkColliders(plan), [plan]);
    const position = useRef<Point>({ x: 0, y: 0 });
    const keys = useRef(new Set<string>());
    const controls = useMemo(() => new PointerLockControls(camera, domElement), [camera, domElement]);
    // The latest plan and callbacks, for effects that run once.
    const latest = useRef({ plan, colliders, onLockChange, onExit });
    latest.current = { plan, colliders, onLockChange, onExit };

    // Into the plan's largest room, looking across it, with a wider lens; the old lens back on leaving.
    useEffect(() => {
        const { position: start, facing } = walkStart(latest.current.plan, latest.current.colliders);
        position.current = start;
        const eye = EYE_HEIGHT / 100;
        camera.position.set(start.x / 100, eye, start.y / 100);
        camera.lookAt((start.x + facing.x * 100) / 100, eye, (start.y + facing.y * 100) / 100);
        const fov = camera.fov;
        camera.fov = WALK_FOV;
        camera.updateProjectionMatrix();
        return () => {
            camera.fov = fov;
            camera.updateProjectionMatrix();
        };
    }, [camera]);

    useEffect(() => {
        const onLock = () => latest.current.onLockChange(true);
        const onUnlock = () => {
            keys.current.clear();
            latest.current.onLockChange(false);
        };
        const onClick = () => {
            if (!controls.isLocked) controls.lock();
        };
        controls.addEventListener('lock', onLock);
        controls.addEventListener('unlock', onUnlock);
        domElement.addEventListener('click', onClick);
        return () => {
            domElement.removeEventListener('click', onClick);
            controls.removeEventListener('lock', onLock);
            controls.removeEventListener('unlock', onUnlock);
            if (controls.isLocked) controls.unlock();
            controls.dispose();
        };
    }, [controls, domElement]);

    useEffect(() => {
        const onKeyDown = (e: KeyboardEvent) => {
            if (isTyping(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
            if (e.key === 'Escape') {
                // Esc first lets go of the mouse (the browser does that); once free, it stops walking.
                if (!controls.isLocked) latest.current.onExit();
                return;
            }
            if (/^(Key[WASD]|Arrow(Up|Down|Left|Right)|Shift(Left|Right))$/.test(e.code)) {
                e.preventDefault();
                keys.current.add(e.code);
            }
        };
        const onKeyUp = (e: KeyboardEvent) => keys.current.delete(e.code);
        const onBlur = () => keys.current.clear();
        window.addEventListener('keydown', onKeyDown);
        window.addEventListener('keyup', onKeyUp);
        window.addEventListener('blur', onBlur);
        return () => {
            window.removeEventListener('keydown', onKeyDown);
            window.removeEventListener('keyup', onKeyUp);
            window.removeEventListener('blur', onBlur);
        };
    }, [controls]);

    const euler = useMemo(() => new THREE.Euler(0, 0, 0, 'YXZ'), []);
    const direction = useMemo(() => new THREE.Vector3(), []);
    useFrame((_, delta) => {
        const dt = Math.min(delta, 0.1);
        const k = keys.current;
        const turn = (k.has('ArrowLeft') ? 1 : 0) - (k.has('ArrowRight') ? 1 : 0);
        if (turn) {
            euler.setFromQuaternion(camera.quaternion);
            euler.y += turn * TURN_SPEED * dt;
            camera.quaternion.setFromEuler(euler);
        }
        const forward = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
        const strafe = (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0);
        if (forward || strafe) {
            // Along the floor, whichever way the head is tilted.
            camera.getWorldDirection(direction);
            const len = Math.hypot(direction.x, direction.z) || 1;
            const fx = direction.x / len;
            const fz = direction.z / len;
            const run = k.has('ShiftLeft') || k.has('ShiftRight');
            const step = ((run ? RUN_SPEED : WALK_SPEED) * dt) / Math.hypot(forward, strafe);
            const move = { x: (fx * forward - fz * strafe) * step, y: (fz * forward + fx * strafe) * step };
            position.current = moveWalker(position.current, move, latest.current.colliders);
        }
        camera.position.set(position.current.x / 100, EYE_HEIGHT / 100, position.current.y / 100);
    });
    return null;
};

/** Puts the camera where `view` asks: looking at the whole plan from the front of the 2D view, or from above. */
const CameraRig = ({
    rotation,
    view,
    minSize = 200,
    lookAt = 0,
}: {
    rotation: number;
    view: View;
    /** Frame at least this much (cm) across: the plan's size, or a piece's largest side. */
    minSize?: number;
    /** Aim this high above the floor (cm): the floor for a plan, the middle of a piece. */
    lookAt?: number;
}) => {
    const camera = useThree((s) => s.camera);
    const controls = useThree((s) => s.controls) as OrbitControls | null;
    const invalidate = useThree((s) => s.invalidate);
    // Only a new request moves the camera: editing heights leaves it where the user put it.
    useEffect(() => {
        if (!controls) return;
        const { min, max } = view.bounds;
        const cx = (min.x + max.x) / 200;
        const cz = (min.y + max.y) / 200;
        const radius = Math.hypot(Math.max(max.x - min.x, max.y - min.y, minSize) / 2, view.height) / 100;
        const distance = (radius / Math.sin(((FOV / 2) * Math.PI) / 180)) * 1.05;
        // Down the screen in the 2D view: the camera stands on that side (and a little to the right
        // for the overview), so the plan reads the same way round as in 2D.
        const front = unturn(view.kind === 'top' ? { x: 0, y: 1 } : { x: 0.45, y: 1 }, rotation);
        const len = Math.hypot(front.x, front.y);
        const fx = front.x / len;
        const fz = front.y / len;
        if (view.kind === 'top') {
            camera.position.set(cx + fx * 0.001, distance, cz + fz * 0.001);
        } else {
            const tilt = (50 * Math.PI) / 180;
            camera.position.set(
                cx + fx * distance * Math.cos(tilt),
                distance * Math.sin(tilt),
                cz + fz * distance * Math.cos(tilt),
            );
        }
        camera.position.y += lookAt / 100;
        controls.target.set(cx, lookAt / 100, cz);
        controls.update();
        invalidate();
    }, [view, controls, camera, rotation, invalidate, minSize, lookAt]);
    return null;
};

const ViewButton = ({
    label,
    onClick,
    pressed,
    icon,
}: {
    label: string;
    onClick: () => void;
    pressed?: boolean;
    icon: typeof SquareIcon;
}) => (
    <Tooltip>
        <TooltipTrigger
            render={
                pressed === undefined ? (
                    <Button variant="ghost" size="icon-sm" aria-label={label} onClick={onClick} />
                ) : (
                    <Toggle
                        size="sm"
                        aria-label={label}
                        pressed={pressed}
                        onPressedChange={onClick}
                        className="aria-pressed:bg-brand/15 aria-pressed:text-foreground"
                    />
                )
            }
        >
            <HugeiconsIcon icon={icon} />
        </TooltipTrigger>
        <TooltipContent side="top">{label}</TooltipContent>
    </Tooltip>
);

/**
 * The plan in 3D, to look around in and to show a customer: walls with their doors and windows,
 * floors, stairs and furniture, lit by the sun. Drag to turn, right-drag to move, scroll to zoom.
 */
export const FloorPlan3D = ({
    plan,
    rotation,
    sun,
    garden = true,
}: {
    plan: FloorPlan;
    rotation: number;
    sun: SunStyle;
    /** Stand the house in a garden: a lawn, paths out of the doors, trees and shrubs. */
    garden?: boolean;
}) => {
    const { t } = useLanguage();
    const container = useRef<HTMLDivElement>(null);
    const [supported] = useState(webglAvailable);
    const [lowWalls, setLowWalls] = useState(false);
    const [spin, setSpin] = useState(false);
    const [walk, setWalk] = useState(false);
    const [locked, setLocked] = useState(false);
    const [fullscreen, setFullscreen] = useState(false);

    // What is built (notes stay on the plan). Bounds change only when the plan does, so the scene
    // is not rebuilt on every render.
    const bounds = useMemo(() => planBounds({ ...plan, notes: [] }) ?? EMPTY_BOUNDS, [plan]);
    const builtHeight = lowWalls
        ? LOW_WALL_HEIGHT
        : Math.max(planHeights(plan).wall, ...plan.walls.map((w) => w.height ?? 0));
    const [view, setView] = useState<View>(() => ({ kind: 'overview', bounds, height: builtHeight }));
    const empty = plan.walls.length === 0 && plan.furniture.length === 0 && plan.stairs.length === 0;

    useEffect(() => {
        const onChange = () => setFullscreen(document.fullscreenElement === container.current);
        document.addEventListener('fullscreenchange', onChange);
        return () => document.removeEventListener('fullscreenchange', onChange);
    }, []);

    const toggleFullscreen = () => {
        if (document.fullscreenElement) void document.exitFullscreen();
        else void container.current?.requestFullscreen().catch(() => undefined);
    };

    if (!supported) {
        return (
            <div className="flex h-full items-center justify-center p-6 text-center text-sm text-muted-foreground">
                {t.view3d.unsupported}
            </div>
        );
    }

    return (
        <div ref={container} className="relative h-full w-full bg-[#f3f1ed] dark:bg-neutral-900">
            <Canvas
                shadows="percentage"
                dpr={[1, 2]}
                frameloop={spin || walk ? 'always' : 'demand'}
                camera={{ fov: FOV, near: 0.05, far: 1000, position: [8, 8, 8] }}
                gl={{ antialias: true }}
            >
                <Environment />
                <PlanModel
                    plan={plan}
                    bounds={bounds}
                    cut={lowWalls && !walk ? LOW_WALL_HEIGHT : null}
                    sun={sun}
                    rotation={rotation}
                    walking={walk}
                    outdoor={garden}
                />
                {walk ? (
                    <Walker
                        plan={plan}
                        onLockChange={setLocked}
                        onExit={() => {
                            setLocked(false);
                            setWalk(false);
                        }}
                    />
                ) : (
                    <>
                        <Controls spin={spin} />
                        <CameraRig rotation={rotation} view={view} />
                    </>
                )}
            </Canvas>

            {empty && (
                <div className="pointer-events-none absolute inset-x-0 top-6 flex justify-center">
                    <p className="rounded-full border border-border bg-background/90 px-4 py-1.5 text-sm text-muted-foreground shadow-sm">
                        {t.view3d.empty}
                    </p>
                </div>
            )}

            {walk && !locked && (
                <div className="pointer-events-none absolute inset-x-0 top-6 flex justify-center">
                    <p className="rounded-full border border-border bg-background/90 px-4 py-1.5 text-sm text-muted-foreground shadow-sm">
                        {t.view3d.walkStart}
                    </p>
                </div>
            )}
            {walk && locked && (
                <div
                    aria-hidden
                    className="pointer-events-none absolute top-1/2 left-1/2 size-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/80 ring-1 ring-black/30"
                />
            )}

            <p className="pointer-events-none absolute bottom-3 left-3 hidden text-xs text-muted-foreground sm:block">
                {walk ? t.view3d.walkHint : t.view3d.hint}
            </p>

            <div
                className="absolute right-3 bottom-3 flex items-center gap-0.5 rounded-2xl border border-border bg-background/90 p-1 shadow-sm backdrop-blur-sm"
                role="toolbar"
                aria-label={t.view3d.view3d}
            >
                <ViewButton
                    label={t.view3d.resetView}
                    icon={CenterFocusIcon}
                    onClick={() => {
                        setWalk(false);
                        setView({ kind: 'overview', bounds, height: builtHeight });
                    }}
                />
                <ViewButton
                    label={t.view3d.topView}
                    icon={SquareIcon}
                    onClick={() => {
                        setWalk(false);
                        setView({ kind: 'top', bounds, height: builtHeight });
                    }}
                />
                <ViewButton
                    label={t.view3d.walk}
                    icon={WalkingIcon}
                    pressed={walk}
                    onClick={() => {
                        setLocked(false);
                        setWalk((on) => !on);
                    }}
                />
                {!walk && (
                    <>
                        <ViewButton
                            label={t.view3d.lowWalls}
                            icon={BrickWallIcon}
                            pressed={lowWalls}
                            onClick={() => setLowWalls((on) => !on)}
                        />
                        <ViewButton
                            label={t.view3d.autoRotate}
                            icon={RotateClockwiseIcon}
                            pressed={spin}
                            onClick={() => setSpin((on) => !on)}
                        />
                    </>
                )}
                <ViewButton
                    label={fullscreen ? t.view3d.exitFullscreen : t.view3d.fullscreen}
                    icon={fullscreen ? MinimizeScreenIcon : FullScreenIcon}
                    onClick={toggleFullscreen}
                />
            </div>
        </div>
    );
};

/**
 * One piece of furniture in 3D, to turn around and look at (the Studio's preview). `entry` is the
 * piece as the catalogue would hold it, with its model when it has one.
 */
export const FurniturePreview3D = ({ entry, className }: { entry: CatalogItem; className?: string }) => {
    const [supported] = useState(webglAvailable);
    // Rebuilt when what the piece looks like changes, not on every render of the form around it.
    const key = JSON.stringify(entry);
    const piece = useMemo(() => JSON.parse(key) as CatalogItem, [key]);
    const entryOf = useMemo(() => () => piece, [piece]);
    const plan = useMemo<FloorPlan>(
        () => ({
            ...EMPTY_PLAN,
            furniture: [
                { id: 'preview', type: piece.type, x: 0, y: 0, width: piece.width, depth: piece.depth, angle: 0 },
            ],
        }),
        [piece],
    );
    const bounds = useMemo(
        () => ({ min: { x: -piece.width / 2, y: -piece.depth / 2 }, max: { x: piece.width / 2, y: piece.depth / 2 } }),
        [piece],
    );
    const [view] = useState<View>(() => ({ kind: 'overview', bounds, height: 0 }));
    const height = piece.height ?? piece.model?.height ?? (SHAPE_HEIGHT[piece.shape] || 10);
    if (!supported) return null;
    return (
        <div className={className}>
            <Canvas
                shadows="percentage"
                dpr={[1, 2]}
                frameloop="demand"
                camera={{ fov: FOV, near: 0.05, far: 100, position: [3, 3, 3] }}
                gl={{ antialias: true, alpha: true }}
            >
                <Environment />
                <PlanModel plan={plan} bounds={bounds} cut={null} sun={DEFAULT_SUN} rotation={0} entryOf={entryOf} />
                <Controls spin={false} />
                <CameraRig
                    rotation={0}
                    view={view}
                    minSize={Math.max(piece.width, piece.depth, height) * 1.25}
                    lookAt={height / 2}
                />
            </Canvas>
        </div>
    );
};
