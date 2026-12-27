import { msg } from '../../i18n/message';
import type { MessageLike } from '../../i18n/types';
import { Drawing, type AnchorSlot } from '../Drawing';
import type { Projector } from '../geometry';
import { handleAt, pointInBox } from '../hittest';
import { textBlock } from '../textBlock';

/**
 * A one-anchor, price-pinned label — the shared base for plain Text, a Note plate, and a Price
 * Label tag. Subclasses supply `type`, `schema()`, an optional `defaultLabel()`, and
 * (when they paint a body) a painter branch; the anchor geometry, hit-test, handle, bounds, and
 * price range are all common.
 */
export abstract class PinnedLabel extends Drawing {
    /** The placeholder text when no text has been entered yet. */
    protected defaultLabel(): MessageLike {
        return msg('drawing.text.placeholder', 'Text');
    }

    override placeholderText(): MessageLike | null {
        return this.defaultLabel();
    }

    anchorSchema(): { min: number; max: number; slots: AnchorSlot[] } {
        return { min: 1, max: 1, slots: [{ role: 'p', free: 'both' }] };
    }

    /** Pixel box of the label. */
    box(proj: Projector): { x: number; y: number; w: number; h: number } | null {
        const a = this.anchors[0];
        const y = a ? proj.yOf(a.price, this.paneId) : null;
        if (!a || y == null) return null;
        const b = textBlock(this.text, this.defaultLabel(), proj);
        return { x: proj.xOf(a.time), y, w: b.tw + 4, h: b.th + 4 };
    }

    hitTest(px: number, py: number, proj: Projector, _tol: number): boolean {
        const b = this.box(proj);
        return b != null && pointInBox(px, py, b.x, b.y, b.x + b.w, b.y + b.h);
    }

    handlePoints(proj: Projector): Array<[number, number]> {
        const a = this.anchors[0];
        const y = a ? proj.yOf(a.price, this.paneId) : null;
        return a && y != null ? [[proj.xOf(a.time), y]] : [];
    }

    hitHandle(px: number, py: number, proj: Projector, tol: number): number {
        return handleAt(px, py, this.handlePoints(proj), tol + 3);
    }

    bounds(proj: Projector): { x: number; y: number; w: number; h: number } | null {
        return this.box(proj);
    }

    priceRange(): { min: number; max: number } | null {
        const a = this.anchors[0];
        return a ? { min: a.price, max: a.price } : null;
    }
}
