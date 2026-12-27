import { msg } from '../../i18n/message';
import { type AnchorSlot } from '../Drawing';
import type { DrawingPoint, Projector } from '../geometry';
import type { SettingsSchema } from '../schema';
import { fibLevels, LEVEL_BLUE, LEVEL_CYAN, LEVEL_GREEN, LEVEL_ORANGE, LEVEL_PURPLE, LEVEL_TEAL } from '../levelPalette';
import { areasBetween, farAlong, FibRatios, type FibArea, type FibEntryLine, type FibGuide, type FibLevel } from './FibRatios';

type Px = [number, number];

/** How far each pair of tines stands from the median, as a share of the half base. */
const FORK_LEVELS = fibLevels([
    { ratio: 0.25, color: LEVEL_ORANGE, enabled: false },
    { ratio: 0.382, color: LEVEL_CYAN, enabled: false },
    { ratio: 0.5, color: LEVEL_TEAL },
    { ratio: 0.618, color: LEVEL_GREEN, enabled: false },
    { ratio: 0.75, color: LEVEL_PURPLE, enabled: false },
    { ratio: 1, color: LEVEL_BLUE },
    { ratio: 1.5, color: LEVEL_PURPLE, enabled: false },
    { ratio: 1.75, color: LEVEL_ORANGE, enabled: false },
    { ratio: 2, color: LEVEL_TEAL, enabled: false },
]);

/** A fork resolved to pixels: the median's start and direction, and the two ends of its base. */
export interface ForkGeometry {
    start: Px;
    dir: Px;
    upper: Px;
    lower: Px;
}

/**
 * Shared base for the pitchfork family: a median line, a base line from p2 to p3, and pairs of
 * tines parallel to the median, one on each side of it per level (level 1 runs through p2 and p3).
 * The variants differ in where the median starts and where it points.
 */
export abstract class PitchforkVariant extends FibRatios {
    defaultLevels(): readonly FibLevel[] {
        return FORK_LEVELS;
    }

    override anchorSchema(): { min: number; max: number; slots: AnchorSlot[] } {
        return {
            min: 3,
            max: 3,
            slots: [
                { role: 'pivot', free: 'both' },
                { role: 'upper', free: 'both' },
                { role: 'lower', free: 'both' },
            ],
        };
    }

    /** The median's start point, in DATA space (time+price), derived from the three anchors. */
    protected abstract medianStart(p0: DrawingPoint, p1: DrawingPoint, p2: DrawingPoint): DrawingPoint;

    /** The lines that tie the pivot to the shape when the median does not start on it. */
    protected construction(_proj: Projector, pts: readonly Px[]): Array<readonly [Px, Px]> {
        return [[pts[0]!, pts[1]!]];
    }

    protected px(p: DrawingPoint, proj: Projector): Px | null {
        const y = proj.yOf(p.price, this.paneId);
        return y == null ? null : [proj.xOf(p.time), y];
    }

    protected fork(proj: Projector): ForkGeometry | null {
        const [a, b, c] = this.anchors;
        if (!a || !b || !c) return null;
        const start = this.px(this.medianStart(a, b, c), proj);
        const upper = this.px(b, proj);
        const lower = this.px(c, proj);
        if (!start || !upper || !lower) return null;
        return { start, upper, lower, dir: [(upper[0] + lower[0]) / 2 - start[0], (upper[1] + lower[1]) / 2 - start[1]] };
    }

    /** The tines of one side (`1` = p2's, `-1` = p3's), from the base out to the right. */
    private tines(proj: Projector, side: 1 | -1): Array<{ ratio: number; color: string; label?: string; x1: number; y1: number; x2: number; y2: number }> {
        const g = this.fork(proj);
        if (!g) return [];
        const half: Px = [((g.upper[0] - g.lower[0]) / 2) * side, ((g.upper[1] - g.lower[1]) / 2) * side];
        const mid: Px = [(g.upper[0] + g.lower[0]) / 2, (g.upper[1] + g.lower[1]) / 2];
        return this.levels
            .filter((l) => l.enabled)
            .map((l) => {
                const from: Px = [mid[0] + half[0] * l.ratio, mid[1] + half[1] * l.ratio];
                const to = farAlong(from, [from[0] + g.dir[0], from[1] + g.dir[1]], proj);
                return { ratio: l.ratio, color: l.color, label: l.label, x1: from[0], y1: from[1], x2: to[0], y2: to[1] };
            });
    }

    override fillAreas(proj: Projector): FibArea[] {
        const g = this.fork(proj);
        if (!g) return [];
        const mid: Px = [(g.upper[0] + g.lower[0]) / 2, (g.upper[1] + g.lower[1]) / 2];
        const end = farAlong(mid, [mid[0] + g.dir[0], mid[1] + g.dir[1]], proj);
        const median = { ratio: 0, color: '', x1: mid[0], y1: mid[1], x2: end[0], y2: end[1] };
        return ([1, -1] as const).flatMap((side) => areasBetween([median, ...this.tines(proj, side)]));
    }

    override guides(proj: Projector): FibGuide[] {
        const pts = this.handlePoints(proj);
        const color = this.style.lineColor;
        const line = (a: Px, b: Px): FibGuide => ({ x1: a[0], y1: a[1], x2: b[0], y2: b[1], color });
        const g = this.fork(proj);
        if (!g) return pts.length >= 2 ? [line(pts[0]!, pts[1]!)] : []; // pivot → cursor only (placing)
        const end = farAlong(g.start, [g.start[0] + g.dir[0], g.start[1] + g.dir[1]], proj);
        return [line(g.start, end), line(g.upper, g.lower), ...this.construction(proj, pts).map(([a, b]) => line(a, b))];
    }

    entryLines(proj: Projector): FibEntryLine[] | null {
        const lines = ([1, -1] as const).flatMap((side) => this.tines(proj, side));
        return lines.map((l) => ({ ...l, numberText: '', numberX: l.x1, numberY: l.y1, numberAlign: 'left', labelX: l.x1 + 24, labelY: l.y1 - 8 }));
    }

    priceRange(): { min: number; max: number } | null {
        if (this.anchors.length === 0) return null;
        const ps = this.anchors.map((p) => p.price);
        return { min: Math.min(...ps), max: Math.max(...ps) };
    }

    override timeExtent(): { min: number; max: number } | null {
        return null; // the tines run on past the anchors → never time-cull
    }

    override schema(): SettingsSchema {
        return { fields: [{ path: 'style.lineColor', label: msg('drawing.pitchfork.median', 'Median'), kind: 'color', group: 'line' }, ...super.schema().fields] };
    }
}
