import type { Projector } from '../geometry';
import type { AnchorSlot } from '../Drawing';
import { FibLevels, type FibLevelLine } from './FibLevels';
import type { FibLevel } from './FibRatios';
import { ladder } from '../fibPresets';

/** Trend-based ratios: the move plus projections for price targets, the rest of the ladder off. */
const LEVELS = ladder(
    [0, 0.236, 0.382, 0.5, 0.618, 0.786, 0.886, 1, 1.272, 1.414, 1.618, 2, 2.272, 2.414, 2.618, 3, 3.272, 3.618, 4.236, 4.618],
    [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1, 1.618, 2.618, 3.618, 4.236],
);

/**
 * Trend-based Fibonacci extension: three anchors A→B→C. Levels project the A–B price
 * move from the C anchor — `price = C.price + ratio·(B.price − A.price)` — drawn as
 * horizontal lines between B and C. Per-level config via the gear panel.
 */
export class FibExtensionTrend extends FibLevels {
    readonly type = 'fibextensiontrend' as const;

    override anchorSchema(): { min: number; max: number; slots: AnchorSlot[] } {
        return {
            min: 3,
            max: 3,
            slots: [
                { role: 'a', free: 'both' },
                { role: 'b', free: 'both' },
                { role: 'c', free: 'both' },
            ],
        };
    }

    defaultLevels(): readonly FibLevel[] {
        return LEVELS;
    }

    override levelLines(proj: Projector): FibLevelLine[] | null {
        const a = this.anchors[0];
        const b = this.anchors[1];
        const c = this.anchors[2];
        if (!a || !b || !c) return null;
        const xb = proj.xOf(b.time);
        const xc = proj.xOf(c.time);
        const x1 = this.style.extendLeft ? 0 : Math.min(xb, xc);
        const x2 = this.style.extendRight ? proj.width : Math.max(xb, xc);
        const out: FibLevelLine[] = [];
        for (const lv of this.levels) {
            if (!lv.enabled) continue;
            const price = c.price + lv.ratio * (b.price - a.price);
            const y = proj.yOf(price, this.paneId);
            if (y == null) continue;
            out.push({ ratio: lv.ratio, color: lv.color, label: lv.label, price, x1, x2, y });
        }
        return out;
    }

    override priceRange(): { min: number; max: number } | null {
        const a = this.anchors[0];
        const b = this.anchors[1];
        const c = this.anchors[2];
        if (!a || !b || !c) return null;
        const move = b.price - a.price;
        const prices = this.levels.filter((l) => l.enabled).map((l) => c.price + l.ratio * move);
        prices.push(a.price, b.price, c.price);
        return { min: Math.min(...prices), max: Math.max(...prices) };
    }
}
