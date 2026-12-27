import { type AnchorSlot } from '../Drawing';
import { aboveMiddle, chordOf } from '../chord';
import type { DrawingPoint, Projector, SegmentGeometry } from '../geometry';
import type { SettingsSchema } from '../schema';
import { LINE_FIELDS, FILL_FIELDS, TEXT_FIELDS } from '../schema';
import { SegmentDrawing } from './SegmentDrawing';

const CURVE_SAMPLES = 40;
/** How far a fresh curve's control point stands from its chord, as a share of the chord. */
const FRESH_BEND = 0.29;

/**
 * A quadratic Bézier curve. Two clicks set its on-curve ends; it starts with a gentle bend, and
 * the handle in its middle bends it further. The third anchor is the off-curve control point.
 * Sampled in pixel space, so it restretches with the endpoints on zoom.
 */
export class Curve extends SegmentDrawing {
    readonly type = 'curve' as const;

    anchorSchema(): { min: number; max: number; slots: AnchorSlot[] } {
        return { min: 2, max: 2, slots: [{ role: 'p1', free: 'both' }, { role: 'p2', free: 'both' }, { role: 'control', free: 'both' }] };
    }

    private px(proj: Projector, i: number): [number, number] | null {
        const a = this.anchors[i];
        if (!a) return null;
        const y = proj.yOf(a.price, this.paneId);
        return y == null ? null : [proj.xOf(a.time), y];
    }

    private freshControl(proj: Projector): [number, number] | null {
        const a = this.px(proj, 0);
        const b = this.px(proj, 1);
        const c = a && b ? chordOf(a, b) : null;
        if (!c) return null;
        return aboveMiddle(c, c.len * FRESH_BEND * (c.ny < 0 ? -1 : 1)); // bends down, as a hanging line does
    }

    override onPlaced(proj: Projector): void {
        const at = this.freshControl(proj);
        if (at && this.anchors.length === 2) this.anchors.push(proj.pxToPoint(at[0], at[1], this.paneId));
    }

    /** The bend handle sits on the curve's own middle, not on the control point. */
    override handlePoints(proj: Projector): Array<[number, number]> {
        const pts = super.handlePoints(proj);
        const [a, b, c] = pts;
        if (a && b && c) pts[2] = [(a[0] + b[0]) / 4 + c[0] / 2, (a[1] + b[1]) / 4 + c[1] / 2];
        return pts;
    }

    override dragHandlePx(index: number, x: number, y: number, proj: Projector): boolean {
        const a = this.px(proj, 0);
        const b = this.px(proj, 1);
        if (index !== 2 || !a || !b) return false;
        this.anchors[2] = proj.pxToPoint(2 * x - (a[0] + b[0]) / 2, 2 * y - (a[1] + b[1]) / 2, this.paneId);
        return true;
    }

    /** Moving an end carries the control point along, so the bend keeps its shape. */
    override dragHandle(index: number, pt: DrawingPoint): void {
        const a = this.anchors[index];
        const c = this.anchors[2];
        if (a && c && index < 2) {
            c.time += (pt.time - a.time) / 2;
            c.price += (pt.price - a.price) / 2;
        }
        super.dragHandle(index, pt);
    }

    geometry(proj: Projector): SegmentGeometry | null {
        const P0 = this.px(proj, 0); // start (on-curve)
        const P2 = this.px(proj, 1); // end (on-curve)
        if (!P0 || !P2) return null;
        const C = this.px(proj, 2) ?? this.freshControl(proj);
        if (!C) return { segments: [[P0[0], P0[1], P2[0], P2[1]]], fill: null };
        const pts: Array<[number, number]> = [];
        for (let i = 0; i <= CURVE_SAMPLES; i += 1) {
            const t = i / CURVE_SAMPLES;
            const u = 1 - t;
            pts.push([u * u * P0[0] + 2 * u * t * C[0] + t * t * P2[0], u * u * P0[1] + 2 * u * t * C[1] + t * t * P2[1]]);
        }
        // The curve↔chord lens is only painted when a fill color is set.
        return { segments: pts.slice(1).map((p, i) => [pts[i]![0], pts[i]![1], p[0], p[1]]), fill: pts };
    }

    priceRange(): { min: number; max: number } | null {
        if (this.anchors.length === 0) return null;
        const ps = this.anchors.map((a) => a.price);
        return { min: Math.min(...ps), max: Math.max(...ps) };
    }

    schema(): SettingsSchema {
        return { fields: [...LINE_FIELDS, ...FILL_FIELDS, ...TEXT_FIELDS] };
    }
}
