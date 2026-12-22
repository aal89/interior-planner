import { type Point, spiralFrame, type Stair, type StairTurn, stairGeometry } from '../../../shared/floor-plan';
import { compassOf } from './planEdits';

const rp = (p: Point) => ({ x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10 });

/** A direction of travel (degrees clockwise from east) as a compass point, or else in degrees clockwise from north. */
const heading = (degrees: number) => {
    const rad = (degrees * Math.PI) / 180;
    return compassOf({ x: Math.cos(rad), y: Math.sin(rad) }) ?? Math.round((((degrees + 90) % 360) + 360) % 360);
};

/** Where one steps onto a stair and off it, and which way, to put its foot and its head at a door or a landing. */
export const stairEnds = (s: Stair) => {
    const { walk } = stairGeometry(s);
    const quarter = (turn: StairTurn) => (turn === 'left' ? -90 : turn === 'right' ? 90 : 0);
    const { spiral } = s;
    return {
        first_step: rp(spiral ? spiralFrame(s, spiral).at(0.5 / s.steps, s.width / 3) : walk[0]!),
        last_step: rp(walk[walk.length - 1]!),
        steps_on_towards: heading(s.angle - quarter(s.bottomTurn)),
        steps_off_towards: heading(
            s.angle + (spiral ? (spiral.winds === 'right' ? spiral.sweep : -spiral.sweep) : quarter(s.topTurn)),
        ),
    };
};
