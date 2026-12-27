import { type AnchorSlot } from '../Drawing';
import type { DrawingPoint, Projector, SegmentGeometry } from '../geometry';
import type { SettingsSchema } from '../schema';
import { LINE_FIELDS, FILL_FIELDS, TEXT_FIELDS } from '../schema';
import { SegmentDrawing } from './SegmentDrawing';

/**
 * A disjoint channel: two independent line segments (p1→p2, p3→p4) with an optional
 * fill between them. Three clicks place it: the first line, then the level the second
 * one reaches under (or over) p2, mirroring the first. After that every corner is free.
 */
export class DisjointChannel extends SegmentDrawing {
    readonly type = 'disjointchannel' as const;

    anchorSchema(): { min: number; max: number; slots: AnchorSlot[] } {
        return {
            min: 3,
            max: 3,
            slots: [
                { role: 'top1', free: 'both' },
                { role: 'top2', free: 'both' },
                { role: 'bot1', free: 'both' },
                { role: 'bot2', free: 'both' },
            ],
        };
    }

    /** The two ends of the second line while only its level is known. */
    private mirrored(): [DrawingPoint, DrawingPoint] | null {
        const [a, b, c] = this.anchors;
        if (!a || !b || !c) return null;
        return [
            { time: a.time, price: c.price + (b.price - a.price) },
            { time: b.time, price: c.price },
        ];
    }

    override onPlaced(): void {
        const line = this.anchors.length === 3 ? this.mirrored() : null;
        if (line) this.anchors = [this.anchors[0]!, this.anchors[1]!, ...line];
    }

    override handlePoints(proj: Projector): Array<[number, number]> {
        return this.anchors.length === 3 ? super.handlePoints(proj).slice(0, 2) : super.handlePoints(proj);
    }

    private seg(i: number, j: number, proj: Projector): [number, number, number, number] | null {
        const line = i === 2 && this.anchors.length === 3 ? this.mirrored() : null; // previewing the third click
        const a = line ? line[0] : this.anchors[i];
        const b = line ? line[1] : this.anchors[j];
        if (!a || !b) return null;
        const ya = proj.yOf(a.price, this.paneId);
        const yb = proj.yOf(b.price, this.paneId);
        if (ya == null || yb == null) return null;
        return [proj.xOf(a.time), ya, proj.xOf(b.time), yb];
    }

    geometry(proj: Projector): SegmentGeometry | null {
        const top = this.seg(0, 1, proj);
        const bot = this.seg(2, 3, proj);
        const segments = [top, bot].filter((s): s is [number, number, number, number] => s != null);
        if (segments.length === 0) return null;
        const fill: Array<[number, number]> | null =
            top && bot
                ? [
                      [top[0], top[1]],
                      [top[2], top[3]],
                      [bot[2], bot[3]],
                      [bot[0], bot[1]],
                  ]
                : null;
        return { segments, fill };
    }

    priceRange(): { min: number; max: number } | null {
        if (this.anchors.length === 0) return null;
        const ps = this.anchors.map((a) => a.price);
        return { min: Math.min(...ps), max: Math.max(...ps) };
    }

    schema(): SettingsSchema {
        return { fields: [...LINE_FIELDS, ...FILL_FIELDS, ...TEXT_FIELDS] };
    }
}
