import * as THREE from 'three';

import type { Point } from '../floor-plan';

const crossing = (a: Point, b: Point, y: number) => a.x + ((b.x - a.x) * (y - a.y)) / (b.y - a.y);

const inside = (p: Point, poly: Point[]) => {
    let hit = false;
    poly.forEach((b, i) => {
        const a = poly[(i + poly.length - 1) % poly.length]!;
        if (a.y > p.y !== b.y > p.y && p.x < crossing(a, b, p.y)) hit = !hit;
    });
    return hit;
};

const edges = (poly: Point[]) => poly.map((b, i) => [poly[(i + poly.length - 1) % poly.length]!, b] as const);

/** Where two edges cross, or null; parallel ones do not. */
const meet = ([a, b]: readonly [Point, Point], [c, d]: readonly [Point, Point]): Point | null => {
    const [rx, ry, sx, sy] = [b.x - a.x, b.y - a.y, d.x - c.x, d.y - c.y];
    const det = rx * sy - ry * sx;
    if (Math.abs(det) < 1e-9) return null;
    const t = ((c.x - a.x) * sy - (c.y - a.y) * sx) / det;
    const u = ((c.x - a.x) * ry - (c.y - a.y) * rx) / det;
    return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? { x: a.x + rx * t, y: a.y + ry * t } : null;
};

/**
 * A flat sheet lying on the floor: `outline` (plan points) without the `holes`, which may overlap each
 * other (an L-shaped stairwell) or stick out. Its texture is stretched over the outline's bounds.
 */
export const sheet = (outline: Point[], holes: Point[][]): THREE.BufferGeometry => {
    const all = [outline, ...holes];
    const apart = holes.every(
        (hole, i) =>
            hole.every((p) => inside(p, outline)) &&
            all.every(
                (other, k) =>
                    k === i + 1 ||
                    (!edges(hole).some((e) => edges(other).some((o) => meet(e, o))) &&
                        (k === 0 || !hole.some((p) => inside(p, other)))),
            ),
    );
    let geometry: THREE.BufferGeometry;
    if (apart) {
        const flat = (points: Point[]) => points.map((p) => new THREE.Vector2(p.x, -p.y));
        const shape = new THREE.Shape(flat(outline));
        for (const hole of holes) shape.holes.push(new THREE.Path(flat(hole)));
        geometry = new THREE.ShapeGeometry(shape);
        geometry.rotateX(-Math.PI / 2);
    } else {
        // In strips between every height at which an edge starts, ends or crosses another: within one
        // strip no edges cross, so what is left of it are plain trapezoids.
        const lines = all.flatMap(edges);
        const ys = all.flat().map((p) => p.y);
        lines.forEach((a, i) => {
            for (const b of lines.slice(i + 1)) {
                const p = meet(a, b);
                if (p) ys.push(p.y);
            }
        });
        const levels = [...new Set(ys.map((y) => Math.round(y * 1000) / 1000))].sort((a, b) => a - b);
        const positions: number[] = [];
        levels.slice(1).forEach((y1, i) => {
            const y0 = levels[i]!;
            const mid = (y0 + y1) / 2;
            const cuts = lines
                .filter(([a, b]) => a.y > mid !== b.y > mid)
                .map(([a, b]) => ({ x0: crossing(a, b, y0), x1: crossing(a, b, y1), at: crossing(a, b, mid) }))
                .sort((a, b) => a.at - b.at);
            cuts.slice(1).forEach((r, k) => {
                const l = cuts[k]!;
                const p = { x: (l.at + r.at) / 2, y: mid };
                if (r.at - l.at < 0.001 || !inside(p, outline) || holes.some((h) => inside(p, h))) return;
                positions.push(l.x0, 0, y0, l.x1, 0, y1, r.x1, 0, y1, l.x0, 0, y0, r.x1, 0, y1, r.x0, 0, y0);
            });
        });
        geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
        geometry.computeVertexNormals();
    }
    const xs = outline.map((p) => p.x);
    const ys = outline.map((p) => p.y);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const position = geometry.getAttribute('position');
    const uv = new Float32Array(position.count * 2);
    for (let i = 0; i < position.count; i++) {
        uv[i * 2] = (position.getX(i) - x0) / (x1 - x0);
        uv[i * 2 + 1] = (y1 - position.getZ(i)) / (y1 - y0);
    }
    geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    return geometry;
};

export { inside as insidePolygon };
