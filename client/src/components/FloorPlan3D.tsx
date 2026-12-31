import {
    BrickWallIcon,
    Camera01Icon,
    CenterFocusIcon,
    FullScreenIcon,
    MinimizeScreenIcon,
    RotateClockwiseIcon,
    SquareIcon,
    WalkingIcon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { type RefObject, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { PointerLockControls } from 'three/examples/jsm/controls/PointerLockControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

import { Toggle } from '@/components/ui/toggle';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useLanguage } from '@/context/LanguageContext';
import type { SheetCamera } from '@/hooks/use-sheet-settings';
import { DEFAULT_SUN, type SunStyle } from '@/hooks/use-sun-style';
import { drawFloor } from '@/lib/floor-texture';
import { browserAssets } from '@/lib/scene-assets';
import { createPaniniLens, type PaniniLens } from '@/lib/panini';
import { EMPTY_PLAN, type FloorPlan, type Point, planBounds, planHeights } from '@shared/floor-plan';
import { type CatalogItem, SHAPE_HEIGHT } from '@shared/furniture';
import { buildPlanScene, FLOOR_MARGIN, LOW_WALL_HEIGHT } from '@shared/scene/plan-3d';
import { EYE_HEIGHT, walkColliders, walkStart } from '@shared/scene/walk';

/** An empty plan still gets a floor to look at, this big (cm). */
const EMPTY_BOUNDS = { min: { x: -300, y: -300 }, max: { x: 300, y: 300 } };
const FOV = 40;
/** The light on a single piece of furniture: the default side, at the height without plan sunlight. */
const PREVIEW_SUN: SunStyle = { ...DEFAULT_SUN, enabled: false };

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
                assets: browserAssets,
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
const WALK_SPEED = 320;
const RUN_SPEED = 750;
const TURN_SPEED = 2.2;
/**
 * The lens when walking, as its field across the view (degrees): wide, like an interior photographer's,
 * whatever the shape of the view (three's own fov is the vertical one, which a narrow view would crop).
 */
const WALK_FOV_ACROSS = 95;
/**
 * How much the lens squeezes the sides back (Panini's d: 0 a flat lens, whose sides stretch; 1 full
 * Panini): light, so the sides stretch less while lines high and low stay nearly straight.
 */
const WALK_LENS_STRENGTH = 0.3;
/** The vertical field stays within this (degrees), for very tall or very wide views. */
const WALK_FOV_MIN = 50;
const WALK_FOV_MAX = 85;
/** How far up or down one can look (rad). */
const MAX_PITCH = (55 * Math.PI) / 180;
/**
 * The most of a look up or down that the lens shift takes (rad); the camera tilts for the rest. A
 * shifted lens keeps walls upright, but shifted far it is a flat lens seen near its edge, which
 * stretches everything; so a small look is all shift, and a bigger one eases into a tilt.
 */
const MAX_SHIFT_PITCH = (14 * Math.PI) / 180;
/** Radians turned per pixel of mouse movement. */
const MOUSE_SPEED = 0.0022;

/**
 * Draws the walker's view at `at` (plan cm), facing `yaw` and looking `pitch` up, at eye height,
 * through the wide lens: the same width of view in any shape of view. A direction `pitch` above the
 * horizon lands in the middle of the view: the lens shifted for up to MAX_SHIFT_PITCH of it (walls
 * stay upright), the camera tilted for the rest (walls lean a little, nothing stretches).
 */
const renderWalkView = (
    lens: PaniniLens,
    gl: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    at: Point,
    yaw: number,
    pitch: number,
) => {
    camera.position.set(at.x / 100, EYE_HEIGHT / 100, at.y / 100);
    // Easing from all shift into tilt, without a kink.
    const shifted = MAX_SHIFT_PITCH * Math.tanh(pitch / MAX_SHIFT_PITCH);
    camera.rotation.set(pitch - shifted, yaw, 0, 'YXZ');
    const half = (degrees: number) => Math.tan((degrees * Math.PI) / 360);
    lens.render(gl, scene, camera, {
        halfAngle: (WALK_FOV_ACROSS * Math.PI) / 360,
        minHalfHeight: half(WALK_FOV_MIN),
        maxHalfHeight: half(WALK_FOV_MAX),
        shift: Math.tan(shifted),
        maxShift: Math.tan(MAX_SHIFT_PITCH),
    });
};

const isTyping = (target: EventTarget | null) =>
    target instanceof HTMLElement &&
    (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));

/**
 * First-person walking at eye height: click to look around with the mouse (Esc lets go), W A S D
 * or the arrow keys to walk, Shift to run. Nothing stops the walker: it goes through walls and
 * furniture, so it never gets stuck. Esc when the mouse is free stops walking.
 *
 * To make rooms feel as spacious as they are, it looks the way interior photographs do: a wide lens,
 * and walls kept upright. A small look up or down shifts the lens (as a tilt-shift lens does) instead
 * of tilting the camera, so walls don't lean in and close the room; a bigger one tilts the camera
 * too, as shifting far would stretch the view. The lens is a Panini one (see
 * panini.ts), so what is near the sides of the view is not stretched as a flat wide lens would.
 */
const Walker = ({
    plan,
    onLockChange,
    onExit,
    poseRef,
}: {
    plan: FloorPlan;
    onLockChange: (locked: boolean) => void;
    onExit: () => void;
    /** Kept up to date with where the walker stands and looks, for the presentation's 3D page. */
    poseRef?: RefObject<SheetCamera | null>;
}) => {
    const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
    const domElement = useThree((s) => s.gl.domElement);
    const lens = useMemo(() => createPaniniLens(WALK_LENS_STRENGTH), []);
    useEffect(() => () => lens.dispose(), [lens]);
    const position = useRef<Point>({ x: 0, y: 0 });
    const look = useRef({ yaw: 0, pitch: 0 });
    const keys = useRef(new Set<string>());
    // Only for taking and letting go of the mouse: turning is done here, to keep the camera level.
    const controls = useMemo(() => new PointerLockControls(camera, domElement), [camera, domElement]);
    // The latest plan and callbacks, for effects that run once.
    const latest = useRef({ plan, onLockChange, onExit });
    latest.current = { plan, onLockChange, onExit };

    // Into the plan's largest room (on a free spot), looking across it; the old lens back on leaving.
    useEffect(() => {
        const { position: start, facing } = walkStart(latest.current.plan, walkColliders(latest.current.plan));
        position.current = start;
        // Yaw 0 looks along −z (north on the plan); turning left (positive yaw) goes towards −x.
        look.current = { yaw: Math.atan2(-facing.x, -facing.y), pitch: 0 };
        const fov = camera.fov;
        return () => {
            camera.fov = fov;
            camera.rotation.set(0, 0, 0);
            camera.updateProjectionMatrix();
        };
    }, [camera]);

    useEffect(() => {
        // (Re)connect: cleaning up disconnects it, and React may run this effect twice on the same controls.
        controls.connect(domElement);
        controls.pointerSpeed = 0;
        const onLock = () => latest.current.onLockChange(true);
        const onUnlock = () => {
            keys.current.clear();
            latest.current.onLockChange(false);
        };
        const onClick = () => {
            if (!controls.isLocked) controls.lock();
        };
        const onMouseMove = (e: MouseEvent) => {
            if (domElement.ownerDocument.pointerLockElement !== domElement) return;
            const l = look.current;
            l.yaw -= e.movementX * MOUSE_SPEED;
            l.pitch = Math.min(Math.max(l.pitch - e.movementY * MOUSE_SPEED, -MAX_PITCH), MAX_PITCH);
        };
        controls.addEventListener('lock', onLock);
        controls.addEventListener('unlock', onUnlock);
        domElement.addEventListener('click', onClick);
        domElement.ownerDocument.addEventListener('mousemove', onMouseMove);
        return () => {
            domElement.ownerDocument.removeEventListener('mousemove', onMouseMove);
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

    // After everything else this frame (priority 1), drawing the view itself through the lens.
    useFrame(({ gl, scene }, delta) => {
        const dt = Math.min(delta, 0.1);
        const k = keys.current;
        const l = look.current;
        l.yaw += ((k.has('ArrowLeft') ? 1 : 0) - (k.has('ArrowRight') ? 1 : 0)) * TURN_SPEED * dt;
        const forward = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
        const strafe = (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0);
        if (forward || strafe) {
            // Along the floor, the way the walker faces.
            const fx = -Math.sin(l.yaw);
            const fz = -Math.cos(l.yaw);
            const run = k.has('ShiftLeft') || k.has('ShiftRight');
            const step = ((run ? RUN_SPEED : WALK_SPEED) * dt) / Math.hypot(forward, strafe);
            position.current = {
                x: position.current.x + (fx * forward - fz * strafe) * step,
                y: position.current.y + (fz * forward + fx * strafe) * step,
            };
        }
        if (poseRef) poseRef.current = { kind: 'walk', ...position.current, yaw: l.yaw, pitch: l.pitch };
        renderWalkView(lens, gl, scene, camera, position.current, l.yaw, l.pitch);
    }, 1);
    return null;
};

/**
 * Where the camera stands for `view` (in metres), and the point it looks at: the whole plan from
 * the front of the 2D view, or from above. `minSize` and `lookAt` as for CameraRig.
 */
const viewCamera = (view: View, rotation: number, minSize: number, lookAt: number) => {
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
    const tilt = (50 * Math.PI) / 180;
    const position: [number, number, number] =
        view.kind === 'top'
            ? [cx + fx * 0.001, distance, cz + fz * 0.001]
            : [cx + fx * distance * Math.cos(tilt), distance * Math.sin(tilt), cz + fz * distance * Math.cos(tilt)];
    position[1] += lookAt / 100;
    return { position, target: [cx, lookAt / 100, cz] as [number, number, number] };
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
        const { position, target } = viewCamera(view, rotation, minSize, lookAt);
        camera.position.set(...position);
        controls.target.set(...target);
        controls.update();
        invalidate();
    }, [view, controls, camera, rotation, invalidate, minSize, lookAt]);
    return null;
};

type Vec3 = [number, number, number];

/** Hands out a way to read where the orbiting camera is and what it looks at (in metres). */
const OrbitPose = ({ readRef }: { readRef: RefObject<(() => { position: Vec3; target: Vec3 } | null) | null> }) => {
    const camera = useThree((s) => s.camera);
    const controls = useThree((s) => s.controls) as OrbitControls | null;
    useEffect(() => {
        readRef.current = () =>
            controls ? { position: camera.position.toArray(), target: controls.target.toArray() } : null;
        return () => {
            readRef.current = null;
        };
    }, [readRef, camera, controls]);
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
    onUseView,
}: {
    plan: FloorPlan;
    rotation: number;
    sun: SunStyle;
    /** Stand the house in a garden: a lawn, paths out of the doors, trees and shrubs. */
    garden?: boolean;
    /** Offers to put the view as it is on the presentation's 3D page, and hands it over. */
    onUseView?: (camera: SheetCamera) => void;
}) => {
    const { t } = useLanguage();
    const container = useRef<HTMLDivElement>(null);
    // Where the camera is, for the presentation: read from inside the scene, or kept by the walker.
    const orbitPose = useRef<(() => { position: Vec3; target: Vec3 } | null) | null>(null);
    const walkPose = useRef<SheetCamera | null>(null);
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
                        poseRef={walkPose}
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
                        <OrbitPose readRef={orbitPose} />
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
                {onUseView && (
                    <ViewButton
                        label={t.view3d.useForSheet}
                        icon={Camera01Icon}
                        onClick={() => {
                            if (walk) {
                                if (walkPose.current) onUseView(walkPose.current);
                                return;
                            }
                            const pose = orbitPose.current?.();
                            if (pose) onUseView({ kind: 'orbit', ...pose, lowWalls });
                        }}
                    />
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
                <PlanModel plan={plan} bounds={bounds} cut={null} sun={PREVIEW_SUN} rotation={0} entryOf={entryOf} />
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

/** Puts the camera for a snapshot where `pose` says: looking around, or walking. */
const SnapshotCamera = ({ pose }: { pose: SheetCamera }) =>
    pose.kind === 'walk' ? <WalkSnapshotCamera pose={pose} /> : <OrbitSnapshotCamera pose={pose} />;

const OrbitSnapshotCamera = ({ pose }: { pose: Extract<SheetCamera, { kind: 'orbit' }> }) => {
    const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
    const invalidate = useThree((s) => s.invalidate);
    useEffect(() => {
        camera.position.set(...pose.position);
        camera.lookAt(...pose.target);
        camera.updateProjectionMatrix();
        invalidate();
    }, [pose, camera, invalidate]);
    return null;
};

/** Through the walker's lens; drawing the view this way takes over drawing (priority 1). */
const WalkSnapshotCamera = ({ pose }: { pose: Extract<SheetCamera, { kind: 'walk' }> }) => {
    const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
    const invalidate = useThree((s) => s.invalidate);
    const lens = useMemo(() => createPaniniLens(WALK_LENS_STRENGTH), []);
    useEffect(() => () => lens.dispose(), [lens]);
    useEffect(() => invalidate(), [pose, invalidate]);
    useFrame(({ gl, scene }) => renderWalkView(lens, gl, scene, camera, pose, pose.yaw, pose.pitch), 1);
    return null;
};

/** Hands out the picture each time the scene has settled (textures and models arrive later). */
const SnapshotCapture = ({ onPicture }: { onPicture: (url: string) => void }) => {
    const gl = useThree((s) => s.gl);
    const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
    const latest = useRef(onPicture);
    latest.current = onPicture;
    useEffect(() => {
        // No see-through background on paper: the 3D view's own backdrop colour.
        gl.setClearColor('#f3f1ed', 1);
        return () => clearTimeout(timer.current);
    }, [gl]);
    useFrame(() => {
        clearTimeout(timer.current);
        timer.current = setTimeout(() => latest.current(gl.domElement.toDataURL('image/jpeg', 0.9)), 400);
    });
    return null;
};

/**
 * The plan in 3D as a picture, for the presentation's 3D page: drawn off screen at `width` ×
 * `height` px from `camera` (or the 3D view's opening overview), handed out as a JPEG data URL, again
 * whenever late textures or models change it.
 */
export const Snapshot3D = ({
    plan,
    rotation,
    sun,
    garden,
    camera,
    width,
    height,
    onPicture,
}: {
    plan: FloorPlan;
    rotation: number;
    sun: SunStyle;
    garden: boolean;
    camera: SheetCamera | null;
    width: number;
    height: number;
    onPicture: (url: string) => void;
}) => {
    const [supported] = useState(webglAvailable);
    const bounds = useMemo(() => planBounds({ ...plan, notes: [] }) ?? EMPTY_BOUNDS, [plan]);
    const height3d = Math.max(planHeights(plan).wall, ...plan.walls.map((w) => w.height ?? 0));
    const overview = useMemo<View>(() => ({ kind: 'overview', bounds, height: height3d }), [bounds, height3d]);
    // The overview turned as the 2D view is, like the 3D view opens.
    const pose = useMemo<SheetCamera>(() => {
        if (camera) return camera;
        const { position, target } = viewCamera(overview, rotation, 200, 0);
        return { kind: 'orbit', position, target, lowWalls: false };
    }, [camera, overview, rotation]);
    if (!supported) return null;
    const walking = pose.kind === 'walk';
    const low = pose.kind === 'orbit' && pose.lowWalls;
    return (
        <div aria-hidden style={{ position: 'fixed', left: -100000, top: 0, width, height, pointerEvents: 'none' }}>
            <Canvas
                shadows="percentage"
                dpr={1}
                frameloop="demand"
                camera={{ fov: FOV, near: 0.05, far: 1000, position: [8, 8, 8] }}
                gl={{ antialias: true, preserveDrawingBuffer: true }}
            >
                <Environment />
                <PlanModel
                    plan={plan}
                    bounds={bounds}
                    cut={low ? LOW_WALL_HEIGHT : null}
                    sun={sun}
                    rotation={rotation}
                    walking={walking}
                    outdoor={garden}
                />
                <SnapshotCamera pose={pose} />
                <SnapshotCapture onPicture={onPicture} />
            </Canvas>
        </div>
    );
};
