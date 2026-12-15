// Reading GLB files (binary glTF 2.0): high-quality 3D models of Studio furniture, made in Blender.
// Only what the server needs: is it a model the 3D view can draw, how big is it, and its triangles
// for a preview picture. The 3D view itself loads the file with three.js's GLTFLoader.

/** A triangle in the piece's frame, in cm: x across (right +), y back to front (front +), z up. */
export type Triangle = { a: Vec; b: Vec; c: Vec; color: [number, number, number]; alpha: number };
type Vec = [number, number, number];

export type GlbSummary = {
    /** The extent of all its geometry, in cm, in the piece's frame. */
    min: Vec;
    max: Vec;
    triangles: Triangle[];
    triangleCount: number;
    meshes: number;
    materials: number;
    textures: number;
};

/** Extensions the 3D view's loader handles without extra decoders. */
const SUPPORTED_EXTENSIONS = new Set([
    'KHR_materials_clearcoat',
    'KHR_materials_dispersion',
    'KHR_materials_emissive_strength',
    'KHR_materials_ior',
    'KHR_materials_iridescence',
    'KHR_materials_sheen',
    'KHR_materials_specular',
    'KHR_materials_transmission',
    'KHR_materials_unlit',
    'KHR_materials_volume',
    'KHR_materials_anisotropy',
    'KHR_mesh_quantization',
    'KHR_texture_transform',
    'EXT_texture_webp',
]);

type Json = Record<string, unknown>;
type Gltf = {
    asset?: { version?: string };
    extensionsRequired?: string[];
    scene?: number;
    scenes?: { nodes?: number[] }[];
    nodes?: {
        children?: number[];
        mesh?: number;
        matrix?: number[];
        translation?: Vec;
        rotation?: number[];
        scale?: Vec;
    }[];
    meshes?: { primitives: { attributes: Json; indices?: number; mode?: number; material?: number }[] }[];
    accessors?: {
        bufferView?: number;
        byteOffset?: number;
        componentType: number;
        normalized?: boolean;
        count: number;
        type: string;
        sparse?: unknown;
    }[];
    bufferViews?: { buffer: number; byteOffset?: number; byteLength: number; byteStride?: number }[];
    buffers?: { byteLength: number; uri?: string }[];
    materials?: {
        pbrMetallicRoughness?: { baseColorFactor?: number[] };
        alphaMode?: string;
    }[];
    textures?: unknown[];
};

export class GlbError extends Error {}

const COMPONENTS: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const READERS: Record<number, [number, (v: DataView, o: number) => number, number]> = {
    5120: [1, (v, o) => v.getInt8(o), 127],
    5121: [1, (v, o) => v.getUint8(o), 255],
    5122: [2, (v, o) => v.getInt16(o, true), 32767],
    5123: [2, (v, o) => v.getUint16(o, true), 65535],
    5125: [4, (v, o) => v.getUint32(o, true), 4294967295],
    5126: [4, (v, o) => v.getFloat32(o, true), 1],
};

// ---- 4×4 matrices, column-major as glTF stores them ----

type Mat = number[];
const IDENTITY: Mat = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const multiply = (a: Mat, b: Mat): Mat => {
    const out = new Array<number>(16).fill(0);
    for (let c = 0; c < 4; c++)
        for (let r = 0; r < 4; r++) {
            let sum = 0;
            for (let k = 0; k < 4; k++) sum += a[k * 4 + r]! * b[c * 4 + k]!;
            out[c * 4 + r] = sum;
        }
    return out;
};
const compose = (t: Vec = [0, 0, 0], q: number[] = [0, 0, 0, 1], s: Vec = [1, 1, 1]): Mat => {
    const [x, y, z, w] = q as [number, number, number, number];
    const [sx, sy, sz] = s;
    return [
        (1 - 2 * (y * y + z * z)) * sx,
        2 * (x * y + z * w) * sx,
        2 * (x * z - y * w) * sx,
        0,
        2 * (x * y - z * w) * sy,
        (1 - 2 * (x * x + z * z)) * sy,
        2 * (y * z + x * w) * sy,
        0,
        2 * (x * z + y * w) * sz,
        2 * (y * z - x * w) * sz,
        (1 - 2 * (x * x + y * y)) * sz,
        0,
        t[0],
        t[1],
        t[2],
        1,
    ];
};
const apply = (m: Mat, [x, y, z]: Vec): Vec => [
    m[0]! * x + m[4]! * y + m[8]! * z + m[12]!,
    m[1]! * x + m[5]! * y + m[9]! * z + m[13]!,
    m[2]! * x + m[6]! * y + m[10]! * z + m[14]!,
];

/** glTF (metres, y up, +z towards the viewer: the front) to the piece's frame (cm, z up, +y front). */
const toPiece = ([x, y, z]: Vec): Vec => [x * 100, z * 100, y * 100];

/** Reads a GLB file. Throws GlbError, with a message for the person who made it, when it cannot be drawn. */
export const readGlb = (file: Uint8Array): GlbSummary => {
    const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
    if (file.byteLength < 20 || view.getUint32(0, true) !== 0x46546c67) {
        throw new GlbError('Not a GLB file: export it from Blender as glTF Binary (.glb).');
    }
    if (view.getUint32(4, true) !== 2) throw new GlbError('Only glTF 2.0 is supported.');
    let gltf: Gltf | null = null;
    let bin: Uint8Array | null = null;
    for (let at = 12; at + 8 <= Math.min(view.getUint32(8, true), file.byteLength); ) {
        const length = view.getUint32(at, true);
        const type = view.getUint32(at + 4, true);
        const data = file.subarray(at + 8, at + 8 + length);
        if (type === 0x4e4f534a) gltf = JSON.parse(new TextDecoder().decode(data)) as Gltf;
        else if (type === 0x004e4942 && !bin) bin = data;
        at += 8 + length;
    }
    if (!gltf) throw new GlbError('The file has no glTF JSON chunk.');
    const unsupported = (gltf.extensionsRequired ?? []).filter((e) => !SUPPORTED_EXTENSIONS.has(e));
    if (unsupported.length) {
        throw new GlbError(
            `It needs ${unsupported.join(', ')}, which the 3D view cannot decode. Export without mesh compression (Draco, meshopt) and with PNG, JPEG or WebP textures.`,
        );
    }
    if ((gltf.buffers ?? []).some((b) => b.uri !== undefined)) {
        throw new GlbError(
            'It refers to outside files: export as glTF Binary (.glb), which packs everything in one file.',
        );
    }

    const accessor = (index: number): number[][] => {
        const a = gltf.accessors?.[index];
        if (!a) throw new GlbError(`Accessor ${index} is missing.`);
        if (a.sparse) throw new GlbError('Sparse accessors are not supported: apply shape keys before exporting.');
        const size = COMPONENTS[a.type];
        const reader = READERS[a.componentType];
        if (!size || !reader) throw new GlbError(`Accessor ${index} has a type this server cannot read.`);
        const [bytes, read, max] = reader;
        const bv = a.bufferView === undefined ? undefined : gltf.bufferViews?.[a.bufferView];
        if (!bv || !bin) return Array.from({ length: a.count }, () => new Array<number>(size).fill(0));
        const stride = bv.byteStride ?? bytes * size;
        const base = (bv.byteOffset ?? 0) + (a.byteOffset ?? 0);
        if (base + stride * (a.count - 1) + bytes * size > bin.byteLength) {
            throw new GlbError(`Accessor ${index} runs past the end of the file.`);
        }
        const data = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);
        const out: number[][] = [];
        for (let i = 0; i < a.count; i++) {
            const row: number[] = [];
            for (let c = 0; c < size; c++) {
                const v = read(data, base + i * stride + c * bytes);
                row.push(a.normalized ? Math.max(v / max, -1) : v);
            }
            out.push(row);
        }
        return out;
    };

    const min: Vec = [Infinity, Infinity, Infinity];
    const max: Vec = [-Infinity, -Infinity, -Infinity];
    const triangles: Triangle[] = [];
    let triangleCount = 0;
    const meshesUsed = new Set<number>();

    const visit = (nodeIndex: number, parent: Mat, depth: number) => {
        const node = gltf.nodes?.[nodeIndex];
        if (!node || depth > 64) return;
        const local = node.matrix?.length === 16 ? node.matrix : compose(node.translation, node.rotation, node.scale);
        const world = multiply(parent, local);
        const mesh = node.mesh === undefined ? undefined : gltf.meshes?.[node.mesh];
        if (mesh && node.mesh !== undefined) {
            meshesUsed.add(node.mesh);
            for (const prim of mesh.primitives) {
                if ((prim.mode ?? 4) !== 4) continue; // points and lines add nothing to see
                const position = prim.attributes.POSITION;
                if (typeof position !== 'number') continue;
                const points = accessor(position).map((p) => toPiece(apply(world, p as Vec)));
                for (const p of points)
                    for (let k = 0; k < 3; k++) {
                        min[k] = Math.min(min[k]!, p[k]!);
                        max[k] = Math.max(max[k]!, p[k]!);
                    }
                const order =
                    prim.indices === undefined ? points.map((_, i) => i) : accessor(prim.indices).map((r) => r[0]!);
                const material = prim.material === undefined ? undefined : gltf.materials?.[prim.material];
                const [r = 0.8, g = 0.8, b = 0.8, a = 1] = material?.pbrMetallicRoughness?.baseColorFactor ?? [];
                const color: [number, number, number] = [r, g, b].map((v) => Math.round(255 * linearToSrgb(v))) as [
                    number,
                    number,
                    number,
                ];
                const alpha = material?.alphaMode === 'BLEND' ? Math.max(a, 0.25) : 1;
                for (let i = 0; i + 2 < order.length; i += 3) {
                    const [pa, pb, pc] = [points[order[i]!], points[order[i + 1]!], points[order[i + 2]!]];
                    if (!pa || !pb || !pc) throw new GlbError('A mesh refers to vertices it does not have.');
                    triangles.push({ a: pa, b: pb, c: pc, color, alpha });
                }
                triangleCount += Math.floor(order.length / 3);
            }
        }
        for (const child of node.children ?? []) visit(child, world, depth + 1);
    };
    const scene = gltf.scenes?.[gltf.scene ?? 0];
    for (const n of scene?.nodes ?? []) visit(n, IDENTITY, 0);
    if (!triangleCount)
        throw new GlbError('The file has no triangles to draw: is the furniture in the exported scene?');

    return {
        min,
        max,
        triangles,
        triangleCount,
        meshes: meshesUsed.size,
        materials: gltf.materials?.length ?? 0,
        textures: gltf.textures?.length ?? 0,
    };
};

const linearToSrgb = (v: number) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
