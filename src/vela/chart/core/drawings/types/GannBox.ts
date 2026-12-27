import { msg } from '../../i18n/message';
import type { SerializedDrawing } from '../Drawing';
import type { Projector } from '../geometry';
import { pointInBox } from '../hittest';
import type { SettingsSchema } from '../schema';
import { areasBetween, FibRatios, GUIDE_COLOR, type FibArea, type FibEntryLine, type FibGuide, type FibLevel } from './FibRatios';
import { fibLevels, LEVEL_CYAN } from '../levelPalette';

/** The Gann-box subdivisions, applied to BOTH the price (horizontal) and time (vertical) axes. */
const GANN_BOX_LEVELS = fibLevels([0, 0.25, { ratio: 0.382, color: LEVEL_CYAN }, 0.5, 0.618, 0.75, 1]);

/** Each default level used to be seeded with its ratio as a label, which then stayed on the
 *  old number when the ratio was edited. Saved boxes still carry those labels. */
const SEEDED_LABELS: ReadonlySet<string> = new Set(GANN_BOX_LEVELS.map((level) => String(level.ratio)));

interface GridLine {
    ratio: number;
    color: string;
    label?: string;
    x1: number;
    y1: number;
    x2: number;
    y2: number;
}

/**
 * A Gann box — a price/time grid between two corners, with horizontal + vertical lines at the
 * Gann ratios, each ratio written on all four sides. The diagonals (angles) are an option.
 */
export class GannBox extends FibRatios {
    readonly type = 'gannbox' as const;
    /** Draw the two diagonals. */
    declare showAngles: boolean;
    /** Write the ratios around the box. */
    declare showLabels: boolean;
    /** Count the ratios from the second corner. */
    declare reverse: boolean;

    constructor(init: Partial<SerializedDrawing> & { paneId: string }) {
        super(init);
        if (this.showAngles === undefined) this.showAngles = false;
        if (this.showLabels === undefined) this.showLabels = true;
        if (this.reverse === undefined) this.reverse = false;
    }

    defaultLevels(): readonly FibLevel[] {
        return GANN_BOX_LEVELS;
    }

    protected override retiredLevelLabels(): ReadonlySet<string> {
        return SEEDED_LABELS;
    }

    // Placed click-move-click (the inherited 'click' mode): first click sets a corner, the second
    // sets the opposite one — matching the plain Rectangle tool.

    private grid(proj: Projector): { left: number; right: number; top: number; bot: number; price: GridLine[]; time: GridLine[] } | null {
        const [c1, c2] = this.reverse ? [this.anchors[1], this.anchors[0]] : this.anchors;
        const [p, q] = this.handlePoints(proj);
        if (!c1 || !c2 || !p || !q) return null;
        const box = { left: Math.min(p[0], q[0]), right: Math.max(p[0], q[0]), top: Math.min(p[1], q[1]), bot: Math.max(p[1], q[1]) };
        // The time ratios divide the box's bars, which are evenly spaced on screen.
        const x1 = proj.xOf(c1.time);
        const x2 = proj.xOf(c2.time);
        const price: GridLine[] = [];
        const time: GridLine[] = [];
        for (const { ratio, color, label, enabled } of this.levels) {
            if (!enabled) continue;
            const y = proj.yOf(c1.price + ratio * (c2.price - c1.price), this.paneId);
            if (y != null) price.push({ ratio, color, label, x1: box.left, y1: y, x2: box.right, y2: y });
            const x = x1 + ratio * (x2 - x1);
            time.push({ ratio, color, label, x1: x, y1: box.top, x2: x, y2: box.bot });
        }
        return { ...box, price, time };
    }

    override fillAreas(proj: Projector): FibArea[] {
        const g = this.grid(proj);
        return g ? [...areasBetween(g.price), ...areasBetween(g.time)] : [];
    }

    override guides(proj: Projector): FibGuide[] {
        const g = this.grid(proj);
        if (!g || !this.showAngles) return [];
        return [
            { x1: g.left, y1: g.top, x2: g.right, y2: g.bot, color: GUIDE_COLOR },
            { x1: g.left, y1: g.bot, x2: g.right, y2: g.top, color: GUIDE_COLOR },
        ];
    }

    entryLines(proj: Projector): FibEntryLine[] | null {
        const g = this.grid(proj);
        if (!g) return null;
        const out: FibEntryLine[] = [];
        // Each line carries its ratio at one end; a zero-length twin carries the one at the other.
        const push = (l: GridLine, a: Pick<FibEntryLine, 'numberX' | 'numberY' | 'numberAlign'>, b: Pick<FibEntryLine, 'numberX' | 'numberY' | 'numberAlign'>): void => {
            const line = { color: l.color, x1: l.x1, y1: l.y1, x2: l.x2, y2: l.y2, labelX: l.x1, labelY: l.y1, numberText: this.showLabels ? (l.label ?? String(l.ratio)) : '' };
            out.push({ ...line, ...a });
            if (this.showLabels) out.push({ ...line, x2: l.x1, y2: l.y1, ...b });
        };
        for (const l of g.price) push(l, { numberX: g.left - 6, numberY: l.y1, numberAlign: 'right' }, { numberX: g.right + 6, numberY: l.y1, numberAlign: 'left' });
        for (const l of g.time) push(l, { numberX: l.x1, numberY: g.top - 10, numberAlign: 'center' }, { numberX: l.x1, numberY: g.bot + 11, numberAlign: 'center' });
        return out;
    }

    override hitTest(px: number, py: number, proj: Projector, tol: number): boolean {
        const g = this.grid(proj);
        return g != null && pointInBox(px, py, g.left, g.top, g.right, g.bot, tol); // grabbable anywhere inside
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
                { path: 'showLabels', label: msg('drawing.gann.labels', 'Labels'), kind: 'boolean', group: 'text' },
                { path: 'reverse', label: msg('drawing.fib.reverse', 'Reverse'), kind: 'boolean', group: 'behavior' },
            ],
        };
    }

    protected override writeProps(): Record<string, unknown> {
        return { ...super.writeProps(), showAngles: this.showAngles, showLabels: this.showLabels, reverse: this.reverse };
    }

    protected override readProps(props: Record<string, unknown>): void {
        super.readProps(props);
        // A box saved before the option existed always drew its diagonals.
        this.showAngles = typeof props.showAngles === 'boolean' ? props.showAngles : true;
        if (typeof props.showLabels === 'boolean') this.showLabels = props.showLabels;
        if (typeof props.reverse === 'boolean') this.reverse = props.reverse;
    }
}
