import { msg } from '../../i18n/message';
import { Drawing, type AnchorSlot, type SerializedDrawing } from '../Drawing';
import type { Projector } from '../geometry';
import type { SettingsField, SettingsSchema } from '../schema';
import { handleAt } from '../hittest';

/** Named sizes drawings saved before sizes were pixels still carry. */
const NAMED_PX: Readonly<Record<string, number>> = { small: 16, normal: 22, large: 32, huge: 44 };

/** The on-screen side of a stamp, in px (constant: a stamp never scales with the zoom). */
export const STAMP_SIZE = { min: 10, max: 600 } as const;

/** The handles of a small stamp stay at least this far apart. */
const HANDLE_SPAN = 34;

const SIZE_FIELD: SettingsField = { path: 'size', label: msg('drawing.stamp.size', 'Size'), kind: 'number', min: STAMP_SIZE.min, max: STAMP_SIZE.max, step: 1, group: 'line' };
const ANGLE_FIELD: SettingsField = { path: 'angle', label: msg('drawing.stamp.angle', 'Angle'), kind: 'number', min: -180, max: 180, step: 1, group: 'line' };

const COLOR_FIELD: SettingsField = { path: 'style.lineColor', label: msg('drawing.stamp.color', 'Color'), kind: 'color', group: 'line' };

/** The side of a new stamp, in px. */
const DEFAULT_SIZE = 40;

/**
 * A one-color icon stamped at one point: a fixed-pixel square centered on the anchor. Dragging a
 * side handle resizes it and dragging the top or bottom one turns it. `glyph` is the icon's code; a
 * drawing saved with a plain character keeps showing it.
 */
export class IconStamp extends Drawing {
    readonly type = 'iconstamp' as const;
    // `declare`, never a plain field: one is (re)initialized after super() and would wipe what
    // readProps() read there. The same holds for every per-type setting in this folder.
    declare glyph: string;
    /** The side of the square, in px. */
    declare size: number;
    /** Clockwise turn, in degrees. */
    declare angle: number;

    constructor(init: Partial<SerializedDrawing> & { paneId: string }) {
        super(init);
        if (!this.glyph) this.glyph = 'f118';
        if (!this.size) this.size = DEFAULT_SIZE;
        if (!this.angle) this.angle = 0;
    }

    /** The on-screen side in px, whatever was typed into the settings. */
    sizePx(): number {
        return Math.min(STAMP_SIZE.max, Math.max(STAMP_SIZE.min, this.size || DEFAULT_SIZE));
    }

    anchorSchema(): { min: number; max: number; slots: AnchorSlot[] } {
        return { min: 1, max: 1, slots: [{ role: 'p', free: 'both' }] };
    }

    /** The anchor pixel (the square is sizePx() wide, centered here). */
    center(proj: Projector): [number, number] | null {
        const a = this.anchors[0];
        if (!a) return null;
        const y = proj.yOf(a.price, this.paneId);
        return y == null ? null : [proj.xOf(a.time), y];
    }

    hitTest(px: number, py: number, proj: Projector, tol: number): boolean {
        const c = this.center(proj);
        if (!c) return false;
        const r = this.sizePx() / 2 + tol;
        const [x, y] = turn(px - c[0], py - c[1], -this.angle);
        return Math.abs(x) <= r && Math.abs(y) <= r;
    }

    /** Right and left resize; bottom and top turn. */
    handlePoints(proj: Projector): Array<[number, number]> {
        const c = this.center(proj);
        if (!c) return [];
        const r = Math.max(HANDLE_SPAN, this.sizePx()) / 2;
        return ([[r, 0], [-r, 0], [0, r], [0, -r]] as const).map(([dx, dy]) => {
            const [x, y] = turn(dx, dy, this.angle);
            return [c[0] + x, c[1] + y];
        });
    }

    hitHandle(px: number, py: number, proj: Projector, tol: number): number {
        return handleAt(px, py, this.handlePoints(proj), tol);
    }

    override dragHandlePx(index: number, x: number, y: number, proj: Projector): boolean {
        const c = this.center(proj);
        if (!c) return true;
        const dx = x - c[0];
        const dy = y - c[1];
        if (index < 2) {
            this.size = Math.round(Math.min(STAMP_SIZE.max, Math.max(STAMP_SIZE.min, Math.hypot(dx, dy) * 2)));
        } else if (Math.hypot(dx, dy) > 2) {
            const at = (Math.atan2(dy, dx) * 180) / Math.PI;
            let angle = Math.round(index === 2 ? at - 90 : at + 90);
            if (angle > 180) angle -= 360;
            if (angle <= -180) angle += 360;
            // A slight magnet at the quarter turns, so a stamp can be put upright again.
            for (const q of [-180, -90, 0, 90, 180]) if (Math.abs(angle - q) <= 3) angle = q;
            this.angle = angle;
        }
        return true;
    }

    bounds(proj: Projector): { x: number; y: number; w: number; h: number } | null {
        const c = this.center(proj);
        if (!c) return null;
        const a = (this.angle * Math.PI) / 180;
        const s = this.sizePx() * (Math.abs(Math.cos(a)) + Math.abs(Math.sin(a)));
        return { x: c[0] - s / 2, y: c[1] - s / 2, w: s, h: s };
    }

    priceRange(): { min: number; max: number } | null {
        const a = this.anchors[0];
        return a ? { min: a.price, max: a.price } : null;
    }

    /** `glyph` is picked on the settings bar. */
    schema(): SettingsSchema {
        return { fields: [{ path: 'glyph', label: msg('drawing.stamp.glyph', 'Icon'), kind: 'stamp', group: 'line' }, COLOR_FIELD, SIZE_FIELD, ANGLE_FIELD] };
    }

    protected override writeProps(): Record<string, unknown> {
        return { glyph: this.glyph, size: this.size, angle: this.angle };
    }

    protected override readProps(props: Record<string, unknown>): void {
        if (typeof props.glyph === 'string' && props.glyph) this.glyph = props.glyph;
        if (typeof props.size === 'string') this.size = NAMED_PX[props.size] ?? NAMED_PX.normal!;
        else if (typeof props.size === 'number' && Number.isFinite(props.size)) this.size = props.size;
        if (typeof props.angle === 'number' && Number.isFinite(props.angle)) this.angle = props.angle;
    }
}

/** (x, y) turned clockwise by `deg` around the origin. */
function turn(x: number, y: number, deg: number): [number, number] {
    const a = (deg * Math.PI) / 180;
    return [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
}

/** The flag's on-screen size, its pole's foot on the anchor. */
const FLAG = { width: 20, height: 24 } as const;

/** A flag planted at a point. */
export class FlagMark extends Drawing {
    readonly type = 'flagmark' as const;

    anchorSchema(): { min: number; max: number; slots: AnchorSlot[] } {
        return { min: 1, max: 1, slots: [{ role: 'p', free: 'both' }] };
    }

    /** The flag's box: it stands on the anchor, the pole on its left. */
    bounds(proj: Projector): { x: number; y: number; w: number; h: number } | null {
        const foot = this.handlePoints(proj)[0];
        return foot ? { x: foot[0] - 1, y: foot[1] - FLAG.height, w: FLAG.width, h: FLAG.height } : null;
    }

    hitTest(px: number, py: number, proj: Projector, tol: number): boolean {
        const b = this.bounds(proj);
        return b != null && px >= b.x - tol && px <= b.x + b.w + tol && py >= b.y - tol && py <= b.y + b.h + tol;
    }

    handlePoints(proj: Projector): Array<[number, number]> {
        const a = this.anchors[0];
        const y = a ? proj.yOf(a.price, this.paneId) : null;
        return a && y != null ? [[proj.xOf(a.time), y]] : [];
    }

    hitHandle(px: number, py: number, proj: Projector, tol: number): number {
        return handleAt(px, py, this.handlePoints(proj), tol + 3);
    }

    priceRange(): { min: number; max: number } | null {
        const a = this.anchors[0];
        return a ? { min: a.price, max: a.price } : null;
    }

    schema(): SettingsSchema {
        return { fields: [COLOR_FIELD] };
    }
}
