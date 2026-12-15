// A floor plan built up in 3D with three.js: walls with their doors and windows, floors, stairs and
// furniture. Only the 3D view imports this, so three.js loads when someone opens it.
//
// Everything is built in plan centimetres inside one group: plan x stays x, plan y becomes z, and
// heights go up along y. Seen from above with −z up the screen, that is exactly the plan.

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

import { shade } from '@/components/FloorPattern';
import { SWATCH_TILE_CM } from '@/lib/studio';
import {
    add,
    type FloorPlan,
    type FurnitureItem,
    type Opening,
    openingCorners,
    openingHeights,
    openingSpan,
    type PlanHeights,
    type Point,
    planHeights,
    scale,
    stairSteps,
    sub,
    type Wall,
    wallFrame,
    wallHeight,
    wallPieces,
    wallPolygons,
} from '@shared/floor-plan';
import { type CatalogItem, catalogItem, SHAPE_HEIGHT } from '@shared/furniture';
import {
    type ModelPart,
    PART_MATERIAL_COLORS,
    type PartMaterial,
    SHAPE_BODY_COLOR,
    scaleModel,
    shapeModel,
} from '@shared/furniture-models';
import { isSeamlessSwatch } from '@shared/materials';

export type BuildOptions = {
    /** Cut walls (and what hangs on them) off at this height, to look into the rooms; null for full height. */
    cut: number | null;
    /** Called when a texture or a high-quality model finishes loading, so a scene that renders on demand draws again. */
    onTextureLoad: () => void;
    /** Where furniture types are looked up; the catalogue by default (a preview passes its own piece). */
    entryOf?: (type: string) => CatalogItem;
};

/** Paint for walls without a finish, and their cut tops (dark, like walls on a plan). */
const WALL_COLOR = '#f3f1ec';
const WALL_TOP_COLOR = '#3b3a38';
const DOOR_COLOR = '#f7f5f1';
const FRAME_COLOR = '#e9e7e2';
const STAIR_COLOR = '#c9a77f';
const CURTAIN_COLOR = '#efe9df';

/** How the fixed part materials look. */
const C = PART_MATERIAL_COLORS;
const FIXED: Record<Exclude<PartMaterial, 'body' | 'accent'>, THREE.MeshStandardMaterialParameters> = {
    wood: { color: C.wood, roughness: 0.7 },
    metal: { color: C.metal, roughness: 0.3, metalness: 0.6 },
    dark: { color: C.dark, roughness: 0.6 },
    stone: { color: C.stone, roughness: 0.35 },
    ceramic: { color: C.ceramic, roughness: 0.12 },
    linen: { color: C.linen, roughness: 0.95 },
    glass: { color: C.glass, roughness: 0.05, transparent: true, opacity: 0.28, depthWrite: false },
    leaf: { color: C.leaf, roughness: 0.85 },
    light: { color: C.light, emissive: '#ffe2a8', emissiveIntensity: 0.7, roughness: 0.9 },
};

/** How wall finishes look: their colour, with a little shine on tiles. */
const FINISH_ROUGHNESS = { paint: 0.9, wallpaper: 0.85, panelling: 0.6, tiles: 0.25 } as const;

/**
 * Shared materials and textures for one build, so a hundred chair legs share one material, and so
 * everything made can be thrown away together.
 */
class Materials {
    private cache = new Map<string, THREE.Material>();
    private textures = new Map<string, THREE.Texture>();
    private loader = new THREE.TextureLoader();
    private onTextureLoad: () => void;

    constructor(onTextureLoad: () => void) {
        this.onTextureLoad = onTextureLoad;
    }

    get(key: string, make: () => THREE.Material) {
        let m = this.cache.get(key);
        if (!m) {
            m = make();
            this.cache.set(key, m);
        }
        return m;
    }

    standard(color: string, extra: THREE.MeshStandardMaterialParameters = {}) {
        return this.get(
            `std:${color}:${JSON.stringify(extra)}`,
            () => new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...extra }),
        );
    }

    fixed(kind: keyof typeof FIXED) {
        return this.get(`fixed:${kind}`, () => new THREE.MeshStandardMaterial(FIXED[kind]));
    }

    /** A Studio swatch (an SVG finish or a photo sample) tiled every SWATCH_TILE_CM, as on the plan. */
    swatch(url: string) {
        return this.get(`swatch:${url}`, () => {
            let texture = this.textures.get(url);
            if (!texture) {
                texture = this.loader.load(url, () => this.onTextureLoad());
                texture.colorSpace = THREE.SRGBColorSpace;
                // A drawn finish tiles as it is; a photo sample is mirrored so its edges meet.
                const wrap = isSeamlessSwatch(url) ? THREE.RepeatWrapping : THREE.MirroredRepeatWrapping;
                texture.wrapS = wrap;
                texture.wrapT = wrap;
                texture.repeat.set(1 / SWATCH_TILE_CM, 1 / SWATCH_TILE_CM);
                texture.anisotropy = 4;
                this.textures.set(url, texture);
            }
            return new THREE.MeshStandardMaterial({ map: texture, roughness: 0.85 });
        });
    }

    dispose() {
        for (const m of this.cache.values()) m.dispose();
        for (const t of this.textures.values()) t.dispose();
        this.cache.clear();
        this.textures.clear();
    }
}

// ---------- geometry ----------

/**
 * A prism standing on a plan outline, from `bottom` to `top` cm. Its caps (top and bottom) are
 * material 0 and its sides material 1; UVs are in centimetres.
 */
const prism = (points: Point[], bottom: number, top: number): THREE.BufferGeometry | null => {
    if (top - bottom < 0.01 || points.length < 3) return null;
    const shape = new THREE.Shape(points.map((p) => new THREE.Vector2(p.x, -p.y)));
    const geometry = new THREE.ExtrudeGeometry(shape, { depth: top - bottom, bevelEnabled: false });
    geometry.rotateX(-Math.PI / 2);
    geometry.translate(0, bottom, 0);
    return geometry;
};

/** A thin upright slab along the plan line p → q, `thickness` cm across, from `bottom` to `top`. */
const panel = (p: Point, q: Point, thickness: number, bottom: number, top: number) => {
    const len = Math.hypot(q.x - p.x, q.y - p.y);
    if (len < 0.01) return null;
    const n = { x: -(q.y - p.y) / len, y: (q.x - p.x) / len };
    const o = scale(n, thickness / 2);
    return prism([add(p, o), add(q, o), sub(q, o), sub(p, o)], bottom, top);
};

/** Scales a geometry's UVs, per group, so textures tile in centimetres. */
const scaleUvs = (geometry: THREE.BufferGeometry, sizes: [number, number][]) => {
    const uv = geometry.getAttribute('uv') as THREE.BufferAttribute;
    const index = geometry.getIndex();
    geometry.groups.forEach((group, g) => {
        const [su, sv] = sizes[g] ?? sizes[sizes.length - 1]!;
        const seen = new Set<number>();
        for (let i = group.start; i < group.start + group.count; i++) {
            const v = index ? index.getX(i) : i;
            if (seen.has(v)) continue;
            seen.add(v);
            uv.setXY(v, uv.getX(v) * su, uv.getY(v) * sv);
        }
    });
    uv.needsUpdate = true;
};

/** The mesh for one model part, in the item's frame (plan cm, y up). */
const partMesh = (p: ModelPart, material: THREE.Material) => {
    let geometry: THREE.BufferGeometry;
    if (p.type === 'box') {
        geometry = new THREE.BoxGeometry(p.w, p.h, p.d);
        // Faces: ±x (d × h), ±y (w × d), ±z (w × h).
        scaleUvs(geometry, [
            [p.d, p.h],
            [p.d, p.h],
            [p.w, p.d],
            [p.w, p.d],
            [p.w, p.h],
            [p.w, p.h],
        ]);
    } else if (p.type === 'sphere') {
        geometry = new THREE.SphereGeometry(0.5, 20, 14);
        geometry.scale(p.w, p.h, p.d);
        scaleUvs(geometry, [[(Math.PI * (p.w + p.d)) / 2, p.h]]);
    } else {
        // An upright cylinder of unit size, stretched to its box, then laid along its axis.
        const taper = Math.min(Math.max(p.taper ?? 1, 0), 1);
        geometry = new THREE.CylinderGeometry(0.5 * taper, 0.5, 1, 28);
        const axis = p.axis ?? 'z';
        // Its length runs along the axis; the other two sizes are its cross-section.
        const [across, along, deep] = axis === 'x' ? [p.h, p.w, p.d] : axis === 'y' ? [p.w, p.d, p.h] : [p.w, p.h, p.d];
        geometry.scale(across, along, deep);
        scaleUvs(geometry, [
            [(Math.PI * (across + deep)) / 2, along],
            [across, deep],
            [across, deep],
        ]);
        if (axis === 'x') geometry.rotateZ(-Math.PI / 2);
        if (axis === 'y') geometry.rotateX(Math.PI / 2);
    }
    const mesh = new THREE.Mesh(geometry, material);
    // Plan y is three's z; parts stand on their z.
    mesh.position.set(p.x, p.z + p.h / 2, p.y);
    mesh.castShadow = material.transparent !== true;
    mesh.receiveShadow = true;
    return mesh;
};

const addMesh = (
    group: THREE.Group,
    geometry: THREE.BufferGeometry | null,
    material: THREE.Material | THREE.Material[],
    shadows = true,
) => {
    if (!geometry) return;
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = shadows;
    mesh.receiveShadow = true;
    group.add(mesh);
};

// ---------- walls, doors and windows ----------

/** Thin skins on the faces of a wall piece, in their finish. */
const FINISH_SKIN = 0.6;

/** Where walls are cut off to look into the rooms (cm): below most window heads, above the furniture. */
export const LOW_WALL_HEIGHT = 110;

/** One wall built into `group` (its outline from wallPolygons), with its doors and windows. */
const buildWall = (
    wall: Wall,
    points: Point[],
    plan: FloorPlan,
    heights: PlanHeights,
    cut: number | null,
    mats: Materials,
    group: THREE.Group,
) => {
    const clip = (top: number) => (cut === null ? top : Math.min(top, cut));
    const wallMaterial = [mats.standard(WALL_TOP_COLOR, { roughness: 0.9 }), mats.standard(WALL_COLOR)];
    const top = clip(wallHeight(wall, heights));
    const pieces = wallPieces(wall, points, plan.openings);
    for (const piece of pieces) {
        addMesh(group, prism(piece, 0, top), wallMaterial);
        // A piece is [left start, left end, right end, right start]: its faces are the long edges.
        const [l0, l1, r1, r0] = piece as [Point, Point, Point, Point];
        const { n } = wallFrame(wall);
        for (const side of ['left', 'right'] as const) {
            const finish = wall.finishes?.[side];
            if (!finish) continue;
            const [p, q] = side === 'left' ? [l0, l1] : [r0, r1];
            const out = scale(n, side === 'left' ? FINISH_SKIN : -FINISH_SKIN);
            addMesh(
                group,
                prism([p, q, add(q, out), add(p, out)], 0, top),
                mats.standard(finish.color, { roughness: FINISH_ROUGHNESS[finish.kind] }),
                false,
            );
        }
    }
    // Above every opening, and below windows: the wall closes over and under the hole.
    for (const o of plan.openings) {
        if (o.wallId !== wall.id) continue;
        const span = openingSpan(o, wall);
        if (!span) continue;
        const hole = openingCorners(wall, span);
        const { bottom, top: head } = openingHeights(o, wall, heights);
        if (head < top) addMesh(group, prism(hole, head, top), wallMaterial);
        if (bottom > 0) addMesh(group, prism(hole, 0, clip(bottom)), wallMaterial);
        buildOpening(o, wall, heights, cut, mats, group);
    }
};

/** A wall built twice, full and low, to show low when it stands between the camera and the plan. */
type CutawayWall = { full: THREE.Group; low: THREE.Group; mid: Point; n: Point; half: number };

/** Curtains stack this far past each side of a window and hang this far out from the wall face. */
const CURTAIN_STACK = 15;
const CURTAIN_GAP = 9;
const PIVOT_INSET = 0.18;

const buildOpening = (
    o: Opening,
    w: Wall,
    heights: PlanHeights,
    cut: number | null,
    mats: Materials,
    group: THREE.Group,
) => {
    const span = openingSpan(o, w);
    if (!span) return;
    const { t0, t1 } = span;
    const { d, n, half, len } = wallFrame(w);
    const side = o.flip ? -1 : 1;
    const at = (t: number, off: number) => add(add(w.a, scale(d, t)), scale(n, side * off));
    const { bottom, top } = openingHeights(o, w, heights);
    const clip = (z: number) => (cut === null ? z : Math.min(z, cut));
    if (cut !== null && bottom >= cut) return;

    if (o.kind === 'door') {
        const leafTop = clip(top - 0.5);
        const leafMaterial = mats.standard(DOOR_COLOR, { roughness: 0.6 });
        const hingeT = o.hingeEnd ? t1 : t0;
        const closedT = o.hingeEnd ? t0 : t1;
        const toward = Math.sign(closedT - hingeT);
        /** A leaf standing open square to the wall, hinged on the face at `hT`. */
        const leaf = (hT: number, width: number, dir: number) =>
            addMesh(group, panel(at(hT + dir * 2, half), at(hT + dir * 2, half + width), 4, 0, leafTop), leafMaterial);
        switch (o.style ?? 'swing') {
            case 'swing':
                leaf(hingeT, t1 - t0, toward);
                break;
            case 'double':
                leaf(t0, (t1 - t0) / 2, 1);
                leaf(t1, (t1 - t0) / 2, -1);
                break;
            case 'pivot': {
                const width = t1 - t0;
                const pivotT = hingeT + toward * width * PIVOT_INSET;
                addMesh(
                    group,
                    panel(at(pivotT, -width * PIVOT_INSET), at(pivotT, width * (1 - PIVOT_INSET)), 4, 0, leafTop),
                    leafMaterial,
                );
                break;
            }
            case 'sliding': {
                // Slid open along the wall face, the way its arrow points on the plan.
                const shift = (o.hingeEnd ? 1 : -1) * (t1 - t0) * 0.85;
                const off = half + 3;
                addMesh(
                    group,
                    panel(at(t0 - 5 + shift, off), at(t1 + 5 + shift, off), 3, 0, clip(top + 4)),
                    leafMaterial,
                );
                break;
            }
        }
        return;
    }

    // A window: glass in a frame on the wall's centre line, with a mullion when it is wide.
    const frame = mats.standard(FRAME_COLOR, { roughness: 0.5 });
    const glassTop = clip(top);
    const f = 5;
    const centre = (t: number) => add(w.a, scale(d, t));
    addMesh(group, panel(centre(t0), centre(t1), 1.5, bottom + f, clip(top - f)), mats.fixed('glass'), false);
    addMesh(group, panel(centre(t0), centre(t1), 7, bottom, bottom + f), frame);
    if (top - f < glassTop) addMesh(group, panel(centre(t0), centre(t1), 7, top - f, glassTop), frame);
    addMesh(group, panel(centre(t0), centre(t0 + f), 7, bottom, glassTop), frame);
    addMesh(group, panel(centre(t1 - f), centre(t1), 7, bottom, glassTop), frame);
    if (t1 - t0 > 120) {
        const mid = (t0 + t1) / 2;
        addMesh(group, panel(centre(mid - 2.5), centre(mid + 2.5), 7, bottom, glassTop), frame);
    }

    if (o.covering === 'curtain') {
        // Two drawn-back curtains from a little above the window to just off the floor.
        const curtain = mats.standard(CURTAIN_COLOR, { roughness: 1 });
        const hang = clip(Math.min(top + 15, wallHeight(w, heights)));
        const off = half + CURTAIN_GAP;
        const from = Math.max(0, t0 - CURTAIN_STACK);
        const to = Math.min(len, t1 + CURTAIN_STACK);
        addMesh(group, panel(at(from, off), at(t0 + CURTAIN_STACK, off), 8, 2, hang), curtain);
        addMesh(group, panel(at(t1 - CURTAIN_STACK, off), at(to, off), 8, 2, hang), curtain);
    } else if (o.covering === 'blinds') {
        // Blinds pulled a quarter of the way down.
        const blind = mats.standard(CURTAIN_COLOR, { roughness: 0.9 });
        const drop = (top - bottom) * 0.25;
        addMesh(group, panel(at(t0, half + 4), at(t1, half + 4), 3, clip(top - drop), clip(top + 3)), blind);
    }
};

// ---------- stairs ----------

const buildStairs = (plan: FloorPlan, heights: PlanHeights, mats: Materials, group: THREE.Group) => {
    const material = [mats.standard(STAIR_COLOR, { roughness: 0.6 }), mats.standard(shade(STAIR_COLOR, 0.85))];
    for (const stair of plan.stairs) {
        const steps = stairSteps(stair);
        const rise = heights.wall / Math.max(steps.length, 1);
        steps.forEach((outline, i) => addMesh(group, prism(outline, 0, (i + 1) * rise), material));
    }
};

// ---------- furniture ----------

/** The material of a part on `item`: its own paint, else its Studio finish or colour, else its shape's colour. */
const partMaterial = (
    item: FurnitureItem,
    entry: CatalogItem,
    material: PartMaterial,
    mats: Materials,
): THREE.Material => {
    if (material !== 'body' && material !== 'accent') return mats.fixed(material);
    const color = item.color ?? (entry.swatch ? undefined : entry.color) ?? SHAPE_BODY_COLOR[entry.shape];
    if (!item.color && entry.swatch) {
        if (material === 'body') return mats.swatch(entry.swatch);
        return mats.standard(shade(entry.color ?? SHAPE_BODY_COLOR[entry.shape], 0.7));
    }
    return mats.standard(material === 'body' ? color : shade(color, 0.7));
};

/** A high-quality model as loaded: its scene, and its extent (metres, glTF frame: y up, +z its front). */
type HqTemplate = { scene: THREE.Group; box: THREE.Box3 };

/** Loaded once per page and shared by every item and build: clones share its geometry and materials. */
const hqModels = new Map<string, Promise<HqTemplate>>();

const loadHqModel = (url: string) => {
    let model = hqModels.get(url);
    if (!model) {
        model = new GLTFLoader().loadAsync(url).then((gltf) => {
            gltf.scene.updateMatrixWorld(true);
            gltf.scene.traverse((o) => {
                if (o instanceof THREE.Mesh) {
                    o.castShadow = true;
                    o.receiveShadow = true;
                    // Shared with every clone: the build must not dispose it.
                    o.userData.shared = true;
                }
            });
            return { scene: gltf.scene, box: new THREE.Box3().setFromObject(gltf.scene) };
        });
        // A failed load may succeed later (a flaky connection): forget it.
        model.catch(() => hqModels.delete(url));
        hqModels.set(url, model);
    }
    return model;
};

/** A high-quality model fitted to an item (cm): centred, standing on the floor, stretched to its size. */
const fitHqModel = ({ scene, box }: HqTemplate, width: number, depth: number, height: number) => {
    const size = box.getSize(new THREE.Vector3());
    const centre = box.getCenter(new THREE.Vector3());
    const inner = scene.clone(true);
    const s = new THREE.Vector3(
        width / Math.max(size.x, 1e-6),
        height / Math.max(size.y, 1e-6),
        depth / Math.max(size.z, 1e-6),
    );
    inner.scale.copy(s);
    inner.position.set(-centre.x * s.x, -box.min.y * s.y, -centre.z * s.z);
    const fitted = new THREE.Group();
    fitted.add(inner);
    return fitted;
};

const buildFurniture = (
    plan: FloorPlan,
    entryOf: (type: string) => CatalogItem,
    mats: Materials,
    group: THREE.Group,
    swapIn: (url: string, partsGroup: THREE.Group, fit: (t: HqTemplate) => THREE.Group) => void,
) => {
    for (const item of plan.furniture) {
        const entry = entryOf(item.type);
        // As furnitureHeight, but with the entry given (a preview's piece is not in the catalogue).
        const height = item.height ?? entry.height ?? entry.model?.height ?? SHAPE_HEIGHT[entry.shape];
        // A Studio piece's own model stretched to the item's size, else its shape's model built at that size.
        const parts = entry.model
            ? scaleModel(entry.model, item.width, item.depth, height)
            : shapeModel(entry.shape, item.width, item.depth, height);
        const itemGroup = new THREE.Group();
        itemGroup.position.set(item.x, 0, item.y);
        // The plan turns items clockwise on screen; seen from above that is negative about y.
        itemGroup.rotation.y = -(item.angle * Math.PI) / 180;
        const partsGroup = new THREE.Group();
        for (const p of parts) partsGroup.add(partMesh(p, partMaterial(item, entry, p.material, mats)));
        itemGroup.add(partsGroup);
        // Rugs lie on the floor: lift them a hair so they do not flicker with it.
        if (entry.flat) itemGroup.position.y = 0.3;
        group.add(itemGroup);
        // Its high-quality model replaces the parts once it has loaded (the parts show meanwhile).
        if (entry.hqModel) swapIn(entry.hqModel, partsGroup, (t) => fitHqModel(t, item.width, item.depth, height));
    }
};

// ---------- the scene ----------

export type PlanScene = {
    /** The whole plan, scaled to metres. */
    root: THREE.Group;
    /** The floor, to put a texture on when it is drawn. */
    floor: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
    /**
     * Shows walls that stand between `camera` (its spot on the plan, cm) and the middle of the plan
     * low, like a dollhouse with its front open, and the others full height; null shows every wall
     * full height (walking through the rooms). Call before each frame.
     */
    cutaway: (camera: Point | null) => void;
    /** Throws away every geometry, material and texture of the build. */
    dispose: () => void;
};

/** Margin around the plan, in cm, that the floor reaches past the walls. */
export const FLOOR_MARGIN = 150;

/** Builds the plan in 3D. `bounds` is the plan's extent (planBounds). */
export const buildPlanScene = (
    plan: FloorPlan,
    bounds: { min: Point; max: Point },
    options: BuildOptions,
): PlanScene => {
    const mats = new Materials(options.onTextureLoad);
    const heights = planHeights(plan);
    const group = new THREE.Group();

    const width = bounds.max.x - bounds.min.x + 2 * FLOOR_MARGIN;
    const depth = bounds.max.y - bounds.min.y + 2 * FLOOR_MARGIN;
    const floorGeometry = new THREE.PlaneGeometry(width, depth);
    floorGeometry.rotateX(-Math.PI / 2);
    const floor = new THREE.Mesh(floorGeometry, new THREE.MeshStandardMaterial({ color: '#ebe8e2', roughness: 0.9 }));
    floor.position.set((bounds.min.x + bounds.max.x) / 2, 0, (bounds.min.y + bounds.max.y) / 2);
    floor.receiveShadow = true;
    group.add(floor);

    // Walls: cut low everywhere when asked, else full height with a low twin for the cutaway.
    const cutaway: CutawayWall[] = [];
    for (const { id, points } of wallPolygons(plan.walls)) {
        const wall = plan.walls.find((w) => w.id === id);
        if (!wall) continue;
        const full = new THREE.Group();
        buildWall(wall, points, plan, heights, options.cut, mats, full);
        group.add(full);
        if (options.cut === null && wallHeight(wall, heights) > LOW_WALL_HEIGHT) {
            const low = new THREE.Group();
            buildWall(wall, points, plan, heights, LOW_WALL_HEIGHT, mats, low);
            low.visible = false;
            group.add(low);
            const { n, half } = wallFrame(wall);
            cutaway.push({ full, low, mid: scale(add(wall.a, wall.b), 0.5), n, half });
        }
    }
    const centre = { x: (bounds.min.x + bounds.max.x) / 2, y: (bounds.min.y + bounds.max.y) / 2 };
    buildStairs(plan, heights, mats, group);
    let disposed = false;
    buildFurniture(plan, options.entryOf ?? catalogItem, mats, group, (url, partsGroup, fit) => {
        loadHqModel(url).then(
            (template) => {
                if (disposed || !partsGroup.parent) return;
                partsGroup.parent.add(fit(template));
                partsGroup.removeFromParent();
                partsGroup.traverse((o) => {
                    if (o instanceof THREE.Mesh) o.geometry.dispose();
                });
                options.onTextureLoad();
            },
            (err: unknown) => console.warn('High-quality model failed to load; drawing its parts', url, err),
        );
    });

    const root = new THREE.Group();
    root.scale.setScalar(0.01);
    root.add(group);

    return {
        root,
        floor,
        cutaway: (camera) => {
            for (const w of cutaway) {
                // In the way: the camera and the middle of the plan are on opposite sides of the wall.
                if (!camera) {
                    w.full.visible = true;
                    w.low.visible = false;
                    continue;
                }
                const toCamera = (camera.x - w.mid.x) * w.n.x + (camera.y - w.mid.y) * w.n.y;
                const toCentre = (centre.x - w.mid.x) * w.n.x + (centre.y - w.mid.y) * w.n.y;
                const inTheWay = Math.abs(toCamera) > w.half && Math.sign(toCamera) !== Math.sign(toCentre);
                w.full.visible = !inTheWay;
                w.low.visible = inTheWay;
            }
        },
        dispose: () => {
            disposed = true;
            root.traverse((o) => {
                if (o instanceof THREE.Mesh && !o.userData.shared) o.geometry.dispose();
            });
            floor.material.map?.dispose();
            floor.material.dispose();
            mats.dispose();
        },
    };
};
