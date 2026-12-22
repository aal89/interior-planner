// A floor plan built up in 3D with three.js: walls with their doors and windows, floors, stairs and
// furniture. The 3D view draws it with the graphics card, the MCP server as a picture for AI assistants.
// In the browser only the 3D view imports this, so three.js loads when someone opens it.
//
// Everything is built in plan centimetres inside one group: plan x stays x, plan y becomes z, and
// heights go up along y. Seen from above with −z up the screen, that is exactly the plan.

import * as THREE from 'three';

import { shade } from '../floor-patterns';
import {
    builtWalls,
    add,
    type DoorDesign,
    type FloorPlan,
    finishRuns,
    type FurnitureItem,
    type Opening,
    openingCorners,
    openingHeights,
    openingSpan,
    type PlanHeights,
    type Point,
    planHeights,
    projectOnSegment,
    spiralFrame,
    spiralPole,
    type Stair,
    type StairSpiral,
    scale,
    stairTreads,
    sub,
    WINDERS_PER_TURN,
    type Wall,
    wallFrame,
    wallHeight,
    wallPieces,
    wallPolygons,
} from '../floor-plan';
import { CANOPY_MATERIAL_LOOK, type CanopyMaterial, canopyParts } from '../canopy';
import {
    type CatalogItem,
    canopyOf,
    catalogItem,
    furnitureOutline,
    hangsOnWall,
    isStairwell,
    railingOf,
    SHAPE_HEIGHT,
    stairwellOf,
} from '../furniture';
import { type RailingSpec, railingLine, railingParts, stairwellRails } from '../railing';
import {
    type ModelPart,
    PART_MATERIAL_COLORS,
    type PartMaterial,
    paintingBottom,
    paintingFrame,
    SHAPE_BODY_COLOR,
    scaleModel,
    shapeModel,
} from '../furniture-models';
import { isSeamlessSwatch, SWATCH_TILE_CM } from '../materials';
import type { HqTemplate, SceneAssets } from './assets';
import { ACCENT, BODY, BODY_ROUGHNESS, buildFurnitureModel, GLASS, LIGHT } from './furniture-3d';
import { Kit, type KitMaterial } from './mesh-kit';
import { buildOutdoor } from './outdoor-3d';
import { insidePolygon, sheet } from './sheet';

export type BuildOptions = {
    /** Where pictures on surfaces and high-quality models come from. */
    assets: SceneAssets;
    /** Cut walls (and what hangs on them) off at this height, to look into the rooms; null for full height. */
    cut: number | null;
    /** Called when a texture or a high-quality model finishes loading, so a scene that renders on demand draws again. */
    onTextureLoad: () => void;
    /** Where furniture types are looked up; the catalogue by default (a preview passes its own piece). */
    entryOf?: (type: string) => CatalogItem;
    /** Build a garden around the plan: a lawn, paths out of the doors, trees and shrubs. */
    outdoor?: boolean;
};

/** Paint for walls without a finish, and their cut tops (dark, like walls on a plan). */
const WALL_COLOR = '#f3f1ec';
const WALL_TOP_COLOR = '#3b3a38';
const DOOR_COLOR = '#f7f5f1';
const FRAME_COLOR = '#e9e7e2';
const STAIR_COLOR = '#c9a77f';
const CURTAIN_COLOR = '#efe9df';
/** Shoji: pale hinoki for the frame and lattice, warm white paper. */
const SHOJI_WOOD = '#dcc49a';
const SHOJI_PAPER = '#f7f2e6';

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
    readonly assets: SceneAssets;
    private onTextureLoad: () => void;

    constructor(assets: SceneAssets, onTextureLoad: () => void) {
        this.assets = assets;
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
    swatch(url: string, color: string) {
        return this.get(`swatch:${url}`, () => {
            let texture = this.textures.get(url);
            if (!texture) {
                texture = this.assets.swatch(url, color, () => this.onTextureLoad());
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

    /** A texture made once per build (a drawn one, say), thrown away with the rest. */
    texture(key: string, make: () => THREE.Texture) {
        let t = this.textures.get(key);
        if (!t) {
            t = make();
            this.textures.set(key, t);
        }
        return t;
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
        const { n, d } = wallFrame(wall);
        const along = (p: Point) => (p.x - wall.a.x) * d.x + (p.y - wall.a.y) * d.y;
        for (const side of ['left', 'right'] as const) {
            const [p, q] = side === 'left' ? [l0, l1] : [r0, r1];
            const [tp, tq] = [along(p), along(q)];
            if (tq - tp < 0.1) continue;
            const out = scale(n, side === 'left' ? FINISH_SKIN : -FINISH_SKIN);
            // The face, cut where its finish changes (a part of it finished differently).
            for (const run of finishRuns(wall, side)) {
                const s = Math.max(tp, run.from);
                const e = Math.min(tq, run.to);
                if (e - s < 0.5) continue;
                const p0 = add(p, scale(sub(q, p), (s - tp) / (tq - tp)));
                const p1 = add(p, scale(sub(q, p), (e - tp) / (tq - tp)));
                addMesh(
                    group,
                    prism([p0, p1, add(p1, out), add(p0, out)], 0, top),
                    mats.standard(run.finish.color, { roughness: FINISH_ROUGHNESS[run.finish.kind] }),
                    false,
                );
            }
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

/** Door frames: the lining across the wall in the hole, and the architrave around it on both faces. */
const JAMB = 3;
const ARCHITRAVE = 7;
/** A leaf's thickness, and where its handle sits. */
const LEAF = 4;
const HANDLE_HEIGHT = 105;
const HANDLE_INSET = 7;

/**
 * A shoji, `w` wide and `full` tall but cut off at `h`, `thick` deep: a light timber frame and a
 * kumiko lattice over translucent paper, with a solid board along the bottom `kick` cm. Built along
 * x from 0 and up from 0, centred on its thickness.
 */
const shojiPanel = (w: number, h: number, full: number, thick: number, kick: number, mats: Materials) => {
    const group = new THREE.Group();
    const wood = mats.standard(SHOJI_WOOD, { roughness: 0.65 });
    const paper = mats.get(
        'shoji-paper',
        () =>
            new THREE.MeshStandardMaterial({
                color: SHOJI_PAPER,
                emissive: '#fff4dc',
                emissiveIntensity: 0.12,
                roughness: 1,
                transparent: true,
                opacity: 0.85,
                side: THREE.DoubleSide,
            }),
    );
    const box = (x0: number, x1: number, y0: number, y1: number, depth: number, m: THREE.Material) => {
        const top = Math.min(y1, h);
        if (top - y0 < 0.05 || x1 - x0 < 0.05) return;
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, top - y0, depth), m);
        mesh.position.set((x0 + x1) / 2, (y0 + top) / 2, 0);
        mesh.castShadow = !m.transparent;
        mesh.receiveShadow = true;
        group.add(mesh);
    };
    const stile = Math.min(3.5, w * 0.08);
    const rail = Math.min(4, full * 0.05);
    const low = Math.max(rail, kick);
    box(0, stile, 0, full, thick, wood);
    box(w - stile, w, 0, full, thick, wood);
    box(stile, w - stile, 0, low, thick, wood);
    box(stile, w - stile, full - rail, full, thick, wood);
    // The paper, with the lattice standing proud of it: about 22 cm wide and 28 cm tall cells.
    const [x0, x1, y0, y1] = [stile, w - stile, low, full - rail];
    box(x0, x1, y0, y1, 0.3, paper);
    const bar = 1.2;
    const cols = Math.max(1, Math.round((x1 - x0) / 22));
    const rows = Math.max(1, Math.round((y1 - y0) / 28));
    for (let i = 1; i < cols; i++) {
        const x = x0 + ((x1 - x0) * i) / cols;
        box(x - bar / 2, x + bar / 2, y0, y1, thick * 0.7, wood);
    }
    for (let j = 1; j < rows; j++) {
        const y = y0 + ((y1 - y0) * j) / rows;
        box(x0, x1, y - bar / 2, y + bar / 2, thick * 0.7, wood);
    }
    return group;
};

/**
 * A door leaf in its own frame: across its width along x (0 at the hinge … `w`), up along y from the
 * floor, its thickness along z centred on 0. Cut off at `h` (the low-walls view), dropping what is above.
 */
const doorLeaf = (w: number, h: number, full: number, design: DoorDesign, mats: Materials) => {
    const leaf = new THREE.Group();
    const wood = mats.standard(DOOR_COLOR, { roughness: 0.55 });
    const moulding = mats.standard(shade(DOOR_COLOR, 0.93), { roughness: 0.5 });
    const metal = mats.fixed('metal');
    const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, m: THREE.Material) => {
        const top = Math.min(y1, h);
        if (top - y0 < 0.05 || x1 - x0 < 0.05) return;
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, top - y0, z1 - z0), m);
        mesh.position.set((x0 + x1) / 2, (y0 + top) / 2, (z0 + z1) / 2);
        mesh.castShadow = !m.transparent;
        mesh.receiveShadow = true;
        leaf.add(mesh);
    };
    const t = LEAF / 2;
    /** A square outline of mouldings standing proud of both faces. */
    const outline = (x0: number, x1: number, y0: number, y1: number, bar: number) => {
        for (const sz of [1, -1]) {
            const [z0, z1] = sz > 0 ? [t, t + 0.8] : [-t - 0.8, -t];
            box(x0, x1, y0, y0 + bar, z0, z1, moulding);
            box(x0, x1, y1 - bar, y1, z0, z1, moulding);
            box(x0, x0 + bar, y0 + bar, y1 - bar, z0, z1, moulding);
            box(x1 - bar, x1, y0 + bar, y1 - bar, z0, z1, moulding);
        }
    };

    if (design === 'shoji') {
        leaf.add(shojiPanel(w, h, full, LEAF, Math.min(25, full * 0.12), mats));
        // No lever: a recessed round pull on both faces, and no hinges to show on a sliding screen.
        const hx = w - HANDLE_INSET - 2;
        for (const sz of [1, -1]) {
            if (HANDLE_HEIGHT + 4 > h) break;
            const pull = new THREE.Mesh(new THREE.CylinderGeometry(2.8, 2.8, 0.4, 20), mats.fixed('dark'));
            pull.rotation.x = Math.PI / 2;
            pull.position.set(hx, HANDLE_HEIGHT, sz * (t + 0.1));
            leaf.add(pull);
        }
        return leaf;
    }

    if (design === 'glazed') {
        // A timber frame (wide bottom rail) around glass, with two glazing bars across it.
        const stile = Math.min(11, w * 0.15);
        const [low, high] = [Math.min(22, full * 0.12), full - 11];
        box(0, stile, 0, full, -t, t, wood);
        box(w - stile, w, 0, full, -t, t, wood);
        box(stile, w - stile, 0, low, -t, t, wood);
        box(stile, w - stile, high, full, -t, t, wood);
        box(stile, w - stile, low, high, -0.4, 0.4, mats.fixed('glass'));
        for (const f of [1 / 3, 2 / 3]) {
            const y = low + (high - low) * f;
            box(stile, w - stile, y - 1.5, y + 1.5, -t * 0.7, t * 0.7, wood);
        }
    } else {
        box(0, w, 0, full, -t, t, wood);
        if (design === 'panelled') {
            // Three raised panels, the middle one where the handle is kept short.
            const m = Math.min(12, w * 0.16);
            const gaps = [
                [m, HANDLE_HEIGHT - 12],
                [HANDLE_HEIGHT + 12, full - m - (full - HANDLE_HEIGHT - 12 - m) / 2 - 4],
                [full - m - (full - HANDLE_HEIGHT - 12 - m) / 2 + 4, full - m],
            ];
            for (const [y0, y1] of gaps) if (y1! - y0! > 15) outline(m, w - m, y0!, y1!, 2.2);
        }
    }

    // Hinges on the hinge edge, and a lever handle on a round rose on both faces at the other.
    for (const y of [22, full - 28]) box(-0.6, 0.4, y, y + 10, -t + 0.6, t - 0.6, mats.fixed('dark'));
    const hx = w - HANDLE_INSET;
    for (const sz of [1, -1]) {
        if (HANDLE_HEIGHT + 3 > h) break;
        const rose = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, 1, 20), metal);
        rose.rotation.x = Math.PI / 2;
        rose.position.set(hx, HANDLE_HEIGHT, sz * (t + 0.5));
        rose.castShadow = true;
        leaf.add(rose);
        box(
            hx - 1,
            hx + 1,
            HANDLE_HEIGHT - 1,
            HANDLE_HEIGHT + 1,
            sz > 0 ? t + 1 : -t - 5,
            sz > 0 ? t + 5 : -t - 1,
            metal,
        );
        box(
            hx - 13,
            hx + 1,
            HANDLE_HEIGHT - 0.9,
            HANDLE_HEIGHT + 0.9,
            sz > 0 ? t + 4 : -t - 5.6,
            sz > 0 ? t + 5.6 : -t - 4,
            metal,
        );
    }
    return leaf;
};

/**
 * A door: a lining and architraves around the hole, and its leaf (or leaves) standing open the way
 * the plan symbol shows: square to the wall when hinged or pivoting, slid aside along the wall face
 * on a track when sliding.
 */
const buildDoor = (
    o: Opening,
    w: Wall,
    span: { t0: number; t1: number },
    top: number,
    clip: (z: number) => number,
    mats: Materials,
    group: THREE.Group,
) => {
    const { t0, t1 } = span;
    const { d, n, half, len } = wallFrame(w);
    const side = o.flip ? -1 : 1;
    const at = (t: number, off: number) => add(add(w.a, scale(d, t)), scale(n, side * off));
    const frame = mats.standard(FRAME_COLOR, { roughness: 0.5 });

    // The lining: both sides and the head of the hole, a little proud of both wall faces.
    const across = 2 * half + 2;
    addMesh(group, panel(at(t0 + JAMB / 2, -half - 1), at(t0 + JAMB / 2, half + 1), JAMB, 0, clip(top)), frame);
    addMesh(group, panel(at(t1 - JAMB / 2, -half - 1), at(t1 - JAMB / 2, half + 1), JAMB, 0, clip(top)), frame);
    if (clip(top) >= top) addMesh(group, panel(at(t0, 0), at(t1, 0), across, top - JAMB, top), frame);
    // Architraves on both faces, kept on the wall.
    const a0 = Math.max(0, t0 - ARCHITRAVE);
    const a1 = Math.min(len, t1 + ARCHITRAVE);
    for (const face of [1, -1]) {
        const off = face * (half + 0.9);
        addMesh(group, panel(at(a0, off), at(t0, off), 1.8, 0, clip(top + ARCHITRAVE)), frame);
        addMesh(group, panel(at(t1, off), at(a1, off), 1.8, 0, clip(top + ARCHITRAVE)), frame);
        if (clip(top + ARCHITRAVE) > top)
            addMesh(group, panel(at(a0, off), at(a1, off), 1.8, top, clip(top + ARCHITRAVE)), frame);
    }

    const design = o.design ?? 'flush';
    const leafTop = top - 0.5;
    const leafCut = clip(leafTop);
    const clear = t1 - t0 - JAMB * 2;
    const into = scale(n, side);
    const hingeT = o.hingeEnd ? t1 : t0;
    const toward = o.hingeEnd ? -1 : 1;
    /** A leaf standing open square to the wall, hinged just inside the lining at `hT`. */
    const open = (hT: number, width: number, dir: number) =>
        placeAlong(
            group,
            doorLeaf(width, leafCut, leafTop, design, mats),
            at(hT + dir * (JAMB + LEAF / 2), half),
            into,
        );

    switch (o.style ?? 'swing') {
        case 'swing':
            open(hingeT, clear, toward);
            break;
        case 'double':
            open(t0, clear / 2, 1);
            open(t1, clear / 2, -1);
            break;
        case 'pivot': {
            const pivotT = hingeT + toward * (t1 - t0) * PIVOT_INSET;
            const width = t1 - t0 - JAMB * 2;
            placeAlong(group, doorLeaf(width, leafCut, leafTop, design, mats), at(pivotT, -width * PIVOT_INSET), into);
            break;
        }
        case 'sliding': {
            // Slid open along the wall face, the way its arrow points on the plan, under a track.
            const shift = (o.hingeEnd ? 1 : -1) * (t1 - t0) * 0.85;
            const off = half + 2 + LEAF / 2;
            const from = t0 - 5 + shift;
            const width = t1 - t0 + 10;
            const slideTop = top + 4;
            // The handle goes on the edge left in the opening, where you take hold of it to close it.
            const [start, dir] = o.hingeEnd ? [from + width, scale(d, -1)] : [from, d];
            placeAlong(group, doorLeaf(width, clip(slideTop), slideTop, design, mats), at(start, off), dir);
            const lo = Math.max(0, Math.min(t0, from) - 5);
            const hi = Math.min(len, Math.max(t1, from + width) + 5);
            if (clip(slideTop + 5) > slideTop)
                addMesh(group, panel(at(lo, off), at(hi, off), 3, slideTop, slideTop + 5), mats.fixed('metal'));
            break;
        }
    }
};

/** A wall built twice, full and low, to show low when it stands between the camera and the plan. */
type CutawayWall = { full: THREE.Group; low: THREE.Group; mid: Point; n: Point; half: number };

/** Curtains stack this far past each side of a window and hang this far out from the wall face. */
const CURTAIN_STACK = 15;
const CURTAIN_GAP = 9;
/** Curtains fold every this many cm, this far to either side; blinds are painted this colour. */
const CURTAIN_FOLD = 9;
const CURTAIN_FOLD_DEPTH = 3;
const BLIND_COLOR = '#f4f2ee';
/** Shoji over a window reach this far past it and over each other. */
const SHOJI_LAP = 4;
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
        buildDoor(o, w, span, top, clip, mats, group);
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
        // Two drawn-back curtains in soft folds, from a rod a little above the window to just off the floor.
        const fabric = mats.get(
            'curtain',
            () => new THREE.MeshStandardMaterial({ color: CURTAIN_COLOR, roughness: 1, side: THREE.DoubleSide }),
        );
        const rodHeight = Math.min(top + 15, wallHeight(w, heights) - 4);
        const off = half + CURTAIN_GAP;
        const from = Math.max(0, t0 - CURTAIN_STACK);
        const to = Math.min(len, t1 + CURTAIN_STACK);
        const hem = 2;
        const drop = clip(rodHeight - 3) - hem;
        if (drop > 1) {
            for (const [a, b] of [
                [from, t0 + CURTAIN_STACK],
                [t1 - CURTAIN_STACK, to],
            ] as const) {
                const sheet = curtainSheet(b - a, drop, fabric);
                sheet.position.y = hem;
                placeAlong(group, sheet, at(a, off), d);
            }
        }
        // The rod, with a round finial at each end.
        if (cut === null || rodHeight < cut) {
            const metal = mats.fixed('metal');
            const rod = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, to - from + 10, 12), metal);
            rod.rotation.z = Math.PI / 2;
            rod.position.set((to - from) / 2, rodHeight, 0);
            const rodGroup = new THREE.Group();
            rodGroup.add(rod);
            for (const x of [-5, to - from + 5]) {
                const finial = new THREE.Mesh(new THREE.SphereGeometry(2.4, 12, 8), metal);
                finial.position.set(x, rodHeight, 0);
                rodGroup.add(finial);
            }
            placeAlong(group, rodGroup, at(from, off), d);
        }
    } else if (o.covering === 'shoji') {
        // Two shoji panels on two tracks, closed over the window and overlapping in the middle.
        const from = Math.max(0, t0 - SHOJI_LAP);
        const to = Math.min(len, t1 + SHOJI_LAP);
        const mid = (t0 + t1) / 2;
        const lo = Math.max(0, bottom - 3);
        const hi = Math.min(top + 3, wallHeight(w, heights) - 1);
        const panelTop = clip(hi);
        const thick = 2.4;
        /** From the wall face to the front of the outer track's panel. */
        const reach = 1.5 + 2 * thick + 0.6;
        if (panelTop > lo) {
            for (const [a, b, track] of [
                [from, mid + SHOJI_LAP, 0],
                [mid - SHOJI_LAP, to, 1],
            ] as const) {
                const screen = shojiPanel(b - a, panelTop - lo, hi - lo, thick, 0, mats);
                screen.position.y = lo;
                placeAlong(group, screen, at(a, half + 1.5 + thick / 2 + track * (thick + 0.6)), d);
            }
        }
        // The head track the panels slide in.
        if (cut === null || hi < cut) {
            const wood = mats.standard(SHOJI_WOOD, { roughness: 0.65 });
            addMesh(group, panel(at(from, half + reach / 2), at(to, half + reach / 2), reach, hi, hi + 3), wood);
        }
    } else if (o.covering === 'blinds') {
        // A venetian blind let down a quarter of the window: a head rail, slats and a bottom rail.
        const paint = mats.standard(BLIND_COLOR, { roughness: 0.6 });
        const off = half + 4;
        const drop = (top - bottom) * 0.25;
        const rail = (z0: number, z1: number, depth: number) => {
            if (cut !== null && z0 >= cut) return;
            addMesh(group, panel(at(t0, off), at(t1, off), depth, z0, clip(z1)), paint);
        };
        rail(top, top + 5, 6);
        for (let z = top - 3; z > top - drop; z -= 3) rail(z - 0.3, z, 5);
        rail(top - drop - 1.5, top - drop, 5.5);
    }
};

/**
 * A curtain in wave folds, `width` cm along its rod and `drop` cm tall: a sheet in its own frame, x
 * along the rod from 0, y up from its hem, folding to and fro along z.
 */
const curtainSheet = (width: number, drop: number, material: THREE.Material) => {
    const folds = Math.max(2, Math.round(width / CURTAIN_FOLD));
    const segments = folds * 8;
    const geometry = new THREE.PlaneGeometry(width, drop, segments, 1);
    geometry.translate(width / 2, drop / 2, 0);
    const position = geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < position.count; i++) {
        const x = position.getX(i);
        position.setZ(i, Math.sin((x / width) * folds * Math.PI * 2) * CURTAIN_FOLD_DEPTH);
    }
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
};

/**
 * A canopy's parts, in its frame (x across, y up, z to the front). Each is a box whose top and bottom
 * may slope from back to front, so the roof is as steep as it is drawn.
 */
const buildCanopy = (item: FurnitureItem, height: number, mats: Materials, group: THREE.Group) => {
    const spec = canopyOf(item);
    const look = (m: CanopyMaterial, paint?: string) => {
        const { color, roughness, metalness } = CANOPY_MATERIAL_LOOK[m];
        return mats.standard(paint ?? color, { roughness, metalness });
    };
    const frame = look(spec.frame, item.color);
    const roofing = spec.roof === 'glass' ? mats.fixed('glass') : look(spec.roofing);
    for (const p of canopyParts(spec, item.width, item.depth, height)) {
        const geometry = new THREE.BoxGeometry(p.x1 - p.x0, 1, p.y1 - p.y0);
        const position = geometry.getAttribute('position') as THREE.BufferAttribute;
        for (let i = 0; i < position.count; i++) {
            const end = position.getZ(i) < 0 ? 0 : 1;
            const y = position.getY(i) > 0 ? p.top[end] : p.bottom[end];
            position.setXYZ(i, (p.x0 + p.x1) / 2 + position.getX(i), y, (p.y0 + p.y1) / 2 + position.getZ(i));
        }
        geometry.computeVertexNormals();
        const material = p.kind === 'roof' ? roofing : frame;
        addMesh(group, geometry, material, !material.transparent);
    }
};

/** A railing along `line`, a run of points in its item's frame. */
const buildRailing = (
    spec: RailingSpec,
    line: Point[],
    height: number,
    paint: string | undefined,
    mats: Materials,
    group: THREE.Group,
) => {
    const { color, roughness, metalness } = CANOPY_MATERIAL_LOOK[spec.material];
    const material = mats.standard(paint ?? color, { roughness, metalness });
    const parts = railingParts(spec, line, height);
    for (const p of parts.posts) addMesh(group, prism(square(p.at, p.size), p.bottom, p.top), material);
    for (const s of parts.spans) {
        const glass = s.kind === 'panel' && spec.filling === 'glass';
        addMesh(group, panel(s.a, s.b, s.thick, s.bottom, s.top), glass ? mats.fixed('glass') : material, !glass);
    }
};

/** How deep one looks into a stairwell, and how thick the floor is that it goes through. */
const WELL_DEPTH = 120;
const WELL_EDGE = 30;

/** Upright faces along `edge` (a run of plan points), all turned to the side `towards` is on. */
const curtain = (edge: [Point, Point][], bottom: number, top: number, towards: Point, away = false) => {
    const positions: number[] = [];
    for (const [a, b] of edge) {
        // Seen from the left of a → b (y down), its corners go round the right way.
        const left = (b.x - a.x) * (towards.y - a.y) - (b.y - a.y) * (towards.x - a.x) < 0;
        const [p, q] = left !== away ? [b, a] : [a, b];
        positions.push(p.x, bottom, p.y, q.x, bottom, q.y, q.x, top, q.y);
        positions.push(p.x, bottom, p.y, q.x, top, q.y, p.x, top, p.y);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.computeVertexNormals();
    return geometry;
};

/**
 * What one sees through the openings in the floor: the edge of the floor, and the dark below it.
 * Openings that overlap are one, so there is no edge where one runs through another.
 */
const buildWells = (holes: Point[][], mats: Materials, group: THREE.Group) => {
    const edgeMaterial = mats.standard('#e3dfd8', { roughness: 0.9 });
    const dark = mats.standard('#2c2a28', { roughness: 1 });
    holes.forEach((hole, i) => {
        const middle = scale(
            hole.reduce((sum, p) => add(sum, p), { x: 0, y: 0 }),
            1 / hole.length,
        );
        const edge = hole.flatMap((a, k): [Point, Point][] => {
            const b = hole[(k + 1) % hole.length]!;
            const count = holes.length === 1 ? 1 : Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 5));
            const at = (t: number) => add(a, scale(sub(b, a), t / count));
            return Array.from({ length: count }, (_, j): [Point, Point] => [at(j), at(j + 1)]).filter(
                ([p, q]) => !holes.some((other, o) => o !== i && insidePolygon(scale(add(p, q), 0.5), other)),
            );
        });
        if (edge.length > 0) {
            addMesh(group, curtain(edge, -WELL_EDGE, 0, middle), edgeMaterial, false);
            addMesh(group, curtain(edge, -WELL_DEPTH, -WELL_EDGE, middle), dark, false);
        }
        const bottom = sheet(hole, []);
        bottom.translate(0, -WELL_DEPTH, 0);
        addMesh(group, bottom, dark, false);
    });
};

/** Stands `object` (built along its own x from 0) at `origin`, running in plan direction `u`. */
const placeAlong = (group: THREE.Group, object: THREE.Object3D, origin: Point, u: Point) => {
    object.position.x += origin.x;
    object.position.z += origin.y;
    object.rotation.y = Math.atan2(-u.y, u.x);
    group.add(object);
};

// ---------- stairs ----------

/** Stairs: treads this thick, risers, stringers (the boards along the sides) and the balustrade. */
const TREAD = 4;
const RISER = 2;
const STRINGER = 5;
const RAIL_HEIGHT = 90;
const NEWEL = 9;
/** Paint for the risers, stringers and balusters of a closed stair: white, as most are painted. */
const STAIR_PAINT = '#f1eee8';

/**
 * A board along a slope: from `p0` (plan point) with its top at `z0`, to `p1` with its top at `z1`,
 * `depth` deep (measured upright) and `thick` across. Its ends stand upright.
 */
const slopedBoard = (p0: Point, z0: number, p1: Point, z1: number, depth: number, thick: number) => {
    const len = Math.hypot(p1.x - p0.x, p1.y - p0.y);
    if (len < 0.01) return null;
    const u = { x: (p1.x - p0.x) / len, y: (p1.y - p0.y) / len };
    const m = { x: -u.y, y: u.x };
    // A unit box with its corners moved: x runs along the board, y up, z across.
    const geometry = new THREE.BoxGeometry(1, 1, 1);
    const position = geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < position.count; i++) {
        const t = position.getX(i) + 0.5;
        const top = z0 + (z1 - z0) * t;
        const y = position.getY(i) > 0 ? top : top - depth;
        const across = position.getZ(i) * thick;
        position.setXYZ(i, p0.x + u.x * len * t + m.x * across, y, p0.y + u.y * len * t + m.y * across);
    }
    geometry.computeVertexNormals();
    return geometry;
};

/** A square of `size` cm around `p`, as an outline to stand a post on. */
const square = (p: Point, size: number): Point[] => {
    const h = size / 2;
    return [add(p, { x: -h, y: -h }), add(p, { x: h, y: -h }), add(p, { x: h, y: h }), add(p, { x: -h, y: h })];
};

/** Whether a wall runs along `p`, within `reach` cm of its face. */
const nearWall = (plan: FloorPlan, p: Point, reach: number) =>
    builtWalls(plan.walls).some((w) => {
        const { point } = projectOnSegment(p, w.a, w.b);
        return Math.hypot(point.x - p.x, point.y - p.y) < w.thickness / 2 + reach;
    });

/**
 * A stair as it is built: a tread for every step between two stringers, with risers when it is closed
 * and nothing between the treads when it is open. A free side gets a balustrade, a side against a
 * wall a handrail, and every turn a newel post. Cut off at `cut` like the walls, to look over it.
 */
const buildStair = (
    stair: Stair,
    plan: FloorPlan,
    heights: PlanHeights,
    cut: number | null,
    mats: Materials,
    group: THREE.Group,
) => {
    const treads = stairTreads(stair);
    if (treads.length === 0) return;
    const clip = (z: number) => (cut === null ? z : Math.min(z, cut));
    const below = (z: number) => cut === null || z < cut;
    const rise = heights.wall / treads.length;
    const open = stair.open === true;
    const wood = [mats.standard(STAIR_COLOR, { roughness: 0.6 }), mats.standard(shade(STAIR_COLOR, 0.85))];
    const paint = mats.standard(STAIR_PAINT, { roughness: 0.7 });
    const side = open ? wood[0]! : paint;

    treads.forEach(({ outline, nosing }, i) => {
        const top = (i + 1) * rise;
        if (below(top - TREAD)) addMesh(group, prism(outline, top - TREAD, clip(top)), wood);
        if (!open && below(i * rise))
            addMesh(group, panel(nosing[0], nosing[1], RISER, i * rise, clip(top - TREAD)), paint);
    });

    if (stair.spiral) {
        buildSpiral(stair, stair.spiral, plan, heights, cut, mats, group);
        return;
    }

    // The straight run between the turns: where the stringers and the balustrade go.
    const rad = (stair.angle * Math.PI) / 180;
    const d = { x: Math.cos(rad), y: Math.sin(rad) };
    const n = { x: -d.y, y: d.x };
    const c = { x: stair.x, y: stair.y };
    const at = (along: number, across: number) => add(add(c, scale(d, along)), scale(n, across));
    const hw = stair.width / 2;
    const hl = stair.length / 2;
    const first = stair.bottomTurn !== 'none' ? WINDERS_PER_TURN : 0;
    const last = treads.length - (stair.topTurn !== 'none' ? WINDERS_PER_TURN : 0);
    const run = last - first;
    const a0 = -hl + (stair.bottomTurn !== 'none' ? stair.width : 0);
    const a1 = hl - (stair.topTurn !== 'none' ? stair.width : 0);
    const going = run > 0 ? (a1 - a0) / run : 0;
    /** Height of the tread nosings along the run: the line the stringers and the rail follow. */
    const pitch = (along: number) => (first + 1) * rise + ((along - a0) / (going || 1)) * rise;

    if (run > 0 && going > 0) {
        const lastFront = a1 - going;
        for (const s of [1, -1]) {
            const across = s * (hw - STRINGER / 2);
            // The stringer: from the first nosing to the last, deep enough to cover the risers.
            let end = lastFront;
            let zEnd = pitch(lastFront) + 3;
            const zStart = pitch(a0) + 3;
            if (cut !== null && zEnd > cut) {
                if (zStart >= cut) continue;
                end = a0 + ((cut - zStart) / (zEnd - zStart)) * (lastFront - a0);
                zEnd = cut;
            }
            addMesh(group, slopedBoard(at(a0, across), zStart, at(end, across), zEnd, rise + 18, STRINGER), side);

            // A wall along this side gets a handrail on it; a free side a balustrade on the stringer.
            const walled = [0.2, 0.5, 0.8].some((f) => nearWall(plan, at(a0 + (a1 - a0) * f, s * (hw + 8)), 12));
            const railAcross = walled ? s * (hw - 4) : across;
            if (cut === null) {
                addMesh(
                    group,
                    slopedBoard(
                        at(a0, railAcross),
                        pitch(a0) + RAIL_HEIGHT,
                        at(lastFront, railAcross),
                        pitch(lastFront) + RAIL_HEIGHT,
                        5,
                        walled ? 4 : 6,
                    ),
                    wood[0]!,
                );
            }
            if (walled) continue;
            for (let k = 0; k < run; k++) {
                const along = a0 + going * (k + 0.5);
                const foot = pitch(along) + 3;
                if (!below(foot)) continue;
                const p = at(along, across);
                addMesh(
                    group,
                    prism(square(p, 2.4), foot, clip(pitch(along) + RAIL_HEIGHT)),
                    open ? mats.fixed('dark') : paint,
                );
            }
            // Newel posts where the balustrade starts and ends.
            for (const [along, z] of [
                [a0, pitch(a0)],
                [lastFront, pitch(lastFront)],
            ] as const) {
                const p = at(along, across);
                addMesh(
                    group,
                    prism(square(p, NEWEL), Math.max(0, z - rise - 18), clip(z + RAIL_HEIGHT + 6)),
                    wood[0]!,
                );
            }
        }
    }

    // A newel post at each turn, where the winders meet.
    for (const [turn, along, top] of [
        [stair.bottomTurn, a0, first * rise],
        [stair.topTurn, a1, treads.length * rise],
    ] as const) {
        if (turn === 'none') continue;
        const p = at(along, (turn === 'left' ? -1 : 1) * hw);
        const centre = add(p, scale(n, ((turn === 'left' ? 1 : -1) * NEWEL) / 2));
        addMesh(group, prism(square(centre, NEWEL), 0, clip(top + RAIL_HEIGHT)), wood[0]!);
    }
};

/** What a spiral stair has besides its treads: the pole, and a balustrade winding up along its outside. */
const buildSpiral = (
    stair: Stair,
    spiral: StairSpiral,
    plan: FloorPlan,
    heights: PlanHeights,
    cut: number | null,
    mats: Materials,
    group: THREE.Group,
) => {
    const clip = (z: number) => (cut === null ? z : Math.min(z, cut));
    const { at, radius } = spiralFrame(stair, spiral);
    const rise = heights.wall / stair.steps;
    const wood = mats.standard(STAIR_COLOR, { roughness: 0.6 });
    const bars = stair.open ? mats.fixed('dark') : mats.standard(STAIR_PAINT, { roughness: 0.7 });
    const around = (r: number) =>
        Array.from({ length: 20 }, (_, i): Point => {
            const a = (i / 20) * Math.PI * 2;
            return { x: stair.x + Math.cos(a) * r, y: stair.y + Math.sin(a) * r };
        });
    addMesh(group, prism(around(spiralPole(stair)), 0, clip(heights.wall + RAIL_HEIGHT)), bars);
    const reach = radius - 3;
    for (let i = 0; i < stair.steps; i++) {
        const z = (i + 1) * rise;
        const t = (k: number) => (i + k) / stair.steps;
        const baluster = at(t(0.5), reach);
        // Against a wall there is only its handrail.
        const walled = nearWall(plan, at(t(0.5), radius + 8), 12);
        if (!walled && z < clip(z + 1)) addMesh(group, prism(square(baluster, 2.4), z, clip(z + RAIL_HEIGHT)), bars);
        if (cut !== null) continue;
        // The handrail over this tread, in short pieces so it runs round.
        const parts = Math.max(2, Math.ceil(spiral.sweep / stair.steps / 8));
        const from = i === 0 ? 0.5 : 0;
        const to = i === stair.steps - 1 ? 0.5 : 1;
        for (let k = 0; k < parts; k++) {
            const [a, b] = [k, k + 1].map((v) => from + ((to - from) * v) / parts) as [number, number];
            const top = (along: number) => z + RAIL_HEIGHT + (along - 0.5) * rise + 2;
            addMesh(group, slopedBoard(at(t(a), reach), top(a), at(t(b), reach), top(b), 4, 5), wood);
        }
    }
};

const buildStairs = (
    plan: FloorPlan,
    heights: PlanHeights,
    cut: number | null,
    mats: Materials,
    group: THREE.Group,
) => {
    for (const stair of plan.stairs) buildStair(stair, plan, heights, cut, mats, group);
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
        if (material === 'body') return mats.swatch(entry.swatch, entry.color ?? SHAPE_BODY_COLOR[entry.shape]);
        return mats.standard(shade(entry.color ?? SHAPE_BODY_COLOR[entry.shape], 0.7));
    }
    return mats.standard(material === 'body' ? color : shade(color, 0.7));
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

/** A painting's artwork: a picture drawn for it, on its front inside the frame and mount. */
const artworkMesh = (item: FurnitureItem, height: number, mats: Materials) => {
    const { frame, mount } = paintingFrame(item.width, height);
    const inset = frame + mount;
    const w = Math.max(1, item.width - inset * 2);
    const h = Math.max(1, height - inset * 2);
    const key = `art:${item.id}:${Math.round(w)}:${Math.round(h)}`;
    const material = mats.get(key, () => {
        const texture = mats.texture(key, () => {
            const t = mats.assets.artwork(item.id, w, h);
            t.colorSpace = THREE.SRGBColorSpace;
            t.anisotropy = 4;
            return t;
        });
        return new THREE.MeshStandardMaterial({ map: texture, roughness: 0.75 });
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
    // Facing the item's front (+y on the plan, +z here), just in front of the mount, behind the frame's face.
    mesh.position.set(0, paintingBottom(height) + height / 2, item.depth / 2 - 0.5);
    mesh.receiveShadow = true;
    return mesh;
};

/** The materials of a detailed piece: its body and accent in the item's colour, the rest as named. */
const detailedMaterial = (item: FurnitureItem, entry: CatalogItem, mats: Materials) => {
    const color = item.color ?? entry.color ?? SHAPE_BODY_COLOR[entry.shape];
    const roughness = BODY_ROUGHNESS[entry.shape] ?? 0.8;
    return (m: KitMaterial): THREE.Material => {
        if (m.key === BODY.key) return mats.standard(color, { roughness });
        if (m.key === ACCENT.key) return mats.standard(shade(color, 0.7), { roughness: Math.min(1, roughness + 0.05) });
        if (m.key === GLASS.key) return mats.fixed('glass');
        if (m.key === LIGHT.key) return mats.fixed('light');
        return mats.standard(m.color ?? '#999999', {
            roughness: m.roughness ?? 0.6,
            metalness: m.metalness ?? 0,
            ...(m.doubleSide ? { side: THREE.DoubleSide } : {}),
        });
    };
};

const buildFurniture = (
    plan: FloorPlan,
    entryOf: (type: string) => CatalogItem,
    mats: Materials,
    group: THREE.Group,
    swapIn: (url: string, color: string, partsGroup: THREE.Group, fit: (t: HqTemplate) => THREE.Group) => void,
) => {
    // Pieces of one kind and size share their detailed geometry (the six chairs of a dining set).
    const built = new Map<string, THREE.Mesh[] | null>();
    for (const item of plan.furniture) {
        const entry = entryOf(item.type);
        // As furnitureHeight, but with the entry given (a preview's piece is not in the catalogue).
        const height = item.height ?? entry.height ?? entry.model?.height ?? SHAPE_HEIGHT[entry.shape];
        const itemGroup = new THREE.Group();
        itemGroup.position.set(item.x, 0, item.y);
        // The plan turns items clockwise on screen; seen from above that is negative about y.
        itemGroup.rotation.y = -(item.angle * Math.PI) / 180;
        const partsGroup = new THREE.Group();
        // A Studio piece with a model or a finish of its own keeps its parts (a finish needs their
        // texture mapping); everything else is built in detail at its size, if its shape can be.
        const key = `${entry.shape}:${item.type}:${item.width}:${item.depth}:${height}`;
        let detailed = entry.model || entry.swatch ? null : built.get(key);
        if (detailed === undefined) {
            const kit = new Kit();
            detailed = buildFurnitureModel(kit, entry.shape, item.type, item.width, item.depth, height)
                ? kit.meshes(() => mats.fixed('dark'))
                : null;
            built.set(key, detailed);
        }
        if (entry.shape === 'canopy') buildCanopy(item, height, mats, partsGroup);
        else if (entry.shape === 'railing')
            buildRailing(railingOf(item), railingLine(item.width), height, item.color, mats, partsGroup);
        else if (entry.shape === 'stairwell') {
            const well = stairwellOf(item);
            for (const line of stairwellRails(well, item.width, item.depth))
                buildRailing(well.railing, line, height, item.color, mats, partsGroup);
        } else if (detailed) {
            const paint = detailedMaterial(item, entry, mats);
            for (const template of detailed) {
                const m = new THREE.Mesh(template.geometry, paint(template.userData.kitMaterial as KitMaterial));
                m.castShadow = true;
                m.receiveShadow = true;
                partsGroup.add(m);
            }
        } else {
            // A Studio piece's own model stretched to the item's size, else its shape's model built at that size.
            const parts = entry.model
                ? scaleModel(entry.model, item.width, item.depth, height)
                : shapeModel(entry.shape, item.width, item.depth, height);
            for (const p of parts) partsGroup.add(partMesh(p, partMaterial(item, entry, p.material, mats)));
        }
        itemGroup.add(partsGroup);
        if (hangsOnWall(entry.shape)) itemGroup.add(artworkMesh(item, height, mats));
        // Rugs lie on the floor: lift them a hair so they do not flicker with it. Things standing on
        // something go up by their elevation; a painting's model hangs at eye level, so it moves from there.
        if (item.elevation !== undefined)
            itemGroup.position.y = item.elevation - (hangsOnWall(entry.shape) ? paintingBottom(height) : 0);
        else if (entry.flat) itemGroup.position.y = 0.3;
        group.add(itemGroup);
        // Its high-quality model replaces the parts once it has loaded (the parts show meanwhile).
        if (entry.hqModel)
            swapIn(entry.hqModel, item.color ?? entry.color ?? SHAPE_BODY_COLOR[entry.shape], partsGroup, (t) =>
                fitHqModel(t, item.width, item.depth, height),
            );
    }
};

// ---------- the scene ----------

export type PlanScene = {
    /** The whole plan, scaled to metres. */
    root: THREE.Group;
    /** The floor, to put a texture on when it is drawn. */
    floor: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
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
    const mats = new Materials(options.assets, options.onTextureLoad);
    const heights = planHeights(plan);
    const group = new THREE.Group();

    const [west, east] = [bounds.min.x - FLOOR_MARGIN, bounds.max.x + FLOOR_MARGIN];
    const [north, south] = [bounds.min.y - FLOOR_MARGIN, bounds.max.y + FLOOR_MARGIN];
    const slab: Point[] = [
        { x: west, y: north },
        { x: east, y: north },
        { x: east, y: south },
        { x: west, y: south },
    ];
    const holes = plan.furniture.filter(isStairwell).map(furnitureOutline);
    const floor = new THREE.Mesh(
        sheet(slab, holes),
        new THREE.MeshStandardMaterial({ color: '#ebe8e2', roughness: 0.9 }),
    );
    floor.receiveShadow = true;
    group.add(floor);
    if (holes.length > 0) {
        buildWells(holes, mats, group);
        // Sides on the floor, so the wells do not show under it from low down. A lawn hides them itself.
        const sides = slab.map((a, i): [Point, Point] => [a, slab[(i + 1) % 4]!]);
        if (!options.outdoor)
            addMesh(
                group,
                curtain(sides, -WELL_DEPTH - 1, 0, { x: (west + east) / 2, y: (north + south) / 2 }, true),
                mats.standard('#ebe8e2', { roughness: 0.9 }),
                false,
            );
    }

    // Walls: cut low everywhere when asked, else full height with a low twin for the cutaway.
    const cutaway: CutawayWall[] = [];
    for (const { id, points } of wallPolygons(builtWalls(plan.walls))) {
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
    buildStairs(plan, heights, options.cut, mats, group);
    if (options.outdoor) buildOutdoor(plan, bounds, FLOOR_MARGIN, mats, group, holes);
    let disposed = false;
    buildFurniture(plan, options.entryOf ?? catalogItem, mats, group, (url, color, partsGroup, fit) => {
        options.assets.model(url, color, (template) => {
            if (disposed || !partsGroup.parent) return;
            partsGroup.parent.add(fit(template));
            partsGroup.removeFromParent();
            partsGroup.traverse((o) => {
                if (o instanceof THREE.Mesh) o.geometry.dispose();
            });
            options.onTextureLoad();
        });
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
