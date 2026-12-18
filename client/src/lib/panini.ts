// A wide lens without stretched edges, for walking through a plan: the Panini projection, as
// architectural renderings use. A flat (rectilinear) wide lens stretches whatever is near the sides
// of the view; Panini keeps vertical lines straight and upright and squeezes the sides back, so a
// round table at the edge stays round. The scene is drawn as usual into a picture a little wider
// than the view, then laid on the view through the Panini mapping.
//
// Coordinates on the view are in "tan units": at its middle, one unit is as far as one unit away
// straight ahead, as for a flat lens. `strength` is Panini's d: 0 is the flat lens, 1 full Panini.

import * as THREE from 'three';

/** Where a Panini view point at `x` across lies (its horizontal angle's cosine), and how much to scale it into a flat picture. */
const inverse = (x: number, d: number) => {
    const k = (x * x) / ((d + 1) * (d + 1));
    const dscr = k * k * d * d - (k + 1) * (k * d * d - 1);
    const cos = (-k * d + Math.sqrt(dscr)) / (k + 1);
    // A flat picture's point = the Panini point times this (≥ 1, growing towards the sides).
    return (d + cos) / ((d + 1) * cos);
};

/** Half the width of a Panini view that takes in `halfAngle` (rad) to each side. */
export const paniniHalfWidth = (halfAngle: number, d: number) =>
    ((d + 1) * Math.sin(halfAngle)) / (d + Math.cos(halfAngle));

const vertexShader = /* glsl */ `
varying vec2 vUv;
void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

const fragmentShader = /* glsl */ `
uniform sampler2D source;
uniform float strength;
// The view's half width and half height, and how far it is shifted up (all in tan units).
uniform vec3 view;
// The flat picture's left, right, bottom and top (tan units).
uniform vec4 picture;
varying vec2 vUv;
void main() {
    float d = strength;
    vec2 p = vec2((vUv.x * 2.0 - 1.0) * view.x, (vUv.y * 2.0 - 1.0) * view.y + view.z);
    float k = p.x * p.x / ((d + 1.0) * (d + 1.0));
    float dscr = k * k * d * d - (k + 1.0) * (k * d * d - 1.0);
    float c = (-k * d + sqrt(max(dscr, 0.0))) / (k + 1.0);
    vec2 q = p * (d + c) / ((d + 1.0) * c);
    vec2 uv = (q - picture.xz) / (picture.yw - picture.xz);
    gl_FragColor = texture2D(source, clamp(uv, 0.0, 1.0));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
}`;

export type PaniniLens = {
    /**
     * Draws `scene` through the lens onto the screen. `halfAngle` is how far it sees to each side
     * (rad), `minHalfHeight`/`maxHalfHeight` bound its height (tan units) for very wide or tall
     * views, and `shift` moves the view up (tan units) to look up without tilting the camera.
     */
    render: (
        gl: THREE.WebGLRenderer,
        scene: THREE.Scene,
        camera: THREE.PerspectiveCamera,
        options: { halfAngle: number; minHalfHeight: number; maxHalfHeight: number; shift: number; maxShift: number },
    ) => void;
    dispose: () => void;
};

export const createPaniniLens = (strength: number): PaniniLens => {
    const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
    const material = new THREE.ShaderMaterial({
        uniforms: {
            source: { value: target.texture },
            strength: { value: strength },
            view: { value: new THREE.Vector3() },
            picture: { value: new THREE.Vector4() },
        },
        vertexShader,
        fragmentShader,
        depthTest: false,
        depthWrite: false,
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
    quad.frustumCulled = false;
    const screen = new THREE.Scene();
    screen.add(quad);
    const screenCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const size = new THREE.Vector2();

    return {
        render: (gl, scene, camera, { halfAngle, minHalfHeight, maxHalfHeight, shift, maxShift }) => {
            gl.getDrawingBufferSize(size);
            const aspect = size.x / Math.max(size.y, 1);
            // The same sweep across in any shape of view, its height kept within bounds.
            let halfWidth = paniniHalfWidth(halfAngle, strength);
            const halfHeight = Math.min(Math.max(halfWidth / aspect, minHalfHeight), maxHalfHeight);
            halfWidth = halfHeight * aspect;
            // The flat picture that holds all the view needs: wider than it, and taller towards the sides.
            const grow = inverse(halfWidth, strength);
            const reach = (y: number, outwards: boolean) => (outwards ? y * grow : y);
            const top = reach(shift + halfHeight, shift + halfHeight > 0);
            const bottom = reach(shift - halfHeight, shift - halfHeight < 0);
            const right = halfWidth * grow;

            // As sharp as the screen in the middle; sized for the tallest it gets, so looking up never reallocates.
            const perUnit = size.y / (2 * halfHeight);
            const tallest = Math.max(2 * halfHeight * grow, (maxShift + halfHeight) * grow - (maxShift - halfHeight));
            const max = gl.capabilities.maxTextureSize;
            const width = Math.min(Math.ceil(2 * right * perUnit), max);
            const height = Math.min(Math.ceil(tallest * perUnit), max);
            if (target.width !== width || target.height !== height) target.setSize(width, height);

            const near = camera.near;
            camera.projectionMatrix.makePerspective(
                -right * near,
                right * near,
                top * near,
                bottom * near,
                near,
                camera.far,
            );
            camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();

            material.uniforms.view.value.set(halfWidth, halfHeight, shift);
            material.uniforms.picture.value.set(-right, right, bottom, top);

            gl.setRenderTarget(target);
            gl.clear();
            gl.render(scene, camera);
            gl.setRenderTarget(null);
            gl.render(screen, screenCamera);
        },
        dispose: () => {
            target.dispose();
            material.dispose();
            quad.geometry.dispose();
        },
    };
};
