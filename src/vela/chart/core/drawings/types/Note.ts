import { msg } from '../../i18n/message';
import type { MessageLike } from '../../i18n/types';
import { type SerializedDrawing } from '../Drawing';
import type { Projector } from '../geometry';
import { pointInBox } from '../hittest';
import type { SettingsSchema } from '../schema';
import { LINE_FIELDS, FILL_FIELDS, TEXT_FIELDS } from '../schema';
import { defaultText } from '../style';
import { ADD_TEXT, plateSize } from '../textBlock';
import { PinnedLabel } from './PinnedLabel';

/** The map pin's size, its tip on the anchor. */
export const PIN_W = 20;
export const PIN_H = 26;
const PIN_GAP = 10;
const NOTE_MIN_W = 150;

/**
 * A note: a map pin on a price/bar that opens into its text when it is pointed at or selected.
 * Notes saved before the pin are the text itself on a plate at the point, and stay that.
 */
export class Note extends PinnedLabel {
    readonly type: 'note' | 'anchorednote' = 'note';
    /** A pin that opens; off, the text on a plate. */
    declare asPin: boolean;
    /** Keep the text open all the time. */
    declare showText: boolean;

    constructor(init: Partial<SerializedDrawing> & { paneId: string }) {
        super(init);
        // A drawing that comes with an id and no flag was saved before the pin.
        if (this.asPin === undefined) this.asPin = init.id === undefined;
        if (this.showText === undefined) this.showText = false;
        // No color seed: the interactive creation path fixes a contrast ink on the
        // fresh drawing; until then the painter auto-contrasts (`undefined` semantics).
        if (!this.text) this.text = defaultText();
    }

    override placeholderText(): MessageLike | null {
        return ADD_TEXT;
    }

    /** The text's plate: over the pin, or at the point for a plain plate. */
    override box(proj: Projector): { x: number; y: number; w: number; h: number } | null {
        const p = this.handlePoints(proj)[0];
        if (!p) return null;
        const { w, h } = plateSize(this.text, ADD_TEXT, proj);
        if (!this.asPin) return { x: p[0], y: p[1], w, h };
        const width = Math.max(NOTE_MIN_W, w);
        return { x: p[0] - width / 2, y: p[1] - PIN_H - PIN_GAP - h, w: width, h };
    }

    private pinBox(proj: Projector): { x: number; y: number; w: number; h: number } | null {
        const p = this.handlePoints(proj)[0];
        return p ? { x: p[0] - PIN_W / 2, y: p[1] - PIN_H, w: PIN_W, h: PIN_H } : null;
    }

    override hitTest(px: number, py: number, proj: Projector, tol: number): boolean {
        if (!this.asPin) return super.hitTest(px, py, proj, tol);
        const b = this.pinBox(proj);
        if (b && pointInBox(px, py, b.x, b.y, b.x + b.w, b.y + b.h, tol)) return true;
        return this.showText && super.hitTest(px, py, proj, tol);
    }

    override bounds(proj: Projector): { x: number; y: number; w: number; h: number } | null {
        return this.asPin ? this.pinBox(proj) : super.bounds(proj);
    }

    schema(): SettingsSchema {
        return {
            fields: [
                { path: 'asPin', label: msg('drawing.note.asPin', 'Map pin'), kind: 'boolean', group: 'behavior' },
                { path: 'showText', label: msg('drawing.note.showText', 'Always show text'), kind: 'boolean', group: 'behavior' },
                ...LINE_FIELDS,
                ...FILL_FIELDS,
                ...TEXT_FIELDS,
            ],
            textIsContent: true,
        };
    }

    protected override writeProps(): Record<string, unknown> | undefined {
        return { asPin: this.asPin, showText: this.showText };
    }

    protected override readProps(props: Record<string, unknown>): void {
        if (typeof props.asPin === 'boolean') this.asPin = props.asPin;
        if (typeof props.showText === 'boolean') this.showText = props.showText;
    }
}
