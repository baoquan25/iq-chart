import { formatGrouped, formatPercent, tickDecimals } from '../format/numbers';
import type { FormatSettings } from '../format/types';
import { msg } from '../i18n/message';
import { textOf } from '../i18n/text';
import { englishTranslator, formatSettingsOf } from '../i18n/translator';
import type { MessageLike, Translator } from '../i18n/types';
import type { DrawingPoint, Projector } from './geometry';

/** A symbol's price increments on a pane. */
export interface PriceSteps {
    /** The smallest price increment. */
    tick: number;
    /** One pip, for a symbol quoted in pips (a currency pair): moves count in pips, not ticks. */
    pip?: number;
}

/** A move between two values on a pane, before formatting. */
export interface PriceMove {
    /** The move, snapped to whole ticks when the pane's tick size is known. */
    delta: number;
    /** Fraction digits the move reads at. */
    decimals: number;
    /** The move as a percent of the start value's size; null when the start is zero. */
    percent: number | null;
    /** The move in pips or whole ticks; null when the pane's tick size is unknown. */
    steps: { unit: 'pip' | 'tick'; value: number; decimals: number } | null;
}

/** Decimals for a move on a pane with no known tick size, from the size of its values. */
function fallbackDecimals(a: number, b: number): number {
    const size = Math.max(Math.abs(a), Math.abs(b));
    return size >= 1 ? 2 : size >= 0.01 ? 4 : 6;
}

/** What a move needs to know of the pane it is on. */
export type PriceFacts = Pick<Projector, 'priceSteps' | 'priceDecimals'>;

const finitePositive = (n: number | undefined): n is number => n !== undefined && n > 0 && Number.isFinite(n);

/**
 * The move from `from` to `to` on a pane. With a known tick size the move snaps to whole
 * ticks, so the price, the percent and the step count agree with each other. The percent is
 * taken against the start's size, so a rise reads positive on a series below zero too.
 */
export function priceMove(from: number, to: number, proj: PriceFacts, paneId: string): PriceMove {
    const steps = proj.priceSteps?.(paneId);
    const tick = finitePositive(steps?.tick) ? steps!.tick : undefined;
    const ticks = tick ? Math.round((to - from) / tick) : 0;
    const delta = tick ? ticks * tick : to - from;
    const decimals = proj.priceDecimals?.(paneId) ?? (tick ? tickDecimals(tick) || 2 : fallbackDecimals(from, to)); // like the axis: never a bare integer
    const base = Math.abs(from);
    const percent = base > 0 ? (delta / base) * 100 : null;
    let move: PriceMove['steps'] = null;
    if (tick) {
        const pip = steps?.pip;
        move = finitePositive(pip)
            ? { unit: 'pip', value: delta / pip, decimals: Math.max(0, tickDecimals(tick) - tickDecimals(pip)) }
            : { unit: 'tick', value: ticks, decimals: 0 };
    }
    return { delta, decimals, percent, steps: move };
}

/** The measure label's words; numbers come formatted (`count` picks the plural form). */
const MEASURE_TEXT = {
    bars: msg('drawing.measure.bars', '{count, plural, one {{bars} bar} other {{bars} bars}}'),
    volume: msg('drawing.measure.volume', 'Vol {volume}'),
};

/** Letters of the right-to-left scripts ships packs for (Hebrew, Arabic). */
const RTL_LETTERS = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/;
const LRI = '\u2066';
const RLI = '\u2067';
const PDI = '\u2069';

/**
 * One label segment from a message. The plot paints left to right, where the bidi algorithm
 * would carry a number's sign to its far end once the number stands beside Arabic or Hebrew
 * words; so in a segment with such words each of its `numbers` is isolated left to right.
 */
function segment(i18n: Translator | undefined, message: MessageLike, args: Record<string, string | number>, numbers: readonly string[]): string {
    const text = textOf(i18n, message, args);
    if (!RTL_LETTERS.test(text)) return text;
    const isolated = { ...args };
    for (const key of numbers) isolated[key] = `${LRI}${String(args[key])}${PDI}`;
    return textOf(i18n, message, isolated);
}

/** A line with Arabic or Hebrew words reads right to left, its first segment on the right. */
const directed = (line: string): string => (RTL_LETTERS.test(line) ? `${RLI}${line}${PDI}` : line);

/** `n` at `decimals` in the locale's digits and grouping, with a true minus when it falls. */
function signedNumber(n: number, decimals: number, settings: FormatSettings): string {
    const size = Number(Math.abs(n).toFixed(decimals));
    const text = formatGrouped(size, decimals, settings);
    return size !== 0 && n < 0 ? `−${text}` : text;
}

/** A move as the chart writes it: `13.61 (9.72%) 1,361` — the price, the percent, and the
 *  ticks (or pips) where the pane's are known. `sep` stands before the ticks. */
export function moveText(m: PriceMove, i18n?: Translator, sep = ' '): string {
    const settings = formatSettingsOf(i18n);
    const size = m.percent == null ? null : formatPercent(Math.abs(m.percent), { decimals: 2, signed: false }, settings);
    const minus = m.percent != null && m.percent < 0 && Number(m.percent.toFixed(2)) !== 0 ? '−' : '';
    const steps = m.steps ? `${sep}${signedNumber(m.steps.value, m.steps.decimals, settings)}` : '';
    return `${signedNumber(m.delta, m.decimals, settings)}${size == null ? '' : ` (${minus}${size})`}${steps}`;
}

/** The stretch between two times: its bars (where the chart counts them), its length and the
 *  volume traded in it (where the feed has one). Going back in time reads negative. */
export function spanParts(a: DrawingPoint, b: DrawingPoint, proj: Projector, i18n?: Translator): { bars: string | null; duration: string; volume: string | null } {
    const tr = i18n ?? englishTranslator();
    const sign = b.time < a.time ? '−' : '';
    const n = proj.barsBetween ? Math.round(proj.barsBetween(a.time, b.time)) : null;
    const bars = n == null ? null : segment(i18n, MEASURE_TEXT.bars, { count: n, bars: `${n ? sign : ''}${formatGrouped(n, 0, formatSettingsOf(i18n))}` }, ['bars']);
    const duration = sign + tr.format.duration(Math.abs(b.time - a.time), { style: 'span', surface: 'drawing' });
    let volume = 0;
    for (const bar of proj.barsInRange?.(Math.min(a.time, b.time), Math.max(a.time, b.time)) ?? []) volume += bar.volume ?? 0;
    return { bars, duration, volume: volume > 0 ? segment(i18n, MEASURE_TEXT.volume, { volume: tr.format.compact(volume, { decimals: 3 }) }, ['volume']) : null };
}

/**
 * The measure label between two points: the move with its percent and ticks, then the bars and
 * the time, then the volume. `show` drops the price, the time or the volume line.
 */
export function measureLines(
    a: DrawingPoint,
    b: DrawingPoint,
    proj: Projector,
    paneId: string,
    i18n?: Translator,
    show: { price: boolean; time: boolean; volume: boolean } = { price: true, time: true, volume: true },
): string[] {
    const lines: string[] = [];
    if (show.price) lines.push(moveText(priceMove(a.price, b.price, proj, paneId), i18n));
    if (show.time || show.volume) {
        const span = spanParts(a, b, proj, i18n);
        if (show.time) lines.push(span.bars ? `${span.bars}, ${span.duration}` : span.duration);
        if (show.volume && span.volume) lines.push(span.volume);
    }
    return lines.map(directed);
}
