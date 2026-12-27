// The "Appearance preview" column of the chart settings dialog: a second, small chart on
// simulated candles that follows every setting as it changes. The chart itself is built by the
// renderer (a factory, so this module never imports it); here live the card around it, the
// legend, the watermark and the sample data.
import type { OHLCV } from '../../../core/model/ohlcv';
import { msg } from '../../../core/i18n/message';
import { textOf, upperCase } from '../../../core/i18n/text';
import type { MessageLike, Translator } from '../../../core/i18n/types';

/** What the legend and the watermark need to know about the preview chart. */
export interface PreviewLook {
    symbol: string;
    barMs: number;
    close: number;
    change: number;
    /** `change` against the previous close, in percent. */
    changePercent: number;
    upColor: string;
    downColor: string;
    textColor: string;
}

/** A chart mounted into the preview's stage. */
export interface PreviewChart {
    /** Re-apply the main chart's current settings; returns what the overlays show. */
    sync(): PreviewLook;
    destroy(): void;
}

/** The host's own display switches (status line, watermark) the overlays follow. */
export interface PreviewParts {
    name: boolean;
    ohlc: boolean;
    change: boolean;
    watermark: boolean;
}

export interface SettingsPreview {
    readonly el: HTMLElement;
    /** Mount the chart — call once the dialog is on screen, so the stage has a size. */
    start(): void;
    sync(): void;
    destroy(): void;
}

const TEXT = {
    title: msg('chart.settings.previewTitle', 'Preview'),
    sample: msg('chart.settings.previewSample', 'Sample data'),
};

export function createSettingsPreview(opts: {
    mount: (stage: HTMLElement) => PreviewChart;
    parts: () => PreviewParts;
    i18n: Translator | null;
}): SettingsPreview {
    const t = (m: MessageLike): string => textOf(opts.i18n, m);
    const div = (className: string, text?: string): HTMLDivElement => {
        const el = document.createElement('div');
        el.className = className;
        if (text !== undefined) el.textContent = text;
        return el;
    };

    const el = div('sd-preview');
    const card = div('sd-preview-card');
    const head = div('sd-preview-head');
    const headSymbol = div('sd-preview-head-symbol');
    head.append(div('sd-preview-sample', t(TEXT.sample)), headSymbol);
    const stage = div('sd-preview-stage');
    const chartHost = div('sd-preview-chart');
    const mark = div('sd-preview-mark');
    const legend = div('sd-preview-legend');
    stage.append(chartHost, mark, legend);
    card.append(head, stage);
    el.append(div('sd-preview-title', upperCase(t(TEXT.title), opts.i18n?.locale)), card);

    let chart: PreviewChart | null = null;

    const paint = (look: PreviewLook): void => {
        const parts = opts.parts();
        const timeframe = intervalLabel(look.barMs);
        const number = (v: number): string => v.toLocaleString(opts.i18n?.locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        const signed = (v: number): string => (v >= 0 ? '+' : '−') + number(Math.abs(v));

        headSymbol.textContent = look.symbol;
        mark.textContent = `${look.symbol} · ${timeframe}`;
        mark.style.display = parts.watermark ? '' : 'none';
        mark.style.color = look.textColor;

        legend.replaceChildren();
        legend.style.color = look.textColor;
        if (parts.name) legend.append(div('sd-preview-name', `${look.symbol} · ${timeframe}`));
        const values = div('sd-preview-values');
        const colored = (text: string): HTMLSpanElement => {
            const span = document.createElement('span');
            span.textContent = text;
            span.style.color = look.change >= 0 ? look.upColor : look.downColor;
            return span;
        };
        if (parts.ohlc) values.append('C ', colored(number(look.close)));
        if (parts.change) values.append(' ', colored(`${signed(look.change)} (${signed(look.changePercent)}%)`));
        if (values.childNodes.length > 0) legend.append(values);
    };

    const sync = (): void => {
        if (chart) paint(chart.sync());
    };

    return {
        el,
        start(): void {
            if (chart) return;
            chart = opts.mount(chartHost);
            sync();
        },
        sync,
        destroy(): void {
            chart?.destroy();
            chart = null;
            el.remove();
        },
    };
}

function intervalLabel(ms: number): string {
    const minutes = Math.round(ms / 60_000);
    if (minutes < 60) return `${Math.max(1, minutes)}m`;
    if (minutes < 1440) return `${Math.round(minutes / 60)}h`;
    if (minutes < 10_080) return `${Math.round(minutes / 1440)}D`;
    return `${Math.round(minutes / 10_080)}W`;
}

/** Simulated candles ending at the running bar: the same shape every time (seeded), scaled to
 *  `price` so the axis reads like the symbol being charted. */
export function previewBars(barMs: number, price: number, count = 120): OHLCV[] {
    let seed = 11;
    const random = (): number => {
        seed = (seed * 16807) % 2147483647;
        return seed / 2147483647;
    };
    const step = price * 0.0012;
    const end = Math.floor(Date.now() / barMs) * barMs;
    const bars: OHLCV[] = [];
    let close = price;
    for (let i = 0; i < count; i++) {
        const open = close;
        // Pulled back toward `price`, so the series chops around it instead of trending away.
        close = open + (random() - 0.5) * 3 * step + (price - open) * 0.12;
        bars.push({
            time: end - (count - 1 - i) * barMs,
            open,
            high: Math.max(open, close) + random() * step * 0.8,
            low: Math.min(open, close) - random() * step * 0.8,
            close,
            volume: 100 + random() * 900,
        });
    }
    return bars;
}
