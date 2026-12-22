// The pictures and models of the 3D view in the browser: textures drawn on canvases, Studio material
// samples, and high-quality models loaded from their files.

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

import { drawArtwork } from '@/lib/artwork';
import type { HqTemplate, SceneAssets } from '@shared/scene/assets';

/** A small repeatable random number source, so textures look the same every time. */
const seeded = (seed: number) => {
    let s = seed >>> 0 || 1;
    return () => {
        s = (s * 1664525 + 1013904223) >>> 0;
        return s / 2 ** 32;
    };
};

/** A square canvas drawn by `draw`, as a repeating colour texture. */
const canvasTexture = (px: number, draw: (g: CanvasRenderingContext2D) => void, color = true) => {
    const canvas = document.createElement('canvas');
    canvas.width = px;
    canvas.height = px;
    const g = canvas.getContext('2d');
    if (g) draw(g);
    const texture = new THREE.CanvasTexture(canvas);
    if (color) texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.anisotropy = 4;
    return texture;
};

/** Grass: a mid green speckled with blades of lighter and darker greens. */
const drawGrass = (g: CanvasRenderingContext2D) => {
    const px = g.canvas.width;
    g.fillStyle = '#7da35a';
    g.fillRect(0, 0, px, px);
    const rnd = seeded(7);
    const greens = ['#6f9850', '#8db466', '#5f8a44', '#97bd6f', '#76a052'];
    // Soft patches first, so the lawn is not one flat colour…
    for (let i = 0; i < 40; i++) {
        g.fillStyle = `${greens[i % greens.length]}22`;
        const r = px * (0.05 + rnd() * 0.1);
        const x = rnd() * px;
        const y = rnd() * px;
        // Drawn on every side it wraps to, so the tile repeats without a seam.
        for (const dx of [-px, 0, px])
            for (const dy of [-px, 0, px]) {
                g.beginPath();
                g.arc(x + dx, y + dy, r, 0, Math.PI * 2);
                g.fill();
            }
    }
    // …then short blades.
    g.lineWidth = 1;
    for (let i = 0; i < px * 9; i++) {
        g.strokeStyle = greens[Math.floor(rnd() * greens.length)]!;
        const x = rnd() * px;
        const y = rnd() * px;
        const a = -Math.PI / 2 + (rnd() - 0.5) * 0.9;
        const l = 1.5 + rnd() * 3;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
        g.stroke();
    }
};

/** The lawn's fade: opaque in the middle, gone at the edge (white is kept, black is not). */
const drawFade = (g: CanvasRenderingContext2D) => {
    const px = g.canvas.width;
    const gradient = g.createRadialGradient(px / 2, px / 2, px * 0.2, px / 2, px / 2, px / 2);
    gradient.addColorStop(0, '#ffffff');
    gradient.addColorStop(0.55, '#ffffff');
    gradient.addColorStop(1, '#000000');
    g.fillStyle = gradient;
    g.fillRect(0, 0, px, px);
};

/** Paving: square stone slabs with slightly varied tones and thin joints. One tile is 2 × 2 slabs. */
const drawPaving = (g: CanvasRenderingContext2D) => {
    const px = g.canvas.width;
    const slab = px / 2;
    const rnd = seeded(3);
    g.fillStyle = '#b5aea3';
    g.fillRect(0, 0, px, px);
    for (let i = 0; i < 2; i++)
        for (let j = 0; j < 2; j++) {
            const tone = 200 + Math.floor(rnd() * 14);
            g.fillStyle = `rgb(${tone}, ${tone - 5}, ${tone - 12})`;
            g.fillRect(i * slab + 1.5, j * slab + 1.5, slab - 3, slab - 3);
        }
};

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

const loader = new THREE.TextureLoader();

export const browserAssets: SceneAssets = {
    swatch: (url, _color, onLoad) => loader.load(url, onLoad),
    artwork: (id, w, h) => new THREE.CanvasTexture(drawArtwork(id, w, h)),
    outdoor: (kind) =>
        kind === 'grass'
            ? canvasTexture(512, drawGrass)
            : kind === 'fade'
              ? canvasTexture(256, drawFade, false)
              : canvasTexture(256, drawPaving),
    model: (url, _color, ready) => {
        loadHqModel(url).then(ready, (err: unknown) =>
            console.warn('High-quality model failed to load; drawing its parts', url, err),
        );
    },
};
