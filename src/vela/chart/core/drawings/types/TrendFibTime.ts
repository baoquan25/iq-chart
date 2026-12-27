import { type AnchorSlot } from '../Drawing';
import type { Projector } from '../geometry';
import { areasBetween, FibRatios, type FibArea, type FibEntryLine, type FibLevel } from './FibRatios';
import { fibLevels, LEVEL_ANCHOR, LEVEL_BLUE, LEVEL_CYAN, LEVEL_GREEN, LEVEL_PINK, LEVEL_PURPLE, LEVEL_RED, LEVEL_TEAL } from '../levelPalette';

const TIME_LEVELS = fibLevels([
    0,
    { ratio: 0.382, color: LEVEL_RED },
    { ratio: 0.5, enabled: false }, // hidden by default
    { ratio: 0.618, color: LEVEL_GREEN },
    { ratio: 1, color: LEVEL_TEAL },
    { ratio: 1.382, color: LEVEL_CYAN },
    { ratio: 1.618, color: LEVEL_ANCHOR },
    { ratio: 2, color: LEVEL_BLUE },
    { ratio: 2.382, color: LEVEL_PINK },
    { ratio: 2.618, color: LEVEL_PURPLE },
    { ratio: 3, color: LEVEL_PURPLE },
]);

/**
 * Trend-based Fibonacci time: vertical lines at Fibonacci multiples of the base interval
 * (the bars from p1 to p2), projected forward from the origin p3.
 * Time-only (the level lines ignore price), like {@link FibTimeZones} but driven by a 3-point trend.
 */
export class TrendFibTime extends FibRatios {
    readonly type = 'trendfibtime' as const;

    defaultLevels(): readonly FibLevel[] {
        return TIME_LEVELS;
    }

    override anchorSchema(): { min: number; max: number; slots: AnchorSlot[] } {
        return { min: 3, max: 3, slots: [{ role: 'p1', free: 'both' }, { role: 'p2', free: 'both' }, { role: 'p3', free: 'both' }] };
    }

    protected override hasTrend(): boolean {
        return true;
    }

    override fillAreas(proj: Projector): FibArea[] {
        return areasBetween(this.timeLines(proj) ?? []);
    }

    entryLines(proj: Projector): FibEntryLine[] | null {
        return this.timeLines(proj);
    }

    private timeLines(proj: Projector): Array<FibEntryLine & { ratio: number }> | null {
        const a = this.anchors[0];
        const b = this.anchors[1];
        const c = this.anchors[2];
        if (!a || !b || !c) return null;
        if (a.time === b.time) return null;
        // Bars are evenly spaced on screen, so multiples of this distance count bars (see FibTimeZones).
        const unit = proj.xOf(b.time) - proj.xOf(a.time); // base interval (signed)
        const origin = proj.xOf(c.time);
        const h = proj.height;
        const out: Array<FibEntryLine & { ratio: number }> = [];
        for (const lv of this.levels) {
            if (!lv.enabled) continue;
            const x = origin + lv.ratio * unit;
            out.push({
                ratio: lv.ratio,
                color: lv.color,
                label: lv.label,
                x1: x,
                y1: 0,
                x2: x,
                y2: h,
                numberText: String(lv.ratio),
                numberX: x + 5,
                numberY: h - 10,
                numberAlign: 'left',
                labelX: x,
                labelY: h - 26,
            });
        }
        return out;
    }

    priceRange(): { min: number; max: number } | null {
        return null; // vertical lines impose no price constraint
    }

    override timeExtent(): { min: number; max: number } | null {
        return null; // the projected lines run far forward → never time-cull
    }
}
