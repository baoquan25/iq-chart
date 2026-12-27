import type { Projector } from '../geometry';
import type { FibEntryLine } from './FibRatios';
import { GANN_UNITS, GannSquare } from './GannSquare';

/**
 * The Gann square drawn as a square on the screen: the distance from the origin to the second
 * point is one unit, so the first arc runs through that point, and the 1x1 angle stays at 45°.
 * (Drawings saved before the grid counted in units keep the box between their two points.)
 */
export class GannFixed extends GannSquare {
    override readonly type = 'gannfixed' as const;

    protected override side(proj: Projector): { ox: number; oy: number; bx: number; py: number } | null {
        const s = super.side(proj);
        if (!s || !this.inUnits()) return s;
        const side = Math.hypot(s.bx, s.py) * GANN_UNITS;
        return { ...s, bx: s.bx >= 0 ? side : -side, py: s.py > 0 ? side : -side };
    }

    protected override readouts(): FibEntryLine[] {
        return [];
    }

    override timeExtent(): { min: number; max: number } | null {
        return null; // the square runs well past its two points → never time-cull
    }
}
