import type { DrawingPoint, Projector } from '../geometry';
import { PitchforkVariant, type ForkGeometry } from './PitchforkVariant';

/**
 * An inside pitchfork: the median starts on the middle of the base (p2–p3) and takes its slope from
 * the line that runs from the middle of p1–p2 to p3, drawn along with p1–p2 to show the construction.
 */
export class InsidePitchfork extends PitchforkVariant {
    readonly type = 'insidepitchfork' as const;

    /** Where the slope's line starts: the middle of the back trend line p1–p2. */
    protected medianStart(p0: DrawingPoint, p1: DrawingPoint): DrawingPoint {
        return { time: (p0.time + p1.time) / 2, price: (p0.price + p1.price) / 2 };
    }

    protected override fork(proj: Projector): ForkGeometry | null {
        const g = super.fork(proj);
        if (!g) return null;
        return { ...g, start: [(g.upper[0] + g.lower[0]) / 2, (g.upper[1] + g.lower[1]) / 2], dir: [g.lower[0] - g.start[0], g.lower[1] - g.start[1]] };
    }

    protected override construction(proj: Projector, pts: ReadonlyArray<[number, number]>): Array<readonly [[number, number], [number, number]]> {
        const back = this.px(this.medianStart(this.anchors[0]!, this.anchors[1]!), proj);
        return [...super.construction(proj, pts), ...(back ? [[back, pts[2]!] as const] : [])];
    }
}
