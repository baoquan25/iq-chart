import type { Projector } from '../geometry';
import { areasBetween, farAlong, FibRatios, type FibArea, type FibEntryLine, type FibLevel } from './FibRatios';
import { fibLevels, LEVEL_BLUE, LEVEL_CYAN, LEVEL_GREEN, LEVEL_ORANGE, LEVEL_PINK, LEVEL_PURPLE, LEVEL_RED, LEVEL_TEAL } from '../levelPalette';

/**
 * The Gann angles, written time × price: the ratio is the price covered per unit of time relative
 * to the 1/1 (the line through the second anchor). A ratio > 1 is steeper, < 1 shallower.
 */
const GANN_FAN_LEVELS = fibLevels([
    { ratio: 8, color: LEVEL_ORANGE, label: '1/8' },
    { ratio: 4, color: LEVEL_TEAL, label: '1/4' },
    { ratio: 3, color: LEVEL_GREEN, label: '1/3' },
    { ratio: 2, color: LEVEL_TEAL, label: '1/2' },
    { ratio: 1, color: LEVEL_CYAN, label: '1/1' },
    { ratio: 0.5, color: LEVEL_BLUE, label: '2/1' },
    { ratio: 0.333, color: LEVEL_PURPLE, label: '3/1' },
    { ratio: 0.25, color: LEVEL_PINK, label: '4/1' },
    { ratio: 0.125, color: LEVEL_RED, label: '8/1' },
]);

/**
 * A Gann fan — rays from the first anchor at the Gann angles, scaled so the 1×1 passes
 * through the second anchor (which sets the price-per-time unit). Each angle is an editable
 * level (color / enabled / label) via the gear panel; rendered by the shared fib painter.
 */
export class GannFan extends FibRatios {
    readonly type = 'gannfan' as const;

    defaultLevels(): readonly FibLevel[] {
        return GANN_FAN_LEVELS;
    }

    /** The rays, each with the point where it leaves the anchors' box (where its label stands). */
    private rays(proj: Projector): Array<{ ratio: number; color: string; label?: string; x1: number; y1: number; x2: number; y2: number; at: [number, number] }> {
        const a = this.anchors[0];
        const b = this.anchors[1];
        if (!a || !b) return [];
        const x0 = proj.xOf(a.time);
        const y0 = proj.yOf(a.price, this.paneId);
        const yb = proj.yOf(b.price, this.paneId);
        if (y0 == null || yb == null) return [];
        const xb = proj.xOf(b.time);
        return this.levels.flatMap((lv) => {
            if (!lv.enabled) return [];
            const ty = proj.yOf(a.price + (b.price - a.price) * lv.ratio, this.paneId); // the 1×1 rise, scaled
            if (ty == null) return [];
            const [x2, y2] = farAlong([x0, y0], [xb, ty], proj);
            const over = Math.abs(ty - y0) > Math.abs(yb - y0) + 1e-6; // steeper than the box: out through its far price side
            const at: [number, number] = over ? [x0 + ((xb - x0) * (yb - y0)) / (ty - y0), yb] : [xb, ty];
            return [{ ratio: lv.ratio, color: lv.color, label: lv.label, x1: x0, y1: y0, x2, y2, at }];
        });
    }

    /** Each area takes the color of the ray farther from the 1/1. */
    override fillAreas(proj: Projector): FibArea[] {
        const rays = this.rays(proj);
        const flip = <T extends { ratio: number }>(r: T): T => ({ ...r, ratio: -r.ratio });
        return [...areasBetween(rays.filter((r) => r.ratio >= 1)), ...areasBetween(rays.filter((r) => r.ratio <= 1).map(flip))];
    }

    entryLines(proj: Projector): FibEntryLine[] | null {
        return this.rays(proj).map(({ at, label, ratio, ...line }) => ({
            ...line,
            numberText: label ?? String(ratio),
            numberX: at[0] + 4,
            numberY: at[1],
            numberAlign: 'left',
            labelX: at[0],
            labelY: at[1],
        }));
    }

    priceRange(): { min: number; max: number } | null {
        const a = this.anchors[0];
        const b = this.anchors[1];
        if (!a || !b) return null;
        return { min: Math.min(a.price, b.price), max: Math.max(a.price, b.price) };
    }
}
