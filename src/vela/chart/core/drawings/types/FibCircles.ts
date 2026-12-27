import type { SerializedDrawing } from '../Drawing';
import type { Projector } from '../geometry';
import type { FibLevel } from './FibRatios';
import { RadialFib, type RadialGeom } from './RadialFib';
import { fibLevels, LEVEL_BLUE, LEVEL_PINK, LEVEL_RED } from '../levelPalette';

const CIRCLE_LEVELS = fibLevels([
    0.236,
    0.382,
    0.5,
    0.618,
    0.786,
    1,
    { ratio: 1.618, color: LEVEL_BLUE },
    { ratio: 2.618, color: LEVEL_PINK },
    { ratio: 3.618, color: LEVEL_BLUE },
    { ratio: 4.236, color: LEVEL_PINK },
    { ratio: 4.618, color: LEVEL_RED },
]);

/**
 * Concentric rings at Fibonacci ratios of the box between the two anchors: ring 1 touches the box's
 * sides. Drawings saved before that grew their (round) rings from the first anchor, and still do.
 */
export class FibCircles extends RadialFib {
    readonly type = 'fibcircles' as const;
    /** Rings around the middle of the anchors' box, and not around the first anchor. */
    private declare boxed: boolean;

    constructor(init: Partial<SerializedDrawing> & { paneId: string }) {
        super(init);
        if (this.boxed === undefined) this.boxed = true;
    }

    defaultLevels(): readonly FibLevel[] {
        return CIRCLE_LEVELS;
    }

    protected override hasTrend(): boolean {
        return true;
    }

    radial(proj: Projector): RadialGeom | null {
        const [c, e] = this.handlePoints(proj);
        if (!c || !e) return null;
        const dx = Math.abs(e[0] - c[0]);
        const dy = Math.abs(e[1] - c[1]);
        const sweep = { a0: 0, a1: Math.PI * 2, labelAngle: Math.PI / 2 };
        if (!this.boxed) return { cx: c[0], cy: c[1], R0: Math.hypot(dx, dy), ...sweep };
        return { cx: (c[0] + e[0]) / 2, cy: (c[1] + e[1]) / 2, R0: dx / 2, Ry: dy / 2, ...sweep };
    }

    protected override writeProps(): Record<string, unknown> {
        return { ...super.writeProps(), boxed: this.boxed };
    }

    protected override readProps(props: Record<string, unknown>): void {
        super.readProps(props);
        this.boxed = props.boxed === true;
    }
}
