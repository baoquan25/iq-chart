import type { Projector } from '../geometry';
import type { SerializedDrawing } from '../Drawing';
import { LEVEL_ANCHOR, LEVEL_BLUE } from '../levelPalette';
import { areasBetween, FibRatios, type FibArea, type FibEntryLine, type FibLevel } from './FibRatios';

/** A resolved time-zone line: its Fibonacci index, color, label, and pixel x. */
export interface FibZoneLine {
    n: number;
    color: string;
    label?: string;
    x: number;
}

/** Fibonacci sequence (the time multiples drawn as vertical lines). */
const TZ_LEVELS: readonly FibLevel[] = [0, 1, 2, 3, 5, 8, 13, 21, 34, 55, 89].map((n) => ({ ratio: n, color: n === 0 ? LEVEL_ANCHOR : LEVEL_BLUE, enabled: true }));

/**
 * Fibonacci time zones: vertical lines at Fibonacci multiples of the base interval
 * (the bars between the two anchors), projecting forward. Each line is an editable
 * level (color / enabled / label) via the gear panel. Price-agnostic — the lines span
 * the full pane height and don't affect the price scale.
 */
export class FibTimeZones extends FibRatios {
    readonly type = 'fibtimezones' as const;

    constructor(init: Partial<SerializedDrawing> & { paneId: string }) {
        super(init);
        // The zones start untinted: only a drawing that says so fills them.
        if (typeof init.props?.background !== 'boolean') this.background = false;
    }

    protected override hasTrend(): boolean {
        return true;
    }

    override fillAreas(proj: Projector): FibArea[] {
        return areasBetween((this.zoneLines(proj) ?? []).map((l) => ({ ratio: l.n, color: l.color, x1: l.x, y1: 0, x2: l.x, y2: proj.height })));
    }

    defaultLevels(): readonly FibLevel[] {
        return TZ_LEVELS;
    }

    zoneLines(proj: Projector): FibZoneLine[] | null {
        const a = this.anchors[0];
        const b = this.anchors[1];
        if (!a || !b) return null;
        if (a.time === b.time) return null;
        // Bars are evenly spaced on screen, so multiples of the anchors' distance count bars:
        // nights and days off, which have no bar, do not shift the lines.
        const origin = proj.xOf(a.time);
        const unit = proj.xOf(b.time) - origin;
        const out: FibZoneLine[] = [];
        for (const lv of this.levels) {
            if (!lv.enabled) continue;
            out.push({ n: lv.ratio, color: lv.color, label: lv.label, x: origin + lv.ratio * unit });
        }
        return out;
    }

    entryLines(proj: Projector): FibEntryLine[] | null {
        const lines = this.zoneLines(proj);
        if (!lines) return null;
        const h = proj.height;
        return lines.map((l) => ({
            color: l.color,
            label: l.label,
            x1: l.x,
            y1: 0,
            x2: l.x,
            y2: h,
            numberText: String(l.n),
            numberX: l.x + 5,
            numberY: h - 10,
            numberAlign: 'left',
            labelX: l.x,
            labelY: h - 26,
        }));
    }

    priceRange(): { min: number; max: number } | null {
        return null; // vertical lines impose no price constraint
    }

    override timeExtent(): { min: number; max: number } | null {
        return null; // the zones project far forward → never time-cull
    }
}
