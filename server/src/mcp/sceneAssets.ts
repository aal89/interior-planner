import { readFileSync } from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { hqModelUrl } from '../../../shared/furniture-models';
import { PALETTES, seeded } from '../../../shared/scene/artwork-colors';
import type { HqTemplate, SceneAssets } from '../../../shared/scene/assets';
import { log } from '../log';
import { readGlb } from './glb';
import { FILE_NAME, modelsDir } from './hqModels';
import { type RGB, rgb } from './modelPreview';
import { type Sampler, sampledTexture } from './sceneRender';

// Pictures on surfaces and high-quality models for a 3D picture made on the server, which cannot decode
// images: a Studio finish is its main colour, artwork a few blocks of colour, grass and paving their tones.

/** A band of hills or blocks of colour, in the painting's own palette. */
const artwork = (id: string): Sampler => {
    const rnd = seeded(id);
    const [ground, ...paints] = PALETTES[Math.floor(rnd() * PALETTES.length)]!.map(rgb) as [RGB, RGB, RGB, RGB];
    const split = 0.35 + rnd() * 0.3;
    return (u, v) => {
        if (u < 0.1 || u > 0.9 || v < 0.08 || v > 0.92 || Math.abs(v - split) < 0.03) return ground;
        return v < split ? paints[0]! : paints[1]!;
    };
};

const wrap = (v: number) => v - Math.floor(v);
const GRASS = rgb('#7da35a');
const OUTDOOR: Record<Parameters<SceneAssets['outdoor']>[0], Sampler> = {
    grass: () => GRASS,
    fade: (u, v) => {
        // White up to 0.64 of the way out, then to black at the edge (as the browser's gradient).
        const out = Math.hypot(u - 0.5, v - 0.5) * 2;
        const c = 255 * Math.min(1, Math.max(0, (1 - out) / 0.36));
        return [c, c, c];
    },
    paving: (u, v) => {
        const [x, y] = [wrap(u * 2), wrap(v * 2)];
        return Math.min(x, y, 1 - x, 1 - y) < 0.015 ? [181, 174, 163] : [206, 201, 194];
    },
};

/** Edges sharper than this (radians) stay sharp; the rest of a model is smooth. */
const CREASE = Math.PI / 5;

const loadModel = (url: string, color: string): HqTemplate | null => {
    const file = path.basename(url);
    if (!FILE_NAME.test(file) || url !== hqModelUrl(file)) return null;
    const { triangles } = readGlb(readFileSync(path.join(modelsDir(), file)));
    const scene = new THREE.Group();
    // One mesh per colour. What has an image texture gets the piece's colour.
    const byLook = new Map<string, { positions: number[]; material: THREE.Material }>();
    for (const t of triangles) {
        const key = t.textured ? 'textured' : `${t.color}:${t.alpha}`;
        let part = byLook.get(key);
        if (!part) {
            part = {
                positions: [],
                material: new THREE.MeshStandardMaterial({
                    color: t.textured ? color : new THREE.Color(`rgb(${t.color.join(',')})`),
                    transparent: t.alpha < 1,
                    opacity: t.alpha,
                    side: THREE.DoubleSide,
                }),
            };
            byLook.set(key, part);
        }
        // From the piece's frame (y to the front, z up) to three's (y up, z to the front).
        for (const [x, y, z] of [t.a, t.b, t.c]) part.positions.push(x, z, y);
    }
    for (const { positions, material } of byLook.values()) {
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
        const mesh = new THREE.Mesh(toCreasedNormals(geometry, CREASE), material);
        mesh.castShadow = !material.transparent;
        // Kept for the next picture: the build must not dispose it.
        mesh.userData.shared = true;
        scene.add(mesh);
    }
    return { scene, box: new THREE.Box3().setFromObject(scene) };
};

/** The models used last, by file and colour, so a series of pictures reads each once. */
const models = new Map<string, HqTemplate | null>();
const MAX_MODELS = 12;

export const serverAssets: SceneAssets = {
    swatch: (_url, color) => {
        const c = rgb(color);
        return sampledTexture(() => c);
    },
    artwork: (id) => sampledTexture(artwork(id)),
    outdoor: (kind) => sampledTexture(OUTDOOR[kind]),
    model: (url, color, ready) => {
        const key = `${url}:${color}`;
        let template = models.get(key);
        if (template === undefined) {
            try {
                template = loadModel(url, color);
            } catch (err) {
                log().warn({ err, url }, 'High-quality model could not be read; drawing its parts');
                template = null;
            }
            if (models.size >= MAX_MODELS) models.delete(models.keys().next().value!);
            models.set(key, template);
        }
        if (template) ready(template);
    },
};
