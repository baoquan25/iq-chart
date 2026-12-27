import { msg } from '../../../core/i18n/message';
import type { OHLCV } from '../../../core/model/ohlcv';
import { registerChartType } from '../../../chart-types/registry';
import { beginPlotFrame } from '../core/plotDirection';
import { registerRendererLayer, type RendererLayerArgs, type RendererLayerInstance } from '../layers';
import { KAGI, LINE_BREAK, POINT_AND_FIGURE, RENKO, type ReshapedBar } from '../../../core/price-styles/reshaped';
import type { BarTransform } from '../../../core/price-styles/BarTransform';


const HIGH_LOW_COLOR = '#2962ff';
const LINE_WIDTH = 2;

type Paint = (ctx: CanvasRenderingContext2D, a: RendererLayerArgs, i0: number, i1: number) => void;

const yOf = (a: RendererLayerArgs, price: number): number => a.coords.priceToY(price, a.scale, a.bounds);
const xOf = (a: RendererLayerArgs, i: number): number => a.coords.logicalToX(i);

/** One style's canvas: it draws only while its own style is the one shown. */
class StyleLayer implements RendererLayerInstance {
    private canvas: HTMLCanvasElement | null = null;
    private ctx: CanvasRenderingContext2D | null = null;

    constructor(
        private readonly id: string,
        private readonly paint: Paint,
    ) {}

    mount(canvas: HTMLCanvasElement): void {
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d');
    }

    hasContent(a: RendererLayerArgs): boolean {
        return a.priceStyle === this.id && a.bars.length > 0;
    }

    render(a: RendererLayerArgs): void {
        const { canvas, ctx } = this;
        if (!canvas || !ctx) return;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        beginPlotFrame(ctx, a.coords.dpr);
        const range = a.coords.visibleLogicalRange();
        const i0 = Math.max(0, Math.floor(range.from));
        const i1 = Math.min(a.bars.length - 1, Math.ceil(range.to));
        if (i1 < i0) return;
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, a.bounds.top, a.coords.width, a.bounds.height);
        ctx.clip();
        this.paint(ctx, a, i0, i1);
        ctx.restore();
    }

    destroy(): void {
        this.canvas = null;
        this.ctx = null;
    }
}

/** A candle: wick, then a body of `width` px, hollow (outline only) or filled. */
function candle(ctx: CanvasRenderingContext2D, a: RendererLayerArgs, i: number, bar: OHLCV, color: string, width: number, hollow: boolean): void {
    const x = Math.round(xOf(a, i)) + 0.5;
    const top = yOf(a, Math.max(bar.open, bar.close));
    const bottom = yOf(a, Math.min(bar.open, bar.close));
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, yOf(a, bar.high));
    ctx.lineTo(x, top);
    ctx.moveTo(x, bottom);
    ctx.lineTo(x, yOf(a, bar.low));
    ctx.stroke();
    const w = Math.max(1, Math.round(width));
    const h = Math.max(1, bottom - top);
    const left = x - w / 2;
    if (hollow && w > 2 && h > 2) ctx.strokeRect(left, top + 0.5, w, h - 1);
    else {
        ctx.fillStyle = color;
        ctx.fillRect(left, top, w, h);
    }
}

/** Hollow candles: a rising bar (close above its open) is hollow, a falling one filled; the
 *  color follows the close against the PREVIOUS close. */
const paintHollow: Paint = (ctx, a, i0, i1) => {
    const width = a.coords.bodySpacing() * 0.7;
    for (let i = i0; i <= i1; i += 1) {
        const bar = a.bars[i]!;
        const prevClose = a.bars[i - 1]?.close ?? bar.open;
        candle(ctx, a, i, bar, bar.close >= prevClose ? a.theme.upColor : a.theme.downColor, width, bar.close > bar.open);
    }
};

/** Volume candles: the body width follows the bar's volume against the busiest bar in view. */
const paintVolumeCandles: Paint = (ctx, a, i0, i1) => {
    let max = 0;
    for (let i = i0; i <= i1; i += 1) max = Math.max(max, a.bars[i]!.volume ?? 0);
    const full = a.coords.bodySpacing() * 0.9;
    for (let i = i0; i <= i1; i += 1) {
        const bar = a.bars[i]!;
        const share = max > 0 ? (bar.volume ?? 0) / max : 1;
        candle(ctx, a, i, bar, bar.close >= bar.open ? a.theme.upColor : a.theme.downColor, full * (0.25 + 0.75 * share), false);
    }
};

/** A series of points as one polyline. */
function polyline(ctx: CanvasRenderingContext2D, a: RendererLayerArgs, i0: number, i1: number, price: (b: OHLCV) => number): void {
    ctx.beginPath();
    for (let i = Math.max(0, i0 - 1); i <= i1; i += 1) {
        const x = xOf(a, i);
        const y = yOf(a, price(a.bars[i]!));
        if (i === Math.max(0, i0 - 1)) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
    }
    ctx.stroke();
}

/** The area between two series of bar prices. */
function band(ctx: CanvasRenderingContext2D, a: RendererLayerArgs, i0: number, i1: number, upper: (b: OHLCV) => number, lower: (b: OHLCV) => number, fill: string): void {
    const from = Math.max(0, i0 - 1);
    ctx.beginPath();
    for (let i = from; i <= i1; i += 1) {
        const x = xOf(a, i);
        const y = yOf(a, upper(a.bars[i]!));
        if (i === from) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
    }
    for (let i = i1; i >= from; i -= 1) ctx.lineTo(xOf(a, i), yOf(a, lower(a.bars[i]!)));
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
}

/** HLC area: the high and low lines with the close between them, each side tinted its color. */
const paintHlcArea: Paint = (ctx, a, i0, i1) => {
    const { upColor, downColor } = a.theme;
    band(ctx, a, i0, i1, (b) => b.high, (b) => b.close, `${upColor}33`);
    band(ctx, a, i0, i1, (b) => b.close, (b) => b.low, `${downColor}33`);
    ctx.lineWidth = LINE_WIDTH;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = upColor;
    polyline(ctx, a, i0, i1, (b) => b.high);
    ctx.strokeStyle = downColor;
    polyline(ctx, a, i0, i1, (b) => b.low);
    ctx.strokeStyle = a.theme.textColor;
    polyline(ctx, a, i0, i1, (b) => b.close);
};

/** High-low: a floating bar from each bar's low to its high. */
const paintHighLow: Paint = (ctx, a, i0, i1) => {
    const width = Math.max(1, Math.round(a.coords.bodySpacing() * 0.7));
    ctx.fillStyle = HIGH_LOW_COLOR;
    for (let i = i0; i <= i1; i += 1) {
        const bar = a.bars[i]!;
        const top = yOf(a, bar.high);
        const bottom = yOf(a, bar.low);
        ctx.fillRect(Math.round(xOf(a, i)) - width / 2, top, width, Math.max(1, bottom - top));
    }
};

/** Kagi: each line runs from where the previous one turned; it is thick (yang) once it rises above
 *  the last shoulder and thin (yin) once it falls below the last waist, and changes mid-line. */
const paintKagi: Paint = (ctx, a, i0, i1) => {
    let thick = true;
    let shoulder = Infinity;
    let waist = -Infinity;
    // The state at the first visible line comes from the lines before it.
    const segment = (x: number, from: number, to: number): void => {
        ctx.strokeStyle = thick ? a.theme.upColor : a.theme.downColor;
        ctx.lineWidth = thick ? 3 : 1;
        ctx.beginPath();
        ctx.moveTo(x, yOf(a, from));
        ctx.lineTo(x, yOf(a, to));
        ctx.stroke();
    };
    for (let i = 0; i <= i1; i += 1) {
        const line = a.bars[i]!;
        const x = Math.round(xOf(a, i)) + 0.5;
        const draw = i >= i0 - 1;
        if (draw && i > 0) {
            ctx.strokeStyle = thick ? a.theme.upColor : a.theme.downColor;
            ctx.lineWidth = thick ? 3 : 1;
            ctx.beginPath();
            ctx.moveTo(Math.round(xOf(a, i - 1)) + 0.5, yOf(a, line.open));
            ctx.lineTo(x, yOf(a, line.open));
            ctx.stroke();
        }
        const rising = line.close > line.open;
        const level = rising ? shoulder : waist;
        const turns = rising ? !thick && line.close > shoulder : thick && line.close < waist;
        if (turns && (rising ? level > line.open : level < line.open)) {
            if (draw) segment(x, line.open, level);
            thick = rising;
            if (draw) segment(x, level, line.close);
        } else {
            if (turns) thick = rising;
            if (draw) segment(x, line.open, line.close);
        }
        if (rising) shoulder = line.close;
        else waist = line.close;
    }
};

/** Point & figure: a column of X boxes while the price rises, of O boxes while it falls. */
const paintPointFigure: Paint = (ctx, a, i0, i1) => {
    const w = Math.max(3, a.coords.bodySpacing() * 0.8);
    ctx.lineWidth = 1.5;
    for (let i = i0; i <= i1; i += 1) {
        const col = a.bars[i] as ReshapedBar;
        const box = col.box;
        if (!box) continue;
        const up = col.close > col.open;
        const x = xOf(a, i);
        ctx.strokeStyle = up ? a.theme.upColor : a.theme.downColor;
        ctx.beginPath();
        for (let p = col.low; p <= col.high + box * 1e-6; p += box) {
            // Each box spans [p - box, p] for an X column and [p, p + box] for an O one.
            const yTop = yOf(a, up ? p : p + box);
            const yBot = yOf(a, up ? p - box : p);
            const h = Math.max(2, yBot - yTop);
            const r = Math.min(w, h) / 2 - 1;
            const cy = (yTop + yBot) / 2;
            if (r <= 0.5) continue;
            if (up) {
                ctx.moveTo(x - r, cy - r);
                ctx.lineTo(x + r, cy + r);
                ctx.moveTo(x + r, cy - r);
                ctx.lineTo(x - r, cy + r);
            } else {
                ctx.moveTo(x + r, cy);
                ctx.ellipse(x, cy, r, r, 0, 0, Math.PI * 2);
            }
        }
        ctx.stroke();
    }
};

const STYLES: ReadonlyArray<{ id: string; label: ReturnType<typeof msg>; paint: Paint; needsVolume?: boolean }> = [
    { id: 'hollowcandles', label: msg('chart.priceStyle.hollowcandles', 'Hollow candles'), paint: paintHollow },
    { id: 'volumecandles', label: msg('chart.priceStyle.volumecandles', 'Volume candles'), paint: paintVolumeCandles, needsVolume: true },
    { id: 'hlcarea', label: msg('chart.priceStyle.hlcarea', 'HLC area'), paint: paintHlcArea },
    { id: 'highlow', label: msg('chart.priceStyle.highlow', 'High-low'), paint: paintHighLow },
];

/** The non-time-based styles: their own series (see reshaped.ts). Renko and Line break
 *  draw as candles; Kagi and Point & figure draw with their own layer. */
const RESHAPED: ReadonlyArray<{ id: string; label: ReturnType<typeof msg>; transform: BarTransform; paint?: Paint }> = [
    { id: 'renko', label: msg('chart.priceStyle.renko', 'Renko'), transform: RENKO },
    { id: 'linebreak', label: msg('chart.priceStyle.linebreak', 'Line break'), transform: LINE_BREAK },
    { id: 'kagi', label: msg('chart.priceStyle.kagi', 'Kagi'), transform: KAGI, paint: paintKagi },
    { id: 'pointfigure', label: msg('chart.priceStyle.pointfigure', 'Point & figure'), transform: POINT_AND_FIGURE, paint: paintPointFigure },
];

/** Register the four styles (idempotent; the constructor calls it with the other built-in
 *  chart types, and layers are picked up by every renderer mounted afterwards). */
export function registerExtraPriceStyles(): void {
    for (const style of STYLES) {
        registerChartType({
            id: style.id,
            label: style.label,
            basePainting: 'none',
            // These need a high and a low per bar (and a volume for volume candles).
            supports: (facts) => facts.ohlc !== false && (!style.needsVolume || facts.volume !== false),
        });
        registerRendererLayer({ id: style.id, placement: 'above-data', create: () => new StyleLayer(style.id, style.paint) });
    }
    for (const style of RESHAPED) {
        const paint = style.paint;
        registerChartType({
            id: style.id,
            label: style.label,
            barTransform: style.transform,
            basePainting: paint ? 'none' : 'candles',
        });
        if (paint) registerRendererLayer({ id: style.id, placement: 'above-data', create: () => new StyleLayer(style.id, paint) });
    }
}
