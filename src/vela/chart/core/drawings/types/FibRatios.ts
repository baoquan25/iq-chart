import { msg } from '../../i18n/message';
import { NEUTRAL } from '../../palette';
import { Drawing, type AnchorSlot, type SerializedDrawing } from '../Drawing';
import type { Projector } from '../geometry';
import type { SettingsSchema } from '../schema';
import { LINE_FIELDS } from '../schema';
import { distToSegment, handleAt } from '../hittest';

/** One configurable Fibonacci entry — a ratio (or sequence index) with color / enabled / label. */
export interface FibLevel {
    ratio: number;
    color: string;
    enabled: boolean;
    label?: string;
}

/** Font size for the entry numbers / labels (cycled by the bar buttons). */
export type FibTextSize = 'small' | 'normal' | 'large' | 'huge';
const isFibSize = (v: unknown): v is FibTextSize => v === 'small' || v === 'normal' || v === 'large' || v === 'huge';

/** Coerce an untrusted value into a valid level (defensive, for persistence/round-trip). */
function sanitizeLevel(v: unknown): FibLevel | null {
    if (!v || typeof v !== 'object') return null;
    const o = v as Partial<FibLevel>;
    if (typeof o.ratio !== 'number' || typeof o.color !== 'string') return null;
    return {
        ratio: o.ratio,
        color: o.color,
        enabled: o.enabled !== false,
        ...(typeof o.label === 'string' && o.label ? { label: o.label } : {}),
    };
}

/** A resolved entry's pixel line + auto-number + custom-label placement (the painter's input). */
export interface FibEntryLine {
    color: string;
    label?: string;
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    numberText: string;
    numberX: number;
    numberY: number;
    numberAlign: 'left' | 'center' | 'right';
    labelX: number;
    labelY: number;
}

/** A line that shows how the levels were built (the trend between the anchors, a fan's grid). */
export interface FibGuide {
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    color: string;
    dashed?: boolean;
    /** Stroke width in px; absent = the drawing's own. */
    width?: number;
}

/** A tinted area between two levels. */
export interface FibArea {
    color: string;
    points: ReadonlyArray<readonly [number, number]>;
}

/** The color of the construction lines. */
export const GUIDE_COLOR = NEUTRAL;

/** How strongly the areas between levels are tinted unless the drawing says otherwise. */
const DEFAULT_TINT = 0.2;

/** A point on the ray from `a` through `b`, far enough to be off any chart of this size. */
export function farAlong(a: readonly [number, number], b: readonly [number, number], proj: Projector): [number, number] {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy);
    if (len < 1e-6) return [b[0], b[1]];
    const k = (4 * (proj.width + proj.height) + Math.abs(a[0]) + Math.abs(a[1])) / len;
    return [a[0] + dx * k, a[1] + dy * k];
}

/** The areas between neighbouring lines (by ratio), each in the color of its higher ratio. */
export function areasBetween(lines: ReadonlyArray<{ ratio: number; color: string; x1: number; y1: number; x2: number; y2: number }>): FibArea[] {
    const sorted = [...lines].sort((p, q) => p.ratio - q.ratio);
    return sorted.slice(1).map((b, i) => {
        const a = sorted[i]!;
        return { color: b.color, points: [[a.x1, a.y1], [a.x2, a.y2], [b.x2, b.y2], [b.x1, b.y1]] };
    });
}

/**
 * Shared base for every Fibonacci tool (retracement, extension, fan, time zones,
 * trend extension). Holds the editable per-entry config — `levels` (ratio / color /
 * enabled / label) plus number/label font sizes — which drives the settings gear
 * panel, persisted through `props`. Hit-test, handles, schema, and serialization all
 * derive from the abstract {@link entryLines}; subclasses only supply their default
 * ratio set, anchor count, geometry (`entryLines`), and price range.
 */
export abstract class FibRatios extends Drawing {
    /** Editable per-entry config (seeded from {@link defaultLevels}, persisted via props). */
    declare levels: FibLevel[];
    /** Font size of the auto numbers (bar button cycles it). */
    declare numbersSize: FibTextSize;
    /** Font size of the custom labels (bar button cycles it). */
    declare labelsSize: FibTextSize;
    /** Tint the areas between levels. */
    declare background: boolean;
    /** How strongly, 0..1. */
    declare backgroundOpacity: number;
    /** Draw the dashed trend through the anchors. */
    declare showTrend: boolean;

    constructor(init: Partial<SerializedDrawing> & { paneId: string }) {
        super(init);
        if (!this.levels) this.levels = this.defaultLevels().map((l) => ({ ...l }));
        if (!this.numbersSize) this.numbersSize = 'small';
        if (!this.labelsSize) this.labelsSize = 'normal';
        if (this.background === undefined) this.background = true;
        if (this.backgroundOpacity === undefined) this.backgroundOpacity = DEFAULT_TINT;
        if (this.showTrend === undefined) this.showTrend = true;
    }

    /** The tool's default entry set (ratios + colors), all enabled. */
    abstract defaultLevels(): readonly FibLevel[];
    /** ENABLED entries resolved to pixel lines + label placement — the painter's input. */
    abstract entryLines(proj: Projector): FibEntryLine[] | null;
    /** The tinted areas between entries, painted while {@link background} is on; default none. */
    fillAreas(_proj: Projector): FibArea[] {
        return [];
    }
    /** The construction lines under the entries; default the trend, for a tool that has one. */
    guides(proj: Projector): FibGuide[] {
        return this.hasTrend() && this.showTrend ? this.trend(proj) : [];
    }
    /** Whether the tool joins its anchors with a dashed trend line. */
    protected hasTrend(): boolean {
        return false;
    }
    /** The dashed line from anchor to anchor. */
    protected trend(proj: Projector): FibGuide[] {
        const pts = this.handlePoints(proj);
        return pts.slice(1).map((b, i) => ({ x1: pts[i]![0], y1: pts[i]![1], x2: b[0], y2: b[1], color: GUIDE_COLOR, dashed: true, width: 1 }));
    }
    /** Whether the tool has areas to tint. */
    protected hasAreas(): boolean {
        return true;
    }

    override editableLevels(): FibLevel[] | null {
        return this.levels;
    }

    anchorSchema(): { min: number; max: number; slots: AnchorSlot[] } {
        return { min: 2, max: 2, slots: [{ role: 'p1', free: 'both' }, { role: 'p2', free: 'both' }] };
    }

    hitTest(px: number, py: number, proj: Projector, tol: number): boolean {
        const lines = this.entryLines(proj);
        if (lines?.some((l) => distToSegment(px, py, l.x1, l.y1, l.x2, l.y2) <= tol)) return true;
        return this.guides(proj).some((l) => distToSegment(px, py, l.x1, l.y1, l.x2, l.y2) <= tol);
    }

    handlePoints(proj: Projector): Array<[number, number]> {
        const pts: Array<[number, number]> = [];
        for (const a of this.anchors) {
            const y = proj.yOf(a.price, this.paneId);
            if (y == null) return [];
            pts.push([proj.xOf(a.time), y]);
        }
        return pts;
    }

    hitHandle(px: number, py: number, proj: Projector, tol: number): number {
        return handleAt(px, py, this.handlePoints(proj), tol + 3);
    }

    bounds(proj: Projector): { x: number; y: number; w: number; h: number } | null {
        const pts = this.handlePoints(proj);
        if (pts.length === 0) return null;
        const xs = pts.map((p) => p[0]);
        const ys = pts.map((p) => p[1]);
        const x = Math.min(...xs);
        const y = Math.min(...ys);
        return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
    }

    schema(): SettingsSchema {
        // Width + style apply to all entries; per-entry color/enable/label live in the gear panel.
        const fields = LINE_FIELDS.filter((f) => f.path !== 'style.lineColor');
        if (this.hasTrend()) fields.push({ path: 'showTrend', label: msg('drawing.fib.trendLine', 'Trend line'), kind: 'boolean', group: 'line' });
        if (this.hasAreas()) {
            fields.push(
                { path: 'background', label: msg('drawing.fib.background', 'Background'), kind: 'boolean', group: 'fill' },
                { path: 'backgroundOpacity', label: msg('drawing.fib.backgroundOpacity', 'Background opacity'), kind: 'opacity', min: 0, max: 1, step: 0.05, group: 'fill', when: { path: 'background', in: [true] } },
            );
        }
        return { fields };
    }

    protected override writeProps(): Record<string, unknown> {
        return { levels: this.levels.map((l) => ({ ...l })), numbersSize: this.numbersSize, labelsSize: this.labelsSize, background: this.background, backgroundOpacity: this.backgroundOpacity, showTrend: this.showTrend };
    }

    /**
     * Labels this tool used to seed on its default levels and no longer does. A saved level
     * that still carries one is read without it, so its number follows its ratio. Only these
     * exact labels are dropped: any other label, a number included, is the user's own.
     */
    protected retiredLevelLabels(): ReadonlySet<string> | null {
        return null;
    }

    protected override readProps(props: Record<string, unknown>): void {
        if (Array.isArray(props.levels)) {
            const parsed = props.levels.map(sanitizeLevel).filter((l): l is FibLevel => l != null);
            const retired = this.retiredLevelLabels();
            if (retired) for (const level of parsed) if (level.label !== undefined && retired.has(level.label)) delete level.label;
            if (parsed.length) this.levels = parsed;
        }
        if (isFibSize(props.numbersSize)) this.numbersSize = props.numbersSize;
        if (isFibSize(props.labelsSize)) this.labelsSize = props.labelsSize;
        if (typeof props.background === 'boolean') this.background = props.background;
        if (typeof props.backgroundOpacity === 'number' && Number.isFinite(props.backgroundOpacity)) this.backgroundOpacity = Math.min(1, Math.max(0, props.backgroundOpacity));
        if (typeof props.showTrend === 'boolean') this.showTrend = props.showTrend;
    }
}
