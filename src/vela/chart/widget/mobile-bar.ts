// Mobile bottom bar — the ONE navigation surface of the mobile chrome. A fixed column —
// symbol (fullscreen search) and timeframe (drawer) — then a horizontal scroller with
// indicators (fullscreen picker), drawings (drawer), the three-dots drawer (everything
// else), undo and redo, and chart settings when the shell passes `onSettingsClick` (the
// workspace lists Chart settings in the three-dots drawer instead). It replaces BOTH desktop bars: this stylesheet also carries the mobile
// visibility flips for the topbar and the desktop bottombar, so the whole swap lives
// in one place and follows the root's `data-layout` attribute with no JS.
import { msg } from '../core/i18n/message';
import { textOf } from '../core/i18n/text';
import type { MessageLike, Translator } from '../core/i18n/types';
import { iconEl } from '@luxalgo/vela-ui/icons';
import { injectChromeStyles } from '../ui/chromeStyles';
import { parseSymbol } from '../data/ProviderRegistry';
import { timeframeLabel } from './timeframe';
import { mobilePlacement, widgetActions, type WidgetContext } from './contributions';
import { TOPBAR_BUILTIN_IDS } from './topbar-composition';
import { css } from '@luxalgo/vela-ui/css';
import { t } from '@luxalgo/vela-ui/t';

const STYLE_ID = 'widget-mobilebar';
const CSS = css`@layer chrome {

.mobilebar {
    display: none;
    align-items: stretch;
    gap: 2px;
    padding: 3px 6px calc(3px + env(safe-area-inset-bottom, 0px)) 6px;
    /* Plain theme background (white by default) with a faint hairline on top that
       separates the bar from the chart. */
    background: ${t.bg};
    border-top: 1px solid ${t.border.faint};
    color: ${t.fg.muted};
    flex: none;
}
[data-layout='mobile'] .mobilebar { display: flex; }
[data-layout='mobile'] .widget-topbar { display: none; }
[data-layout='mobile'] .widget-bottombar { display: none; }
.mb-item {
    all: unset;
    box-sizing: border-box;
    flex: 0 0 auto;
    /* 36px-tall stops: a compact bar, under the 44px touch guideline (the stops stay 44px wide). */
    min-width: 40px;
    min-height: 36px;
    padding: 0 8px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    border-radius: ${t.radius.md};
    cursor: pointer;
    color: ${t.fg.bright};
    font-size: 13px;
    font-weight: 600;
    -webkit-tap-highlight-color: transparent;
}
.mb-item[hidden] { display: none; }
.mb-item[hidden] { display: none !important; }
.mb-item:active { background: ${t.hover}; }
.mb-item:disabled { opacity: 0.35; cursor: default; background: none; }
/* Two zones: the symbol and timeframe are the bar's fixed column, and every other stop
   lives in a horizontal scroller beside it — on a narrow phone the icons scroll under
   nothing, the symbol and timeframe never move. */
/* The fixed column keeps its full width (the icon scroller does all the giving way): it
   only cuts the symbol once it reaches its cap. */
.mb-fixed { flex: 0 0 auto; min-width: 0; max-width: 60%; display: flex; align-items: stretch; gap: 10px; padding-right: 6px; }
.mb-fixed .mb-symbol { min-width: 56px; }
/* A ticker too long for its box fades out at the right edge instead of ending in "…"
   (set from JS only while the text actually overflows). */
.mb-symbol[data-overflow] { -webkit-mask-image: linear-gradient(to right, #000 calc(100% - 22px), transparent); mask-image: linear-gradient(to right, #000 calc(100% - 22px), transparent); }
.mb-scroll {
    flex: 1 1 0;
    min-width: 0;
    display: flex;
    align-items: stretch;
    gap: 0;
    overflow-x: auto;
    overflow-y: hidden;
    overscroll-behavior-x: contain;
    touch-action: pan-x;
    scrollbar-width: none;
    -webkit-overflow-scrolling: touch;
}
.mb-scroll::-webkit-scrollbar { display: none; }
/* Wide, fixed-pitch stops: on a phone the row runs past the bar's right edge, and the
   cut-off stop there says "swipe for more". */
.mb-scroll .mb-item { flex: 0 0 auto; min-width: 44px; padding: 0 6px; }
/* The scroller's edges fade where more stops wait out of view (data set from the scroll
   position): the right edge until the end is reached, the left once scrolled. */
.mb-scroll[data-more-end] { -webkit-mask-image: linear-gradient(to right, #000 calc(100% - 28px), transparent); mask-image: linear-gradient(to right, #000 calc(100% - 28px), transparent); }
.mb-scroll[data-more-start] { -webkit-mask-image: linear-gradient(to right, transparent, #000 16px); mask-image: linear-gradient(to right, transparent, #000 16px); }
.mb-scroll[data-more-start][data-more-end] { -webkit-mask-image: linear-gradient(to right, transparent, #000 16px, #000 calc(100% - 28px), transparent); mask-image: linear-gradient(to right, transparent, #000 16px, #000 calc(100% - 28px), transparent); }
.mb-item .icon { font-size: 18px; width: 18px; height: 18px; }
/* The plus spans 10.4 of its 16-grid, like the Drawings pencil: a 20px box gives it the
   larger, airier look of the bar's reference design. */
.mb-indicators .icon { font-size: 22px; width: 22px; height: 22px; }
/* Every stop's glyph is drawn to about the same 13.5px extent and line weight: the pencil
 * is the measure, the others are fitted to it. */
.mb-indicators .icon > svg { transform: translateY(0.45px) scale(1.06, 0.92); }
.mb-more .icon > svg { transform: scale(0.86); }
.mb-more .icon > svg * { stroke-width: 1.4; }
.mb-undo .icon > svg path, .mb-redo .icon > svg path { stroke-width: 1.2; }
/* The timeframe label's ink ("1h": the h's ascender, 0.77em) matches the icons' 12.1px height. The
   label has no descender, so centring its line box leaves the ink ~0.8px high: 1.5px of top padding
   (half of it lands as offset in the centred stop) lines its middle up with the icons'. */
.mb-tf { font-size: 14px; font-weight: 700; padding-top: 1.5px; color: ${t.fg.muted}; }
/* Every icon stop is drawn grey, not in the symbol's text colour. */
.mb-scroll .mb-item { color: ${t.fg.muted}; }
/* Undo / redo read as on/off: dark while there is a step to replay, faded grey when not. */
.mb-scroll .mb-undo, .mb-scroll .mb-redo { color: ${t.fg}; }
.mb-scroll .mb-undo:disabled, .mb-scroll .mb-redo:disabled { opacity: 0.4; }
/* A lit stop (the maximize toggle while something is isolated): the inverse
   "selected" chip — white on the dark theme, dark on the light one. */
.mb-item.mb-on, .mb-item.mb-on:active { background: ${t.selected.bg}; color: ${t.selected.fg}; }
/* Left-aligned contributed actions get their own stops (the built-in indicators
   slot) — the wrapper is layout-transparent so each stop flexes like a sibling. */
.mb-actions { display: contents; }
.mb-symbol {
    /* The only stop that may shrink: a long ticker is cut (and faded) instead of pushing the icons off. */
    flex: 0 1 auto;
    min-width: 0;
    /* Same size, weight and vertical placement as the timeframe label beside it (its 1.5px
       top nudge, taken out of the 36px line), so the two read as one line of text. */
    padding: 1.5px 4px 0;
    font-size: 14px;
    font-weight: 700;
    letter-spacing: 0.2px;
    color: ${t.fg};
    white-space: nowrap;
    overflow: hidden;
    text-overflow: clip;
    display: block;
    line-height: 34.5px;
    text-align: left;
}

}`;

const TEXT = {
    symbolSearch: msg('widget.mobileBar.symbolSearch', 'Symbol search'),
    timeframe: msg('widget.mobileBar.timeframe', 'Timeframe'),
    indicators: msg('widget.mobileBar.indicators', 'Indicators'),
    drawings: msg('widget.mobileBar.drawings', 'Drawings'),
    maximizeChart: msg('widget.mobileBar.maximizeChart', 'Maximize chart'),
    restoreLayout: msg('widget.mobileBar.restoreLayout', 'Restore layout'),
    more: msg('widget.mobileBar.more', 'More'),
    chartSettings: msg('widget.mobileBar.chartSettings', 'Chart settings'),
    // The three-dots drawer's own strings: the same two actions, moved onto the bar.
    undo: msg('widget.moreDrawer.undo', 'Undo'),
    redo: msg('widget.moreDrawer.redo', 'Redo'),
};

export interface MobileBarOptions {
    symbol: string;
    timeframe: string;
    onSymbolClick: () => void;
    onTimeframeClick: () => void;
    /** Omitted ⇒ no indicators stop (the composition hides the 'indicators' slot, or
     *  the deprecated `indicatorPicker: false`). A slot OVERRIDE keeps the stop — the
     *  shell passes a callback routed to the override. */
    onIndicatorsClick?: () => void;
    /** Omitted ⇒ no drawings stop (the shell disabled user drawings — `drawings: false`). */
    onDrawingsClick?: () => void;
    /** Omitted ⇒ no maximize stop (single-chart shells — nothing to isolate). The
     *  workspace passes a toggle that isolates the active chart over the grid;
     *  {@link setMaximizeActive} lights the stop while something is isolated. */
    onMaximizeClick?: () => void;
    onMoreClick: () => void;
    /** Omitted (with onRedoClick) ⇒ no undo/redo stops (the composition removed
     *  `'undo-redo'`). They sit right of the three-dots stop; {@link setHistoryState}
     *  greys out the one with nothing to replay. */
    onUndoClick?: () => void;
    onRedoClick?: () => void;
    /** Omitted ⇒ no settings stop (the shell lists Chart settings in the three-dots drawer). */
    onSettingsClick?: () => void;
    /** Live widget context — left-aligned contributed actions (`align: 'left'`)
     *  project as icon-only stops in the indicators slot. */
    getContext?: () => WidgetContext;
    /** The shell's translator. Absent: English. */
    i18n?: Translator;
}

export class MobileBar {
    readonly el: HTMLElement;
    private readonly symbolEl: HTMLElement;
    private readonly tfEl: HTMLElement;
    /** The maximize toggle stop (null when the shell has nothing to isolate). */
    private readonly maxEl: HTMLButtonElement | null;
    /** Left-aligned contributed actions — filled by {@link renderActions}. */
    private readonly actionsHost: HTMLElement;
    /** The indicators stop (null when the shell has no indicator surface). */
    private readonly indicatorsEl: HTMLButtonElement | null;
    /** The undo / redo stops (null when the shell hides undo-redo). */
    private readonly undoEl: HTMLButtonElement | null;
    private readonly redoEl: HTMLButtonElement | null;
    private readonly opts: MobileBarOptions;
    /** Each fixed stop's accessible name, re-read by {@link relocalize}. */
    private readonly labels: Array<{ el: HTMLElement; label: MessageLike }> = [];
    private timeframe: string;
    private maximizeActive = false;

    private t(text: MessageLike): string {
        return textOf(this.opts.i18n, text);
    }

    constructor(host: HTMLElement, opts: MobileBarOptions) {
        this.opts = opts;
        const doc = host.ownerDocument;
        injectChromeStyles(STYLE_ID, CSS, doc);
        this.el = doc.createElement('div');
        this.el.className = 'mobilebar';

        this.timeframe = opts.timeframe;
        const item = (cls: string, label: MessageLike, onClick: () => void, icon?: string): HTMLButtonElement => {
            const b = doc.createElement('button');
            b.className = `mb-item ${cls}`;
            b.setAttribute('aria-label', this.t(label));
            this.labels.push({ el: b, label });
            if (icon) b.appendChild(iconEl(icon, doc));
            b.addEventListener('click', onClick);
            return b;
        };

        this.symbolEl = item('mb-symbol', TEXT.symbolSearch, opts.onSymbolClick);
        this.symbolEl.textContent = parseSymbol(opts.symbol).ticker;
        this.tfEl = item('mb-tf', TEXT.timeframe, opts.onTimeframeClick);
        this.tfEl.textContent = timeframeLabel(opts.timeframe, opts.i18n);
        const onIndicators = opts.onIndicatorsClick;
        const indicators = onIndicators ? item('mb-indicators', TEXT.indicators, onIndicators, 'macd') : null;
        this.indicatorsEl = indicators;
        this.actionsHost = doc.createElement('span');
        this.actionsHost.className = 'mb-actions';
        const onDrawings = opts.onDrawingsClick;
        const drawings = onDrawings ? item('mb-drawings', TEXT.drawings, onDrawings, 'pencil') : null;
        const onMaximize = opts.onMaximizeClick;
        this.maxEl = onMaximize ? item('mb-maximize', TEXT.maximizeChart, onMaximize, 'maximize') : null;
        const more = item('mb-more', TEXT.more, opts.onMoreClick, 'kebab-hollow');
        const onUndo = opts.onUndoClick;
        const onRedo = opts.onRedoClick;
        this.undoEl = onUndo ? item('mb-undo', TEXT.undo, onUndo, 'undo-hook') : null;
        this.redoEl = onRedo ? item('mb-redo', TEXT.redo, onRedo, 'redo-hook') : null;
        this.setHistoryState(false, false); // the shell pushes the live state once a chart is active
        const onSettings = opts.onSettingsClick;
        const settings = onSettings ? item('mb-settings', TEXT.chartSettings, onSettings, 'gear') : null;

        // The fixed column (symbol, timeframe) and the scroller holding every other stop.
        const fixed = doc.createElement('div');
        fixed.className = 'mb-fixed';
        fixed.append(this.symbolEl, this.tfEl);
        const scroll = doc.createElement('div');
        scroll.className = 'mb-scroll';
        const opt = (b: HTMLElement | null): HTMLElement[] => (b ? [b] : []);
        scroll.append(...opt(indicators), this.actionsHost, ...opt(drawings), ...opt(this.maxEl), more, ...opt(this.undoEl), ...opt(this.redoEl), ...opt(settings));
        this.el.append(fixed, scroll);
        host.appendChild(this.el);
        this.scrollEl = scroll;
        // Edge fades follow the scroll position, the bar's width and the stops it holds.
        const fades = (): void => this.updateFades();
        scroll.addEventListener('scroll', fades, { passive: true });
        const view = doc.defaultView;
        if (view && 'ResizeObserver' in view) {
            this.resizeObs = new view.ResizeObserver(fades);
            this.resizeObs.observe(scroll);
            this.resizeObs.observe(this.symbolEl); // the symbol's own fade follows its width
        }
        this.mutationObs = view && 'MutationObserver' in view ? new view.MutationObserver(fades) : null;
        this.mutationObs?.observe(scroll, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
        this.renderActions();
        this.updateFades();
    }

    /** The scroller holding every stop after the fixed symbol / timeframe column. */
    private readonly scrollEl: HTMLElement;
    private resizeObs: ResizeObserver | null = null;
    private readonly mutationObs: MutationObserver | null;

    /** Fade the scroller's edges where stops wait out of view, and the symbol where it overflows. */
    private updateFades(): void {
        const s = this.scrollEl;
        const start = s.scrollLeft > 1;
        const end = s.scrollLeft + s.clientWidth < s.scrollWidth - 1;
        s.toggleAttribute('data-more-start', start);
        s.toggleAttribute('data-more-end', end);
        const sym = this.symbolEl;
        sym.toggleAttribute('data-overflow', sym.scrollWidth > sym.clientWidth + 1);
    }

    /** Re-project the contributed actions placed on the bar (left-aligned by default —
     *  see `mobilePlacement`) as icon-only stops in the indicators slot (call after
     *  registrations change). The rest are three-dots drawer rows. */
    renderActions(): void {
        const ctx = this.opts.getContext?.();
        if (!ctx) return;
        const doc = this.el.ownerDocument;
        this.actionsHost.replaceChildren();
        // Built-in-id actions are slot OVERRIDES — they reach mobile through the slot's
        // own stop (the shell routes it), never as an extra flow stop here.
        const builtin = new Set<string>(TOPBAR_BUILTIN_IDS);
        for (const action of widgetActions('topbar', ctx).filter((a) => mobilePlacement(a) === 'bar' && !builtin.has(a.id))) {
            const b = doc.createElement('button');
            b.className = 'mb-item';
            b.dataset.actionId = action.id;
            const label = textOf(ctx.i18n ?? this.opts.i18n, action.label);
            b.setAttribute('aria-label', label);
            if (action.icon) b.appendChild(iconEl(action.icon, doc));
            else b.appendChild(doc.createTextNode(label));
            b.addEventListener('click', () => {
                const c = this.opts.getContext?.();
                if (c) action.run(c);
            });
            this.actionsHost.appendChild(b);
        }
    }

    /** Show or hide the indicators stop (the topbar's `'indicators'` item hidden at runtime). */
    setIndicatorsVisible(visible: boolean): void {
        if (this.indicatorsEl) this.indicatorsEl.hidden = !visible;
    }

    /** Show or hide the undo / redo stops (the topbar's `'undo-redo'` item hidden at runtime). */
    setHistoryVisible(visible: boolean): void {
        if (this.undoEl) this.undoEl.hidden = !visible;
        if (this.redoEl) this.redoEl.hidden = !visible;
    }

    /** Enable the undo / redo stops by what the active chart's history can replay. */
    setHistoryState(canUndo: boolean, canRedo: boolean): void {
        if (this.undoEl) this.undoEl.disabled = !canUndo;
        if (this.redoEl) this.redoEl.disabled = !canRedo;
    }

    setSymbol(symbol: string): void {
        this.symbolEl.textContent = parseSymbol(symbol).ticker;
        this.updateFades(); // a longer / shorter ticker may start or stop overflowing
    }

    setTimeframe(tf: string): void {
        this.timeframe = tf;
        this.tfEl.textContent = timeframeLabel(tf, this.opts.i18n);
    }

    /** Re-read every label in the current language. */
    relocalize(): void {
        for (const { el, label } of this.labels) el.setAttribute('aria-label', this.t(label));
        this.setTimeframe(this.timeframe);
        if (this.maxEl) this.setMaximizeActive(this.maximizeActive);
        this.renderActions();
    }

    /** Light the maximize stop while something is isolated (a chart over the grid,
     *  or a maximized pane inside the active chart) — inverse chip + restore glyph. */
    setMaximizeActive(on: boolean): void {
        if (!this.maxEl) return;
        this.maximizeActive = on;
        this.maxEl.classList.toggle('mb-on', on);
        this.maxEl.setAttribute('aria-label', this.t(on ? TEXT.restoreLayout : TEXT.maximizeChart));
        this.maxEl.replaceChildren(iconEl(on ? 'restore' : 'maximize', this.el.ownerDocument));
    }

    /** Show the maximize stop only while the grid holds more than one chart — on a
     *  one-cell layout there is nothing to isolate, so the stop would be a dead press. */
    setMaximizeVisible(visible: boolean): void {
        if (!this.maxEl) return;
        this.maxEl.hidden = !visible;
    }

    destroy(): void {
        this.resizeObs?.disconnect();
        this.mutationObs?.disconnect();
        this.el.remove();
    }
}
