import type { Projector } from '../geometry';
import type { FibLevel } from './FibRatios';
import { RadialFib, type RadialGeom } from './RadialFib';
import { fibLevels, LEVEL_BLUE, LEVEL_GREEN, LEVEL_PINK, LEVEL_RED, LEVEL_TEAL } from '../levelPalette';

const ARC_LEVELS = fibLevels([
    0.236,
    0.382,
    { ratio: 0.5, color: LEVEL_TEAL },
    { ratio: 0.618, color: LEVEL_GREEN },
    0.786,
    1,
    { ratio: 1.618, color: LEVEL_BLUE },
    { ratio: 2.618, color: LEVEL_PINK },
    { ratio: 3.618, color: LEVEL_BLUE },
    { ratio: 4.236, color: LEVEL_PINK },
    { ratio: 4.618, color: LEVEL_RED },
]);

/**
 * Fibonacci speed/resistance arcs: concentric half circles around the first anchor, at radii
 * `R0 · ratio` where `R0 = |p2 − p1|`. They open up when the trend rises and down when it falls.
 */
export class FibArcs extends RadialFib {
    readonly type = 'fibarcs' as const;

    defaultLevels(): readonly FibLevel[] {
        return ARC_LEVELS;
    }

    protected override hasTrend(): boolean {
        return true;
    }

    radial(proj: Projector): RadialGeom | null {
        const [c, e] = this.handlePoints(proj);
        if (!c || !e) return null;
        const a0 = e[1] <= c[1] ? Math.PI : 0; // the half of the circle the trend points into
        return { cx: c[0], cy: c[1], R0: Math.hypot(e[0] - c[0], e[1] - c[1]), a0, a1: a0 + Math.PI };
    }
}
