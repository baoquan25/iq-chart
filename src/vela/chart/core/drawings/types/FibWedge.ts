import { type AnchorSlot } from '../Drawing';
import type { DrawingPoint, Projector } from '../geometry';
import { GUIDE_COLOR, type FibGuide, type FibLevel } from './FibRatios';
import { RadialFib, type RadialGeom } from './RadialFib';
import { fibLevels } from '../levelPalette';

const WEDGE_LEVELS = fibLevels([0.236, 0.382, 0.5, 0.618, 0.786, 1]);

/**
 * A Fibonacci wedge: an apex (p1) with a base radius `R0 = |p2 − p1|` and an angular sweep between
 * the two sides p1→p2 and p1→p3 (p3 contributes only its angle). Each level is a circular arc of
 * radius `R0 · ratio` spanning the (minor) wedge angle.
 */
export class FibWedge extends RadialFib {
    readonly type = 'fibwedge' as const;

    defaultLevels(): readonly FibLevel[] {
        return WEDGE_LEVELS;
    }

    override anchorSchema(): { min: number; max: number; slots: AnchorSlot[] } {
        return { min: 3, max: 3, slots: [{ role: 'apex', free: 'both' }, { role: 'radius', free: 'both' }, { role: 'angle', free: 'both' }] };
    }

    private px(proj: Projector, i: number): [number, number] | null {
        const a = this.anchors[i];
        if (!a) return null;
        const y = proj.yOf(a.price, this.paneId);
        return y == null ? null : [proj.xOf(a.time), y];
    }

    radial(proj: Projector): RadialGeom | null {
        const p0 = this.px(proj, 0);
        const p1 = this.px(proj, 1);
        const p2 = this.px(proj, 2);
        if (!p0 || !p1 || !p2) return null;
        const R0 = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
        if (R0 < 1) return null;
        const angle1 = Math.atan2(p1[1] - p0[1], p1[0] - p0[0]);
        const angle2 = Math.atan2(p2[1] - p0[1], p2[0] - p0[0]);
        let lo = Math.min(angle1, angle2);
        let hi = Math.max(angle1, angle2);
        if (hi - lo > Math.PI) [lo, hi] = [hi, lo + Math.PI * 2]; // take the minor (wedge) sweep
        return { cx: p0[0], cy: p0[1], R0, a0: lo, a1: hi };
    }

    /** The third point only turns the far side: it stays on the circle the second one sets. */
    override placeAnchor(index: number, point: DrawingPoint, proj: Projector, _preview: boolean): DrawingPoint {
        return index === 2 ? this.onCircle(point, proj) : point;
    }

    override dragHandlePx(index: number, x: number, y: number, proj: Projector): boolean {
        if (index !== 2 || !this.anchors[2]) return false;
        this.anchors[2] = this.onCircle(proj.pxToPoint(x, y, this.paneId), proj);
        return true;
    }

    override handlePoints(proj: Projector): Array<[number, number]> {
        const pts = super.handlePoints(proj);
        const far = this.guides(proj)[1];
        if (pts.length === 3 && far) pts[2] = [far.x2, far.y2];
        return pts;
    }

    private onCircle(point: DrawingPoint, proj: Projector): DrawingPoint {
        const c = this.px(proj, 0);
        const r = this.px(proj, 1);
        const y = proj.yOf(point.price, this.paneId);
        if (!c || !r || y == null) return point;
        const dx = proj.xOf(point.time) - c[0];
        const dy = y - c[1];
        const len = Math.hypot(dx, dy);
        if (len < 1) return point;
        const k = Math.hypot(r[0] - c[0], r[1] - c[1]) / len;
        return proj.pxToPoint(c[0] + dx * k, c[1] + dy * k, this.paneId);
    }

    /** The wedge's two sides, at the same length (the third point gives its side's angle alone). */
    override guides(proj: Projector): FibGuide[] {
        const p0 = this.px(proj, 0);
        const p1 = this.px(proj, 1);
        if (!p0 || !p1) return [];
        const side = (x2: number, y2: number): FibGuide => ({ x1: p0[0], y1: p0[1], x2, y2, color: GUIDE_COLOR });
        const out = [side(p1[0], p1[1])];
        const p2 = this.px(proj, 2);
        const len = p2 ? Math.hypot(p2[0] - p0[0], p2[1] - p0[1]) : 0;
        if (p2 && len > 1e-6) {
            const k = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) / len;
            out.push(side(p0[0] + (p2[0] - p0[0]) * k, p0[1] + (p2[1] - p0[1]) * k));
        }
        return out;
    }
}
