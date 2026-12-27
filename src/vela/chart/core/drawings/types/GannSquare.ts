import { msg } from '../../i18n/message';
import type { SerializedDrawing } from '../Drawing';
import type { Projector } from '../geometry';
import { pointInBox } from '../hittest';
import type { SettingsSchema } from '../schema';
import { FibRatios, type FibArea, type FibEntryLine, type FibLevel } from './FibRatios';
import { fibLevels, LEVEL_ANCHOR, LEVEL_BLUE, LEVEL_CYAN, LEVEL_GREEN, LEVEL_ORANGE, LEVEL_TEAL } from '../levelPalette';

/** The units a side of the square is divided into. */
export const GANN_UNITS = 5;

/** The grid lines, counted in units from the origin corner, on both the price + time axes. */
const GRID_LEVELS = fibLevels([
    { ratio: 0, color: LEVEL_ANCHOR },
    { ratio: 1, color: LEVEL_ORANGE },
    { ratio: 2, color: LEVEL_CYAN },
    { ratio: 3, color: LEVEL_GREEN },
    { ratio: 4, color: LEVEL_TEAL },
    { ratio: 5, color: LEVEL_BLUE },
]);

/** Squares saved before the grid counted in units seeded each level with its ratio as a label. */
const SEEDED_LABELS: ReadonlySet<string> = new Set([0, 0.25, 0.382, 0.5, 0.618, 0.75, 1].map(String));

/** The angles from the origin corner: `x` units of time by `y` units of price. */
const FAN: ReadonlyArray<{ x: number; y: number; color: string }> = [
    { x: 2, y: 1, color: LEVEL_CYAN },
    { x: 1, y: 1, color: LEVEL_GREEN },
    { x: 1, y: 2, color: LEVEL_TEAL },
];

/** An arc of the square: a quarter ellipse whose semi-axes are `k` × the square's sides. */
export interface GannArc {
    k: number;
    color: string;
}

interface SquareBox {
    ox: number;
    oy: number;
    bx: number;
    py: number;
    left: number;
    top: number;
    right: number;
    bot: number;
}

/**
 * A Gann square: a square of five by five price/time units with its grid, the angles from the
 * origin corner (p1) and, around that corner, the arcs through each unit of its side and through
 * the first crossing beside it. The corners read the square's price, its bars and their ratio.
 */
export class GannSquare extends FibRatios {
    readonly type: 'gannsquare' | 'gannfixed' = 'gannsquare';
    /** How many units the levels count per side (1 for the squares whose levels are fractions). */
    private declare units: number;
    declare showAngles: boolean;
    declare showArcs: boolean;
    declare showLabels: boolean;

    constructor(init: Partial<SerializedDrawing> & { paneId: string }) {
        super(init);
        if (this.units === undefined) this.units = GANN_UNITS;
        if (this.showAngles === undefined) this.showAngles = true;
        if (this.showArcs === undefined) this.showArcs = true;
        if (this.showLabels === undefined) this.showLabels = true;
    }

    defaultLevels(): readonly FibLevel[] {
        return GRID_LEVELS;
    }

    protected override retiredLevelLabels(): ReadonlySet<string> {
        return SEEDED_LABELS;
    }

    /** Whether the levels count units (and not fractions of the side, as they used to). */
    protected inUnits(): boolean {
        return this.units > 1;
    }

    // Placed click-move-click (the inherited 'click' mode): first click sets a corner, the second
    // sets the opposite one — matching the plain Rectangle tool.

    /** The square in pixels: its origin corner and its signed sides. */
    protected side(proj: Projector): { ox: number; oy: number; bx: number; py: number } | null {
        const [p, q] = this.handlePoints(proj);
        return p && q ? { ox: p[0], oy: p[1], bx: q[0] - p[0], py: q[1] - p[1] } : null;
    }

    private box(proj: Projector): SquareBox | null {
        const s = this.side(proj);
        if (!s) return null;
        const ex = s.ox + s.bx;
        const ey = s.oy + s.py;
        return { ...s, left: Math.min(s.ox, ex), top: Math.min(s.oy, ey), right: Math.max(s.ox, ex), bot: Math.max(s.oy, ey) };
    }

    /** The origin corner + box pixel deltas, consumed by the arc painter. */
    arcGeom(proj: Projector): { ox: number; oy: number; bx: number; py: number } | null {
        return this.side(proj);
    }

    /** The arcs, smallest first; each unit tints the ring its arcs close. */
    arcs(): GannArc[] {
        if (!this.showArcs) return [];
        const unit = this.inUnits() ? 1 : 0.25;
        const out: GannArc[] = [];
        for (const lv of this.levels) {
            if (!lv.enabled || lv.ratio <= 0) continue;
            for (const r of [lv.ratio, Math.hypot(lv.ratio, unit)]) out.push({ k: r / this.units, color: lv.color });
            if (lv.ratio === unit) out.push({ k: (1.5 * unit) / this.units, color: lv.color });
        }
        return out.sort((a, b) => a.k - b.k);
    }

    /** Without arcs, the grid's cells are what there is to tint. */
    override fillAreas(proj: Projector): FibArea[] {
        const b = this.box(proj);
        if (!b || this.showArcs) return [];
        const on = this.levels.filter((l) => l.enabled).sort((p, q) => q.ratio - p.ratio);
        return on.map((l) => {
            const x = b.ox + (l.ratio / this.units) * b.bx;
            const y = b.oy + (l.ratio / this.units) * b.py;
            return { color: l.color, points: [[b.ox, b.oy], [x, b.oy], [x, y], [b.ox, y]] };
        });
    }

    entryLines(proj: Projector): FibEntryLine[] | null {
        const b = this.box(proj);
        if (!b) return null;
        const quiet = { numberText: '', numberX: 0, numberY: 0, numberAlign: 'left' as const };
        const out: FibEntryLine[] = [];
        for (const lv of this.levels) {
            if (!lv.enabled) continue;
            const y = b.oy + (lv.ratio / this.units) * b.py;
            const x = b.ox + (lv.ratio / this.units) * b.bx;
            out.push({ ...quiet, color: lv.color, label: lv.label, x1: b.left, y1: y, x2: b.right, y2: y, labelX: b.left - 12, labelY: y });
            out.push({ ...quiet, color: lv.color, x1: x, y1: b.top, x2: x, y2: b.bot, labelX: x, labelY: b.top });
        }
        for (const f of this.showAngles ? FAN : []) {
            const m = Math.max(f.x, f.y);
            const x2 = b.ox + (b.bx * f.x) / m;
            const y2 = b.oy + (b.py * f.y) / m;
            out.push({ ...quiet, color: f.color, x1: b.ox, y1: b.oy, x2, y2, labelX: x2, labelY: y2 });
        }
        if (this.showLabels) out.push(...this.readouts(proj, b));
        return out;
    }

    /** The square's price move, its bars, and the move per bar, at the corners away from the origin. */
    protected readouts(proj: Projector, b: SquareBox): FibEntryLine[] {
        const [p, q] = this.anchors;
        if (!p || !q) return [];
        const bars = proj.barsBetween ? Math.abs(Math.round(proj.barsBetween(p.time, q.time))) : 0;
        const move = Math.abs(q.price - p.price);
        const ex = b.ox + b.bx;
        const ey = b.oy + b.py;
        const right = b.bx >= 0;
        const up = b.py <= 0;
        const at = (numberText: string, x: number, y: number, outRight: boolean): FibEntryLine => ({
            color: LEVEL_ANCHOR,
            x1: x,
            y1: y,
            x2: x,
            y2: y,
            numberText,
            numberX: x + (outRight ? 10 : -10),
            numberY: y,
            numberAlign: outRight ? 'left' : 'right',
            labelX: x,
            labelY: y,
        });
        const far = ey + (up ? -14 : 14);
        const out = [at(move.toFixed(proj.priceDecimals?.(this.paneId) ?? 2), b.ox, far, !right)];
        if (bars > 0) out.push(at(String(bars), ex, b.oy + (up ? 14 : -14), right), at(String(Number((move / bars).toPrecision(7))), ex, far, right));
        return out;
    }

    override hitTest(px: number, py: number, proj: Projector, tol: number): boolean {
        const b = this.box(proj);
        return b != null && pointInBox(px, py, b.left, b.top, b.right, b.bot, tol); // grabbable anywhere inside
    }

    priceRange(): { min: number; max: number } | null {
        const c1 = this.anchors[0];
        const c2 = this.anchors[1];
        if (!c1 || !c2) return null;
        return { min: Math.min(c1.price, c2.price), max: Math.max(c1.price, c2.price) };
    }

    override schema(): SettingsSchema {
        return {
            fields: [
                ...super.schema().fields,
                { path: 'showAngles', label: msg('drawing.gann.angles', 'Angles'), kind: 'boolean', group: 'line' },
                { path: 'showArcs', label: msg('drawing.gann.arcs', 'Arcs'), kind: 'boolean', group: 'line' },
                { path: 'showLabels', label: msg('drawing.gann.labels', 'Labels'), kind: 'boolean', group: 'text' },
            ],
        };
    }

    protected override writeProps(): Record<string, unknown> {
        return { ...super.writeProps(), units: this.units, showAngles: this.showAngles, showArcs: this.showArcs, showLabels: this.showLabels };
    }

    protected override readProps(props: Record<string, unknown>): void {
        super.readProps(props);
        this.units = typeof props.units === 'number' && props.units > 0 ? props.units : 1;
        if (typeof props.showAngles === 'boolean') this.showAngles = props.showAngles;
        if (typeof props.showArcs === 'boolean') this.showArcs = props.showArcs;
        if (typeof props.showLabels === 'boolean') this.showLabels = props.showLabels;
    }
}
