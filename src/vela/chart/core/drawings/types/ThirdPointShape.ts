import { type AnchorSlot } from '../Drawing';
import { aboveMiddle, chordOf, heightOver } from '../chord';
import type { DrawingPoint, Projector } from '../geometry';
import { SegmentDrawing } from './SegmentDrawing';

/**
 * Shared base for the shapes two points lay down and a third one widens (arc, ellipse, rotated
 * rectangle): the third point counts only by its distance from the line through the first two, so
 * it is kept where the shape shows that distance — placed, dragged and drawn there.
 */
export abstract class ThirdPointShape extends SegmentDrawing {
    anchorSchema(): { min: number; max: number; slots: AnchorSlot[] } {
        return { min: 3, max: 3, slots: [{ role: 'p1', free: 'both' }, { role: 'p2', free: 'both' }, { role: 'width', free: 'both' }] };
    }

    protected px(proj: Projector, i: number): [number, number] | null {
        const a = this.anchors[i];
        if (!a) return null;
        const y = proj.yOf(a.price, this.paneId);
        return y == null ? null : [proj.xOf(a.time), y];
    }

    /** Where the third point stands for a shape of that height: over the middle of the line. */
    protected thirdAt(a: readonly [number, number], b: readonly [number, number], height: number): [number, number] {
        const c = chordOf(a, b);
        return c ? aboveMiddle(c, height) : [a[0], a[1]];
    }

    /** Whether the third point follows the shape (false on drawings saved with a free one). */
    protected tied(): boolean {
        return true;
    }

    private settle(p: readonly [number, number], proj: Projector): [number, number] | null {
        const a = this.px(proj, 0);
        const b = this.px(proj, 1);
        const c = a && b ? chordOf(a, b) : null;
        return a && b && c ? this.thirdAt(a, b, heightOver(c, p)) : null;
    }

    override placeAnchor(index: number, point: DrawingPoint, proj: Projector, _preview: boolean): DrawingPoint {
        const y = proj.yOf(point.price, this.paneId);
        const at = index === 2 && this.tied() && y != null ? this.settle([proj.xOf(point.time), y], proj) : null;
        return at ? proj.pxToPoint(at[0], at[1], this.paneId) : point;
    }

    override dragHandlePx(index: number, x: number, y: number, proj: Projector): boolean {
        const at = index === 2 && this.tied() ? this.settle([x, y], proj) : null;
        if (!at) return false;
        this.anchors[2] = proj.pxToPoint(at[0], at[1], this.paneId);
        return true;
    }

    override handlePoints(proj: Projector): Array<[number, number]> {
        const pts = super.handlePoints(proj);
        const at = pts[2] && this.tied() ? this.settle(pts[2], proj) : null;
        if (at) pts[2] = at;
        return pts;
    }

    priceRange(): { min: number; max: number } | null {
        if (this.anchors.length === 0) return null;
        const ps = this.anchors.map((a) => a.price);
        return { min: Math.min(...ps), max: Math.max(...ps) };
    }
}

/** The closed outline through `pts`, as segments. */
export function outline(pts: ReadonlyArray<readonly [number, number]>): Array<[number, number, number, number]> {
    return pts.map((p, i) => {
        const q = pts[(i + 1) % pts.length]!;
        return [p[0], p[1], q[0], q[1]];
    });
}
