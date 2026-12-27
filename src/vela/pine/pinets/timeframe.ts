import type { OHLCV, IndicatorModel, DrawingXLoc } from '@luxalgo/vela/plugin';
import type { PinePlot, PinePlotPoint, PineRun } from './PineRun';
import type { FutureBars } from '../../chart/core/trading-calendar';
import { classifyStyle, connectsGaps } from './styleMap';

/**
 * `indicator(timeframe = "240")`: the whole script runs on the bars of another timeframe and
 * its output is shown on the chart's bars. PineTS reads the argument and ignores it, so the
 * runtime feeds it that timeframe's bars, and this file lays the result over the chart.
 *
 * The bars line up as in `request.security` without lookahead. A chart bar shows the last
 * source bar that had closed when the chart bar closed, and the forming chart bar shows the
 * source bar still in progress. With `timeframe_gaps = true` (the default) a value shows only on
 * the chart bar where its source bar closed, and lines connect those bars.
 */

/** The bars a script ran on, next to the chart's: what it takes to show the one on the other. */
export interface TimeframeView {
    /** Timeframe the script runs on, and its bars. */
    timeframe: string;
    source: OHLCV[];
    chartTimeframe: string;
    chart: OHLCV[];
    gaps: boolean;
    /** Close time of a bar where its session decides it; null ⇒ the timeframe does. */
    sessionClose?: (bars: OHLCV[], timeframe: string) => ((openMs: number) => number | null) | null;
    /** Where the source's bars continue past the last one, on a market with trading hours. */
    futureBars?: FutureBars | null;
}

interface Timeframe {
    count: number;
    /** '' = minutes. */
    unit: '' | 'S' | 'D' | 'W' | 'M';
}

const UNIT_MS = { S: 1000, '': 60_000, D: 86_400_000, W: 604_800_000 } as const;

function parseTimeframe(timeframe: string): Timeframe | null {
    const m = /^(\d*)([SDWM]?)$/i.exec(timeframe.trim());
    if (!m || (!m[1] && !m[2])) return null;
    const count = m[1] ? Number(m[1]) : 1;
    return count > 0 ? { count, unit: m[2]!.toUpperCase() as Timeframe['unit'] } : null;
}

/**
 * The timeframe a script asks to run on, or null when that is the chart's own (`""`, or the
 * same one written differently). Throws on anything that is not a timeframe.
 */
export function requestedTimeframe(declared: unknown, chartTimeframe: string): string | null {
    if (typeof declared !== 'string' || !declared.trim()) return null;
    const requested = parseTimeframe(declared);
    if (!requested) throw new Error(`Invalid value of the 'timeframe' argument ('${declared}') in the 'indicator' function.`);
    const chart = parseTimeframe(chartTimeframe);
    return chart && chart.count === requested.count && chart.unit === requested.unit ? null : declared.trim();
}

/** Where a bar opened at `openMs` ends by its timeframe alone. */
function barEnd(openMs: number, timeframe: string): number {
    const tf = parseTimeframe(timeframe);
    if (!tf) return Infinity;
    if (tf.unit !== 'M') return openMs + tf.count * UNIT_MS[tf.unit];
    const d = new Date(openMs);
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + tf.count, d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes());
}

/** Bars run before the chart's first one, so that averages have settled where the chart begins. */
const WARMUP_BARS = 500;
/** The most bars one run asks for: a much lower timeframe than the chart's covers its recent part. */
const MAX_BARS = 20_000;

/** The time from which a run on `timeframe` needs bars to cover the chart. */
export function sourceStart(chart: readonly OHLCV[], timeframe: string): number {
    const first = chart[0]!.time;
    const last = chart[chart.length - 1]!.time;
    const span = barEnd(first, timeframe) - first;
    return Math.max(0, first - WARMUP_BARS * span, last - MAX_BARS * span);
}

/** Bars a `request.*()` call gets of a timeframe no lower than the chart's, as on Pine's basic plans. */
const HISTORY_BARS = 5_000;
/** The chart's newest bars that a lower timeframe covers whatever {@link MAX_BARS} says. */
const COVERED_BARS = 500;

/**
 * The time from which a `request.*()` call loads its series, given the `from` PineTS asks for:
 * the chart's first bar, less a month. That is too short on a higher timeframe, where it
 * leaves a 200-day average nothing to start from, and endless on a much lower one.
 */
export function requestStart(chart: readonly OHLCV[], chartTimeframe: string, timeframe: string, from: number, to: number): number {
    const span = barEnd(to, timeframe) - to;
    if (chart.length === 0 || !Number.isFinite(span)) return from;
    if (span >= barEnd(to, chartTimeframe) - to) return Math.max(0, Math.min(from, to - HISTORY_BARS * span));
    const lead = chart[0]!.time - from;
    const covered = chart[Math.max(0, chart.length - COVERED_BARS)]!.time - lead;
    return Math.max(from, Math.min(to - MAX_BARS * span, covered));
}

/** The bars' close times. A bar ends no later than the next one opens. */
function closeTimes(bars: OHLCV[], timeframe: string, sessionClose: TimeframeView['sessionClose']): number[] {
    const session = sessionClose?.(bars, timeframe);
    return bars.map((bar, i) => Math.min(session?.(bar.time) ?? barEnd(bar.time, timeframe), bars[i + 1]?.time ?? Infinity));
}

/** For each chart bar, the index of the source bar it shows, or -1. */
function alignBars(view: TimeframeView, now: number): number[] {
    const { source, chart, gaps } = view;
    const sourceCloses = closeTimes(source, view.timeframe, view.sessionClose);
    const chartCloses = closeTimes(chart, view.chartTimeframe, view.sessionClose);
    const shown: number[] = [];
    let closed = -1; // last source bar closed by the chart bar's close
    for (let i = 0; i < chart.length; i += 1) {
        const before = closed;
        while (closed + 1 < source.length && sourceCloses[closed + 1]! <= chartCloses[i]!) closed += 1;
        const forming = i === chart.length - 1 && chartCloses[i]! > now;
        if (gaps) shown.push(forming || i === 0 || closed === before ? -1 : closed);
        else shown.push(forming ? source.length - 1 : closed);
    }
    return shown;
}

/** How a plot draws through the bars that have no value; null for one that breaks there. */
function connects(plot: PinePlot): 'slope' | 'step' | null {
    if (!connectsGaps(plot.style)) return null;
    return classifyStyle(plot.style) === 'step' ? 'step' : 'slope';
}

/** Fill the bars between two values along the drawn line, so a fill() between two such plots covers them too. */
function bridgeGaps(data: PinePlotPoint[], how: 'slope' | 'step'): void {
    let from = -1;
    for (let to = 0; to < data.length; to += 1) {
        const end = data[to]!;
        if (typeof end.value !== 'number' || !Number.isFinite(end.value)) continue;
        if (from >= 0) {
            const start = data[from]!.value as number;
            for (let i = from + 1; i < to; i += 1) {
                const value = how === 'step' ? start : start + ((end.value - start) * (i - from)) / (to - from);
                data[i] = { time: data[i]!.time, value, options: how === 'step' ? data[from]!.options : end.options };
            }
        }
        from = to;
    }
}

/** The run's plots with one point per chart bar instead of one per source bar. */
export function spreadOverChart(run: PineRun, view: TimeframeView): PineRun {
    const shown = alignBars(view, Date.now());
    const plots = run.plots.map((plot): PinePlot => {
        const cls = classifyStyle(plot.style);
        switch (cls) {
            // Drawings hold their objects in one point, and are placed by `placeByTime`.
            case 'skip':
            case 'drawing_line':
            case 'drawing_box':
            case 'label':
            case 'drawing_polyline':
            case 'linefill':
            case 'table':
                return plot;
            case 'hline': {
                const level = plot.data.find((d) => typeof d.value === 'number' && Number.isFinite(d.value));
                return level ? { ...plot, data: view.chart.map((bar) => ({ ...level, time: bar.time })) } : plot;
            }
        }
        const byTime = new Map(plot.data.map((d) => [d.time, d]));
        // A candle series is laid out by position, so a bar without a candle still needs an entry.
        const empty = cls === 'candle' || cls === 'bar' ? [NaN, NaN, NaN, NaN] : null;
        const data = view.chart.map((bar, i): PinePlotPoint => {
            const point = byTime.get(view.source[shown[i]!]?.time ?? NaN);
            return point ? { ...point, time: bar.time } : { time: bar.time, value: empty };
        });
        const how = view.gaps ? connects(plot) : null;
        if (how) bridgeGaps(data, how);
        return { ...plot, data };
    });
    return { ...run, plots };
}

/** Drawings placed by `bar_index` count the script's own bars: give them the times of those bars. */
export function placeByTime(model: IndicatorModel, view: TimeframeView): void {
    const { source, timeframe } = view;
    if (source.length === 0) return;
    const last = source.length - 1;
    const span = barEnd(source[last]!.time, timeframe) - source[last]!.time;
    const timeOf = (index: number): number => {
        const i = Math.round(index);
        if (i < 0) return source[0]!.time + i * span;
        if (i <= last) return source[i]!.time;
        return view.futureBars?.(source[last]!.time, i - last)[i - last - 1] ?? source[last]!.time + (i - last) * span;
    };
    const place = <T extends { xloc: DrawingXLoc }>(item: T, ...fields: (keyof T)[]): T => {
        if (item.xloc !== 'bar_index') return item;
        const placed: T = { ...item, xloc: 'bar_time' };
        for (const field of fields) placed[field] = timeOf(item[field] as number) as T[keyof T];
        return placed;
    };
    model.lines = model.lines?.map((line) => place(line, 'x1', 'x2'));
    model.boxes = model.boxes?.map((box) => place(box, 'left', 'right'));
    model.labels = model.labels?.map((label) => place(label, 'x'));
    model.polylines = model.polylines?.map((polyline) => ({ ...polyline, points: polyline.points.map((point) => place(point, 'x')) }));
    model.linefills = model.linefills?.map((fill) => ({ ...fill, line1: place(fill.line1, 'x1', 'x2'), line2: place(fill.line2, 'x1', 'x2') }));
}
