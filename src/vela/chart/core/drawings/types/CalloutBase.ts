import type { MessageLike } from '../../i18n/types';
import { Drawing, type AnchorSlot, type SerializedDrawing } from '../Drawing';
import type { DrawingPoint, Projector } from '../geometry';
import type { SettingsSchema } from '../schema';
import { LINE_FIELDS, FILL_FIELDS, TEXT_FIELDS } from '../schema';
import { defaultText } from '../style';
import { ADD_TEXT, plateSize } from '../textBlock';
import { distToSegment, pointInBox, handleAt } from '../hittest';

/**
 * Shared rig for the pinned-box annotations — a text box (anchor[1]) tied to a target point
 * (anchor[0]): Callout (speech bubble), Comment (rounded balloon), Price Note (leader + box),
 * Signpost (pole + plate). The geometry, hit-test, the pin-the-target body drag, and the schema are
 * common; subclasses set `type` and differ in where the box stands and in the painter.
 *
 * Comment and Signpost take one click, their box standing at the point itself; the ones saved with
 * a target and a box of their own keep both.
 */
export abstract class CalloutBase extends Drawing {
    constructor(init: Partial<SerializedDrawing> & { paneId: string }) {
        super(init);
        // No color seed: the interactive creation path fixes a contrast ink on the
        // fresh drawing; until then the painter auto-contrasts (`undefined` semantics).
        if (!this.text) this.text = defaultText();
    }

    override placeholderText(): MessageLike | null {
        return ADD_TEXT;
    }

    /** Whether the box stands at the one point there is. */
    pinned(): boolean {
        return false;
    }

    anchorSchema(): { min: number; max: number; slots: AnchorSlot[] } {
        if (this.pinned()) return { min: 1, max: 1, slots: [{ role: 'p', free: 'both' }] };
        // click the target (the pointer), move to position the box, click again to place it (default
        // 'click' placement) — so the box follows the cursor between the two clicks.
        return { min: 2, max: 2, slots: [{ role: 'target', free: 'both' }, { role: 'box', free: 'both' }] };
    }

    protected px(proj: Projector, i: number): [number, number] | null {
        const a = this.anchors[i];
        const y = a ? proj.yOf(a.price, this.paneId) : null;
        return a && y != null ? [proj.xOf(a.time), y] : null;
    }

    /** The text box on screen: centered on the box anchor. */
    box(proj: Projector): { x: number; y: number; w: number; h: number } | null {
        const c = this.px(proj, 1);
        if (!c) return null;
        const { w, h } = plateSize(this.text, ADD_TEXT, proj);
        return { x: c[0] - w / 2, y: c[1] - h / 2, w, h };
    }

    /** The target tip + box-anchor pixels (drives the painter, hit-test, and the tip handle). */
    points(proj: Projector): [[number, number], [number, number]] | null {
        const t = this.px(proj, 0);
        const c = this.px(proj, 1);
        return t && c ? [t, c] : null;
    }

    hitTest(px: number, py: number, proj: Projector, tol: number): boolean {
        const b = this.box(proj);
        if (b && pointInBox(px, py, b.x, b.y, b.x + b.w, b.y + b.h, tol)) return true; // the box body
        const p = this.points(proj);
        return p != null && distToSegment(px, py, p[0][0], p[0][1], p[1][0], p[1][1]) <= tol; // the tail/leader
    }

    /** Only the pointer tip is a draggable handle — the box is moved by dragging its body, so no
     *  handle dot sits over the text. */
    handlePoints(proj: Projector): Array<[number, number]> {
        const p = this.px(proj, 0);
        return p ? [p] : [];
    }

    hitHandle(px: number, py: number, proj: Projector, tol: number): number {
        return handleAt(px, py, this.handlePoints(proj), tol + 3);
    }

    /** A body drag moves only the box; the pointer tip stays pinned at its target. */
    override translateBody(dt: number, dp: number, orig: DrawingPoint[]): DrawingPoint[] {
        const t = orig[0];
        const b = orig[1];
        if (!t || !b) return orig.map((o) => ({ time: o.time + dt, price: o.price + dp }));
        return [
            { time: t.time, price: t.price },
            { time: b.time + dt, price: b.price + dp },
        ];
    }

    bounds(proj: Projector): { x: number; y: number; w: number; h: number } | null {
        return this.box(proj); // float the settings popup beside the text box
    }

    priceRange(): { min: number; max: number } | null {
        if (this.anchors.length === 0) return null;
        const ps = this.anchors.map((a) => a.price);
        return { min: Math.min(...ps), max: Math.max(...ps) };
    }

    schema(): SettingsSchema {
        return { fields: [...LINE_FIELDS, ...FILL_FIELDS, ...TEXT_FIELDS], textIsContent: true };
    }
}
