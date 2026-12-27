import type { DrawingPoint, Projector } from '../geometry';
import { TextLabel } from './TextLabel';
import { Note } from './Note';

/** A screen pin: where the label sits as fractions of the plot, and the anchor it was taken at. */
interface Pin {
    fx: number;
    fy: number;
    time: number;
    price: number;
}

interface Pinned {
    anchors: DrawingPoint[];
    readonly paneId: string;
    pin: Pin | null;
}

/**
 * Keep a label fixed on the screen (anchored text / note). The label is stored as
 * a fraction of the plot; its data anchor follows that point on every frame, so panning and
 * zooming leave it where it is. When the anchor moved since the last frame (placement, a handle
 * drag, a body drag), the anchor wins and the pin is taken again from it.
 */
function syncPin(d: Pinned, proj: Projector): void {
    const a = d.anchors[0];
    if (!a || !(proj.width > 0) || !(proj.height > 0)) return;
    const pin = d.pin;
    if (pin && pin.time === a.time && pin.price === a.price) {
        const at = proj.pxToPoint(pin.fx * proj.width, pin.fy * proj.height, d.paneId);
        if (!Number.isFinite(at.time) || !Number.isFinite(at.price)) return;
        d.anchors[0] = { ...a, time: at.time, price: at.price };
        pin.time = at.time;
        pin.price = at.price;
        return;
    }
    const y = proj.yOf(a.price, d.paneId);
    if (y == null) return;
    d.pin = { fx: proj.xOf(a.time) / proj.width, fy: y / proj.height, time: a.time, price: a.price };
}

function readPin(props: Record<string, unknown>): Pin | null {
    const p = props.pin as Partial<Pin> | undefined;
    if (!p) return null;
    const ok = [p.fx, p.fy, p.time, p.price].every((v) => typeof v === 'number' && Number.isFinite(v));
    return ok ? (p as Pin) : null;
}

export class AnchoredText extends TextLabel {
    override readonly type = 'anchoredtext' as const;
    declare pin: Pin | null;

    override handlePoints(proj: Projector): Array<[number, number]> {
        syncPin(this, proj);
        return super.handlePoints(proj);
    }
    override hitTest(px: number, py: number, proj: Projector, tol: number): boolean {
        syncPin(this, proj);
        return super.hitTest(px, py, proj, tol);
    }
    override bounds(proj: Projector): { x: number; y: number; w: number; h: number } | null {
        syncPin(this, proj);
        return super.bounds(proj);
    }
    /** Never culled: its anchor time follows the screen, not the data. */
    override timeExtent(): { min: number; max: number } | null {
        return null;
    }
    protected override writeProps(): Record<string, unknown> | undefined {
        return { ...(super.writeProps() ?? {}), ...(this.pin ? { pin: { ...this.pin } } : {}) };
    }
    protected override readProps(props: Record<string, unknown>): void {
        super.readProps(props);
        this.pin = readPin(props);
    }
}

export class AnchoredNote extends Note {
    override readonly type = 'anchorednote' as const;
    declare pin: Pin | null;

    override handlePoints(proj: Projector): Array<[number, number]> {
        syncPin(this, proj);
        return super.handlePoints(proj);
    }
    override hitTest(px: number, py: number, proj: Projector, tol: number): boolean {
        syncPin(this, proj);
        return super.hitTest(px, py, proj, tol);
    }
    override bounds(proj: Projector): { x: number; y: number; w: number; h: number } | null {
        syncPin(this, proj);
        return super.bounds(proj);
    }
    override timeExtent(): { min: number; max: number } | null {
        return null;
    }
    protected override writeProps(): Record<string, unknown> | undefined {
        return { ...(super.writeProps() ?? {}), ...(this.pin ? { pin: { ...this.pin } } : {}) };
    }
    protected override readProps(props: Record<string, unknown>): void {
        super.readProps(props);
        this.pin = readPin(props);
    }
}
