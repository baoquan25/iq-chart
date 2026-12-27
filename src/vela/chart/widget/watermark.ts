// Symbol watermark — large faded "SYMBOL · TF" centered on the price pane. While the chart
// replays past bars it gives way to a single "Replay" line: a rewind sign, then the word,
// at a larger size.
import { msg } from '../core/i18n/message';
import { textOf } from '../core/i18n/text';
import type { Translator } from '../core/i18n/types';
import { injectChromeStyles } from '../ui/chromeStyles';
import { timeframeLabel } from './timeframe';
import { parseSymbol } from '../data/ProviderRegistry';
import { css } from '@luxalgo/vela-ui/css';
import { t } from '@luxalgo/vela-ui/t';

/** The watermark's largest type size — a lone full-size chart renders at this cap. */
const MAX_FONT_PX = 36;
/** The type size of the replay line's cap — it is the only mark while replaying. */
const MAX_REPLAY_FONT_PX = 72;
/** Floor for tiny cells — the mark is a 5%-opacity background, small is fine. */
const MIN_FONT_PX = 12;
/** Share of the chart width the text may occupy (breathing room at both edges). */
const FILL = 0.9;

const STYLE_ID = 'widget-watermark';
const CSS = css`@layer chrome {

.watermark {
    position: absolute;
    /* Insets follow the renderer-published gutters AND the price-pane vertical
     * bounds (mount container), so the mark centers on the PRICE PANE — never
     * the study panes below, the drawings toolbar, or the price scale. */
    top: var(--price-pane-top, 0px);
    bottom: var(--price-pane-bottom, 0px);
    inset-inline-start: var(--toolbar-gutter, 0px);
    inset-inline-end: var(--scale-gutter, 0px);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    overflow: hidden;
    pointer-events: none;
    z-index: 1;
    color: ${t.fg};
    opacity: 0.05;
    font-size: ${MAX_FONT_PX}px;
    font-weight: 700;
    letter-spacing: 0.04em;
    user-select: none;
    white-space: nowrap;
}
.watermark[data-replay] { font-weight: 400; letter-spacing: 0; }
.watermark-replay {
    display: inline-flex;
    align-items: center;
    gap: 0.25em;
    line-height: 1;
}
/* The rewind sign is 0.78 of the type size. */
.watermark-replay-disc { display: block; width: 0.78em; height: 0.78em; flex: none; }
.watermark [hidden] { display: none !important; }

}`;

/**
 * The font size that fits `textPxAtMax` (the text's width measured AT the cap) into
 * `availPx` of chart width — PURE. Text width scales linearly with font size, so one
 * measurement at the cap decides the whole fit; the size is bounded to
 * [{@link MIN_FONT_PX}, {@link MAX_FONT_PX}]. The chart's OWN width is what bounds the
 * mark — a viewport-relative size overflows small cells in a multi-chart grid.
 */
export function watermarkFontPx(availPx: number, textPxAtMax: number, maxPx: number = MAX_FONT_PX): number {
    if (textPxAtMax <= 0) return maxPx;
    return Math.max(MIN_FONT_PX, Math.min(maxPx, Math.floor((maxPx * availPx * FILL) / textPxAtMax)));
}

/** The replay sign: two filled left-pointing triangles (a rewind). */
const REPLAY_DISC_SVG =
    '<svg class="watermark-replay-disc" viewBox="0 0 100 100" aria-hidden="true">' +
    '<path fill="currentColor" d="M50 11V89L0 50zM100 11V89L50 50z"/>' +
    '</svg>';

const TEXT = {
    replay: msg('widget.watermark.replay', 'Replay'),
    mark: msg('widget.watermark.mark', '{symbol} · {timeframe}'),
};

export class Watermark {
    readonly el: HTMLElement;
    private readonly text: HTMLElement;
    private readonly replayLine: HTMLElement;
    private readonly resizeObserver: ResizeObserver | null = null;
    /** The host's visibility preference (the persisted watermark toggle). */
    private shown = true;
    /** The host's preference for the replay line (its own persisted toggle). */
    private replayShown = true;
    /** The chart is replaying past bars. */
    private replaying = false;
    /** A bar load is in flight with nothing painted — the loading affordance owns the
     *  canvas, so the mark stays out of its way. Starts true: the FIRST `load:start`
     *  fires during chart construction, before any subscriber can see it. */
    private loading = true;
    private readonly replayText: Text;
    private symbol = '';
    private timeframe = '';

    /** `i18n` reads the chart's translator (absent: English). */
    constructor(
        host: HTMLElement,
        symbol: string,
        timeframe: string,
        private readonly i18n: () => Translator | null | undefined = () => null,
    ) {
        injectChromeStyles(STYLE_ID, CSS, host.ownerDocument);
        this.el = host.ownerDocument.createElement('div');
        this.el.className = 'watermark';
        // Opt into the renderer's PNG export, beneath the canvases — on screen the mark
        // sits behind the candles.
        this.el.dataset.screenshot = 'under';
        this.text = host.ownerDocument.createElement('span');
        this.replayLine = host.ownerDocument.createElement('span');
        this.replayLine.className = 'watermark-replay';
        this.replayText = host.ownerDocument.createTextNode(textOf(this.i18n(), TEXT.replay));
        const disc = host.ownerDocument.createElement('span');
        disc.style.display = 'inline-flex';
        disc.innerHTML = REPLAY_DISC_SVG;
        this.replayLine.append(disc, this.replayText);
        this.el.append(this.text, this.replayLine);
        host.appendChild(this.el);
        // The el tracks the price pane (CSS insets on the host), so observing it
        // refits on splitter drags and pane-layout changes.
        if (typeof ResizeObserver !== 'undefined') {
            this.resizeObserver = new ResizeObserver(() => this.fit());
            this.resizeObserver.observe(this.el);
        }
        this.update(symbol, timeframe);
        this.sync();
    }

    setVisible(visible: boolean): void {
        this.shown = visible;
        this.sync();
    }

    /** Show/hide the replay line (the host's toggle); it only ever shows while replaying, and
     *  while it shows it is the only mark. */
    setReplayVisible(visible: boolean): void {
        this.replayShown = visible;
        this.sync();
    }

    /** The chart entered or left a bar replay. */
    setReplaying(replaying: boolean): void {
        this.replaying = replaying;
        this.sync();
    }

    /** Loading and the watermark never share the canvas — hidden while a load is up. */
    setLoading(loading: boolean): void {
        this.loading = loading;
        this.sync();
    }

    private sync(): void {
        const replay = this.replayShown && this.replaying;
        this.text.hidden = !this.shown || replay;
        this.replayLine.hidden = !replay;
        if (replay) this.el.dataset.replay = '';
        else delete this.el.dataset.replay;
        this.el.style.display = (this.shown || replay) && !this.loading ? '' : 'none';
        this.fit();
    }

    update(symbol: string, timeframe: string): void {
        this.symbol = symbol;
        this.timeframe = timeframe;
        const i18n = this.i18n();
        // Bare ticker — the venue prefix is routing identity, not something to watermark.
        this.text.textContent = symbol ? textOf(i18n, TEXT.mark, { symbol: parseSymbol(symbol).ticker, timeframe: timeframeLabel(timeframe, i18n) }) : '';
        this.fit();
    }

    /** Re-read the mark and the replay line in the chart's language. */
    relocalize(): void {
        this.replayText.data = textOf(this.i18n(), TEXT.replay);
        this.update(this.symbol, this.timeframe);
    }

    /** Measure the mark at the cap and shrink it to the price pane's width. */
    private fit(): void {
        const replay = !this.replayLine.hidden;
        const mark = replay ? this.replayLine : this.text;
        if (this.el.clientWidth <= 0 || !mark.textContent) return;
        const cap = replay ? MAX_REPLAY_FONT_PX : MAX_FONT_PX;
        this.el.style.fontSize = `${cap}px`;
        const px = watermarkFontPx(this.el.clientWidth, mark.getBoundingClientRect().width, cap);
        if (px !== cap) this.el.style.fontSize = `${px}px`;
    }

    destroy(): void {
        this.resizeObserver?.disconnect();
        this.el.remove();
    }
}
