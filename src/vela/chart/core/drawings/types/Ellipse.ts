import type { AnchorSlot, SerializedDrawing } from '../Drawing';
import { chordOf, heightOver } from '../chord';
import type { Projector, SegmentGeometry } from '../geometry';
import type { SettingsSchema } from '../schema';
import { LINE_FIELDS, FILL_FIELDS, TEXT_FIELDS } from '../schema';
import { outline, ThirdPointShape } from './ThirdPointShape';

const PERIM_SAMPLES = 72;

/**
 * An ellipse at any angle: the first two points are the ends of one axis, the third sets the half
 * width across it. Drawings saved with two points alone are the ones inscribed in the box between
 * them, and stay that.
 */
export class Ellipse extends ThirdPointShape {
    readonly type = 'ellipse' as const;
    private readonly boxed: boolean;

    constructor(init: Partial<SerializedDrawing> & { paneId: string }) {
        super(init);
        this.boxed = init.props?.boxed === undefined ? this.anchors.length === 2 : init.props.boxed === true;
    }

    override anchorSchema(): { min: number; max: number; slots: AnchorSlot[] } {
        const s = super.anchorSchema();
        return this.boxed ? { min: 2, max: 2, slots: s.slots.slice(0, 2) } : s;
    }

    geometry(proj: Projector): SegmentGeometry | null {
        const A = this.px(proj, 0);
        const B = this.px(proj, 1);
        if (!A || !B) return null;
        const W = this.px(proj, 2);
        const c = chordOf(A, B);
        const pts: Array<[number, number]> = [];
        if (!c || (!W && !this.boxed)) return { segments: [[A[0], A[1], B[0], B[1]]], fill: null }; // axis only (placing)
        const half = W ? heightOver(c, W) : 0;
        // The two half axes as vectors: along the chord and across it, or the box's own sides.
        const u: [number, number] = this.boxed ? [(B[0] - A[0]) / 2, 0] : [(B[0] - A[0]) / 2, (B[1] - A[1]) / 2];
        const v: [number, number] = this.boxed ? [0, (B[1] - A[1]) / 2] : [c.nx * half, c.ny * half];
        for (let i = 0; i < PERIM_SAMPLES; i += 1) {
            const t = (i / PERIM_SAMPLES) * Math.PI * 2;
            pts.push([c.mx + u[0] * Math.cos(t) + v[0] * Math.sin(t), c.my + u[1] * Math.cos(t) + v[1] * Math.sin(t)]);
        }
        return { segments: outline(pts), fill: pts };
    }

    schema(): SettingsSchema {
        return { fields: [...LINE_FIELDS, ...FILL_FIELDS, ...TEXT_FIELDS] };
    }

    protected override writeProps(): Record<string, unknown> {
        return { boxed: this.boxed };
    }
}
