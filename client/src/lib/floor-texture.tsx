// The floor of the 3D view as one picture: rooms in a pale floor colour and every fill in its colour
// and pattern, drawn with the same SVG patterns as the plan.

import { renderToStaticMarkup } from 'react-dom/server';

import { FloorPatternDef, floorFill } from '@/components/FloorPattern';
import type { FloorPlan, Point } from '@shared/floor-plan';
import { allRooms, type Region, roomAt } from '@shared/rooms';
import { GROUND_COLOR, ROOM_COLOR, TERRACE_JOINT, TERRACE_SLAB, TERRACE_STONE } from '@shared/scene/floor-colors';

/** Texture size limits: sharp enough to show joints, small enough for any graphics card. */
const MAX_PX = 4096;
const MAX_PX_PER_CM = 2;

/**
 * The floor picture covering `min`…`max` (world cm), drawn into a canvas. With `terrace`, what is
 * outside the rooms is paved, for a house standing in its garden.
 */
export const drawFloor = async (
    plan: FloorPlan,
    min: Point,
    max: Point,
    { terrace = false }: { terrace?: boolean } = {},
): Promise<HTMLCanvasElement> => {
    const w = max.x - min.x;
    const h = max.y - min.y;
    const pxPerCm = Math.min(MAX_PX_PER_CM, MAX_PX / Math.max(w, h));
    const width = Math.max(1, Math.round(w * pxPerCm));
    const height = Math.max(1, Math.round(h * pxPerCm));

    const rooms = allRooms(plan.walls)
        .map((room) => roomAt(plan.walls, room.inside))
        .filter((r): r is Region => r !== null && r !== 'open');
    const fills = plan.fills
        .map((f) => ({ f, region: roomAt(plan.walls, f.seed) }))
        .filter((x): x is { f: (typeof x)['f']; region: Region } => x.region !== null && x.region !== 'open');

    const svg = renderToStaticMarkup(
        <svg
            xmlns="http://www.w3.org/2000/svg"
            width={width}
            height={height}
            viewBox={`${min.x} ${min.y} ${w} ${h}`}
            preserveAspectRatio="none"
        >
            <defs>
                {terrace && (
                    <pattern id="terrace" patternUnits="userSpaceOnUse" width={TERRACE_SLAB} height={TERRACE_SLAB}>
                        <rect width={TERRACE_SLAB} height={TERRACE_SLAB} fill={TERRACE_JOINT} />
                        <rect
                            x={0.6}
                            y={0.6}
                            width={TERRACE_SLAB - 1.2}
                            height={TERRACE_SLAB - 1.2}
                            fill={TERRACE_STONE}
                        />
                    </pattern>
                )}
                {fills.map(({ f, region }) => (
                    <FloorPatternDef
                        key={f.id}
                        id={`f${f.id}`}
                        kind={f.pattern}
                        color={f.color}
                        angle={f.patternAngle}
                        origin={region.origin}
                    />
                ))}
            </defs>
            <rect x={min.x} y={min.y} width={w} height={h} fill={terrace ? 'url(#terrace)' : GROUND_COLOR} />
            {rooms.map((r, i) => (
                <path key={`room${i}`} d={r.path} fill={ROOM_COLOR} fillRule="evenodd" />
            ))}
            {fills.map(({ f, region }) => (
                <path key={f.id} d={region.path} fill={floorFill(`f${f.id}`, f.pattern, f.color)} fillRule="evenodd" />
            ))}
        </svg>,
    );

    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    try {
        const image = new Image();
        image.src = url;
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        canvas.getContext('2d')?.drawImage(image, 0, 0, width, height);
        return canvas;
    } finally {
        URL.revokeObjectURL(url);
    }
};
