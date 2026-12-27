import type { MessageLike } from '../../i18n/types';
import type { Projector } from '../geometry';
import type { SettingsSchema } from '../schema';
import { LINE_FIELDS, FILL_FIELDS, TEXT_FIELDS } from '../schema';
import { plateSize } from '../textBlock';
import { CalloutBase } from './CalloutBase';

/**
 * A note pinned to a price/bar: a draggable box (anchor[1]) joined to the pinned point (anchor[0])
 * by a leader, displaying the AUTO-formatted price of the pinned point (not free text) —
 * label a level, then drag the readout clear of the candles.
 */
export class PriceNote extends CalloutBase {
    readonly type = 'pricenote' as const;

    override placeholderText(): MessageLike | null {
        return null; // no free text — the painter renders the pinned price
    }

    /** The box starts where the leader ends and runs on, away from the pinned point. `w` is the
     *  painted width when it is known. */
    override box(proj: Projector, w?: number): { x: number; y: number; w: number; h: number } | null {
        const p = this.points(proj);
        if (!p) return null;
        const value = (this.anchors[0]?.price ?? 0).toFixed(2);
        const size = plateSize({ ...this.text!, value }, value, proj);
        const width = w ?? size.w;
        const [t, c] = p;
        return { x: c[0] >= t[0] ? c[0] : c[0] - width, y: c[1] - size.h / 2, w: width, h: size.h };
    }

    /** Both ends of the leader move. */
    override handlePoints(proj: Projector): Array<[number, number]> {
        return this.points(proj) ?? super.handlePoints(proj);
    }

    /** The label is the auto price, so expose only styling — not a `text.value` field. */
    override schema(): SettingsSchema {
        return { fields: [...LINE_FIELDS, ...FILL_FIELDS, ...TEXT_FIELDS.filter((f) => f.path !== 'text.value')] };
    }
}
