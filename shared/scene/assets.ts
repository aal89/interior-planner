// What a scene needs that is made differently in the browser and on the server: pictures on surfaces,
// and high-quality models from files. The browser draws canvases and loads files
// (client/src/lib/scene-assets.ts); the server works out colours itself (server/src/mcp/sceneAssets.ts).

import type * as THREE from 'three';

/** A high-quality model as loaded: its scene, and its extent (glTF frame: y up, +z its front). */
export type HqTemplate = { scene: THREE.Group; box: THREE.Box3 };

export type SceneAssets = {
    /** A Studio piece's material sample as a picture to tile; `color` is the piece's main colour. */
    swatch: (url: string, color: string, onLoad: () => void) => THREE.Texture;
    /** The artwork of the painting `id`, `w` × `h` cm. */
    artwork: (id: string, w: number, h: number) => THREE.Texture;
    /** The garden's repeating grass and paving, and the lawn's fade from white (kept) to black (gone). */
    outdoor: (kind: 'grass' | 'fade' | 'paving') => THREE.Texture;
    /**
     * Calls `ready` with the model once it is there, right away or later; never when it cannot be
     * loaded. `color` is the piece's main colour.
     */
    model: (url: string, color: string, ready: (template: HqTemplate) => void) => void;
};
