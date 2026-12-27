import { chordOf, heightOver } from '../chord';
import type { Projector, SegmentGeometry } from '../geometry';
import type { SettingsSchema } from '../schema';
import { FILL_FIELDS, TEXT_FIELDS, BORDER_FIELDS } from '../schema';
import { ThirdPointShape } from './ThirdPointShape';

const ARC_SAMPLES = 40;

/**
 * A half-ellipse dome over a base chord (p1→p2); the third point sets how high it bulges, and
 * stands on its top.
 */
export class Arc extends ThirdPointShape {
    readonly type = 'arc' as const;

    geometry(proj: Projector): SegmentGeometry | null {
        const A = this.px(proj, 0);
        const B = this.px(proj, 1);
        if (!A || !B) return null;
        const apex = this.px(proj, 2);
        const c = chordOf(A, B);
        if (!apex || !c) return { segments: [[A[0], A[1], B[0], B[1]]], fill: null }; // chord only (placing)
        const h = heightOver(c, apex);
        const hx = (B[0] - A[0]) / 2; // half-chord vector
        const hy = (B[1] - A[1]) / 2;
        const pts: Array<[number, number]> = [];
        for (let i = 0; i <= ARC_SAMPLES; i += 1) {
            const t = (i / ARC_SAMPLES) * Math.PI; // 0 → π sweeps B → A over the dome
            const cos = Math.cos(t);
            const sin = Math.sin(t);
            pts.push([c.mx + cos * hx + sin * h * c.nx, c.my + cos * hy + sin * h * c.ny]);
        }
        // The chord itself stays open: the dome is the line, the fill closes it.
        return { segments: pts.slice(1).map((p, i) => [pts[i]![0], pts[i]![1], p[0], p[1]]), fill: pts };
    }

    schema(): SettingsSchema {
        return { fields: [...BORDER_FIELDS, ...FILL_FIELDS, ...TEXT_FIELDS] };
    }
}
