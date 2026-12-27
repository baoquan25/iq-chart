import { msg } from '../../i18n/message';
import type { SerializedDrawing } from '../Drawing';
import type { Projector } from '../geometry';
import type { SettingsSchema } from '../schema';
import { areasBetween, farAlong, FibRatios, GUIDE_COLOR, type FibArea, type FibEntryLine, type FibGuide, type FibLevel } from './FibRatios';
import { fibLevels, LEVEL_CYAN } from '../levelPalette';

const FAN_LEVELS = fibLevels([0, 0.25, { ratio: 0.382, color: LEVEL_CYAN }, 0.5, 0.618, 0.75, 1]);

interface FanRay {
    ratio: number;
    color: string;
    label?: string;
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    /** Where the ray crosses the box's far side. */
    at: [number, number];
    axis: 'price' | 'time';
}

/**
 * A Fibonacci speed/resistance fan: from the pivot (p1), each level emits TWO rays that subdivide
 * the far sides of the p1→p2 box — one across the price side, one across the time side. Level 0
 * runs through p2 and level 1 along the box's own sides; `reverse` swaps the two ends.
 */
export class FibSpeedFan extends FibRatios {
    readonly type = 'fibspeedfan' as const;
    /** Level 0 along the box's sides and level 1 through p2 (how the fan used to be laid out). */
    declare reverse: boolean;
    /** Draw the levels' grid inside the box. */
    declare showGrid: boolean;

    constructor(init: Partial<SerializedDrawing> & { paneId: string }) {
        super(init);
        if (this.reverse === undefined) this.reverse = false;
        if (this.showGrid === undefined) this.showGrid = true;
    }

    defaultLevels(): readonly FibLevel[] {
        return FAN_LEVELS;
    }

    private rays(proj: Projector): FanRay[] {
        const [a, b] = this.handlePoints(proj);
        if (!a || !b) return [];
        const out: FanRay[] = [];
        for (const lv of this.levels) {
            if (!lv.enabled) continue;
            const k = this.reverse ? lv.ratio : 1 - lv.ratio; // how far along the side, from the pivot
            const px: [number, number] = [b[0], a[1] + (b[1] - a[1]) * k];
            const tx: [number, number] = [a[0] + (b[0] - a[0]) * k, b[1]];
            for (const [at, axis] of [[px, 'price'], [tx, 'time']] as const) {
                const far = farAlong(a, at, proj);
                out.push({ ratio: lv.ratio, color: lv.color, label: lv.label, x1: a[0], y1: a[1], x2: far[0], y2: far[1], at, axis });
            }
        }
        return out;
    }

    override fillAreas(proj: Projector): FibArea[] {
        const rays = this.rays(proj);
        return [...areasBetween(rays.filter((r) => r.axis === 'price')), ...areasBetween(rays.filter((r) => r.axis === 'time'))];
    }

    override guides(proj: Projector): FibGuide[] {
        const [a, b] = this.handlePoints(proj);
        if (!this.showGrid || !a || !b) return [];
        return this.rays(proj).map((r) => ({
            ...(r.axis === 'price' ? { x1: a[0], y1: r.at[1], x2: b[0], y2: r.at[1] } : { x1: r.at[0], y1: a[1], x2: r.at[0], y2: b[1] }),
            color: GUIDE_COLOR,
            width: 0.5,
        }));
    }

    entryLines(proj: Projector): FibEntryLine[] | null {
        const [a, b] = this.handlePoints(proj);
        if (!a || !b) return null;
        const right = b[0] >= a[0];
        const down = b[1] >= a[1];
        const out: FibEntryLine[] = [];
        for (const r of this.rays(proj)) {
            const line = { color: r.color, label: r.label, x1: r.x1, y1: r.y1, x2: r.x2, y2: r.y2, numberText: String(r.ratio), labelX: (a[0] + r.at[0]) / 2, labelY: (a[1] + r.at[1]) / 2 };
            // Each ratio reads at both ends of its grid line.
            const mark = { ...line, label: undefined, x2: r.x1, y2: r.y1 };
            if (r.axis === 'price') {
                out.push({ ...line, numberX: b[0] + (right ? 5 : -5), numberY: r.at[1], numberAlign: right ? 'left' : 'right' });
                out.push({ ...mark, numberX: a[0] + (right ? -5 : 5), numberY: r.at[1], numberAlign: right ? 'right' : 'left' });
            } else {
                out.push({ ...line, numberX: r.at[0], numberY: b[1] + (down ? 11 : -11), numberAlign: 'center' });
                out.push({ ...mark, numberX: r.at[0], numberY: a[1] + (down ? -11 : 11), numberAlign: 'center' });
            }
        }
        return out;
    }

    priceRange(): { min: number; max: number } | null {
        const a = this.anchors[0];
        const b = this.anchors[1];
        if (!a || !b) return null;
        return { min: Math.min(a.price, b.price), max: Math.max(a.price, b.price) };
    }

    override schema(): SettingsSchema {
        return {
            fields: [
                ...super.schema().fields,
                { path: 'showGrid', label: msg('drawing.fib.grid', 'Grid'), kind: 'boolean', group: 'line' },
                { path: 'reverse', label: msg('drawing.fib.reverse', 'Reverse'), kind: 'boolean', group: 'behavior' },
            ],
        };
    }

    protected override writeProps(): Record<string, unknown> {
        return { ...super.writeProps(), reverse: this.reverse, showGrid: this.showGrid };
    }

    protected override readProps(props: Record<string, unknown>): void {
        super.readProps(props);
        // A document saved before the flag existed had level 1 through the second anchor.
        this.reverse = typeof props.reverse === 'boolean' ? props.reverse : true;
        if (typeof props.showGrid === 'boolean') this.showGrid = props.showGrid;
    }
}
