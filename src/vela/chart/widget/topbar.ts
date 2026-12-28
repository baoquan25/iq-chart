// Topbar — symbol label, timeframe panel, and the price-style dropdown (built-ins +
// every chart type registered through the plugin SDK, labels from the registry).
import { PRICE_STYLE_UNAVAILABLE, priceStyleMessage } from '../chart-types/labels';
import { textOf } from '../core/i18n/text';
import { msg, withValues } from '../core/i18n/message';
import type { MessageArgs, MessageLike, Translator } from '../core/i18n/types';
import { DropdownMenu, type MenuItemDescriptor } from '@luxalgo/vela-ui/dropdown-menu';
import { Tooltip } from '@luxalgo/vela-ui/tooltip';
import { LayoutPicker, type LayoutPickerPreset, type LayoutPickerShape, type LayoutPickerSync } from './layout-picker';
import { iconEl, iconMarkup, registerIcon } from '@luxalgo/vela-ui/icons';
import { injectChromeStyles } from '../ui/chromeStyles';
import { chartType } from '../chart-types/registry';
import { topbarActionOverride, widgetActions, type SidePanelButton, type WidgetContext } from './contributions';
import { resolveTopbarComposition, topbarHas, TOPBAR_BUILTIN_IDS, type ResolvedTopbarComposition, type TopbarComposition } from './topbar-composition';
import { priceStyleIds } from '../renderers/native/core/chartConfig';
import { STYLE_ICONS, TOOLBAR_ICONS, TOPBAR_ICONS } from '../core/drawings/icons';
import { favoriteTimeframeChips, timeframeLabel } from './timeframe';
import { TimeframeMenu, type TimeframeMenuState } from './timeframe-menu';
import { parseSymbol } from '../data/ProviderRegistry';
import { css } from '@luxalgo/vela-ui/css';
import { t } from '@luxalgo/vela-ui/t';

// The component owns its stylesheet (id-guarded, injected at construction) so EVERY
// host that mounts a Topbar — the widget, a multi-chart workspace — gets the same look.
const STYLE_ID = 'topbar-24';
const CSS = css`@layer chrome {

.widget-topbar [data-topbar-hidden] { display: none !important; }
.widget-topbar {
    display: flex;
    align-items: center;
    gap: 4px;
    padding: 4px 12px;
    border-bottom: 1px solid ${t.border};
    color: ${t.fg};
    font-size: ${t.fontSize.md};
    flex: none;
}
.widget-symbol, .widget-tf, .widget-style, .widget-indicators, .widget-replay, .widget-action-left {
    all: unset;
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 32px;
    padding: 0 10px;
    border-radius: 6px;
    cursor: pointer;
    color: ${t.fg.muted};
    font-size: 13px;
    font-weight: 500;
    white-space: nowrap;
    transition: background ${t.dur.fast} ease, color ${t.dur.fast} ease, transform ${t.dur.fast} ease;
}
.widget-symbol:active, .widget-tf:active, .widget-style:active, .widget-indicators:active, .widget-replay:active, .widget-action-left:active, .widget-tool:active:not(:disabled), .widget-tf-caret:active { transform: scale(0.97); }
.widget-symbol:focus-visible, .widget-tf:focus-visible, .widget-style:focus-visible, .widget-indicators:focus-visible, .widget-replay:focus-visible, .widget-action-left:focus-visible, .widget-tool:focus-visible, .widget-tf-caret:focus-visible, .widget-action:focus-visible { box-shadow: 0 0 0 2px color-mix(in srgb, ${t.selected.bg} 45%, transparent); }
.widget-symbol {
    color: ${t.fg.bright};
    font-size: 14px;
    font-weight: 700;
    letter-spacing: 0.2px;
    padding: 0 4px;
    gap: 7px;
}
.widget-tf, .widget-style, .widget-indicators, .widget-replay, .widget-action-left {
    color: ${t.fg.bright};
}
.widget-symbol:hover, .widget-tf:hover, .widget-style:hover, .widget-indicators:hover, .widget-replay:hover, .widget-action-left:hover { background: ${t.hover}; color: ${t.fg.bright}; }
/* Replay mode on: the button turns into a pill in the inverse of the theme. */
.widget-replay[data-active='1'], .widget-replay[data-active='1']:hover { background: ${t.fg.bright}; color: ${t.bg}; }
/* Timeframe cluster: duration-sorted favorite chips, highlight in place, caret
   opening the full dropdown. With no favorites the caret is the merged trigger
   (label + chevron). An unstarred current value sits as an extra chip by the caret. */
.widget-tf { font-size: ${t.fontSize.md}; font-weight: 400; }
.widget-tf-group { display: inline-flex; align-items: center; gap: 2px; }
.widget-res-group, .widget-style.widget-layout { margin-inline: -4px; }
.widget-style.widget-layout { padding: 0 2.4px; } /* the icon's own box, like the chart style button beside it */ /* resolution, layout and chart style sit closer to the hairlines around them */
.widget-tf-chips { display: inline-flex; align-items: center; gap: 2px; }
.widget-tf-chips:empty { display: none; }
.widget-tf[data-current='1'] { background: color-mix(in srgb, ${t.selected.bg} 14%, transparent); color: ${t.selected.bg}; font-weight: 600; }
.widget-tf-caret {
    all: unset;
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 20px;
    height: 32px;
    border-radius: 6px;
    cursor: pointer;
    color: ${t.fg.muted};
    transition: background ${t.dur.fast} ease, color ${t.dur.fast} ease, transform ${t.dur.fast} ease;
}
.widget-tf-caret:hover { background: ${t.hover}; color: ${t.fg.bright}; }
/* The merged trigger is a plain button (hover feedback only) — the highlight
   background marks the CURRENT chip among favorites, and a lone trigger with a
   permanent highlight would read as stuck-pressed. */
.widget-tf-caret[data-solo='1'] {
    width: auto;
    padding: 0 9px;
    color: ${t.fg.bright};
    font-size: ${t.fontSize.md};
    font-weight: 400;
    white-space: nowrap;
}
.widget-topbar .widget-tf-caret .icon { font-size: 14px; width: 14px; height: 14px; }
.widget-topbar .icon { color: inherit; font-size: 24px; width: 24px; height: 24px; display: inline-flex; align-items: center; justify-content: center; flex: none; line-height: 0; }
.widget-topbar .icon > svg { display: block; width: 100%; height: 100%; }
/* Beside a label, centre the icon on the capitals. A whole-pixel line box keeps the text from
   rounding up away from the icon at fractional display scales (125%, 150%), and the strokes
   rise a hair because the line box also holds the descenders. The shift is inside the svg:
   on the icon's own box the browser rounds it to a whole device pixel. */
.widget-indicators, .widget-replay { line-height: 20px; }
/* Their labels read like the text actions on the right (Pine Script): same size, weight and ink. */
.widget-indicators, .widget-replay { font-size: ${t.fontSize.md}; font-weight: 400; color: ${t.fg}; }
/* The button glyphs are each fitted into 14px on its longer side. They fill their
   28px viewBox unevenly, so each button names its own box (--ico, in px: 14 x 28 / longer side)
   and the 1.2px line is worked back from it: a stroked glyph takes it whole, a filled one (1px
   thick as drawn) gets the rest as an outline. The menu chevrons are not named here. */
.widget-compare { --ico: 20.6; }
.widget-indicators { --ico: 22; }
.widget-replay { --ico: 30.2; }
.widget-undo, .widget-redo { --ico: 29.7; }
/* The four at the right end are matched by eye, not by longer side: the hexagon and camera are
   flatter, so they run wider (about 16 x 14px), and the square and corners stay near 14 x 14px. */
.widget-layout { --ico: 27.6; }
.widget-settings { --ico: 23; }
.widget-quicksearch { --ico: 24; }
.widget-screenshot { --ico: 23.5; }
.widget-screenshot[data-recording] { color: #ef4444; animation: widget-rec-pulse 1.4s ease-in-out infinite; }
@keyframes widget-rec-pulse { 50% { opacity: .45; } }
.widget-fullscreen { --ico: 24; }
/* The bell's box is 32 units and the glyph 20 units tall: 14 x 32 / 20. */
.widget-alerts { --ico: 22.4; }
/* A multi-chart layout draws its own 16px glyph, which keeps that size. */
.widget-topbar .widget-layout > .icon > svg:not([data-top]) { width: 16px; height: 16px; }
.widget-topbar :is(.widget-tool, .widget-indicators, .widget-replay, .widget-action, .widget-action-left, .widget-layout) > .icon { width: calc(var(--ico, 21) * 1px); height: calc(var(--ico, 21) * 1px); font-size: calc(var(--ico, 21) * 1px); }
.widget-topbar :is(.widget-tool, .widget-indicators, .widget-replay, .widget-action, .widget-action-left, .widget-layout) > .icon > svg[data-top='line'] :is(path, rect) { stroke-width: calc(33.6px / var(--ico, 21)); }
.widget-topbar :is(.widget-tool, .widget-indicators, .widget-replay, .widget-action, .widget-action-left, .widget-layout) > .icon > svg[data-top='fill'] :is(path, rect) { stroke: currentColor; stroke-width: calc(33.6px / var(--ico, 21) - 1px); }
/* The rest (menu chevrons, the multi-chart layout glyph, the bell) get the same 1.2px line at any size. */
.widget-topbar .icon > svg[stroke]:not([data-own]) * { vector-effect: non-scaling-stroke; stroke-width: 1.2px; }
/* Beside a label the box takes only the glyph's 14px, so its blank margins do not widen the gap. */
.widget-topbar :is(.widget-indicators, .widget-replay) > .icon { margin-inline: calc((14px - var(--ico) * 1px) / 2); }
/* The same gray as the settings icon, brightening on hover as it does. The pressed
   replay pill keeps its inverted ink. */
.widget-topbar .widget-layout > .icon { color: ${t.fg.muted}; }
.widget-topbar .widget-layout:hover > .icon { color: ${t.fg.bright}; }
.widget-topbar .widget-indicators > .icon, .widget-topbar .widget-replay:not([data-active='1']) > .icon { color: ${t.fg.muted}; }
.widget-topbar .widget-indicators:hover > .icon, .widget-topbar .widget-replay:not([data-active='1']):hover > .icon { color: ${t.fg.bright}; }
/* The indicators glyph, stretched to the width and height the replay glyph beside it shows. */
.widget-topbar .widget-indicators > .icon > svg { transform: translateY(0.45px) scale(1.24, 0.86); }
/* The chart-style button shows the 28px glyph of the current style. */
.widget-chartstyle { padding: 0 5px; }
.widget-chartstyle[data-current='1'] { background: color-mix(in srgb, ${t.selected.bg} 14%, transparent); }
.widget-topbar .widget-chartstyle[data-arrow] { padding: 0; width: 18px; justify-content: center; }
.widget-topbar .widget-chartstyle[data-arrow] .icon { font-size: 14px; width: 14px; height: 14px; }
.widget-topbar .widget-chartstyle .icon { font-size: 22.4px; width: 22.4px; height: 22.4px; }
/* Gray like the other topbar icons, brightening on hover; the current favorite keeps the full ink.
   The glyph is a filled 1px shape in a 28px viewBox, drawn at 22.4px, so a 0.5px outline gives it their 1.2px line. */
.widget-topbar .widget-chartstyle:not([data-current='1']) > .icon { color: ${t.fg.muted}; }
.widget-topbar .widget-chartstyle:hover > .icon { color: ${t.fg.bright}; }
.widget-topbar .widget-chartstyle > .icon svg[data-own] path { stroke: currentColor; stroke-width: 0.5px; }
/* Width is set in syncHairlines() to exactly one device pixel — a CSS 1px at
   fractional DPR (1.25, 1.5…) straddles two physical pixels and siblings end
   up looking like different thicknesses depending on subpixel placement. */
.sep { height: 20px; margin: 0 6px; flex: none; background: ${t.border.faint}; }
.alerts-badge {
    position: absolute;
    top: 2px;
    inset-inline-end: 2px;
    min-width: 13px;
    height: 13px;
    padding: 0 3px;
    border-radius: 7px;
    background: ${t.accent};
    color: ${t.fg.onFill};
    font-size: 9px;
    font-weight: 700;
    display: inline-flex;
    align-items: center;
    justify-content: center;
}
/* The right side of the bar — whatever the composition puts there rides this one
   auto-margin push (the flow-actions host used to carry it; composition can omit it). */
.topbar-right { margin-inline-start: auto; display: inline-flex; align-items: center; gap: 4px; }
.widget-actions { display: inline-flex; gap: 4px; }
/* Left-aligned contributed actions — the primary-chrome cluster after the dropdowns. */
.widget-actions-left { display: inline-flex; align-items: center; gap: ${t.space[1]}; }
/* One PINNED contributed action's slot (a composition entry naming the action's id). */
.widget-action-pin { display: inline-flex; align-items: center; }
/* The side-panel toggles, one per docked panel — a group so the dock can rebuild them
   without disturbing the tools around it. */
.widget-panels { display: inline-flex; align-items: center; gap: ${t.space[1]}; }
.widget-tool {
    all: unset;
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 34px;
    height: 32px;
    border-radius: 6px;
    cursor: pointer;
    color: ${t.fg.muted};
    font-size: 14px;
    transition: background ${t.dur.fast} ease, color ${t.dur.fast} ease, transform ${t.dur.fast} ease;
}
.widget-tool:hover:not(:disabled) { background: ${t.hover}; color: ${t.fg.bright}; }
.widget-tool:disabled { opacity: 0.35; cursor: default; }
.widget-tool[data-active='1'] { background: color-mix(in srgb, ${t.selected.bg} 14%, transparent); color: ${t.selected.bg}; }
.widget-action {
    all: unset;
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 5px 10px;
    border-radius: 6px;
    cursor: pointer;
    color: ${t.fg};
    transition: background ${t.dur.fast} ease;
}
.widget-action:hover { background: ${t.hover}; }

}`;

// Under names of their own: the shared 'gear', 'camera', 'undo'… stay as they are elsewhere.
for (const [name, svg] of Object.entries(TOPBAR_ICONS)) registerIcon(`top-${name}`, svg);
for (const [id, svg] of Object.entries(STYLE_ICONS)) registerIcon(`style-${id}`, svg);
registerIcon('star', TOOLBAR_ICONS.star);
registerIcon('star-filled', TOOLBAR_ICONS.starFilled);

/** A price style's name, in `i18n`'s language (English without one). */
export function priceStyleLabel(id: string, i18n?: Translator | null): string {
    return textOf(i18n, priceStyleMessage(id));
}

/** The built-in price styles in menu order; a line divides the groups. */
const STYLE_GROUPS: readonly (readonly string[])[] = [['bars', 'candles', 'hollowcandles', 'volumecandles'], ['line', 'linemarkers', 'stepline'], ['area', 'hlcarea', 'baseline'], ['columns', 'highlow'], ['heikinashi', 'renko', 'linebreak', 'kagi', 'pointfigure']];

/** Icon id for a price style — registers a plugin type's `icon` markup on first use. */
export function priceStyleIcon(id: string): string | undefined {
    const iconId = `style-${id}`;
    const builtinSvg = STYLE_ICONS[id];
    if (builtinSvg) {
        registerIcon(iconId, builtinSvg); // STYLE_ICONS wins over an icon registered elsewhere
        return iconId;
    }
    if (iconMarkup(iconId)) return iconId;
    const svg = chartType(id)?.icon;
    if (svg) {
        registerIcon(iconId, svg);
        return iconId;
    }
    return undefined;
}

export interface TopbarOptions {
    symbol: string;
    onSymbolClick?: () => void;
    onCompareClick?: () => void;
    timeframe: string;
    timeframes: readonly string[];
    /** Favorite timeframes — duration-sorted quick-switch chips, stars in the
     *  dropdown rows. Push later changes with {@link Topbar.setTimeframeFavorites}. */
    timeframeFavorites?: readonly string[];
    /** Timeframes outside `timeframes` the user applied, newest first. Push later changes with
     *  {@link Topbar.setTimeframeRecents}. */
    timeframeRecents?: readonly string[];
    /** Asked before a timeframe typed in the panel applies: `false` says it is not available,
     *  `undefined` drops it. Omitted, every valid timeframe applies. */
    isTimeframeAvailable?: (tf: string) => Promise<boolean | undefined>;
    /** Favorite chart styles — quick-switch icons beside the style menu, stars in its rows. */
    styleFavorites?: readonly string[];
    priceStyle: string;
    onTimeframe: (tf: string) => void;
    /** A dropdown star was toggled. Omitted, the dropdown carries no stars and the
     *  chips never render — the host owns (and persists) the favorite set. */
    onTimeframeFavorite?: (tf: string, on: boolean) => void;
    /** A quick-switch chip was clicked. Omitted, a chip calls {@link onTimeframe} as a menu
     *  row does; a host that checks the choice against the active symbol first takes it here. */
    onTimeframeChip?: (tf: string) => void;
    onPriceStyle: (style: string) => void;
    /** A style menu star was toggled. Omitted, the menu carries no stars and no quick icons show. */
    onStyleFavorite?: (style: string, on: boolean) => void;
    /** Optional workspace LAYOUT SETUP dropdown (rendered before the settings button when
     *  given) — the grid canvas and the uneven presets, with the workspace SYNC switches
     *  beside them. Everything is read live, so plugin-registered layouts and setting flips
     *  appear automatically. */
    layout?: {
        current: string;
        /** Current layout's canvas shape (null = one the canvas cannot express). */
        shape: () => LayoutPickerShape | null;
        /** Layouts the canvas cannot express (re-read on every open). */
        presets: () => LayoutPickerPreset[];
        onSelectGrid: (rows: number, cols: number) => void;
        onSelectPreset: (id: string) => void;
        /** SYNC switch rows (re-read on every open and after each toggle). */
        syncs: () => LayoutPickerSync[];
        onToggleSync: (id: string) => void;
        /** The current layout's 16px glyph (`<svg>` markup) for the button, re-read on
         *  every {@link Topbar.setLayout}. Omitted ⇒ the registered `'layout'` icon. */
        glyph?: () => string;
    };
    onIndicatorsClick?: () => void;
    /** Omitted ⇒ no replay button: the shell offers no bar-replay controls. Its pressed
     *  look is pushed with {@link Topbar.setReplayActive}. */
    onReplayClick?: () => void;
    /** Open the Ctrl+K quick search. No callback ⇒ no button. */
    onQuickSearchClick?: () => void;
    /** Unified undo/redo (same stack as Ctrl+Z / Ctrl+Y). Enabled state is pushed with
     *  {@link Topbar.setHistoryState}. */
    onUndoClick?: () => void;
    onRedoClick?: () => void;
    /** Omitted ⇒ no chart settings button. */
    onSettingsClick?: () => void;
    /** Opens the capture menu (Screenshot / Record) anchored to the button. */
    onScreenshotClick?: (anchor: HTMLElement) => void;
    /** Omitted ⇒ no full screen button: the shell has no full screen to enter. */
    onFullscreenClick?: () => void;
    onAlertsClick?: (anchor: HTMLElement) => void;
    /** Live widget context for contributed actions (topbar target). */
    getContext?: () => WidgetContext;
    /** The host's declarative composition (see {@link TopbarComposition}) — which
     *  entries render, per side, in list order. An undeclared side keeps its default.
     *  The shell that owns this bar also gates the matching mobile entries and
     *  keyboard chords on the same composition — the bar only handles its own DOM. */
    composition?: TopbarComposition;
    /** The shell's translator (labels, tooltips, menus). Absent: English. */
    i18n?: Translator;
}

const TEXT = {
    compare: msg('widget.topbar.compare', 'Compare or add symbol'),
    timeframes: msg('widget.topbar.timeframes', 'Timeframes'),
    indicators: msg('widget.topbar.indicators', 'Indicators'),
    replay: msg('widget.topbar.replay', 'Replay'),
    replayTip: msg('widget.topbar.replayTip', 'Bar replay'),
    undo: msg('widget.topbar.undo', 'Undo'),
    redo: msg('widget.topbar.redo', 'Redo'),
    chartSettings: msg('widget.bottombar.chartSettings', 'Chart settings'),
    screenshot: msg('widget.topbar.capture', 'Capture'),
    fullscreen: msg('widget.topbar.fullscreen', 'Full screen'),
    quickSearch: msg('widget.topbar.quickSearch', 'Quick search. Press {shortcut}'),
    alerts: msg('widget.topbar.alerts', 'Alerts'),
    timeframe: msg('widget.topbar.timeframe', 'Timeframe'),
    chartStyle: msg('widget.topbar.chartStyle', 'Chart style'),
    layout: msg('widget.topbar.layout', 'Layout setup'),
    switchTimeframe: msg('widget.topbar.switchTimeframe', 'Switch timeframe to {timeframe}'),
    currentTimeframe: msg('widget.topbar.currentTimeframe', 'Timeframe — {timeframe}'),
    currentLayout: msg('widget.topbar.currentLayout', 'Layout — {layout}'),
    currentStyle: msg('widget.topbar.currentStyle', 'Chart style — {style}'),
};

/** The Quick search chord as this platform writes it (the tooltip names it). */
function quickSearchShortcut(doc: Document): string {
    const platform = doc.defaultView?.navigator?.platform ?? '';
    return /mac|iphone|ipad/i.test(platform) ? '⌘K' : 'Ctrl+K';
}

export class Topbar {
    readonly el: HTMLElement;
    private readonly symbolEl: HTMLElement;
    /** Duration-sorted favorite chips (plus an unstarred current, when needed). */
    private readonly tfChipsHost: HTMLElement;
    private readonly tfCaret: HTMLButtonElement;
    private tfFavs: string[];
    private tfRecents: string[];
    private styleFavs: string[];
    private readonly styleGroup: HTMLElement;
    private readonly styleChipsHost: HTMLElement;
    private readonly styleButton: HTMLElement;
    private layoutButton: HTMLElement | null = null;
    private layoutPicker: LayoutPicker | null = null;
    private layoutId: string | null = null;
    private captureBtn: HTMLButtonElement | null = null;
    private readonly tfMenu: TimeframeMenu;
    private readonly styleMenu: DropdownMenu;
    private readonly tooltips: Tooltip[] = [];
    private readonly actionsHost: HTMLElement;
    /** Left-aligned contributed actions (`align: 'left'`) — right after the dropdowns. */
    private readonly leftActionsHost: HTMLElement;
    /** The hairline after the left cluster — hidden while the cluster is empty. */
    private readonly leftActionsSep: HTMLElement;
    /** The side-panel toggle group — filled by the dock through {@link setPanelButtons}. */
    private readonly panelsHost: HTMLElement;
    /** The object tree's own toggle slot — used only when the composition lists `'objects'`;
     *  otherwise that toggle stays in {@link panelsHost} with the other panels. */
    private readonly objectsHost: HTMLElement;
    private undoBtn!: HTMLButtonElement;
    private redoBtn!: HTMLButtonElement;
    private alertsBtn!: HTMLButtonElement;
    private replayBtn: HTMLButtonElement | null = null;
    private panelBtns = new Map<string, HTMLButtonElement>();
    private panelTooltips: Tooltip[] = [];
    private readonly host: HTMLElement;
    private alertsBadge!: HTMLElement;
    /** The resolved composition (defaults applied) — what renders, where, in order. */
    private readonly comp: ResolvedTopbarComposition;
    /** Each rendered built-in item's elements (its trailing hairline included), for runtime hiding. */
    private readonly itemEls = new Map<string, HTMLElement[]>();
    /** Pinned contributed-action slots, by action id (composition entries that name one,
     *  plus built-in slots taken over by an override). */
    private readonly pinned = new Map<string, { host: HTMLElement; left: boolean }>();
    /** Overrides that LEFT their native slot (default side + a declared `order`) — they
     *  render through the flow cluster like ordinary actions. */
    private readonly flowingOverrides = new Set<string>();
    /** Tooltips of the CURRENT icon-only action buttons — rebuilt with every
     *  renderActions pass (contributed buttons are replaceChildren'd away). */
    private actionTooltips: Tooltip[] = [];
    /** `iconOnly` misuse warned once per action id (renderActions re-runs freely). */
    private readonly warnedIconless = new Set<string>();
    private readonly opts: TopbarOptions;
    private timeframe: string;
    private priceStyle: string;
    /** Style ids the current symbol's data cannot draw: listed greyed, not selectable. */
    private unavailableStyles: ReadonlySet<string> = new Set();
    /** Timeframe ids the current symbol's data cannot serve: listed greyed, not selectable. */
    private unavailableTimeframes: ReadonlySet<string> = new Set();
    private readonly onHairlineSync = (): void => {
        if (this.hairlineRaf) return;
        const win = this.el.ownerDocument.defaultView;
        this.hairlineRaf = win?.requestAnimationFrame(() => {
            this.hairlineRaf = 0;
            this.syncHairlines();
        }) ?? 0;
    };
    private hairlineRo: ResizeObserver | null = null;
    private hairlineRaf = 0;
    /** Re-apply each fixed label in the current language (see {@link relocalize}). */
    private readonly relabels: Array<() => void> = [];
    /** The side-panel toggles' relabels, replaced with the toggles on every `setPanelButtons`
     *  (kept apart from `relabels` so a rebuilt toggle group doesn't keep the old buttons alive). */
    private panelRelabels: Array<() => void> = [];

    private get i18n(): Translator | null {
        return this.opts.i18n ?? null;
    }

    private t(m: MessageLike, values?: MessageArgs): string {
        return textOf(this.i18n, m, values);
    }

    constructor(host: HTMLElement, opts: TopbarOptions) {
        this.opts = opts;
        this.host = host;
        this.timeframe = opts.timeframe;
        this.priceStyle = opts.priceStyle;
        this.comp = resolveTopbarComposition(opts.composition);
        const vis = (id: string): boolean => topbarHas(this.comp, id);
        const doc = host.ownerDocument;
        injectChromeStyles(STYLE_ID, CSS, doc);

        this.el = doc.createElement('div');
        this.el.className = 'widget-topbar';
        this.symbolEl = doc.createElement('button');
        this.symbolEl.className = 'widget-symbol';
        // The button DISPLAYS the bare ticker; the venue-prefixed identity stays in the
        // shell's state (the statusline meta and the picker badges name the venue).
        this.symbolEl.textContent = parseSymbol(opts.symbol).ticker;
        if (opts.onSymbolClick) this.symbolEl.addEventListener('click', opts.onSymbolClick);
        // Duration-sorted chips with highlight in place; the caret is the dropdown
        // trigger (merged with the current label when there are no favorites).
        this.tfFavs = [...(opts.timeframeFavorites ?? [])];
        this.tfRecents = [...(opts.timeframeRecents ?? [])];
        this.tfChipsHost = doc.createElement('span');
        this.tfChipsHost.className = 'widget-tf-chips';
        this.tfCaret = doc.createElement('button');
        this.tfCaret.className = 'widget-tf-caret';
        this.tfCaret.appendChild(iconEl('chevron-down', doc));
        this.tfCaret.setAttribute('aria-label', this.t(TEXT.timeframes));
        const tfGroup = doc.createElement('span');
        tfGroup.className = 'widget-tf-group widget-res-group';
        tfGroup.append(this.tfChipsHost, this.tfCaret);
        this.styleFavs = [...(opts.styleFavorites ?? [])];
        this.styleChipsHost = doc.createElement('span');
        this.styleChipsHost.className = 'widget-tf-chips';
        this.styleButton = doc.createElement('button');
        this.styleButton.className = 'widget-style widget-chartstyle';
        this.styleGroup = doc.createElement('span');
        this.styleGroup.className = 'widget-tf-group widget-res-group';
        this.styleGroup.append(this.styleChipsHost, this.styleButton);
        this.renderStyleButton(doc);
        // No callback ⇒ no button: a host hiding the built-in picker (composition
        // without 'indicators', or the deprecated `indicatorPicker: false`) must not
        // show a dead entry point. An OVERRIDE of the slot renders through
        // renderActions instead.
        let indicatorsBtn: HTMLButtonElement | null = null;
        if (opts.onIndicatorsClick && !topbarActionOverride('indicators')) {
            indicatorsBtn = doc.createElement('button');
            indicatorsBtn.className = 'widget-indicators';
            const label = doc.createTextNode(this.t(TEXT.indicators));
            indicatorsBtn.append(iconEl('macd', doc), label);
            this.relabels.push(() => (label.textContent = this.t(TEXT.indicators)));
            indicatorsBtn.addEventListener('click', opts.onIndicatorsClick);
        }
        if (opts.onReplayClick && vis('replay')) {
            const replayBtn = doc.createElement('button');
            replayBtn.className = 'widget-replay';
            const label = doc.createTextNode(this.t(TEXT.replay));
            replayBtn.append(iconEl('top-replay', doc), label);
            replayBtn.setAttribute('aria-pressed', 'false');
            this.relabels.push(() => (label.textContent = this.t(TEXT.replay)));
            replayBtn.addEventListener('click', opts.onReplayClick);
            this.replayBtn = replayBtn;
        }

        // Right-hand cluster: contributed actions, then icon-only tools — the side-panel
        // toggles (filled by the dock), screenshot and full screen. Labels live in their tooltips.
        this.actionsHost = doc.createElement('span');
        this.actionsHost.className = 'widget-actions';
        this.leftActionsHost = doc.createElement('span');
        this.leftActionsHost.className = 'widget-actions-left';
        this.panelsHost = doc.createElement('span');
        this.panelsHost.className = 'widget-panels';
        this.objectsHost = doc.createElement('span');
        this.objectsHost.className = 'widget-panels';
        const tool = (cls: string, icon: string, tip: MessageLike, onClick?: () => void): HTMLButtonElement =>
            this.toolButton(cls, icon, tip, onClick, this.tooltips);
        // Hidden tools get a DETACHED bare button instead: the state setters
        // (setHistoryState, setAlertCount) stay safe no-ops, and no tooltip machine
        // ever binds to chrome the composition removed.
        // Undo/redo sit beside Indicators (same icon-tool chrome as the right cluster).
        if (vis('undo-redo')) {
            this.undoBtn = tool('widget-undo', 'top-undo', TEXT.undo, opts.onUndoClick);
            this.redoBtn = tool('widget-redo', 'top-redo', TEXT.redo, opts.onRedoClick);
        } else {
            this.undoBtn = doc.createElement('button');
            this.redoBtn = doc.createElement('button');
        }
        this.setHistoryState(false, false);
        const screenshotBtn: HTMLButtonElement | null =
            vis('screenshot') && !topbarActionOverride('screenshot')
                ? tool('widget-screenshot', 'top-screenshot', TEXT.screenshot, opts.onScreenshotClick ? () => opts.onScreenshotClick!(screenshotBtn!) : undefined)
                : null;
        this.captureBtn = screenshotBtn;
        const settingsBtn = vis('settings') && opts.onSettingsClick ? tool('widget-settings', 'top-settings', TEXT.chartSettings, opts.onSettingsClick) : null;
        const compareBtn = vis('compare') && opts.onCompareClick && !topbarActionOverride('compare') ? tool('widget-compare', 'top-compare', TEXT.compare, opts.onCompareClick) : null;
        const quickSearchBtn = vis('quick-search') && opts.onQuickSearchClick ? tool('widget-quicksearch', 'top-search', withValues(TEXT.quickSearch, { shortcut: quickSearchShortcut(doc) }), opts.onQuickSearchClick) : null;
        const fullscreenBtn = vis('fullscreen') && opts.onFullscreenClick ? tool('widget-fullscreen', 'top-fullscreen', TEXT.fullscreen, opts.onFullscreenClick) : null;
        this.alertsBtn = vis('alerts') ? tool('widget-alerts', 'bell', TEXT.alerts) : doc.createElement('button');
        this.alertsBtn.style.position = 'relative';
        if (opts.onAlertsClick) this.alertsBtn.addEventListener('click', () => opts.onAlertsClick!(this.alertsBtn));
        this.alertsBadge = doc.createElement('span');
        this.alertsBadge.className = 'alerts-badge';
        this.alertsBadge.style.display = 'none';
        this.alertsBtn.appendChild(this.alertsBadge);

        // Workspace layout dropdown — present only when the host supplies the option
        // (and the composition keeps it).
        if (opts.layout && vis('layout')) {
            this.layoutId = opts.layout.current;
            this.layoutButton = doc.createElement('button');
            // Among the right side's icon buttons it is one of them.
            this.layoutButton.className = this.comp.right.includes('layout') ? 'widget-tool widget-layout' : 'widget-style widget-layout';
            this.renderLayoutButton(doc);
        }

        const sep = (): HTMLElement => {
            const d = doc.createElement('span');
            d.className = 'sep';
            return d;
        };
        // The left action cluster's trailing hairline shows only while the cluster is
        // non-empty (renderActions).
        this.leftActionsSep = sep();
        this.leftActionsSep.hidden = true;
        // ── assemble per the composition: each side is its list, in order. Primary
        // controls carry a trailing hairline (except as a side's last entry); `actions`
        // is the FLOW slot for unlisted contributed actions; any other unknown id is a
        // PINNED slot for the contributed action with that id (filled by renderActions).
        const primaries = new Set(['symbol', 'compare', 'timeframes', 'style', 'layout', 'indicators', 'replay']);
        const pinSlot = (id: string, left: boolean): HTMLElement[] => {
            const slot = doc.createElement('span');
            slot.className = 'widget-action-pin';
            this.pinned.set(id, { host: slot, left });
            return [slot];
        };
        // A built-in slot taken over by an OVERRIDE (an action registered under the
        // built-in id) renders the contributed action instead of the native button, at
        // the slot's position. One exception: on a side the host left on DEFAULTS, an
        // override that declares `order` opts back into ordinary flow placement — the
        // host's explicit list, when there is one, always has the last word.
        const overridden = (id: string, left: boolean): HTMLElement[] | null => {
            const ov = topbarActionOverride(id);
            if (!ov) return null;
            const sideDeclared = left ? opts.composition?.left != null : opts.composition?.right != null;
            if (!sideDeclared && ov.order !== undefined) {
                this.flowingOverrides.add(id);
                return [];
            }
            return pinSlot(id, left);
        };
        const elementsFor = (id: string, left: boolean): HTMLElement[] => {
            switch (id) {
                case 'symbol':
                    return [this.symbolEl];
                case 'compare':
                    return overridden(id, left) ?? (compareBtn ? [compareBtn] : []);
                case 'timeframes':
                    return [tfGroup];
                case 'style':
                    return [this.styleGroup];
                case 'layout':
                    return this.layoutButton ? [this.layoutButton] : [];
                case 'indicators':
                    return overridden(id, left) ?? (indicatorsBtn ? [indicatorsBtn] : []);
                case 'replay':
                    return this.replayBtn ? [this.replayBtn] : [];
                case 'actions':
                    return left ? [this.leftActionsHost, this.leftActionsSep] : [this.actionsHost];
                case 'undo-redo':
                    return [this.undoBtn, this.redoBtn];
                case 'alerts':
                    return [this.alertsBtn];
                case 'panels':
                    return [this.panelsHost];
                case 'objects':
                    return [this.objectsHost];
                case 'settings':
                    return settingsBtn ? [settingsBtn] : [];
                case 'screenshot':
                    return overridden(id, left) ?? (screenshotBtn ? [screenshotBtn] : []);
                case 'fullscreen':
                    return fullscreenBtn ? [fullscreenBtn] : [];
                case 'quick-search':
                    return quickSearchBtn ? [quickSearchBtn] : [];
                default:
                    return pinSlot(id, left);
            }
        };
        const builtin = new Set<string>(TOPBAR_BUILTIN_IDS);
        const sideEls = (list: readonly string[], left: boolean): HTMLElement[] => {
            const entries = list.map((id) => ({ id, els: elementsFor(id, left) })).filter((e) => e.els.length > 0);
            const out: HTMLElement[] = [];
            for (const [i, entry] of entries.entries()) {
                const { id, els } = entry;
                const item = [...els];
                const nextId = entries[i + 1]?.id;
                const prevId = entries[i - 1]?.id;
                // Keep `symbol` and its paired `compare` (+) button adjacent with no hairline
                // between them. The trailing hairline sits after `compare` in the DOM, but
                // belongs to `symbol`'s visibility group so hiding `compare` at runtime leaves
                // `symbol`'s hairline intact against `timeframes`.
                const joinedWithCompare = id === 'symbol' && nextId === 'compare';
                // Indicators and Replay read as one group: no hairline between them.
                const joinedWithReplay = id === 'indicators' && nextId === 'replay';
                const trailingSep = primaries.has(id) && (left || id !== 'layout') && i < entries.length - 1 && !joinedWithCompare && !joinedWithReplay ? sep() : null;
                if (trailingSep) item.push(trailingSep);
                out.push(...item);
                if (builtin.has(id) && id !== 'actions') {
                    if (id === 'compare' && prevId === 'symbol' && trailingSep) {
                        this.itemEls.set(id, [...els]);
                        this.itemEls.get('symbol')?.push(trailingSep);
                    } else {
                        this.itemEls.set(id, item);
                    }
                }
            }
            return out;
        };
        const right = doc.createElement('span');
        right.className = 'topbar-right';
        right.append(...sideEls(this.comp.right, false));
        this.el.append(...sideEls(this.comp.left, true), right);
        host.appendChild(this.el);
        this.renderTfChips();
        // Snap after layout; RO catches later reflows (symbol / timeframe length).
        this.onHairlineSync();
        this.hairlineRo = new ResizeObserver(this.onHairlineSync);
        this.hairlineRo.observe(this.el);
        doc.defaultView?.addEventListener('resize', this.onHairlineSync);
        this.renderActions();

        this.labeledTooltip(this.tfCaret, TEXT.timeframe, 'topbar-tf', this.tooltips);
        if (this.replayBtn) this.labeledTooltip(this.replayBtn, TEXT.replayTip, 'topbar-replay', this.tooltips);
        this.labeledTooltip(this.styleButton, TEXT.chartStyle, 'topbar-style', this.tooltips);
        if (this.layoutButton && opts.layout) {
            this.labeledTooltip(this.layoutButton, TEXT.layout, 'topbar-layout', this.tooltips);
            const layout = opts.layout;
            this.layoutPicker = new LayoutPicker({
                trigger: this.layoutButton,
                host,
                ...(opts.i18n ? { i18n: opts.i18n } : {}),
                shape: () => layout.shape(),
                presets: () => layout.presets(),
                onSelectGrid: (rows, cols) => layout.onSelectGrid(rows, cols),
                onSelectPreset: (id) => layout.onSelectPreset(id),
                syncs: () => layout.syncs(),
                onToggleSync: (id) => layout.onToggleSync(id),
            });
        }
        this.tfMenu = new TimeframeMenu(
            {
                trigger: this.tfCaret,
                host,
                i18n: opts.i18n ?? null,
                presets: opts.timeframes,
                onSelect: (tf) => opts.onTimeframe(tf),
                onFavorite: (tf, on) => opts.onTimeframeFavorite?.(tf, on),
                ...(opts.isTimeframeAvailable ? { isAvailable: opts.isTimeframeAvailable } : {}),
            },
            this.tfMenuState(),
        );
        this.styleMenu = new DropdownMenu({
            trigger: this.styleButton,
            triggerId: 'topbar-style',
            host,
            i18n: opts.i18n ?? null,
            items: this.styleItems(),
            onSelect: (id) => opts.onPriceStyle(id),
            onFavorite: (id, on) => opts.onStyleFavorite?.(id, on),
            iconBadges: true,
            framedIcons: true,
        });
    }

    /** Mark the capture button while a recording runs (a red tint — the menu offers Stop). */
    setRecording(on: boolean): void {
        if (!this.captureBtn) return;
        if (on) this.captureBtn.dataset.recording = '1';
        else delete this.captureBtn.dataset.recording;
    }

    setSymbol(symbol: string): void {
        this.symbolEl.textContent = parseSymbol(symbol).ticker;
    }

    setTimeframe(tf: string): void {
        this.timeframe = tf;
        this.tfMenu.setState(this.tfMenuState());
        this.renderTfChips();
    }

    /** Grey out unavailable choices in the menu and omit them from the favorite chips. */
    setUnavailableTimeframes(unavailable: readonly string[] = []): void {
        this.unavailableTimeframes = new Set(unavailable);
        this.tfMenu.setState(this.tfMenuState());
        this.renderTfChips();
    }

    /** Reflect the favorite-timeframe set — the quick-switch chips and the dropdown stars. */
    setTimeframeFavorites(favs: readonly string[]): void {
        this.tfFavs = [...favs];
        this.renderTfChips();
        this.tfMenu.setState(this.tfMenuState());
    }

    /** Reflect the recently entered timeframes in the panel. */
    setTimeframeRecents(recents: readonly string[]): void {
        this.tfRecents = [...recents];
        this.tfMenu.setState(this.tfMenuState());
    }

    /** Rebuild the quick-switch chips when the current choice, favorites or availability change. */
    private renderTfChips(): void {
        const doc = this.el.ownerDocument;
        this.tfChipsHost.replaceChildren();
        const stars = this.opts.onTimeframeFavorite !== undefined;
        const chips = stars ? favoriteTimeframeChips(this.tfFavs.filter((tf) => !this.unavailableTimeframes.has(tf))) : [];
        const currentIsFav = chips.includes(this.timeframe);
        // Unstarred current sits next to the caret so the favorite row never jumps.
        const shown = currentIsFav || chips.length === 0 ? chips : [...chips, this.timeframe];
        for (const tf of shown) {
            const b = doc.createElement('button');
            b.className = 'widget-tf';
            const label = timeframeLabel(tf, this.i18n);
            b.textContent = label;
            if (tf === this.timeframe) {
                b.dataset.current = '1';
                b.setAttribute('aria-current', 'true');
            } else {
                b.setAttribute('aria-label', this.t(TEXT.switchTimeframe, { timeframe: label }));
                b.addEventListener('click', () => (this.opts.onTimeframeChip ?? this.opts.onTimeframe)(tf));
            }
            this.tfChipsHost.appendChild(b);
        }
        this.tfCaret.replaceChildren();
        if (chips.length === 0) {
            this.tfCaret.dataset.solo = '1';
            this.tfCaret.append(doc.createTextNode(timeframeLabel(this.timeframe, this.i18n))); // no arrow without favorites
            this.tfCaret.setAttribute('aria-label', this.t(TEXT.currentTimeframe, { timeframe: timeframeLabel(this.timeframe, this.i18n) }));
        } else {
            delete this.tfCaret.dataset.solo;
            this.tfCaret.appendChild(iconEl('chevron-down', doc));
            this.tfCaret.setAttribute('aria-label', this.t(TEXT.timeframes));
        }
        this.onHairlineSync(); // the cluster width changed
    }

    /** Reflect the style the chart draws, and the styles its symbol's data cannot draw
     *  (greyed in the menu with a tooltip saying why; omitted ⇒ none). */
    setPriceStyle(style: string, unavailable: readonly string[] = []): void {
        this.priceStyle = style;
        this.unavailableStyles = new Set(unavailable);
        this.renderStyleButton(this.styleButton.ownerDocument);
        this.styleMenu.setItems(this.styleItems());
    }

    /** Reflect the current workspace layout (no-op without the layout dropdown). */
    setLayout(id: string): void {
        if (!this.layoutButton) return;
        this.layoutId = id;
        this.renderLayoutButton(this.layoutButton.ownerDocument);
        this.layoutPicker?.refresh();
    }

    private renderLayoutButton(doc: Document): void {
        if (!this.layoutButton) return;
        this.layoutButton.replaceChildren();
        // The host's glyph of the current layout, else the registered 'layout' icon;
        // with neither, the current layout id as text.
        // One chart: a single square. Other layouts draw their own arrangement.
        const glyph = this.layoutId === '1' ? TOPBAR_ICONS.layout : this.opts.layout?.glyph?.();
        if (glyph || iconMarkup('layout')) {
            const icon = iconEl('layout', doc);
            if (glyph) icon.innerHTML = glyph;
            this.layoutButton.appendChild(icon);
        } else {
            this.layoutButton.appendChild(doc.createTextNode(this.layoutId ?? ''));
        }
        this.layoutButton.setAttribute('aria-label', this.t(TEXT.currentLayout, { layout: this.layoutId ?? '' }));
    }

    /** Reflect the favorite-style set — the quick-switch icons and the menu stars. */
    setStyleFavorites(favs: readonly string[]): void {
        this.styleFavs = [...favs];
        this.renderStyleButton(this.styleButton.ownerDocument);
        this.styleMenu.setItems(this.styleItems());
    }

    private renderStyleButton(doc: Document): void {
        this.styleChipsHost.replaceChildren();
        this.styleButton.replaceChildren();
        delete this.styleButton.dataset.arrow;
        // Favorites show as icons beside the menu button, which then keeps only its arrow;
        // the current style joins them when it is not one, so the row never jumps.
        const quick = this.opts.onStyleFavorite ? this.styleFavs.filter((id) => !this.unavailableStyles.has(id)) : [];
        if (quick.length > 0) {
            for (const id of quick.includes(this.priceStyle) ? quick : [...quick, this.priceStyle]) {
                const b = doc.createElement('button');
                b.className = 'widget-style widget-chartstyle';
                const icon = priceStyleIcon(id);
                if (icon) b.appendChild(iconEl(icon, doc));
                b.setAttribute('aria-label', priceStyleLabel(id, this.i18n));
                if (id === this.priceStyle) b.dataset.current = '1';
                else b.addEventListener('click', () => this.opts.onPriceStyle(id));
                this.styleChipsHost.appendChild(b);
            }
            this.styleButton.dataset.arrow = '1';
            this.styleButton.appendChild(iconEl('chevron-down', doc));
            this.styleButton.setAttribute('aria-label', this.t(TEXT.chartStyle));
            return;
        }
        const icon = priceStyleIcon(this.priceStyle);
        // Icon-only entry (like the reference app); the label lives in the tooltip and the
        // dropdown rows. Unknown plugin styles without an icon fall back to their label.
        if (icon) this.styleButton.appendChild(iconEl(icon, doc));
        else this.styleButton.appendChild(doc.createTextNode(priceStyleLabel(this.priceStyle, this.i18n)));
        this.styleButton.setAttribute('aria-label', this.t(TEXT.currentStyle, { style: priceStyleLabel(this.priceStyle, this.i18n) }));
    }

    /** Re-project the contributed topbar actions (call after registrations change).
     *  An action PINNED by the composition renders into its named slot (list position
     *  wins over `align`/`order`); the rest flow into the side's `actions` slot — or
     *  not at all when an explicit list omits it (the list is the side's contract). */
    renderActions(): void {
        const ctx = this.opts.getContext?.();
        this.actionsHost.replaceChildren();
        this.leftActionsHost.replaceChildren();
        for (const pin of this.pinned.values()) pin.host.replaceChildren();
        // Icon-only action buttons carry kit tooltips — dispose the previous render's
        // machines before the buttons they were bound to are discarded.
        for (const t of this.actionTooltips) t.destroy();
        this.actionTooltips = [];
        const doc = this.actionsHost.ownerDocument;
        const flowLeft = this.comp.left.includes('actions');
        const flowRight = this.comp.right.includes('actions');
        const builtin = new Set<string>(TOPBAR_BUILTIN_IDS);
        for (const action of widgetActions('topbar', ctx)) {
            const pin = this.pinned.get(action.id);
            // A built-in-id action renders only through its slot pin, or through the
            // flow when the override opted back into it (default side + `order`) —
            // never as an ordinary extra button beside a still-native slot.
            if (!pin && builtin.has(action.id) && !this.flowingOverrides.has(action.id)) continue;
            const left = pin ? pin.left : action.align === 'left';
            if (!pin && !(left ? flowLeft : flowRight)) continue;
            const iconOnly = action.iconOnly === true && !!action.icon;
            if (action.iconOnly === true && !action.icon && !this.warnedIconless.has(action.id)) {
                this.warnedIconless.add(action.id);
                console.warn(`widget action "${action.id}": iconOnly needs an \`icon\` — rendering the label instead.`);
            }
            const b = doc.createElement('button');
            // Left actions wear the primary-chrome styling (the built-in Indicators
            // button's own class list); right actions keep the compact tool look — and
            // icon-only ones on the right take the native 32px TOOL chrome outright,
            // so a slot override is pixel-faithful to the button it replaces.
            b.className = left ? 'widget-action-left' : iconOnly ? 'widget-tool' : 'widget-action';
            b.dataset.actionId = action.id;
            if (action.icon) b.appendChild(iconEl(action.icon, doc));
            const label = textOf(ctx?.i18n ?? this.i18n, action.label);
            if (iconOnly) {
                // The label still speaks — as the accessible name and the hover tooltip.
                b.setAttribute('aria-label', label);
                this.actionTooltips.push(new Tooltip(b, { content: label, triggerId: `action-${action.id}`, host: this.host }));
            } else {
                b.appendChild(doc.createTextNode(label));
            }
            b.addEventListener('click', () => {
                const c = this.opts.getContext?.();
                if (c) action.run(c);
            });
            (pin ? pin.host : left ? this.leftActionsHost : this.actionsHost).appendChild(b);
        }
        this.leftActionsSep.hidden = this.leftActionsHost.childElementCount === 0;
        this.onHairlineSync(); // the visible hairline set may have changed
    }

    setIndicatorCount(_n: number): void {
        // Count badge intentionally hidden — kept as a no-op so hosts can keep calling it.
    }

    /** Hide or show a rendered built-in item (and its trailing hairline). An item the
     *  composition left out has nothing to show; the call is a no-op for it. */
    setItemVisible(id: string, visible: boolean): void {
        for (const el of this.itemEls.get(id) ?? []) {
            if (visible) delete el.dataset.topbarHidden;
            else el.dataset.topbarHidden = '1';
        }
    }

    /** Enable/disable the undo and redo tools from the host's unified history. */
    setHistoryState(canUndo: boolean, canRedo: boolean): void {
        this.undoBtn.disabled = !canUndo;
        this.redoBtn.disabled = !canRedo;
    }

    /** Show replay mode on (or off) on the replay button. */
    setReplayActive(on: boolean): void {
        if (!this.replayBtn) return;
        if (on) this.replayBtn.dataset.active = '1';
        else delete this.replayBtn.dataset.active;
        this.replayBtn.setAttribute('aria-pressed', String(on));
    }

    setAlertCount(n: number): void {
        this.alertsBadge.textContent = n > 9 ? '9+' : String(n);
        this.alertsBadge.style.display = n > 0 ? '' : 'none';
    }

    /**
     * Replace the side-panel toggle group — one icon button per docked panel, in the dock's own
     * order. The dock calls this whenever its panel set changes (built-ins at construction,
     * contributed panels on every `refreshActions()`), then pushes each pressed state.
     */
    setPanelButtons(buttons: readonly SidePanelButton[], onClick: (id: string) => void): void {
        for (const t of this.panelTooltips) t.destroy();
        this.panelTooltips = [];
        this.panelRelabels = [];
        this.panelBtns.clear();
        this.panelsHost.replaceChildren();
        this.objectsHost.replaceChildren();
        const ownSlot = topbarHas(this.comp, 'objects');
        for (const b of buttons) {
            const el = this.toolButton(`widget-panel-${b.id}`, b.icon, b.title, () => onClick(b.id), this.panelTooltips, this.panelRelabels);
            this.panelBtns.set(b.id, el);
            (ownSlot && b.id === 'objects' ? this.objectsHost : this.panelsHost).appendChild(el);
        }
    }

    /** Reflect a docked side panel's open state on its button — the panels toggle each other,
     *  so the dock pushes the state rather than the button assuming it. */
    setPanelActive(id: string, open: boolean): void {
        const btn = this.panelBtns.get(id);
        if (btn) btn.dataset.active = open ? '1' : '';
    }

    destroy(): void {
        this.hairlineRo?.disconnect();
        const win = this.el.ownerDocument.defaultView;
        win?.removeEventListener('resize', this.onHairlineSync);
        if (this.hairlineRaf) win?.cancelAnimationFrame(this.hairlineRaf);
        this.tfMenu.destroy();
        this.styleMenu.destroy();
        this.layoutPicker?.destroy();
        for (const t of [...this.tooltips, ...this.panelTooltips, ...this.actionTooltips]) t.destroy();
        this.el.remove();
    }

    /** One icon-only tool button with its kit tooltip, parked in `sink` for disposal. */
    private toolButton(
        cls: string,
        icon: string,
        tip: MessageLike,
        onClick: (() => void) | undefined,
        sink: Tooltip[],
        relabels: Array<() => void> = this.relabels,
    ): HTMLButtonElement {
        const doc = this.el.ownerDocument;
        const b = doc.createElement('button');
        b.className = `widget-tool ${cls}`;
        b.appendChild(iconEl(icon, doc));
        b.setAttribute('aria-label', this.t(tip));
        // Kit tooltip only — a native `title` on top of it double-tooltips. Explicit host: at
        // construction the topbar is NOT in the DOM yet, so the closest('.ui') fallback
        // would portal to <body> — outside the theme vars.
        const tooltip = new Tooltip(b, { content: this.t(tip), triggerId: `tool-${cls}`, host: this.host });
        sink.push(tooltip);
        relabels.push(() => {
            b.setAttribute('aria-label', this.t(tip));
            tooltip.setContent(this.t(tip));
        });
        if (onClick) b.addEventListener('click', onClick);
        return b;
    }

    /** A kit tooltip whose text follows the language. */
    private labeledTooltip(el: HTMLElement, text: MessageLike, triggerId: string, sink: Tooltip[]): void {
        const tooltip = new Tooltip(el, { content: this.t(text), triggerId, host: this.host });
        sink.push(tooltip);
        this.relabels.push(() => tooltip.setContent(this.t(text)));
    }

    /** Re-read every label, tooltip and menu in the current language. */
    relocalize(): void {
        for (const relabel of [...this.relabels, ...this.panelRelabels]) relabel();
        this.renderTfChips();
        this.renderStyleButton(this.styleButton.ownerDocument);
        if (this.layoutButton) this.renderLayoutButton(this.layoutButton.ownerDocument);
        this.tfMenu.relabel();
        this.styleMenu.setItems(this.styleItems());
        this.layoutPicker?.refresh();
        this.renderActions();
    }

    /** Paint each `.sep` as exactly one device pixel, snapped to the pixel grid. */
    private syncHairlines(): void {
        const win = this.el.ownerDocument.defaultView;
        if (!win) return;
        const dpr = win.devicePixelRatio || 1;
        for (const el of this.el.querySelectorAll<HTMLElement>('.sep')) {
            el.style.width = `${1 / dpr}px`;
            el.style.transform = '';
            const left = el.getBoundingClientRect().left;
            const dx = Math.round(left * dpr) / dpr - left;
            if (dx) el.style.transform = `translateX(${dx}px)`;
        }
    }

    private tfMenuState(): TimeframeMenuState {
        return {
            current: this.timeframe,
            recents: this.tfRecents,
            // Stars only when the host handles the toggle.
            favorites: this.opts.onTimeframeFavorite ? this.tfFavs : null,
            unavailable: this.unavailableTimeframes,
        };
    }

    private styleItems(): MenuItemDescriptor[] {
        // Live list: built-ins ∪ plugin-registered chart types (a registered type shows
        // up here automatically — the SDK's style-picker contribution). Registered types
        // sit BELOW a separator: the built-in price styles and the plugin chart types
        // read as two distinct families.
        const all = priceStyleIds();
        const builtin = STYLE_GROUPS.flat().filter((id) => all.includes(id));
        const rest = all.filter((id) => !builtin.includes(id));
        const dividedBefore = new Set([...STYLE_GROUPS.slice(1).map((group) => group[0]!), rest[0]]);
        const ids = [...builtin, ...rest];
        return ids.map((id) => ({
            id,
            label: priceStyleLabel(id, this.i18n),
            icon: priceStyleIcon(id),
            checked: id === this.priceStyle,
            separatorBefore: dividedBefore.has(id),
            ...(this.opts.onStyleFavorite ? { favorite: this.styleFavs.includes(id) } : {}),
            ...(this.unavailableStyles.has(id) ? { disabled: true, title: this.t(PRICE_STYLE_UNAVAILABLE) } : {}),
        }));
    }
}
