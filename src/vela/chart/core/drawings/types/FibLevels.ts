import { msg } from '../../i18n/message';
import type { Projector } from '../geometry';
import type { SerializedDrawing } from '../Drawing';
import type { SettingsSchema } from '../schema';
import { areasBetween, FibRatios, type FibArea, type FibEntryLine } from './FibRatios';

/** Which side of the levels their ratio and price text sits on. */
export type FibLabelSide = 'left' | 'right';

/** A resolved (enabled) level in pixels: its price, color, label, and line to stroke. */
export interface FibLevelLine {
    ratio: number;
    color: string;
    label?: string;
    price: number;
    x1: number;
    x2: number;
    y: number;
}

/**
 * Shared base for the horizontal Fibonacci level tools (retracement, extension): two
 * anchors define a price range; each level is a horizontal line at
 * `p1.price + ratio·(p2.price − p1.price)`, spanning the anchors' time range, with
 * fill bands between consecutive levels. Subclasses just declare the default ratio set.
 */
export abstract class FibLevels extends FibRatios {
    /** Show each level's ratio beside it. */
    declare showRatios: boolean;
    /** Show each level's price beside it. */
    declare showPrices: boolean;
    /** Where the ratio / price text sits. */
    declare labelSide: FibLabelSide;

    // `declare`d: the base constructor reads saved props before these could be initialized.
    constructor(init: Partial<SerializedDrawing> & { paneId: string }) {
        super(init);
        if (this.showRatios === undefined) this.showRatios = true;
        if (this.showPrices === undefined) this.showPrices = true;
        if (this.labelSide === undefined) this.labelSide = 'left';
    }

    /** Price of a level for the two anchor prices; subclasses override to change which anchor ratio 0 sits on. */
    protected levelPrice(ratio: number, p1: number, p2: number): number {
        return p1 + ratio * (p2 - p1);
    }

    protected override hasTrend(): boolean {
        return true;
    }

    /** Per-level pixel line + price for the ENABLED levels, spanning the anchors' time range. */
    levelLines(proj: Projector): FibLevelLine[] | null {
        const a = this.anchors[0];
        const b = this.anchors[1];
        if (!a || !b) return null;
        const xa = proj.xOf(a.time);
        const xb = proj.xOf(b.time);
        // Extended levels run on to the chart's edge on that side.
        const x1 = this.style.extendLeft ? 0 : Math.min(xa, xb);
        const x2 = this.style.extendRight ? proj.width : Math.max(xa, xb);
        const out: FibLevelLine[] = [];
        for (const lv of this.levels) {
            if (!lv.enabled) continue;
            const price = this.levelPrice(lv.ratio, a.price, b.price);
            const y = proj.yOf(price, this.paneId);
            if (y == null) continue;
            out.push({ ratio: lv.ratio, color: lv.color, label: lv.label, price, x1, x2, y });
        }
        return out;
    }

    entryLines(proj: Projector): FibEntryLine[] | null {
        const lines = this.levelLines(proj);
        if (!lines) return null;
        const right = this.labelSide === 'right';
        const decimals = proj.priceDecimals?.(this.paneId) ?? 2;
        return lines.map((l) => ({
            color: l.color,
            label: l.label,
            x1: l.x1,
            y1: l.y,
            x2: l.x2,
            y2: l.y,
            numberText: this.levelText(l.ratio, l.price, decimals),
            // Beside the line, or over it where the line runs to the chart's edge.
            ...((right ? this.style.extendRight : this.style.extendLeft)
                ? { numberX: right ? l.x2 - 4 : l.x1 + 4, numberY: l.y - 8, numberAlign: right ? ('right' as const) : ('left' as const) }
                : { numberX: right ? l.x2 + 5 : l.x1 - 5, numberY: l.y, numberAlign: right ? ('left' as const) : ('right' as const) }),
            labelX: (l.x1 + l.x2) / 2,
            labelY: l.y - 7,
        }));
    }

    /** The text beside a level: its ratio, its price, both, or nothing. */
    private levelText(ratio: number, price: number, decimals: number): string {
        const p = price.toFixed(decimals);
        if (this.showRatios && this.showPrices) return `${ratio} (${p})`;
        if (this.showRatios) return String(ratio);
        return this.showPrices ? p : '';
    }

    override fillAreas(proj: Projector): FibArea[] {
        return areasBetween((this.levelLines(proj) ?? []).map((l) => ({ ...l, y1: l.y, y2: l.y })));
    }

    priceRange(): { min: number; max: number } | null {
        const a = this.anchors[0];
        const b = this.anchors[1];
        if (!a || !b) return null;
        const prices = this.levels.filter((l) => l.enabled).map((l) => this.levelPrice(l.ratio, a.price, b.price));
        if (prices.length === 0) return null;
        return { min: Math.min(...prices), max: Math.max(...prices) };
    }

    override schema(): SettingsSchema {
        const base = super.schema();
        return {
            fields: [
                // The settings show the background switch with the levels.
                ...base.fields.filter((f) => f.path !== 'background'),
                { path: 'style.extendLeft', label: msg('drawing.field.extendLeft', 'Extend left'), kind: 'boolean', group: 'line' },
                { path: 'style.extendRight', label: msg('drawing.field.extendRight', 'Extend right'), kind: 'boolean', group: 'line' },
            ],
        };
    }

    protected override writeProps(): Record<string, unknown> {
        return { ...super.writeProps(), showRatios: this.showRatios, showPrices: this.showPrices, labelSide: this.labelSide };
    }

    protected override readProps(props: Record<string, unknown>): void {
        super.readProps(props);
        if (typeof props.showRatios === 'boolean') this.showRatios = props.showRatios;
        if (typeof props.showPrices === 'boolean') this.showPrices = props.showPrices;
        if (props.labelSide === 'left' || props.labelSide === 'right') this.labelSide = props.labelSide;
    }
}
