import type { Projector } from '../geometry';
import type { SettingsSchema } from '../schema';
import { LINE_FIELDS, FILL_FIELDS, TEXT_FIELDS } from '../schema';
import { plateSize } from '../textBlock';
import { PinnedLabel } from './PinnedLabel';

/** How far the tag stands from its point, across and up. */
const TAG_DX = 8;
const TAG_DY = 12;

/**
 * A price tag pinned to a bar/price: the painter auto-renders the anchor's price value (the text is
 * computed, not typed — so it tracks the level), in a tag up and to the right that points at it.
 */
export class PriceLabel extends PinnedLabel {
    readonly type = 'pricelabel' as const;

    /** The tag on screen. `w` is the painted width when it is known. */
    override box(proj: Projector, w?: number): { x: number; y: number; w: number; h: number } | null {
        const a = this.anchors[0];
        const y = a ? proj.yOf(a.price, this.paneId) : null;
        if (!a || y == null) return null;
        const value = a.price.toFixed(2);
        const size = plateSize(this.text ? { ...this.text, value } : undefined, value, proj);
        return { x: proj.xOf(a.time) + TAG_DX, y: y - TAG_DY - size.h, w: w ?? size.w, h: size.h };
    }

    /** The label value is auto (the price), so expose only styling — not a `text.value` field. */
    schema(): SettingsSchema {
        return { fields: [...LINE_FIELDS, ...FILL_FIELDS, ...TEXT_FIELDS.filter((f) => f.path !== 'text.value')] };
    }
}
