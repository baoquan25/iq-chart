import type { OHLCV } from '../model/ohlcv';
import type { BarTransform } from './BarTransform';

/** A derived bar; P&F columns also say their box size so the painter can draw the boxes. */
export type ReshapedBar = OHLCV & { box?: number };

const ATR_LENGTH = 14;

/** Wilder's ATR over the bars, rounded to two significant digits (the ATR box size). */
function atrBox(raw: readonly OHLCV[]): number {
    const n = raw.length;
    if (n < 2) return raw[0] ? Math.max(Math.abs(raw[0].high - raw[0].low), 1e-9) : 1;
    let atr = 0;
    for (let i = 1; i < n; i += 1) {
        const b = raw[i]!;
        const pc = raw[i - 1]!.close;
        const tr = Math.max(b.high - b.low, Math.abs(b.high - pc), Math.abs(b.low - pc));
        atr = i <= ATR_LENGTH ? atr + (tr - atr) / i : atr + (tr - atr) / ATR_LENGTH;
    }
    if (!(atr > 0)) return 1;
    const p = Math.pow(10, Math.floor(Math.log10(atr)) - 1);
    return Math.max(p, Math.round(atr / p) * p);
}

/**
 * The box size, taken once per series from the history and then kept: an ATR that moved with
 * every new bar would redraw the whole chart on every bar. A new series (another symbol or
 * timeframe, older history loaded) starts from another first bar, and gets its own.
 */
function boxCache(): (raw: readonly OHLCV[]) => number {
    let key: number | null = null;
    let box = 1;
    return (raw) => {
        const first = raw[0]?.time ?? null;
        if (first !== key) {
            key = first;
            box = atrBox(raw.slice(0, -1));
        }
        return box;
    };
}

/** Collects derived bars, giving each the time of the raw bar it formed on and a running seq. */
function collector(): { out: ReshapedBar[]; push(raw: OHLCV, open: number, high: number, low: number, close: number, extra?: Partial<ReshapedBar>): ReshapedBar } {
    const out: ReshapedBar[] = [];
    return {
        out,
        push(raw, open, high, low, close, extra) {
            const bar: ReshapedBar = { time: raw.time, open, high, low, close, seq: out.length, ...extra };
            // A raw bar's volume goes to the first bar it forms.
            if (raw.volume != null && out[out.length - 1]?.time !== raw.time) bar.volume = raw.volume;
            out.push(bar);
            return bar;
        },
    };
}

const reshaping = (full: (raw: readonly OHLCV[]) => OHLCV[]): BarTransform => ({ full, reshapes: true });

/** Renko (traditional, closes): a brick per box of movement, two boxes to reverse. */
function renko(): BarTransform {
    const boxOf = boxCache();
    return reshaping((raw) => {
        const c = collector();
        const first = raw[0];
        if (!first) return c.out;
        const box = boxOf(raw);
        let hi = first.close;
        let lo = first.close;
        for (const bar of raw) {
            for (;;) {
                if (bar.close >= hi + box) {
                    c.push(bar, hi, hi + box, hi, hi + box);
                    lo = hi;
                    hi += box;
                } else if (bar.close <= lo - box) {
                    c.push(bar, lo, lo, lo - box, lo - box);
                    hi = lo;
                    lo -= box;
                } else break;
            }
        }
        return c.out;
    });
}

/** Line break (3 lines, closes): a new line beyond the last one, a reversal past the last three. */
function lineBreak(lines = 3): BarTransform {
    return reshaping((raw) => {
        const c = collector();
        for (const bar of raw) {
            const out = c.out;
            const last = out[out.length - 1];
            const x = bar.close;
            if (!last) {
                if (x !== bar.open) c.push(bar, bar.open, Math.max(bar.open, x), Math.min(bar.open, x), x);
                continue;
            }
            const up = last.close > last.open;
            const recent = out.slice(-lines);
            const top = Math.max(...recent.map((l) => l.high));
            const bottom = Math.min(...recent.map((l) => l.low));
            if (up ? x > last.close : x < last.close) c.push(bar, last.close, Math.max(last.close, x), Math.min(last.close, x), x);
            else if (up ? x < bottom : x > top) c.push(bar, last.open, Math.max(last.open, x), Math.min(last.open, x), x);
        }
        return c.out;
    });
}

/** Kagi (closes): a line keeps going while the price does, and turns after a reversal amount. */
function kagi(): BarTransform {
    const boxOf = boxCache();
    return reshaping((raw) => {
        const c = collector();
        const first = raw[0];
        if (!first) return c.out;
        const reversal = boxOf(raw);
        let cur: ReshapedBar | null = null;
        let dir = 0;
        for (const bar of raw) {
            const x = bar.close;
            if (!cur) {
                cur = c.push(bar, first.close, first.close, first.close, first.close);
                continue;
            }
            if (dir === 0) {
                if (Math.abs(x - cur.open) >= reversal) dir = x > cur.open ? 1 : -1;
                else continue;
            }
            if (dir > 0 ? x > cur.close : x < cur.close) cur.close = x;
            else if (dir > 0 ? x <= cur.close - reversal : x >= cur.close + reversal) {
                cur = c.push(bar, cur.close, cur.close, cur.close, x);
                dir = -dir;
            }
            cur.high = Math.max(cur.open, cur.close);
            cur.low = Math.min(cur.open, cur.close);
        }
        return c.out;
    });
}

/** Point & figure (closes, 3-box reversal): columns of X while it rises, of O while it falls. */
function pointAndFigure(reversalBoxes = 3): BarTransform {
    const boxOf = boxCache();
    return reshaping((raw) => {
        const c = collector();
        const first = raw[0];
        if (!first) return c.out;
        const box = boxOf(raw);
        const floorBox = (p: number): number => Math.floor(p / box + 1e-9) * box;
        const ceilBox = (p: number): number => Math.ceil(p / box - 1e-9) * box;
        let col: ReshapedBar | null = null;
        const start = first.close;
        for (const bar of raw) {
            const x = bar.close;
            if (!col) {
                // The first column starts once the price moves a whole box either way.
                if (x >= ceilBox(start) + box) col = c.push(bar, ceilBox(start), floorBox(x), ceilBox(start), floorBox(x), { box });
                else if (x <= floorBox(start) - box) col = c.push(bar, floorBox(start), floorBox(start), ceilBox(x), ceilBox(x), { box });
                continue;
            }
            const up = col.close > col.open;
            if (up) {
                if (x >= col.high + box) col.high = col.close = floorBox(x);
                else if (x <= col.high - reversalBoxes * box) {
                    const top = col.high - box;
                    col = c.push(bar, top, top, ceilBox(x), ceilBox(x), { box });
                }
            } else if (x <= col.low - box) col.low = col.close = ceilBox(x);
            else if (x >= col.low + reversalBoxes * box) {
                const bottom = col.low + box;
                col = c.push(bar, bottom, floorBox(x), bottom, floorBox(x), { box });
            }
        }
        return c.out;
    });
}

export const RENKO = renko();
export const LINE_BREAK = lineBreak();
export const KAGI = kagi();
export const POINT_AND_FIGURE = pointAndFigure();
