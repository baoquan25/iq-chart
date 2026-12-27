import type { SerializedDrawing } from '../Drawing';
import { chordOf, heightOver } from '../chord';
import type { Projector, SegmentGeometry } from '../geometry';
import type { SettingsSchema } from '../schema';
import { FILL_FIELDS, TEXT_FIELDS, BORDER_FIELDS } from '../schema';
import { outline, ThirdPointShape } from './ThirdPointShape';

/**
 * A rectangle at any angle: p1→p2 is its middle line, from side to side, and p3 sets how far it
 * reaches to each side of it. Drawings saved before that grew to p3's side only, from a p1→p2 that
 * was their edge, and still do. The corners are constructed in pixel space each frame (so the
 * figure shears with the x/y scale, like every data-space drawing).
 */
export class RotatedRect extends ThirdPointShape {
    readonly type = 'rotatedrect' as const;
    private readonly centered: boolean;

    constructor(init: Partial<SerializedDrawing> & { paneId: string }) {
        super(init);
        this.centered = init.props?.centered === undefined ? this.anchors.length < 3 : init.props.centered === true;
    }

    protected override tied(): boolean {
        return this.centered;
    }

    /** The third point stands on the corner beside p2. */
    protected override thirdAt(a: readonly [number, number], b: readonly [number, number], height: number): [number, number] {
        const c = chordOf(a, b);
        return c ? [b[0] + c.nx * height, b[1] + c.ny * height] : [b[0], b[1]];
    }

    geometry(proj: Projector): SegmentGeometry | null {
        const A = this.px(proj, 0);
        const B = this.px(proj, 1);
        if (!A || !B) return null;
        const W = this.px(proj, 2);
        const c = chordOf(A, B);
        if (!W || !c) return { segments: [[A[0], A[1], B[0], B[1]]], fill: null }; // middle line only (placing)
        const h = heightOver(c, W);
        const ox = c.nx * h;
        const oy = c.ny * h;
        const k = this.centered ? 1 : 0;
        const corners: Array<[number, number]> = [
            [A[0] - ox * k, A[1] - oy * k],
            [B[0] - ox * k, B[1] - oy * k],
            [B[0] + ox, B[1] + oy],
            [A[0] + ox, A[1] + oy],
        ];
        return { segments: outline(corners), fill: corners };
    }

    schema(): SettingsSchema {
        return { fields: [...BORDER_FIELDS, ...FILL_FIELDS, ...TEXT_FIELDS] };
    }

    protected override writeProps(): Record<string, unknown> {
        return { centered: this.centered };
    }
}
