import { msg } from '../i18n/message';
import type { DrawingPoint } from './geometry';
import { LINE_FIELDS, FILL_FIELDS, TEXT_FIELDS, type SettingsField } from './schema';
import type { DrawingShape, ShapeBar, ShapeContext, ShapePoint } from './shapes';
import { defineDrawing } from './types/ShapeDrawing';
import { withAlpha } from '../color';
import { BEARISH, BULLISH, NEUTRAL } from '../palette';
import { fibLevels, LEVEL_BLUE, LEVEL_CYAN, LEVEL_GREEN, LEVEL_PURPLE } from './levelPalette';
import type { FibLevel } from './types/FibRatios';
import { DEFAULT_DRAWING_COLOR } from './style';

const TAU = Math.PI * 2;

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const pct = (from: number, to: number): string => (from === 0 ? '' : ` (${(((to - from) / Math.abs(from)) * 100).toFixed(2)}%)`);

/** The plot x of every multiple of `step` from `x0` that falls on the plot (plus one each side). */
function repeats(x0: number, step: number, width: number): number[] {
    if (!(Math.abs(step) >= 2)) return [x0];
    const s = Math.abs(step);
    const first = Math.floor((0 - x0) / s) - 1;
    const last = Math.ceil((width - x0) / s) + 1;
    const out: number[] = [];
    for (let k = first; k <= last && out.length < 2000; k += 1) out.push(x0 + k * s);
    return out;
}

/** Common settings: the line, plus extras. */
const lineSettings = (...extra: SettingsField[]): SettingsField[] => [...LINE_FIELDS, ...extra];

export function registerExtraTools(): void {
    // ── Geometric shapes / Arrows: Arrow Marker — a fat filled arrow from the tail to the tip ──
    defineDrawing({
        type: 'arrowmarker',
        group: 'shapes',
        label: msg('drawing.arrowmarker.label', 'Arrow Marker'),
        anchors: [{ role: 'tail' }, { role: 'tip' }],
        style: { lineColor: DEFAULT_DRAWING_COLOR, lineWidth: 1, lineStyle: 'solid' },
        text: { value: '', size: 'normal', hAlign: 'center', vAlign: 'center' },
        settings: [{ path: 'style.lineColor', label: msg('drawing.field.color', 'Color'), kind: 'color', group: 'line' }, ...TEXT_FIELDS],
        shapes(ctx) {
            const [a, b] = ctx.points;
            if (!a || !b) return [];
            const dx = b[0] - a[0];
            const dy = b[1] - a[1];
            const len = Math.hypot(dx, dy);
            if (len < 1) return [];
            const ux = dx / len;
            const uy = dy / len;
            const nx = -uy;
            const ny = ux;
            // A wedge that opens from the tail to the neck, under a barbed head.
            const head = Math.min(len * 0.45, 60);
            const wing = head * 0.6;
            const neck = wing * 0.5;
            const at = (back: number, out: number): ShapePoint => [b[0] - ux * back + nx * out, b[1] - uy * back + ny * out];
            const poly: ShapePoint[] = [a, at(head * 0.85, neck), at(head, wing), b, at(head, -wing), at(head * 0.85, -neck)];
            const out: DrawingShape[] = [{ kind: 'path', points: poly, closed: true, fill: ctx.style.lineColor, stroke: null }];
            const label = ctx.text?.value;
            if (label) out.push({ kind: 'text', at: [a[0] - ux * 8, a[1] - uy * 8], text: label, color: ctx.text?.color, size: ctx.text?.size, align: ux >= 0 ? 'right' : 'left', baseline: 'middle' });
            return out;
        },
    });

    // ── Geometric shapes / Shapes: Double Curve — a cubic Bézier with two control handles ──
    interface CubicProps {
        c1: DrawingPoint | null;
        c2: DrawingPoint | null;
        /** The two points lie on the curve, near its ends; off, they are its control points (how
         *  the first drawings stored them). */
        onCurve: boolean;
    }
    defineDrawing<CubicProps>({
        type: 'beziercubic',
        group: 'shapes',
        label: msg('drawing.beziercubic.label', 'Double Curve'),
        anchors: [{ role: 'start' }, { role: 'end' }],
        style: { lineColor: '#673ab7', lineWidth: 2, lineStyle: 'solid' },
        props: { c1: null, c2: null, onCurve: false },
        settings: lineSettings(...FILL_FIELDS),
        placed(data) {
            const [a, b] = data.anchors;
            if (!a || !b) return;
            // An S-shaped start: up (or down) to the far end's level first, then back across.
            return {
                c1: { time: a.time, price: lerp(a.price, b.price, 0.93) },
                c2: { time: b.time, price: lerp(a.price, b.price, 0.07) },
                onCurve: true,
            };
        },
        handles(data) {
            const { c1, c2 } = data.props;
            const out: Array<{ at: DrawingPoint; drag: (p: DrawingPoint) => Partial<CubicProps> }> = [];
            if (c1) out.push({ at: c1, drag: (p) => ({ c1: { time: p.time, price: p.price } }) });
            if (c2) out.push({ at: c2, drag: (p) => ({ c2: { time: p.time, price: p.price } }) });
            return out;
        },
        translate(dt, dp, orig) {
            return orig.map((p) => ({ ...p, time: p.time + dt, price: p.price + dp }));
        },
        shapes(ctx) {
            const [a, b] = ctx.points;
            if (!a || !b) return [];
            const { c1, c2, onCurve } = ctx.props;
            if (!c1 || !c2) return [{ kind: 'line', from: a, to: b }];
            const q1 = ctx.point(c1);
            const q2 = ctx.point(c2);
            // The control points of the cubic that passes through q1 and q2 at these shares of it.
            const at = 0.28;
            const [k0, k1, k2, k3] = [(1 - at) ** 3, 3 * (1 - at) ** 2 * at, 3 * (1 - at) * at ** 2, at ** 3];
            const near = (i: 0 | 1, p: ShapePoint, q: ShapePoint, r: ShapePoint, e: ShapePoint): number => {
                const mine = q[i] - k0 * p[i] - k3 * e[i];
                const other = r[i] - k3 * p[i] - k0 * e[i];
                return (k1 * mine - k2 * other) / (k1 * k1 - k2 * k2);
            };
            const p1: ShapePoint = onCurve ? [near(0, a, q1, q2, b), near(1, a, q1, q2, b)] : q1;
            const p2: ShapePoint = onCurve ? [near(0, b, q2, q1, a), near(1, b, q2, q1, a)] : q2;
            const out: DrawingShape[] = [{ kind: 'curve', d: [['M', a[0], a[1]], ['C', p1[0], p1[1], p2[0], p2[1], b[0], b[1]]], fill: ctx.style.fillColor ? true : null }];
            if (ctx.view.selected && !onCurve) {
                out.push({ kind: 'line', from: a, to: p1, stroke: { dash: 'dashed', width: 1 }, hit: false, opacity: 0.6 });
                out.push({ kind: 'line', from: b, to: p2, stroke: { dash: 'dashed', width: 1 }, hit: false, opacity: 0.6 });
            }
            return out;
        },
    });

    // ── Gann and Fibonacci / Fibonacci: Pitchfan — rays from the pivot through the B–C levels ──
    interface FanProps {
        levels: FibLevel[];
    }
    defineDrawing<FanProps>({
        type: 'pitchfan',
        group: 'fibonacci',
        label: msg('drawing.pitchfan.label', 'Pitchfan'),
        anchors: [{ role: 'pivot' }, { role: 'b' }, { role: 'c' }],
        style: { lineColor: BEARISH, lineWidth: 2, lineStyle: 'solid', fillColor: withAlpha(DEFAULT_DRAWING_COLOR, 0.2) },
        props: {
            levels: [
                ...fibLevels([
                    { ratio: 0.25, enabled: false },
                    { ratio: 0.382, enabled: false },
                    { ratio: 0.5, color: LEVEL_CYAN },
                    { ratio: 0.618, enabled: false },
                    { ratio: 0.75, color: LEVEL_PURPLE, enabled: false },
                    { ratio: 1, color: LEVEL_BLUE },
                ]),
            ],
        },
        levels: true,
        timeExtent: 'all',
        settings: lineSettings(...FILL_FIELDS),
        shapes(ctx) {
            const [a, b, c] = ctx.points;
            if (!a || !b) return [];
            if (!c) return [{ kind: 'line', from: a, to: b }];
            // A level stands on the base at that share of the way from its middle to either end.
            const at = (r: number): ShapePoint => [lerp((b[0] + c[0]) / 2, b[0], r), lerp((b[1] + c[1]) / 2, b[1], r)];
            const far = (p: ShapePoint): ShapePoint => {
                // Where the ray from the pivot through `p` leaves the plot.
                const dx = p[0] - a[0];
                const dy = p[1] - a[1];
                const k = (4 * Math.max(ctx.width, ctx.height)) / Math.max(1, Math.hypot(dx, dy));
                return [a[0] + dx * k, a[1] + dy * k];
            };
            const levels = (ctx.props.levels ?? []).filter((l) => l.enabled).sort((x, y) => x.ratio - y.ratio);
            const out: DrawingShape[] = [];
            for (const side of [1, -1]) {
                levels.forEach((l, i) => {
                    const inner = far(at(side * (levels[i - 1]?.ratio ?? 0)));
                    if (ctx.style.fillColor) out.push({ kind: 'path', points: [a, inner, far(at(side * l.ratio))], closed: true, fill: withAlpha(l.color, 0.2), stroke: null, hit: false });
                });
            }
            out.push({ kind: 'line', from: b, to: c }, { kind: 'line', from: a, to: far(at(0)) });
            for (const l of levels) for (const side of l.ratio === 0 ? [1] : [1, -1]) out.push({ kind: 'line', from: a, to: far(at(side * l.ratio)), stroke: l.color });
            return out;
        },
    });

    // ── Patterns / Cycles: Cyclic Lines — vertical lines repeating at the first interval ──
    defineDrawing({
        type: 'cycliclines',
        group: 'patterns',
        label: msg('drawing.cycliclines.label', 'Cyclic Lines'),
        anchors: [{ role: 'start' }, { role: 'next' }],
        style: { lineColor: '#80ccdb', lineWidth: 1, lineStyle: 'solid' },
        timeExtent: 'all',
        settings: lineSettings(),
        shapes(ctx) {
            const [a, b] = ctx.points;
            if (!a) return [];
            if (!b) return [{ kind: 'line', from: [a[0], 0], to: [a[0], ctx.height] }];
            const step = b[0] - a[0];
            if (Math.abs(step) < 2) return [{ kind: 'line', from: [a[0], 0], to: [a[0], ctx.height] }];
            const out: DrawingShape[] = [{ kind: 'line', from: a, to: b, stroke: { color: NEUTRAL, width: 1, dash: 'dashed' } }];
            for (let x = a[0], k = 0; k < 2000 && (step > 0 ? x <= ctx.width + 1 : x >= -1); x += step, k += 1) {
                out.push({ kind: 'line', from: [x, 0], to: [x, ctx.height] });
            }
            return out;
        },
    });

    // ── Patterns / Cycles: Time Cycles — half circles of one period along a base line ──
    defineDrawing({
        type: 'timecycles',
        group: 'patterns',
        label: msg('drawing.timecycles.label', 'Time Cycles'),
        anchors: [{ role: 'start' }, { role: 'end' }],
        style: { lineColor: BULLISH, lineWidth: 2, lineStyle: 'solid', fillColor: withAlpha('#6aa84f', 0.5) },
        timeExtent: 'all',
        // The second point only gives the period: it stays on the base line.
        place: ({ index, point, anchors }) => (index === 1 && anchors[0] ? { ...point, price: anchors[0].price } : point),
        constrain(_index, anchors) {
            const [a, b] = anchors;
            if (a && b) b.price = a.price;
        },
        settings: lineSettings(...FILL_FIELDS),
        shapes(ctx) {
            const [a, b] = ctx.points;
            if (!a || !b) return [];
            const period = Math.abs(b[0] - a[0]);
            if (period < 2) return [{ kind: 'line', from: a, to: b }];
            const r = period / 2;
            const out: DrawingShape[] = [];
            for (const x of repeats(Math.min(a[0], b[0]), period, ctx.width)) {
                out.push({
                    kind: 'ellipse',
                    center: [x + r, a[1]],
                    rx: r,
                    ry: r,
                    from: Math.PI,
                    to: TAU,
                    fill: ctx.style.fillColor ? true : null,
                });
            }
            return out;
        },
    });

    // ── Patterns / Cycles: Sine Line — a sine wave through a peak and the next trough ──
    defineDrawing({
        type: 'sineline',
        group: 'patterns',
        label: msg('drawing.sineline.label', 'Sine Line'),
        anchors: [{ role: 'peak' }, { role: 'trough' }],
        style: { lineColor: BULLISH, lineWidth: 2, lineStyle: 'solid' },
        timeExtent: 'all',
        settings: lineSettings(),
        shapes(ctx) {
            const [a, b] = ctx.points;
            if (!a || !b) return [];
            const half = b[0] - a[0];
            if (Math.abs(half) < 2) return [{ kind: 'line', from: a, to: b }];
            const mid = (a[1] + b[1]) / 2;
            const amp = (a[1] - b[1]) / 2;
            const pts: ShapePoint[] = [];
            for (let x = 0; x <= ctx.width + 3; x += 3) pts.push([x, mid + amp * Math.cos((Math.PI * (x - a[0])) / half)]);
            return [{ kind: 'path', points: pts }];
        },
    });

    // ── Forecasting: Forecast — from a source point to a target, with the expected change ──
    defineDrawing({
        type: 'forecast',
        group: 'measure',
        label: msg('drawing.forecast.label', 'Forecast'),
        anchors: [{ role: 'source' }, { role: 'target' }],
        style: { lineColor: DEFAULT_DRAWING_COLOR, lineWidth: 2, lineStyle: 'solid' },
        settings: lineSettings(),
        shapes(ctx) {
            const [a, b] = ctx.points;
            const [pa, pb] = ctx.anchors;
            if (!a || !pa) return [];
            if (!b || !pb) return [{ kind: 'marker', at: a, shape: 'circle', size: 8, fill: true }];
            const plate = withAlpha(ctx.style.lineColor, 1);
            const below = b[1] >= a[1];
            const day = (t: number): string => new Intl.DateTimeFormat('en-CA', { timeZone: ctx.proj.timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(t);
            const days = Math.abs(pb.time - pa.time) / 86_400_000;
            const span = days >= 1 ? `${Math.round(days)}d` : `${Math.round(days * 24)}h`;
            const label = (at: ShapePoint, text: string, over: boolean, fill: string): DrawingShape => ({
                kind: 'text',
                at,
                text,
                color: '#ffffff',
                size: 12,
                bold: true,
                align: 'center',
                baseline: over ? 'bottom' : 'top',
                plate: { fill, radius: 3, padding: 5 },
            });
            const target = `${ctx.price(pb.price - pa.price)}${pct(pa.price, pb.price)} in ${span}\n${ctx.price(pb.price)}  ${day(pb.time)}`;
            const out: DrawingShape[] = [
                // Leaves the source flat and arrives at the target upright: a quarter ellipse.
                { kind: 'curve', d: [['M', a[0], a[1]], ['C', lerp(a[0], b[0], 0.55), a[1], b[0], lerp(b[1], a[1], 0.45), b[0], b[1]]] },
                label([a[0], a[1] + (below ? -12 : 12)], `${ctx.price(pa.price)}\n${day(pa.time)}`, below, plate),
                label([b[0], b[1] + (below ? 12 : -12)], target, !below, plate),
            ];
            // Once the chart holds the whole stretch, the forecast has come true or it has not.
            const past = ctx.bars(Math.min(pa.time, pb.time), Infinity);
            if (past.length > 0 && past[past.length - 1]!.time >= pb.time) {
                const seen = past.filter((bar) => bar.time <= pb.time);
                const hit = seen.some((bar) => (pb.price >= pa.price ? bar.high >= pb.price : bar.low <= pb.price));
                out.push(label([b[0], b[1] + (below ? 58 : -58)], hit ? 'SUCCESS' : 'FAILURE', !below, hit ? BULLISH : BEARISH));
            }
            return out;
        },
    });

    // ── Forecasting: Projection — the move from A to B swung round A to the angle of C ──
    defineDrawing({
        type: 'projection',
        group: 'measure',
        label: msg('drawing.projection.label', 'Projection'),
        anchors: [{ role: 'origin' }, { role: 'b' }, { role: 'c' }],
        style: { lineColor: NEUTRAL, lineWidth: 2, lineStyle: 'solid', fillColor: withAlpha(DEFAULT_DRAWING_COLOR, 0.3) },
        settings: lineSettings(...FILL_FIELDS),
        shapes(ctx) {
            const [a, b, c] = ctx.points;
            if (!a || !b) return [];
            if (!c) return [{ kind: 'line', from: a, to: b }];
            const r = Math.hypot(b[0] - a[0], b[1] - a[1]);
            const t0 = Math.atan2(b[1] - a[1], b[0] - a[0]);
            let t1 = Math.atan2(c[1] - a[1], c[0] - a[0]);
            while (t1 - t0 > Math.PI) t1 -= TAU;
            while (t0 - t1 > Math.PI) t1 += TAU;
            const steps = 48;
            const arc: ShapePoint[] = [];
            for (let i = 0; i <= steps; i += 1) {
                const t = lerp(t0, t1, i / steps);
                arc.push([a[0] + r * Math.cos(t), a[1] + r * Math.sin(t)]);
            }
            const end = arc[arc.length - 1]!;
            const tip = arc[steps / 2]!;
            // The sector shades from its own color at the pivot to violet at the rim.
            const fill = ctx.style.fillColor ? { gradient: { from: a, to: tip, stops: [[0, ctx.style.fillColor], [1, withAlpha(LEVEL_PURPLE, 0.3)]] as const } } : null;
            return [
                { kind: 'path', points: [a, ...arc], closed: true, fill, stroke: null },
                { kind: 'path', points: [a, ...arc], closed: true },
                { kind: 'line', from: end, to: c, stroke: { dash: 'dotted', width: 1 }, opacity: ctx.view.selected ? 0.6 : 0, hit: false },
            ];
        },
    });

    // ── Forecasting: Bars Pattern — a copy of the bars between two points, free to move and stretch ──
    /** One copied bar: open, high, low, close. */
    type PatternBar = readonly [number, number, number, number];
    interface BarsPatternProps {
        mode: 'bars' | 'ocbars' | 'line' | 'lineopen' | 'linehigh' | 'linelow' | 'linehl2';
        mirrored: boolean;
        flipped: boolean;
        /** The bars copied when it was placed. */
        pattern: PatternBar[] | null;
    }
    /** How many bars a pattern copies at most. */
    const MAX_PATTERN = 3000;
    const copyOf = (bars: ReadonlyArray<ShapeBar>): PatternBar[] => bars.slice(0, MAX_PATTERN).map((b) => [b.open, b.high, b.low, b.close]);
    defineDrawing<BarsPatternProps>({
        type: 'barspattern',
        group: 'measure',
        label: msg('drawing.barspattern.label', 'Bars Pattern'),
        anchors: [
            { role: 'from', hint: msg('drawing.barspattern.hint.from', 'Click the first bar of the pattern') },
            { role: 'to', hint: msg('drawing.barspattern.hint.to', 'Click the last bar of the pattern') },
        ],
        style: { lineColor: DEFAULT_DRAWING_COLOR, lineWidth: 2, lineStyle: 'solid' },
        props: { mode: 'bars', mirrored: false, flipped: false, pattern: null },
        settings: lineSettings(
            {
                path: 'props.mode',
                label: msg('drawing.barspattern.mode', 'Mode'),
                kind: 'select',
                options: [
                    { value: 'bars', label: msg('drawing.barspattern.mode.bars', 'HL bars') },
                    { value: 'ocbars', label: msg('drawing.barspattern.mode.ocbars', 'OC bars') },
                    { value: 'line', label: msg('drawing.barspattern.mode.line', 'Line - close') },
                    { value: 'lineopen', label: msg('drawing.barspattern.mode.lineopen', 'Line - open') },
                    { value: 'linehigh', label: msg('drawing.barspattern.mode.linehigh', 'Line - high') },
                    { value: 'linelow', label: msg('drawing.barspattern.mode.linelow', 'Line - low') },
                    { value: 'linehl2', label: msg('drawing.barspattern.mode.linehl2', 'Line - HL/2') },
                ],
                group: 'behavior',
            },
            { path: 'props.mirrored', label: msg('drawing.barspattern.mirrored', 'Mirrored'), kind: 'boolean', group: 'behavior' },
            { path: 'props.flipped', label: msg('drawing.barspattern.flipped', 'Flipped'), kind: 'boolean', group: 'behavior' },
        ),
        placed(data) {
            const [a, b] = data.anchors;
            if (!a || !b) return;
            const src = data.bars(Math.min(a.time, b.time), Math.max(a.time, b.time));
            const pattern = copyOf(src);
            if (pattern.length < 2) return;
            // The two points become the ends of the copy, its first close at the first click's price.
            a.time = src[0]!.time;
            b.time = src[pattern.length - 1]!.time;
            b.price = a.price + pattern[pattern.length - 1]![3] - pattern[0]![3];
            return { pattern };
        },
        shapes(ctx) {
            const [pa, pb, pc] = ctx.anchors;
            const [a, b] = ctx.points;
            if (!pa || !a) return [];
            if (!pb || !b) return [{ kind: 'marker', at: a, shape: 'circle', size: 6, fill: true }];
            // Drawings saved with a third point: the source marked, and its copy there.
            if (pc) return movedCopy(ctx, pa, pb, pc);
            const saved = ctx.props.pattern;
            const bars = saved ?? copyOf(ctx.bars(Math.min(pa.time, pb.time), Math.max(pa.time, pb.time)));
            const n = bars.length;
            if (n < 2) return [{ kind: 'line', from: a, to: b, stroke: { dash: 'dashed', width: 1 } }];
            const { mode, mirrored, flipped } = ctx.props;
            const base = bars[0]![3];
            const rise = bars[n - 1]![3] - base;
            const range = Math.max(...bars.map((v) => v[1])) - Math.min(...bars.map((v) => v[2]));
            // Dragging an end stretches the copy; a pattern that ends where it began has no slope to stretch by.
            const k = saved && Math.abs(rise) > range * 0.03 ? (pb.price - pa.price) / rise : 1;
            const y = (v: number): number => ctx.y(pa.price + (flipped ? rise - (v - base) : v - base) * k);
            const x = (i: number): number => lerp(a[0], b[0], (mirrored ? n - 1 - i : i) / (n - 1));
            if (mode === 'bars' || mode === 'ocbars') {
                const w = Math.max(1, Math.min(8, (Math.abs(b[0] - a[0]) / (n - 1)) * 0.55));
                const [hi, lo] = mode === 'bars' ? [1, 2] : [0, 3];
                return bars.map((v, i): DrawingShape => {
                    const y1 = y(v[hi as 0 | 1]);
                    const y2 = y(v[lo as 2 | 3]);
                    return { kind: 'line', from: [x(i), y1], to: [x(i), Math.abs(y2 - y1) < 1 ? y1 + 1 : y2], stroke: { width: w, dash: 'solid' } };
                });
            }
            const value = (v: PatternBar): number => (mode === 'lineopen' ? v[0] : mode === 'linehigh' ? v[1] : mode === 'linelow' ? v[2] : mode === 'linehl2' ? (v[1] + v[2]) / 2 : v[3]);
            return [{ kind: 'path', points: bars.map((v, i) => [x(i), y(value(v))] as ShapePoint) }];
        },
    });

    // ── Forecasting: Ghost Feed — synthetic candles that follow the path you click ──
    interface Ghost {
        time: number;
        open: number;
        high: number;
        low: number;
        close: number;
    }
    interface GhostState {
        interval: number;
        candles: Ghost[];
    }
    defineDrawing<Record<string, unknown>, GhostState>({
        type: 'ghostfeed',
        group: 'measure',
        label: msg('drawing.ghostfeed.label', 'Ghost Feed'),
        placementHint: msg('drawing.ghostfeed.placementHint', 'Click the path the price takes; double-click or Enter to finish'),
        anchors: { min: 2, max: 40 },
        style: { lineColor: DEFAULT_DRAWING_COLOR, lineWidth: 1, lineStyle: 'solid' },
        settings: lineSettings(),
        compute(ctx) {
            const anchors = [...ctx.anchors].sort((x, y) => x.time - y.time);
            const recent = ctx.bars(-Infinity, Infinity).slice(-200);
            let interval = 0;
            for (let i = recent.length - 1; i > 0 && interval <= 0; i -= 1) interval = recent[i]!.time - recent[i - 1]!.time;
            if (!(interval > 0)) interval = 60_000;
            const avgRange = recent.length ? recent.reduce((s, bar) => s + (bar.high - bar.low), 0) / recent.length : 0;
            // Seeded noise: the same path always gives the same candles (no flicker).
            let seed = anchors.reduce((h, a) => (h * 31 + Math.round(a.time / 1000) + Math.round(a.price * 100)) >>> 0, 7) || 1;
            const rand = (): number => {
                seed = (seed * 1664525 + 1013904223) >>> 0;
                return seed / 4294967296;
            };
            const candles: Ghost[] = [];
            let prev = anchors[0]?.price ?? 0;
            for (let i = 1; i < anchors.length; i += 1) {
                const s = anchors[i - 1]!;
                const e = anchors[i]!;
                const n = Math.max(1, Math.round((e.time - s.time) / interval));
                for (let j = 1; j <= n; j += 1) {
                    const base = lerp(s.price, e.price, j / n);
                    const close = j === n ? e.price : base + (rand() - 0.5) * avgRange * 0.6;
                    const open = prev;
                    const wick = avgRange * (0.15 + rand() * 0.35);
                    candles.push({ time: s.time + Math.round(((e.time - s.time) * j) / n), open, close, high: Math.max(open, close) + wick, low: Math.min(open, close) - wick });
                    prev = close;
                }
            }
            return { interval, candles };
        },
        shapes(ctx) {
            const pts = ctx.points;
            if (pts.length === 0) return [];
            const out: DrawingShape[] = [];
            const candles = ctx.state?.candles ?? [];
            out.push({ kind: 'path', points: pts, stroke: { color: NEUTRAL, width: 1 }, opacity: 0.8 });
            const interval = ctx.state?.interval ?? 0;
            const w = candles.length && interval ? Math.max(1, Math.abs(ctx.x(candles[0]!.time + interval) - ctx.x(candles[0]!.time)) * 0.6) : 4;
            for (const c of candles) {
                const x = ctx.x(c.time);
                if (x < -w || x > ctx.width + w) continue;
                const color = c.close >= c.open ? ctx.theme.up : ctx.theme.down;
                out.push({ kind: 'line', from: [x, ctx.y(c.high)], to: [x, ctx.y(c.low)], stroke: { color, width: 1 }, opacity: 0.55 });
                out.push({ kind: 'rect', from: [x - w / 2, ctx.y(c.open)], to: [x + w / 2, ctx.y(c.close)], fill: color, stroke: null, opacity: 0.55 });
            }
            return out;
        },
        priceRange(data) {
            const cs = data.state?.candles;
            if (!cs || cs.length === 0) return null;
            return { min: Math.min(...cs.map((c) => c.low)), max: Math.max(...cs.map((c) => c.high)) };
        },
    });
}

/** A Bars Pattern saved with three points: the source stretch marked, its bars copied to the third. */
function movedCopy(ctx: ShapeContext<{ mode: string }>, pa: DrawingPoint, pb: DrawingPoint, pc: DrawingPoint): DrawingShape[] {
    const [a, b] = ctx.points;
    if (!a || !b) return [];
    const lo = Math.min(pa.time, pb.time);
    const hi = Math.max(pa.time, pb.time);
    const src = ctx.bars(lo, hi);
    const out: DrawingShape[] = [{ kind: 'rect', from: [Math.min(a[0], b[0]), 0], to: [Math.max(a[0], b[0]), ctx.height], fill: ctx.style.lineColor, opacity: 0.06, stroke: null, hit: false }];
    if (src.length === 0) return out;
    const first = src[0]!;
    const dt = pc.time - first.time;
    const dp = pc.price - first.open;
    const xs = src.map((bar) => ctx.x(bar.time + dt));
    const step = xs.length > 1 ? Math.abs(xs[xs.length - 1]! - xs[0]!) / (xs.length - 1) : 6;
    const tick = Math.max(1, Math.min(6, step * 0.35));
    if (ctx.props.mode === 'line') {
        out.push({ kind: 'path', points: src.map((bar, i) => [xs[i]!, ctx.y(bar.close + dp)] as ShapePoint) });
        return out;
    }
    src.forEach((bar: ShapeBar, i) => {
        const x = xs[i]!;
        const color = bar.close >= bar.open ? ctx.theme.up : ctx.theme.down;
        out.push({ kind: 'line', from: [x, ctx.y(bar.high + dp)], to: [x, ctx.y(bar.low + dp)], stroke: { color, width: 1 }, opacity: 0.7 });
        out.push({ kind: 'line', from: [x - tick, ctx.y(bar.open + dp)], to: [x, ctx.y(bar.open + dp)], stroke: { color, width: 1 }, opacity: 0.7, hit: false });
        out.push({ kind: 'line', from: [x, ctx.y(bar.close + dp)], to: [x + tick, ctx.y(bar.close + dp)], stroke: { color, width: 1 }, opacity: 0.7, hit: false });
    });
    return out;
}
