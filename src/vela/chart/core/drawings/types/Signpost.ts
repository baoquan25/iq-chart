import type { Projector } from '../geometry';
import { ADD_TEXT, plateSize } from '../textBlock';
import { CalloutBase } from './CalloutBase';

/**
 * A signpost: a sign plate over (or under) a bar, on a pole that reaches the bar's range. One click
 * sets the plate; the pole finds the bar. (Drawings saved with a base and a sign keep both.)
 */
export class Signpost extends CalloutBase {
    readonly type = 'signpost' as const;

    override pinned(): boolean {
        return this.anchors.length < 2;
    }

    /** The y the pole reaches: the near end of the bar the sign stands on. */
    private barEdge(proj: Projector): number | null {
        const a = this.anchors[0];
        const p = this.px(proj, 0);
        if (!a || !p) return null;
        const half = (proj.barMs ?? 0) / 2;
        const bar = proj.barsInRange?.(a.time - half, a.time + half)[0];
        if (!bar) return null;
        const high = proj.yOf(bar.high, this.paneId);
        const low = proj.yOf(bar.low, this.paneId);
        if (high == null || low == null) return null;
        return Math.abs(p[1] - high) <= Math.abs(p[1] - low) ? high : low;
    }

    override points(proj: Projector): [[number, number], [number, number]] | null {
        if (!this.pinned()) return super.points(proj);
        const p = this.px(proj, 0);
        return p ? [[p[0], this.barEdge(proj) ?? p[1]], p] : null;
    }

    /** The plate hangs on its point toward the bar, as a flag does on its pole's top. */
    override box(proj: Projector): { x: number; y: number; w: number; h: number } | null {
        if (!this.pinned()) return super.box(proj);
        const p = this.px(proj, 0);
        if (!p) return null;
        const { w, h } = plateSize(this.text, ADD_TEXT, proj);
        const edge = this.barEdge(proj);
        return { x: p[0] - w / 2, y: edge != null && edge < p[1] ? p[1] - h : p[1], w, h };
    }
}
