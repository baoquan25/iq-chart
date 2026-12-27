import type { Theme } from '../../../core/options';
import { msg } from '../../../core/i18n/message';
import { textOf } from '../../../core/i18n/text';
import type { MessageLike, Translator } from '../../../core/i18n/types';
import type { Drawing, PriceUnit, SerializedDrawing, SettingsField } from '../../../core/drawings';
import {
    DEFAULT_DRAWING_COLOR,
    FIB_PRESETS,
    FibLevels,
    FibRatios,
    FibRetracement,
    FixedRangeVolumeProfile,
    MachFigure,
    LINE_STYLE_OPTIONS,
    PositionTool,
    TEXT_SIZE_OPTIONS,
    TIMEFRAME_BANDS,
    clonePlain,
    effectiveFillColor,
    getDrawingType,
    magnifierTimeframesBelow,
    matchFibPreset,
    priceFromUnit,
    priceInUnit,
    priceUnits,
    timeframeBandOf,
} from '../../../core/drawings';
import { PANEL_ICONS } from '../../../core/drawings/icons';
import { applyChromeTokens } from '../../shared/theme-tokens';
import { Dialog } from '@luxalgo/vela-ui/dialog';
import { createButton } from '@luxalgo/vela-ui/button';
import type { Popover } from '@luxalgo/vela-ui/popover';
import { buildFieldControl, fieldGrid } from '@luxalgo/vela-ui/field';
import { createTabs } from '@luxalgo/vela-ui/tabs';
import { TextArea } from '@luxalgo/vela-ui/text-area';
import { zoneOffsetMs } from '../../../core/format/dates';
import { valueDecimals } from '../chrome/ticks';
import { buildPositionSection, buildProfileSection } from './DrawingSettingsSections';
import { STYLE_MENU_TEXT, matchesTemplate, openStyleMenu, styleName, toolStyles } from './DrawingStyleMenu';
import type { PopupAnchor, SettingsActions, SettingsPatch } from './DrawingSettingsPopup';
import { withKitTranslator } from '@luxalgo/vela-ui/kit-text';
import { css } from '@luxalgo/vela-ui/css';
import { disposeWithin } from '@luxalgo/vela-ui/dispose';
import { t } from '@luxalgo/vela-ui/t';


const TEXT = {
    settings: msg('drawing.settings.settings', 'Settings'),
    cancel: msg('drawing.settings.cancel', 'Cancel'),
    ok: msg('drawing.settings.ok', 'OK'),
    template: msg('drawing.settings.template', 'Template'),
    tabInputs: msg('drawing.settings.tab.inputs', 'Inputs'),
    tabCoordinates: msg('drawing.settings.tab.coordinates', 'Coordinates'),
    tabVisibility: msg('drawing.settings.tab.visibility', 'Visibility'),
    pointTimeTitle: msg('drawing.settings.pointTimeTitle', 'Point {point} time'),
    position: msg('drawing.settings.position', 'Position'),
    profile: msg('drawing.settings.profile', 'Profile'),
    lineColor: msg('drawing.settings.lineColor', 'Line color'),
    lineWidth: msg('drawing.settings.lineWidth', 'Line width'),
    line: msg('drawing.settings.line', 'Line'),
    style: msg('drawing.settings.style', 'Style'),
    lineStyle: msg('drawing.settings.lineStyle', 'Line style'),
    dontExtend: msg('drawing.settings.dontExtend', "Don't extend"),
    extendLeft: msg('drawing.settings.extendLeft', 'Extend left'),
    extendRight: msg('drawing.settings.extendRight', 'Extend right'),
    extendBothWays: msg('drawing.settings.extendBothWays', 'Extend both ways'),
    extend: msg('drawing.settings.extend', 'Extend'),
    startArrow: msg('drawing.settings.startArrow', 'Start arrow'),
    endArrow: msg('drawing.settings.endArrow', 'End arrow'),
    arrow: msg('drawing.settings.arrow', 'Arrow'),
    ends: msg('drawing.settings.ends', 'Ends'),
    fill: msg('drawing.settings.fill', 'Fill'),
    priceLabels: msg('drawing.settings.priceLabels', 'Price labels'),
    text: msg('drawing.settings.text', 'Text'),
    numbers: msg('drawing.settings.numbers', 'Numbers'),
    numbersSize: msg('drawing.settings.numbersSize', 'Numbers size'),
    labels: msg('drawing.settings.labels', 'Labels'),
    labelsSize: msg('drawing.settings.labelsSize', 'Labels size'),
    levelSet: msg('drawing.settings.levelSet', 'Level set'),
    ratios: msg('drawing.settings.ratios', 'Ratios'),
    prices: msg('drawing.settings.prices', 'Prices'),
    background: msg('drawing.settings.background', 'Background'),
    reverse: msg('drawing.settings.reverse', 'Reverse'),
    show: msg('drawing.settings.show', 'Show'),
    labelSide: msg('drawing.settings.labelSide', 'Label side'),
    left: msg('drawing.settings.left', 'Left'),
    right: msg('drawing.settings.right', 'Right'),
    levels: msg('drawing.settings.levels', 'Levels'),
    addALabel: msg('drawing.settings.addALabel', 'Add a label'),
    place: msg('drawing.settings.place', 'Position'),
    positionAlongTheLine: msg('drawing.settings.positionAlongTheLine', 'Position along the line'),
    start: msg('drawing.settings.start', 'Start'),
    middle: msg('drawing.settings.middle', 'Middle'),
    end: msg('drawing.settings.end', 'End'),
    side: msg('drawing.settings.side', 'Side'),
    sideOfTheLine: msg('drawing.settings.sideOfTheLine', 'Side of the line'),
    above: msg('drawing.settings.above', 'Above'),
    below: msg('drawing.settings.below', 'Below'),
    textColor: msg('drawing.settings.textColor', 'Text color'),
    bold: msg('drawing.settings.bold', 'Bold'),
    italic: msg('drawing.settings.italic', 'Italic'),
    intraday: msg('drawing.settings.intraday', 'Intraday'),
    n1HAndUp: msg('drawing.settings.n1HAndUp', '1H and up'),
    showOn: msg('drawing.settings.showOn', 'Show on'),
    all: msg('drawing.settings.all', 'All'),
    custom: msg('drawing.settings.custom', 'Custom'),
    chartTimeframe: msg('drawing.settings.chartTimeframe', "The chart's timeframe"),
    hiddenOnEveryTimeframe: msg('drawing.settings.hiddenOnEveryTimeframe', 'Hidden on every timeframe.'),
    hiddenOnThisTimeframe: msg('drawing.settings.hiddenOnThisTimeframe', "Hidden on this chart's timeframe."),
    pointTime: msg('drawing.settings.pointTime', 'Time'),
    pointPrice: msg('drawing.settings.pointPrice', 'Price'),
    pointPriceTitle: msg('drawing.settings.pointPriceTitle', 'Point {point} price'),
    level: msg('drawing.settings.level', 'Level {n}'),
    levelColor: msg('drawing.settings.levelColor', 'Level {n} color'),
    styleTitle: msg('drawing.settings.styleTitle', 'Style: {name}'),
    normal: msg('drawing.settings.normal', 'Normal'),
    unit: msg('drawing.settings.unit', '{field} unit'),
    unitPrice: msg('drawing.settings.unitPrice', 'Price'),
    unitPoints: msg('drawing.settings.unitPoints', 'Points'),
    unitPercent: msg('drawing.settings.unitPercent', 'Percent'),
    unitTicks: msg('drawing.settings.unitTicks', 'Ticks'),
};

const UNIT_LABELS: Record<PriceUnit, MessageLike> = { price: TEXT.unitPrice, points: TEXT.unitPoints, percent: TEXT.unitPercent, ticks: TEXT.unitTicks };


/** What the panel needs from the chart beyond the drawing itself. */
export interface DrawingPanelEnv {
    /** One chart bar in ms — marks the chart's own timeframe in the "Show on" picker. */
    chartBarMs(): number;
    /** The chart's time zone — point times read the same as the time axis. */
    timeZone(): string;
    /** Decimals of the symbol's price increment, or null when unknown. */
    priceDecimals(): number | null;
    /** The chart's translator (labels, hints and menus read in its language). Absent: English. */
    i18n?(): Translator;
}

/** The tools whose label can slide along the line and sit under it. */
const LINE_LABEL_TYPES = new Set(['trendline', 'ray', 'extendedline', 'infoline', 'trendangle', 'hline', 'hray']);
/** Of those, the level lines, whose label positions read as left, middle and right. */
const LEVEL_LINE_TYPES = new Set(['hline', 'hray']);
/** Tools whose points are not worth listing: a free-hand stroke, a line with no price, or a
 *  position (its own section edits entry, stop and target). */
const NO_POINTS = new Set(['freehand', 'highlighter', 'vline', 'position']);
const MAX_POINTS = 8;
const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;
/** The least height (px) the panel takes beside the toolbar; with less it sits over it. */
const MIN_ROOM = 200;
/** The panel's width (px) in the stylesheet, for when it is placed before it has a box. */
const PANEL_W = 360;
/** Paths the rich sections own, kept out of the generic rows. */
const POSITION_PATHS = new Set(['riskPercent', 'accountBalance', 'quantity', 'direction', 'entryPrice', 'stopPrice', 'targetPrice', 'showText', 'showHeader', 'showLossSize', 'showTargetLabel', 'showStopLabel', 'showPrices', 'showProgress']);
const LEVEL_PATHS = new Set(['showRatios']);
/** The built-in levelled tools, whose levels block carries options of its own. A levelled
 *  tool registered from outside has only the grid: its fields all stay generic rows. */
const builtinLevels = (d: Drawing): boolean => d instanceof FibRatios || d instanceof MachFigure;

/** "Show on" shortcuts, as timeframe bands. */
const INTRADAY = ['s', '1', '5', '15', '60', '240'];
const HIGHER = ['60', '240', 'D', 'W', 'M'];
type ShowMode = 'all' | 'intraday' | 'higher' | 'custom';

type TabId = 'inputs' | 'style' | 'text' | 'coordinates' | 'visibility';
const TAB_LABELS: Record<TabId, MessageLike> = { inputs: TEXT.tabInputs, style: TEXT.style, text: TEXT.text, coordinates: TEXT.tabCoordinates, visibility: TEXT.tabVisibility };

/** The tab last looked at, for this page's life: the next panel opens on it when it has one. */
let lastTab: TabId | null = null;

const STYLE_ID = 'dsp-styles';
const STYLE_REV = '4';

const widthIcon = (w: number): string => `<svg viewBox="0 0 18 14" width="18" height="14"><rect x="2" y="${7 - w / 2}" width="14" height="${w}" rx="${w / 2}" fill="currentColor"/></svg>`;
const dashIcon = (s: string): string =>
    `<svg viewBox="0 0 18 14" width="18" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-dasharray="${s === 'dashed' ? '4 3' : s === 'dotted' ? '0.1 3.5' : '0'}"><path d="M2 7h14"/></svg>`;

function ensureStyles(): void {
    if (typeof document === 'undefined') return;
    const existing = document.getElementById(STYLE_ID) as HTMLStyleElement | null;
    if (existing?.dataset.rev === STYLE_REV) return;
    const s = existing ?? document.createElement('style');
    s.id = STYLE_ID;
    s.dataset.rev = STYLE_REV;
    s.textContent = css`@layer chrome {

.dsp-pass { pointer-events: none !important; }
.dialog.dsp { pointer-events: auto; width: 360px; min-width: 0; max-width: calc(100% - 24px); max-height: calc(100% - 24px); font-size: 13px; }
.dsp .dialog-header { padding: 8px 8px 8px 16px; gap: 6px; }
.dsp .dialog-title { font-size: 15px; line-height: 22px; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dsp-tabs { flex: none; padding: 0 16px; }
.dsp-tab[hidden] { display: none; }
.dsp .dialog-footer { padding: 10px 12px; display: flex; align-items: center; gap: 8px; border-top: 1px solid ${t.border}; }
.dsp-scroll { overflow-y: auto; overflow-x: hidden; flex: 1 1 auto; min-height: 0; }
.dsp-block { padding: 12px 16px; display: flex; flex-direction: column; gap: 8px; }
.dsp-block + .dsp-block { border-top: 1px solid ${t.border}; }
.dsp-h { font-size: 11px; font-weight: 600; letter-spacing: 0.05em; text-transform: uppercase; color: ${t.fg.muted}; }
.dsp-row { display: flex; align-items: center; gap: 8px; min-height: 30px; }
.dsp-row[hidden] { display: none; }
.dsp-lab { flex: 0 0 96px; color: ${t.fg.muted}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.dsp-row > .dsp-lab + * { min-width: 0; }
.dsp-spacer { flex: 1; }
.dsp-out { color: ${t.fg.bright}; font-variant-numeric: tabular-nums; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.dsp-unit { display: flex; align-items: center; gap: 8px; }
.dsp-seg { display: inline-flex; flex: none; border: 1px solid ${t.border.strong}; border-radius: ${t.radius.md}; overflow: hidden; }
.dsp-seg[data-full] { display: flex; flex: 1; }
.dsp-seg > button { all: unset; box-sizing: border-box; cursor: pointer; height: 28px; min-width: 32px; padding: 0 8px; display: flex; align-items: center; justify-content: center; color: ${t.fg.muted}; white-space: nowrap; }
.dsp-seg[data-full] > button { flex: 1 1 0; min-width: 0; }
.dsp-seg > button + button { border-inline-start: 1px solid ${t.border}; }
.dsp-seg > button:hover { background: ${t.hover}; color: ${t.fg.bright}; }
.dsp-seg > button[aria-pressed='true'] { background: ${t.active}; color: ${t.fg.bright}; }
.dsp-seg > button:focus-visible { outline: 2px solid ${t.selected.bg}; outline-offset: -2px; }
.dsp-chips { display: flex; flex-wrap: wrap; gap: 6px; }
.dsp-chip { all: unset; box-sizing: border-box; cursor: pointer; height: 26px; padding: 0 10px; border-radius: 6px; border: 1px solid ${t.border.strong}; color: ${t.fg.muted}; display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; }
.dsp-chip:hover { color: ${t.fg.bright}; border-color: ${t.fg.muted}; }
.dsp-chip[aria-pressed='true'] { background: ${t.active}; border-color: transparent; color: ${t.fg.bright}; }
.dsp-chip:focus-visible { outline: 2px solid ${t.selected.bg}; outline-offset: 1px; }
.dsp-note { font-size: 12px; color: ${t.fg.muted}; line-height: 1.45; }
.dsp-pt { display: grid; grid-template-columns: 24px minmax(0, 1fr) minmax(0, 1.5fr); align-items: center; gap: 8px; min-height: 30px; }
.dsp-pt-k { font-weight: 600; color: ${t.fg.muted}; }
.dsp-pt-t { box-sizing: border-box; width: 100%; height: 32px; padding: 0 8px; border: 1px solid ${t.border.strong}; border-radius: ${t.radius.md}; background: transparent; color: ${t.fg}; font: inherit; font-size: 12px; font-variant-numeric: tabular-nums; }
.dsp-pt-t:focus { outline: none; border-color: ${t.selected.bg}; }
.dsp-tf[hidden], .dsp-note[hidden] { display: none; }
.dsp-tf { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 4px; }
.dsp-tf > button { all: unset; box-sizing: border-box; cursor: pointer; position: relative; height: 28px; border-radius: ${t.radius.md}; border: 1px solid ${t.border.strong}; color: ${t.fg.muted}; display: flex; align-items: center; justify-content: center; font-variant-numeric: tabular-nums; }
.dsp-tf > button:hover { color: ${t.fg.bright}; border-color: ${t.fg.muted}; }
.dsp-tf > button[aria-pressed='true'] { background: ${t.active}; border-color: transparent; color: ${t.fg.bright}; }
.dsp-tf > button[data-here]::after { content: ''; position: absolute; top: 3px; inset-inline-end: 3px; width: 5px; height: 5px; border-radius: 50%; background: ${t.selected.bg}; }
.dsp-grid { padding: 0; }
.dsp-lv { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px 14px; }
.dsp-lv-c { display: flex; align-items: center; gap: 6px; min-width: 0; }
.dsp-lv-c .num:not([data-fill])[data-compact] { width: 76px; }
.dsp-lv-c .num input { height: 28px; }
.dsp-lv-c[data-off] .num input { color: ${t.fg.muted}; }
.dsp-style { all: unset; box-sizing: border-box; cursor: pointer; flex: none; height: 28px; max-width: 150px; padding: 0 6px 0 10px; border-radius: ${t.radius.md}; border: 1px solid ${t.border.strong}; display: inline-flex; align-items: center; gap: 4px; color: ${t.fg}; font-size: 12px; }
.dsp-style > span:first-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dsp-style:hover, .dsp-style[aria-expanded='true'] { background: ${t.hover}; color: ${t.fg.bright}; }
}`;
    if (!existing) document.head.appendChild(s);
}

/** The mutable bits one panel build shares with its controls. */
interface Build {
    /** The drawing as it is now (every edit replaces the instance). */
    live(): Drawing;
    /** Apply a settings patch and refresh whatever reads from the drawing. */
    edit(p: SettingsPatch): void;
    /** Register a refresher, run now and after every edit or chart change. */
    watch(fn: () => void): void;
    /** Rebuild every tab (a control set changed shape). */
    rebuild(): void;
    actions: SettingsActions;
}

/**
 * The full settings panel for one drawing — every option its tool has, laid out the same way
 * for every tool, in tabs: what it computes from (position sizing, a volume profile), its
 * style and own options, its text, its points and the timeframes it shows on. A tab with
 * nothing to set is left out. Options that only matter in some state appear when they apply.
 * Edits are live; Cancel puts the drawing back as it was when the panel opened. The template
 * menu in the footer applies, previews and saves named looks for the tool.
 *
 * Non-modal: the chart stays interactive behind it, so the drawing's points can still be
 * dragged while the panel is open.
 */
export class DrawingSettingsPanel {
    private ui: Dialog | null = null;
    private menu: Popover | null = null;
    private refresh: (() => void) | null = null;
    private theme: Theme;

    constructor(
        private readonly host: HTMLElement,
        theme: Theme,
        private readonly env: DrawingPanelEnv,
    ) {
        this.theme = theme;
    }

    setTheme(theme: Theme): void {
        this.theme = theme;
    }

    /** Display text in the chart's language. */
    private t(m: MessageLike, values?: Record<string, string | number>): string {
        return textOf(this.env.i18n?.() ?? null, m, values);
    }

    isOpen(): boolean {
        return this.ui != null;
    }

    contains(node: Node | null): boolean {
        return node != null && this.ui?.contains(node) === true;
    }

    /** Re-read the drawing after a change made outside the panel (a drag, an undo). */
    sync(): void {
        withKitTranslator(this.env.i18n?.(), () => this.refresh?.());
    }

    /** `anchor` is the drawing's box; `toolbar`, the quick toolbar's, which the panel opens beside. */
    open(drawing: Drawing, actions: SettingsActions, anchor: PopupAnchor | null, toolbar: PopupAnchor | null = null): void {
        // Kit controls built here (steppers, color pickers) speak the chart's language too.
        withKitTranslator(this.env.i18n?.(), () => this.build(drawing, actions, anchor, toolbar));
    }

    private build(drawing: Drawing, actions: SettingsActions, anchor: PopupAnchor | null, toolbar: PopupAnchor | null): void {
        this.close();
        ensureStyles();
        const first = actions.resolve() ?? drawing;
        const snapshot: SerializedDrawing = clonePlain(first.serialize());
        const live = (): Drawing => actions.resolve() ?? first;
        const meta = getDrawingType(first.type);

        const scroll = document.createElement('div');
        scroll.className = 'dsp-scroll';
        const strip = document.createElement('div');
        let watchers: Array<() => void> = [];
        const runWatchers = (): void => {
            for (const fn of watchers) fn();
        };
        const build: Build = {
            live,
            edit: (p) => {
                actions.patch(p);
                runWatchers();
            },
            watch: (fn) => {
                watchers.push(fn);
                fn();
            },
            rebuild: () => {
                const top = scroll.scrollTop;
                watchers = [];
                const tabs = this.tabs(build);
                disposeWithin(strip);
                disposeWithin(scroll);
                const panels = tabs.map(([id, blocks]) => {
                    const panel = document.createElement('div');
                    panel.className = 'dsp-tab';
                    panel.append(...blocks);
                    return { id, panel };
                });
                const show = (id: string | null): void => {
                    for (const p of panels) p.panel.hidden = p.id !== id;
                };
                const first = panels.find((p) => p.id === lastTab)?.id ?? panels[0]?.id;
                const list = createTabs({
                    variant: 'line',
                    className: 'dsp-tabs',
                    items: panels.map((p) => ({ value: p.id, label: this.t(TAB_LABELS[p.id]) })),
                    ...(first ? { defaultValue: first } : {}),
                    onValueChange: (id) => {
                        lastTab = id as TabId;
                        scroll.scrollTop = 0;
                        show(id);
                    },
                });
                strip.replaceChildren(list.el);
                scroll.replaceChildren(...panels.map((p) => p.panel));
                for (const p of panels) list.panel(p.id, p.panel);
                show(first ?? null);
                scroll.scrollTop = top;
                styleBtn.refresh();
            },
            actions,
        };

        const cancel = (): void => {
            actions.preview?.(null);
            actions.restore?.(snapshot);
            this.close();
        };
        const styleBtn = this.styleMenuButton(build);
        const i18n = this.env.i18n?.();
        const ui = new Dialog({
            host: this.host,
            title: meta?.label ?? this.t(TEXT.settings),
            ...(i18n ? { i18n } : {}),
            modal: false,
            contained: true,
            align: 'center',
            draggable: true,
            flush: true,
            className: 'dsp',
            closeOnEscape: false,
            footer: (foot) => {
                // The template menu leads the footer, then host-contributed actions, apart from
                // Cancel / Ok.
                foot.append(styleBtn.el);
                const extras = (actions.extras?.() ?? []).filter((x) => x.settings);
                for (const extra of extras) {
                    const b = createButton({ text: extra.label, icon: extra.icon, variant: 'ghost', size: 'sm', onClick: () => extra.run() }).el;
                    b.dataset.drawingAction = extra.id;
                    foot.append(b);
                }
                const cancelBtn = button(this.t(TEXT.cancel), false, cancel);
                cancelBtn.style.marginInlineStart = 'auto';
                foot.append(cancelBtn, button(this.t(TEXT.ok), true, () => this.close()));
            },
            onOpenChange: (open) => {
                if (!open) this.close();
            },
        });
        applyChromeTokens(ui.panel, this.theme);
        ui.backdrop.classList.add('dsp-pass');
        ui.positioner.classList.add('dsp-pass');
        // Without the toolbar to hang off: the side of the chart away from the drawing.
        const hostW = this.host.clientWidth;
        const leftHalf = anchor != null && hostW > 0 && anchor.x + anchor.w / 2 < hostW / 2;
        ui.positioner.style.justifyContent = leftHalf ? 'flex-end' : 'flex-start';
        ui.positioner.style.padding = '0 12px';

        ui.body.append(strip, scroll);
        ui.panel.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                e.preventDefault();
                if (this.menu) this.menu.hide();
                else cancel();
            }
        });
        this.ui = ui;
        this.refresh = () => {
            if (!actions.resolve()) {
                this.close(); // the drawing went away (deleted, undone)
                return;
            }
            runWatchers();
            styleBtn.refresh();
        };
        build.rebuild();
        ui.show();
        if (toolbar) this.placeBeside(ui, toolbar, anchor);
    }

    /** Hang the panel off the quick toolbar, like a menu from its gear: on the toolbar's side away
     *  from the drawing when it fits there, else the side with more room (it scrolls inside), its
     *  left edge in line with the toolbar's. A taller tab grows it away from the toolbar. On the
     *  mobile layout the panel fills the shell instead. */
    private placeBeside(ui: Dialog, bar: PopupAnchor, drawing: PopupAnchor | null): void {
        if (ui.positioner.closest('[data-layout="mobile"]')) return;
        const W = this.host.clientWidth;
        const H = this.host.clientHeight;
        if (W === 0 || H === 0) return;
        const p = ui.panel;
        const gap = 8;
        const edge = 12;
        ui.positioner.style.padding = '0';
        p.style.position = 'absolute';
        p.style.margin = '0';
        // The dialog shows itself a tick after `show()`; lay its layer out now to measure the panel.
        const shown = ui.positioner.style.display;
        ui.positioner.style.display = '';
        const w = p.offsetWidth || Math.min(PANEL_W, W - 24);
        const h = p.offsetHeight;
        ui.positioner.style.display = shown;

        const room = { above: bar.y - gap - edge, below: H - (bar.y + bar.h) - gap - edge };
        const awayAbove = drawing != null && drawing.y + drawing.h / 2 > bar.y + bar.h / 2;
        const order: Array<'above' | 'below'> = awayAbove ? ['above', 'below'] : ['below', 'above'];
        const side = order.find((s) => room[s] >= Math.max(h, MIN_ROOM)) ?? (room.above > room.below ? 'above' : 'below');
        // In line with the toolbar, or beside the drawing when that would cover it.
        const within = (x: number): number => Math.max(4, Math.min(x, W - w - 4));
        let left = within(bar.x);
        if (drawing && left < drawing.x + drawing.w && left + w > drawing.x) {
            const after = drawing.x + drawing.w + 2 * gap;
            const before = drawing.x - w - 2 * gap;
            if (after + w <= W - 4) left = after;
            else if (before >= 4) left = before;
        }
        p.style.left = `${left}px`;
        if (room[side] < MIN_ROOM) {
            // Too little room either side (a short chart): over the toolbar, kept in view.
            p.style.top = `${Math.max(edge, Math.min(bar.y, H - h - edge))}px`;
            return;
        }
        p.style.maxHeight = `${room[side]}px`;
        if (side === 'below') p.style.top = `${bar.y + bar.h + gap}px`;
        else p.style.bottom = `${H - bar.y + gap}px`;
    }

    close(): void {
        this.menu?.hide();
        this.menu = null;
        this.refresh = null;
        const ui = this.ui;
        this.ui = null;
        ui?.destroy();
    }

    destroy(): void {
        this.close();
    }

    // ── sections ──

    private tabs(b: Build): Array<[TabId, HTMLElement[]]> {
        const d = b.live();
        const schema = d.schema();
        const fields = schema.fields;
        const has = (path: string): boolean => fields.some((f) => f.path === path);
        const inputs: HTMLElement[] = [];
        if (d instanceof PositionTool) inputs.push(this.richBlock(this.t(TEXT.position), (grid) => buildPositionSection(grid, d, b.actions, this.theme, (m, v) => this.t(m, v))));
        if (d instanceof FixedRangeVolumeProfile) inputs.push(this.richBlock(this.t(TEXT.profile), (grid) => buildProfileSection(grid, d, b.actions, this.theme, (m, v) => this.t(m, v))));
        const own = this.optionsBlock(b, fields, d);
        const look = this.styleBlock(b, fields, has);
        const style = [look, d.editableLevels() ? this.levelsBlock(b) : null, own, ...this.sectionBlocks(b, fields, d)].filter((el): el is HTMLElement => el != null);
        const text = !has('text.value') ? [] : [schema.textIsContent ? this.textContentBlock(b, has) : this.labelBlock(b, has)];
        const points = this.pointsBlock(b);
        const all: Array<[TabId, HTMLElement[]]> = [
            ['inputs', inputs],
            ...(schema.textIsContent ? ([['text', text], ['style', style]] as const) : ([['style', style], ['text', text]] as const)).map(([id, blocks]): [TabId, HTMLElement[]] => [id, blocks]),
            ['coordinates', points ? [points] : []],
            ['visibility', [this.showOnBlock(b)]],
        ];
        return all.filter(([, blocks]) => blocks.length > 0);
    }

    /** Line, width, dash, ends and fill — the look every stroked tool shares. */
    private styleBlock(b: Build, fields: readonly SettingsField[], has: (p: string) => boolean): HTMLElement | null {
        const rows: HTMLElement[] = [];
        if (has('style.lineColor') || has('style.lineWidth')) {
            const ctrls: HTMLElement[] = [];
            if (has('style.lineColor')) ctrls.push(this.swatch(b, this.t(TEXT.lineColor), () => b.live().style.lineColor || DEFAULT_DRAWING_COLOR, 'style.lineColor'));
            const wf = fields.find((f) => f.path === 'style.lineWidth');
            if (wf) {
                // A marker's broad stroke (the highlighter's 4–60) outgrows the 1–4 ladder.
                if ((wf.min ?? 1) > 1) ctrls.push(this.number(b, this.t(TEXT.lineWidth), () => b.live().style.lineWidth, 'style.lineWidth', wf));
                else ctrls.push(this.seg(b, this.t(TEXT.lineWidth), [1, 2, 3, 4].map((w) => ({ value: w, html: widthIcon(w), title: `${w}px` })), () => b.live().style.lineWidth, (v) => b.edit({ 'style.lineWidth': v })));
            }
            rows.push(row(this.t(TEXT.line), ...ctrls));
        }
        if (has('style.lineStyle')) {
            rows.push(row(this.t(TEXT.style), this.seg(b, this.t(TEXT.lineStyle), LINE_STYLE_OPTIONS.map((o) => ({ value: o.value, html: dashIcon(o.value), title: this.t(o.label) })), () => b.live().style.lineStyle, (v) => b.edit({ 'style.lineStyle': v }))));
        }
        if (has('style.extendLeft') && has('style.extendRight')) {
            const opts = [
                { value: 'none', html: PANEL_ICONS.extendNone, title: this.t(TEXT.dontExtend) },
                { value: 'left', html: PANEL_ICONS.extendLeft, title: this.t(TEXT.extendLeft) },
                { value: 'right', html: PANEL_ICONS.extendRight, title: this.t(TEXT.extendRight) },
                { value: 'both', html: PANEL_ICONS.extendBoth, title: this.t(TEXT.extendBothWays) },
            ];
            const read = (): string => {
                const { extendLeft: l, extendRight: r } = b.live().style;
                return l && r ? 'both' : l ? 'left' : r ? 'right' : 'none';
            };
            rows.push(row(this.t(TEXT.extend), this.seg(b, this.t(TEXT.extend), opts, read, (v) => b.edit({ 'style.extendLeft': v === 'left' || v === 'both', 'style.extendRight': v === 'right' || v === 'both' }))));
        }
        const arrows: HTMLElement[] = [];
        if (has('style.arrowLeft')) arrows.push(this.chip(b, this.t(TEXT.startArrow), () => !!b.live().style.arrowLeft, (on) => b.edit({ 'style.arrowLeft': on })));
        if (has('style.arrowRight')) arrows.push(this.chip(b, has('style.arrowLeft') ? this.t(TEXT.endArrow) : this.t(TEXT.arrow), () => !!b.live().style.arrowRight, (on) => b.edit({ 'style.arrowRight': on })));
        if (arrows.length) rows.push(row(this.t(TEXT.ends), chips(...arrows)));
        if (has('style.fillColor')) {
            rows.push(row(this.t(TEXT.fill), this.swatch(b, this.t(TEXT.fill), () => effectiveFillColor(b.live(), this.theme) ?? b.live().style.fillColor ?? DEFAULT_DRAWING_COLOR, 'style.fillColor')));
        }
        // A computed label (no typed words) keeps its text styling with the look.
        if (!has('text.value') && fields.some((f) => f.path.startsWith('text.'))) rows.push(row(this.t(TEXT.text), ...this.textStyling(b, has)));
        // The drawing's own prices on the price scale, kept there while it is on.
        if (b.live().priceLabelPrices().length > 0) {
            rows.push(row(this.t(TEXT.priceLabels), this.switch(b, () => b.live().showsPriceLabels(), (on) => b.edit({ 'style.priceLabels': on }))));
        }
        return rows.length ? block(null, ...rows) : null;
    }

    /** The schema fields the shared look and the rich sections don't cover. */
    private ownFields(fields: readonly SettingsField[], d: Drawing): SettingsField[] {
        const skip = (f: SettingsField): boolean =>
            f.path.startsWith('style.') ||
            f.path.startsWith('text.') ||
            f.path.startsWith('frvp.') ||
            (d instanceof PositionTool && POSITION_PATHS.has(f.path)) ||
            (builtinLevels(d) && LEVEL_PATHS.has(f.path));
        return fields.filter((f) => !skip(f));
    }

    /** The tool's own options — every field of its own that names no section, each as the
     *  control its kind calls for. */
    private optionsBlock(b: Build, fields: readonly SettingsField[], d: Drawing): HTMLElement | null {
        const rows = this.fieldRows(b, this.ownFields(fields, d).filter((f) => !f.section));
        // Level numbers and their labels have their own sizes (fib-family tools).
        if (d instanceof FibRatios) {
            const sizes = TEXT_SIZE_OPTIONS.map((o) => ({ value: o.value, html: this.t(o.label) }));
            const fib = (): FibRatios => b.live() as FibRatios;
            rows.push(row(this.t(TEXT.numbers), this.seg(b, this.t(TEXT.numbersSize), sizes, () => fib().numbersSize ?? 'small', (v) => b.edit({ numbersSize: v }), true)));
            rows.push(row(this.t(TEXT.labels), this.seg(b, this.t(TEXT.labelsSize), sizes, () => fib().labelsSize ?? 'normal', (v) => b.edit({ labelsSize: v }), true)));
        }
        return rows.length ? block(null, ...rows) : null;
    }

    /** The fields that name a section: one titled block per section, in the order the
     *  sections first appear. */
    private sectionBlocks(b: Build, fields: readonly SettingsField[], d: Drawing): HTMLElement[] {
        // Grouped by the section's own identity (a message's id, or the string as written),
        // never by the text shown: two sections may read alike in some language.
        const groups = new Map<string, { title: string; fields: SettingsField[] }>();
        for (const f of this.ownFields(fields, d)) {
            if (!f.section) continue;
            const key = typeof f.section === 'string' ? f.section : f.section.id;
            const group = groups.get(key) ?? { title: this.t(f.section), fields: [] };
            group.fields.push(f);
            groups.set(key, group);
        }
        const out: HTMLElement[] = [];
        for (const { title, fields: list } of groups.values()) {
            const rows = this.fieldRows(b, list);
            if (rows.length) out.push(block(title, ...rows));
        }
        return out;
    }

    /** One row per field, a pair of fields sharing theirs. */
    private fieldRows(b: Build, own: readonly SettingsField[]): HTMLElement[] {
        const rows: HTMLElement[] = [];
        for (let i = 0; i < own.length; i += 1) {
            const f = own[i]!;
            const next = own[i + 1];
            // "Upper line color" + "Upper line style" read as one "Upper line" row, and an upper /
            // lower color pair ("Upper band color", "Lower band color") as one "Bands" row.
            const base = this.pairLabel(f, next);
            if (base) {
                const color = this.fieldControl(b, f);
                const style = this.fieldControl(b, next!);
                if (color && style) rows.push(row(base, color, style));
                i += 1;
                continue;
            }
            const ctrl = this.fieldControl(b, f);
            if (!ctrl) continue;
            const r = row(this.t(f.label), ctrl);
            // An option that matters only in some modes comes and goes with them.
            const cond = f.when;
            if (cond) b.watch(() => (r.hidden = !cond.in.includes(readPath(b.live(), cond.path))));
            rows.push(r);
        }
        return rows;
    }

    /** The label of the one row a field shares with the next: a color and its line style, or
     *  an upper and a lower color. A field declares it (`rowLabel`); plain English labels
     *  from older schemas still pair by their wording. Null when the two keep their own rows. */
    private pairLabel(f: SettingsField, next: SettingsField | undefined): string | null {
        if (f.kind !== 'color' || (next?.kind !== 'lineStyle' && next?.kind !== 'color')) return null;
        if (f.rowLabel) return this.t(f.rowLabel);
        if (typeof f.label !== 'string' || typeof next.label !== 'string') return null;
        return next.kind === 'lineStyle' ? pairBase(f.label, next.label) : upperLowerBase(f.label, next.label);
    }

    private fieldControl(b: Build, f: SettingsField): HTMLElement | null {
        const read = (): unknown => readPath(b.live(), f.path);
        switch (f.kind) {
            case 'color':
                return this.swatch(b, this.t(f.label), () => (read() as string | undefined) || (f.fallback ? (readPath(b.live(), f.fallback) as string | undefined) : undefined) || DEFAULT_DRAWING_COLOR, f.path);
            case 'lineStyle':
                return this.seg(b, this.t(f.label), LINE_STYLE_OPTIONS.map((o) => ({ value: o.value, html: dashIcon(o.value), title: this.t(o.label) })), () => read() as string, (v) => b.edit({ [f.path]: v }));
            case 'boolean':
                return this.switch(b, () => read() !== false && read() != null, (v) => b.edit({ [f.path]: v }));
            case 'number':
                if (f.unit) return this.unitNumber(b, f, f.unit.base);
                return this.number(b, this.t(f.label), () => Number(read() ?? 0), f.path, f);
            case 'opacity':
                return this.number(b, this.t(f.label), () => Number(read() ?? 0), f.path, f);
            case 'readout': {
                const out = document.createElement('span');
                out.className = 'dsp-out';
                b.watch(() => {
                    const v = read();
                    out.textContent = v == null || v === '' ? '–' : String(v);
                });
                return out;
            }
            case 'select': {
                // Only timeframes below the chart's own make sense for a lower-timeframe inset.
                const choices = f.path === 'magnifier.timeframe' ? magnifierTimeframesBelow(this.env.chartBarMs()) : (f.options ?? []);
                if (choices.length === 0) return null;
                const options = choices.map((o) => ({ value: o.value, label: this.t(o.label) }));
                const sel = buildFieldControl({ kind: 'select', options, value: String(read() ?? options[0]!.value), fill: false, theme: this.theme, onChange: (v) => b.edit({ [f.path]: v }) });
                b.watch(() => sel.setValue?.(String(read() ?? '')));
                return sel.el;
            }
            case 'text': {
                const tf = buildFieldControl({ kind: 'text', value: String(read() ?? ''), fill: true, onChange: (v) => b.edit({ [f.path]: v }) });
                return tf.el;
            }
            default:
                return null;
        }
    }

    /** A levelled tool's levels: every level in a two-column grid (on/off, ratio, color) — the
     *  ones that are off stay listed, ready to switch on. A retracement leads with its ready-made
     *  sets; the horizontal fibs follow with how their level text and fill show. */
    private levelsBlock(b: Build): HTMLElement {
        const d = b.live();
        const rows: HTMLElement[] = [];
        const grid = document.createElement('div');
        grid.className = 'dsp-lv';
        const key = (): string => JSON.stringify(b.live().editableLevels() ?? []);
        let last = '';
        // A level edited here is already shown — only a change from elsewhere (a preset, an
        // undo) rebuilds the grid, and never under the field being typed in. The edit refreshes
        // the watchers synchronously, so it is flagged rather than recognized by its result.
        let editing = false;
        const mine = (p: SettingsPatch): void => {
            editing = true;
            try {
                b.edit(p);
            } finally {
                editing = false;
            }
            last = key();
        };
        const fill = (): void => {
            last = key();
            disposeWithin(grid);
            grid.replaceChildren();
            // Horizontal levels may sit at or beyond either anchor; what a ratio means on a
            // tool registered from outside is its own, so any number is one.
            const free = b.live() instanceof FibLevels || !builtinLevels(b.live());
            (b.live().editableLevels() ?? []).forEach((lv, i) => {
                const cell = document.createElement('div');
                cell.className = 'dsp-lv-c';
                cell.toggleAttribute('data-off', !lv.enabled);
                const on = buildFieldControl({
                    kind: 'switch',
                    checked: lv.enabled,
                    onChange: (v) => {
                        cell.toggleAttribute('data-off', !v);
                        mine({ [`levels.${i}.enabled`]: v });
                    },
                });
                let ratio = lv.ratio;
                const num = buildFieldControl({
                    kind: 'number',
                    value: lv.ratio,
                    min: free ? undefined : 0,
                    step: 0.01,
                    compact: true,
                    fill: false,
                    commit: 'blur',
                    title: this.t(TEXT.level, { n: i + 1 }),
                    onChange: (n) => {
                        if (!Number.isFinite(n) || (!free && n <= 0)) {
                            num.setValue?.(ratio);
                            return;
                        }
                        ratio = n;
                        mine({ [`levels.${i}.ratio`]: n });
                    },
                });
                let color = lv.color;
                const swatch = buildFieldControl({
                    kind: 'color',
                    theme: this.theme,
                    title: this.t(TEXT.levelColor, { n: i + 1 }),
                    get: () => color,
                    onChange: (v) => {
                        color = v;
                        mine({ [`levels.${i}.color`]: v });
                    },
                });
                cell.append(on.el, num.el, swatch.el);
                grid.appendChild(cell);
            });
        };
        b.watch(() => {
            if (!editing && key() !== last && !grid.contains(document.activeElement)) fill();
        });

        if (d instanceof FibRetracement) {
            rows.push(
                this.seg(
                    b,
                    this.t(TEXT.levelSet),
                    FIB_PRESETS.map((p) => ({ value: p.key, html: this.t(p.label) })),
                    () => {
                        const f = b.live() as FibRetracement;
                        return matchFibPreset(f.levels, f.reverse) ?? undefined;
                    },
                    (k) => {
                        const preset = FIB_PRESETS.find((p) => p.key === k)!;
                        b.edit({ levels: clonePlain(preset.levels), reverse: preset.reverse });
                    },
                    true,
                ),
            );
        }
        if (d instanceof MachFigure) rows.push(row(this.t(TEXT.ratios), this.switch(b, () => (b.live() as MachFigure).showRatios !== false, (v) => b.edit({ showRatios: v }))));
        rows.push(grid);
        if (d instanceof FibLevels) {
            const fib = (): FibLevels => b.live() as FibLevels;
            const flags = [
                this.chip(b, this.t(TEXT.ratios), () => fib().showRatios, (on) => b.edit({ showRatios: on })),
                this.chip(b, this.t(TEXT.prices), () => fib().showPrices, (on) => b.edit({ showPrices: on })),
                this.chip(b, this.t(TEXT.background), () => fib().background, (on) => b.edit({ background: on })),
            ];
            if (d instanceof FibRetracement) flags.push(this.chip(b, this.t(TEXT.reverse), () => (b.live() as FibRetracement).reverse, (on) => b.edit({ reverse: on })));
            rows.push(row(this.t(TEXT.show), chips(...flags)));
            rows.push(
                row(
                    this.t(TEXT.labelSide),
                    this.seg(b, this.t(TEXT.labelSide), [
                        { value: 'left', html: this.t(TEXT.left) },
                        { value: 'right', html: this.t(TEXT.right) },
                    ], () => fib().labelSide, (v) => b.edit({ labelSide: v })),
                ),
            );
        }
        return block(this.t(TEXT.levels), ...rows);
    }

    /** A rich per-type section on the shared field grid. */
    private richBlock(title: string, fill: (grid: HTMLElement) => void): HTMLElement {
        const grid = fieldGrid({ variant: 'inputs' });
        grid.classList.add('dsp-grid');
        fill(grid);
        return block(title, grid);
    }

    /** A note, a callout, a text label: the words lead the panel. */
    private textContentBlock(b: Build, has: (p: string) => boolean): HTMLElement {
        return block(null, this.textArea(b, this.t(TEXT.text), 3), row(this.t(TEXT.style), ...this.textStyling(b, has)));
    }

    /** A shape's optional label. */
    private labelBlock(b: Build, has: (p: string) => boolean): HTMLElement {
        const type = b.live().type;
        const words = (): string => b.live().text?.value?.trim() ?? '';
        const rows: HTMLElement[] = [row(this.t(TEXT.style), ...this.textStyling(b, has)), this.textArea(b, this.t(TEXT.addALabel), 3)];
        if (LINE_LABEL_TYPES.has(type)) {
            const level = LEVEL_LINE_TYPES.has(type);
            // A ray's label starts at its anchor; a horizontal line's, until a position is
            // picked, stays beside its handle (none of the three is pressed).
            const defaultPlace = type === 'hline' ? undefined : type === 'hray' ? 'start' : 'middle';
            const place = row(
                this.t(TEXT.place),
                this.seg(b, this.t(TEXT.positionAlongTheLine), [
                    { value: 'start', html: this.t(level ? TEXT.left : TEXT.start) },
                    { value: 'middle', html: this.t(TEXT.middle) },
                    { value: 'end', html: this.t(level ? TEXT.right : TEXT.end) },
                ], () => b.live().text?.place ?? defaultPlace, (v) => b.edit({ 'text.place': v }), true),
            );
            const side = row(
                this.t(TEXT.side),
                this.seg(b, this.t(TEXT.sideOfTheLine), [
                    { value: 'above', html: this.t(TEXT.above) },
                    { value: 'below', html: this.t(TEXT.below) },
                ], () => b.live().text?.side ?? 'above', (v) => b.edit({ 'text.side': v }), true),
            );
            // Where the label sits only matters once there is one.
            b.watch(() => (place.hidden = side.hidden = words() === ''));
            rows.push(place, side);
        }
        return block(null, ...rows);
    }

    private textArea(b: Build, placeholder: string, rows: number): HTMLElement {
        const ta = new TextArea({
            value: b.live().text?.value ?? '',
            rows,
            size: 'sm',
            autoGrow: true,
            maxLines: 6,
            placeholder,
            onChange: (v) => b.edit({ 'text.value': v }),
        });
        ta.input.addEventListener('keydown', (e) => {
            if (e.key !== 'Escape') e.stopPropagation(); // typing never reaches chart shortcuts
        });
        b.watch(() => {
            const v = b.live().text?.value ?? '';
            if (document.activeElement !== ta.input && ta.input.value !== v) ta.input.value = v;
        });
        ta.el.style.width = '100%';
        return ta.el;
    }

    private textStyling(b: Build, has: (p: string) => boolean): HTMLElement[] {
        const out: HTMLElement[] = [];
        if (has('text.color')) out.push(this.swatch(b, this.t(TEXT.textColor), () => b.live().text?.color || this.theme.textColor, 'text.color'));
        if (has('text.size')) {
            const sel = buildFieldControl({
                kind: 'select',
                options: TEXT_SIZE_OPTIONS.map((o) => ({ value: o.value, label: this.t(o.label) })),
                value: b.live().text?.size ?? 'normal',
                fill: false,
                theme: this.theme,
                onChange: (v) => b.edit({ 'text.size': v }),
            });
            b.watch(() => sel.setValue?.(b.live().text?.size ?? 'normal'));
            out.push(sel.el);
        }
        const flags: HTMLElement[] = [];
        if (has('text.bold')) flags.push(this.chip(b, 'B', () => !!b.live().text?.bold, (on) => b.edit({ 'text.bold': on }), this.t(TEXT.bold)));
        if (has('text.italic')) flags.push(this.chip(b, 'I', () => !!b.live().text?.italic, (on) => b.edit({ 'text.italic': on }), this.t(TEXT.italic)));
        if (flags.length) out.push(chips(...flags));
        return out;
    }

    /** Each anchor's price (editable) and time. */
    private pointsBlock(b: Build): HTMLElement | null {
        const d = b.live();
        if (NO_POINTS.has(d.type) || d.anchors.length === 0 || d.anchors.length > MAX_POINTS) return null;
        const slots = d.anchorSchema().slots;
        const free = (i: number): string => slots[i]?.free ?? slots[slots.length - 1]?.free ?? 'both';
        const shown = d.anchors.map((_, i) => i).filter((i) => free(i) !== 'none');
        if (shown.length === 0) return null;
        // Shown to the symbol's price increment (or a sensible precision for the price's size).
        const shownPrice = (n: number): number => {
            const dec = this.env.priceDecimals() ?? Math.max(2, valueDecimals(n));
            return Number(n.toFixed(Math.min(dec, 10)));
        };
        return block(null,
            ...shown.map((i, n) => {
                const key = `#${n + 1}`;
                const line = document.createElement('div');
                line.className = 'dsp-pt';
                const k = document.createElement('span');
                k.className = 'dsp-pt-k';
                k.textContent = key;
                line.appendChild(k);
                if (free(i) !== 'x') {
                    const ni = buildFieldControl({
                        kind: 'number',
                        value: shownPrice(d.anchors[i]!.price),
                        fill: true,
                        commit: 'blur',
                        title: this.t(TEXT.pointPriceTitle, { point: key }),
                        onChange: (v) => b.edit({ [`anchors.${i}.price`]: v }),
                    });
                    const input = ni.el.querySelector('input');
                    b.watch(() => {
                        if (document.activeElement !== input) ni.setValue?.(shownPrice(b.live().anchors[i]?.price ?? 0));
                    });
                    line.appendChild(ni.el);
                } else {
                    line.appendChild(document.createElement('span'));
                }
                line.appendChild(free(i) === 'y' ? document.createElement('span') : this.pointTime(b, i, key));
                return line;
            }),
        );
    }

    /** An anchor's time, in the chart's time zone: a date on a daily chart or slower, else a date
     *  and a time of day. */
    private pointTime(b: Build, i: number, key: string): HTMLElement {
        const input = document.createElement('input');
        const daily = this.env.chartBarMs() >= DAY_MS;
        input.type = daily ? 'date' : 'datetime-local';
        input.className = 'dsp-pt-t';
        input.setAttribute('aria-label', this.t(TEXT.pointTimeTitle, { point: key }));
        const zone = this.env.timeZone();
        b.watch(() => {
            const time = b.live().anchors[i]?.time;
            if (time == null || document.activeElement === input) return;
            input.value = new Date(time + zoneOffsetMs(time, zone)).toISOString().slice(0, daily ? 10 : 16);
        });
        // Read once the field is left: while a date is typed, every key is another valid one.
        const commit = (): void => {
            const wall = Date.parse(`${daily ? `${input.value}T00:00` : input.value}Z`);
            if (!Number.isFinite(wall)) return;
            const time = wall - zoneOffsetMs(wall - zoneOffsetMs(wall, zone), zone);
            const now = b.live().anchors[i]?.time;
            // The field holds no seconds, and no time of day on a daily chart: the same value
            // shown back is no edit.
            const step = daily ? DAY_MS : MINUTE_MS;
            if (now != null && Math.floor((now + zoneOffsetMs(now, zone)) / step) === Math.floor(wall / step)) return;
            b.edit({ [`anchors.${i}.time`]: time });
        };
        input.addEventListener('blur', commit);
        input.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') commit();
            if (e.key !== 'Escape') e.stopPropagation(); // typing never reaches chart shortcuts
        });
        return input;
    }

    /** The timeframes the drawing shows on; the band picker only once the user goes custom. */
    private showOnBlock(b: Build): HTMLElement {
        const bands = (): readonly string[] | undefined => b.live().showOn;
        // Read from the drawing on every refresh, so an undo or a change elsewhere shows; "Custom"
        // sticks only while it was picked here and the drawing is still limited.
        let pickedCustom = false;
        const mode = (): ShowMode => (pickedCustom && bands() ? 'custom' : modeOf(bands()));
        const here = timeframeBandOf(this.env.chartBarMs());
        const set = (next: string[] | undefined): void => b.edit({ showOn: next });
        const pick = this.seg(
            b,
            this.t(TEXT.showOn),
            [
                { value: 'all', html: this.t(TEXT.all) },
                { value: 'intraday', html: this.t(TEXT.intraday) },
                { value: 'higher', html: this.t(TEXT.n1HAndUp) },
                { value: 'custom', html: this.t(TEXT.custom) },
            ],
            mode,
            (v) => {
                pickedCustom = v === 'custom';
                if (v === 'all') set(undefined);
                else if (v === 'intraday') set([...INTRADAY]);
                else if (v === 'higher') set([...HIGHER]);
                else set([...(bands() ?? TIMEFRAME_BANDS.map((t) => t.key))]); // start from what shows now
            },
            true,
        );
        const grid = document.createElement('div');
        grid.className = 'dsp-tf';
        for (const band of TIMEFRAME_BANDS) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.textContent = this.t(band.label);
            if (band.key === here) {
                btn.dataset.here = '';
                btn.title = this.t(TEXT.chartTimeframe);
            }
            btn.addEventListener('click', () => {
                const cur = new Set(bands() ?? []);
                if (cur.has(band.key)) cur.delete(band.key);
                else cur.add(band.key);
                set(TIMEFRAME_BANDS.map((t) => t.key).filter((k) => cur.has(k)));
            });
            b.watch(() => btn.setAttribute('aria-pressed', String(bands()?.includes(band.key) ?? true)));
            grid.appendChild(btn);
        }
        const note = document.createElement('div');
        note.className = 'dsp-note';
        b.watch(() => {
            grid.hidden = mode() !== 'custom';
            const s = bands();
            const hidden = s != null && here != null && !s.includes(here);
            note.hidden = !hidden;
            note.textContent = s?.length === 0 ? this.t(TEXT.hiddenOnEveryTimeframe) : this.t(TEXT.hiddenOnThisTimeframe);
        });
        return block(null, pick, grid, note);
    }

    // ── the style menu ──

    /** The footer's template menu: the looks saved for the tool (hover to preview, click
     *  to apply), saving the current look, and going back to the tool's defaults. */
    private styleMenuButton(b: Build): { el: HTMLElement; refresh(): void } {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'dsp-style';
        btn.setAttribute('aria-haspopup', 'menu');
        btn.setAttribute('aria-expanded', 'false');
        const label = document.createElement('span');
        const chev = document.createElement('span');
        chev.style.display = 'flex';
        chev.innerHTML = PANEL_ICONS.chevronDown;
        btn.append(label, chev);
        const refresh = (): void => {
            const match = toolStyles(b.actions).filter((t) => matchesTemplate(b.live(), t.settings)).pop();
            const name = match ? styleName(match, (m, v) => this.t(m, v)) : null;
            label.textContent = name ?? this.t(TEXT.template);
            btn.title = name ? this.t(TEXT.styleTitle, { name }) : this.t(STYLE_MENU_TEXT.styles);
        };
        btn.addEventListener('pointerdown', (e) => e.stopPropagation());
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            if (this.menu) {
                this.menu.hide();
                return;
            }
            this.openStyleMenu(btn, b, refresh, e.detail === 0);
        });
        refresh();
        return { el: btn, refresh };
    }

    private openStyleMenu(anchor: HTMLElement, b: Build, refresh: () => void, focusFirst: boolean): void {
        this.menu = openStyleMenu(anchor, {
            host: this.host,
            theme: this.theme,
            t: (m, values) => this.t(m, values),
            live: () => b.live(),
            actions: b.actions,
            align: 'start',
            focusFirst,
            onApplied: () => b.rebuild(),
            onSavedChange: refresh,
            onClose: () => {
                this.menu = null;
            },
        });
    }

    // ── controls ──

    private seg<T extends string | number>(
        b: Build,
        label: string,
        options: ReadonlyArray<{ value: T; html: string; title?: string }>,
        read: () => T | undefined,
        pick: (v: T) => void,
        full = false,
    ): HTMLElement {
        const el = document.createElement('div');
        el.className = 'dsp-seg';
        el.setAttribute('role', 'group');
        el.setAttribute('aria-label', label);
        if (full) el.dataset.full = '';
        const buttons = options.map((o) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.innerHTML = o.html;
            if (o.title) {
                btn.title = o.title;
                btn.setAttribute('aria-label', o.title);
            }
            btn.addEventListener('click', () => {
                pick(o.value);
                sync();
            });
            el.appendChild(btn);
            return btn;
        });
        const sync = (): void => {
            const cur = read();
            options.forEach((o, i) => buttons[i]!.setAttribute('aria-pressed', String(o.value === cur)));
        };
        b.watch(sync);
        return el;
    }

    private chip(b: Build, text: string, read: () => boolean, set: (on: boolean) => void, title?: string): HTMLElement {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'dsp-chip';
        btn.textContent = text;
        if (title) {
            btn.title = title;
            btn.setAttribute('aria-label', title);
        }
        if (text === 'B') btn.style.fontWeight = '700';
        if (text === 'I') btn.style.fontStyle = 'italic';
        btn.addEventListener('click', () => set(!read()));
        b.watch(() => btn.setAttribute('aria-pressed', String(read())));
        return btn;
    }

    private swatch(b: Build, title: string, read: () => string, path: string): HTMLElement {
        const ctrl = buildFieldControl({ kind: 'color', theme: this.theme, title, get: read, onChange: (v) => b.edit({ [path]: v }) });
        return ctrl.el;
    }

    private switch(b: Build, read: () => boolean, set: (v: boolean) => void): HTMLElement {
        const sw = buildFieldControl({ kind: 'switch', checked: read(), onChange: set });
        b.watch(() => sw.setValue?.(read()));
        const wrap = document.createElement('div');
        wrap.style.cssText = 'display:flex;flex:1;justify-content:flex-end;';
        wrap.appendChild(sw.el);
        return wrap;
    }

    private number(b: Build, title: string, read: () => number, path: string, f: { min?: number; max?: number; step?: number }): HTMLElement {
        const step = f.step ?? 1;
        const ni = buildFieldControl({
            kind: 'number',
            value: read(),
            min: f.min,
            max: f.max,
            step,
            integer: step >= 1 && Number.isInteger(step),
            fill: false,
            commit: 'blur',
            title,
            onChange: (v) => b.edit({ [path]: v }),
        });
        const input = ni.el.querySelector('input');
        b.watch(() => {
            if (document.activeElement !== input) ni.setValue?.(read());
        });
        return ni.el;
    }

    /** A price field with its unit switch: the input shows the price in the picked unit and
     *  writes a price back. The unit belongs to the row, never to the drawing, and only the
     *  units the reference price and the tick size allow are offered. */
    private unitNumber(b: Build, f: SettingsField, basePath: string): HTMLElement {
        const title = this.t(f.label);
        const base = (): number | null => {
            const v = readPath(b.live(), basePath);
            return typeof v === 'number' ? v : null;
        };
        const tick = (): number | null => {
            const decimals = this.env.priceDecimals();
            return decimals == null ? null : 10 ** -decimals;
        };
        const units = (): PriceUnit[] => priceUnits(base(), tick());
        let unit: PriceUnit = 'price';
        // A price or a distance reads to the symbol's price increment when it is known, like
        // a point's price; a percentage or a tick count to what fits the field.
        const shown = (): number => {
            const v = priceInUnit(Number(readPath(b.live(), f.path) ?? 0), base(), unit, tick());
            const digits = unit === 'percent' ? 4 : unit === 'ticks' ? 2 : this.env.priceDecimals();
            return digits == null ? v : Number(v.toFixed(Math.min(digits, 10)));
        };
        const wrap = document.createElement('div');
        wrap.className = 'dsp-unit';
        // The steppers' step is fixed when the field is built, so a unit change builds another.
        const field = (): ReturnType<typeof buildFieldControl> =>
            buildFieldControl({
                kind: 'number',
                value: shown(),
                step: unit === 'ticks' ? 1 : unit === 'percent' ? 0.01 : (f.step ?? tick() ?? undefined),
                fill: false,
                commit: 'blur',
                title,
                onChange: (v) => {
                    const price = priceFromUnit(v, base(), unit, tick());
                    b.edit({ [f.path]: Math.min(f.max ?? Infinity, Math.max(f.min ?? -Infinity, price)) });
                },
            });
        let ni = field();
        wrap.appendChild(ni.el);
        let sel: ReturnType<typeof buildFieldControl> | null = null;
        // A unit the reference price no longer allows (a percent of zero) reads as the price.
        const pick = (next: PriceUnit): void => {
            unit = units().includes(next) ? next : 'price';
            if (unit !== next) sel?.setValue?.(unit);
            const old = ni;
            ni = field();
            old.el.replaceWith(ni.el);
            old.destroy();
        };
        const offered = units();
        if (offered.length > 1) {
            sel = buildFieldControl({
                kind: 'select',
                options: offered.map((u) => ({ value: u, label: this.t(UNIT_LABELS[u]) })),
                value: unit,
                fill: false,
                theme: this.theme,
                title: this.t(TEXT.unit, { field: title }),
                onChange: (v) => pick(v as PriceUnit),
            });
            wrap.appendChild(sel.el);
        }
        b.watch(() => {
            if (!units().includes(unit)) pick(unit);
            if (document.activeElement !== ni.el.querySelector('input')) ni.setValue?.(shown());
        });
        return wrap;
    }
}

// ── helpers ──

function block(title: string | null, ...rows: HTMLElement[]): HTMLElement {
    const el = document.createElement('div');
    el.className = 'dsp-block';
    if (title) {
        const h = document.createElement('div');
        h.className = 'dsp-h';
        h.textContent = title;
        el.appendChild(h);
    }
    el.append(...rows);
    return el;
}

function row(label: string, ...controls: HTMLElement[]): HTMLElement {
    const el = document.createElement('div');
    el.className = 'dsp-row';
    const lab = document.createElement('span');
    lab.className = 'dsp-lab';
    lab.textContent = label;
    lab.title = label;
    el.append(lab, ...controls);
    return el;
}

function chips(...items: HTMLElement[]): HTMLElement {
    const el = document.createElement('div');
    el.className = 'dsp-chips';
    el.append(...items);
    return el;
}



function button(label: string, primary: boolean, onClick: () => void): HTMLButtonElement {
    return createButton({ text: label, variant: primary ? 'default' : 'outline', size: 'sm', onClick }).el;
}

/** Read a dotted settings path off a drawing (the read side of `applySettings`). */
export function readPath(d: Drawing, path: string): unknown {
    let cur: unknown = d;
    for (const k of path.split('.')) {
        if (cur == null || typeof cur !== 'object') return undefined;
        cur = (cur as Record<string, unknown>)[k];
    }
    return cur;
}

/** The shared name of a color field and its line-style twin ("Midline color" + "Midline
 *  style" → "Midline"), or null when they don't pair up. */
function pairBase(colorLabel: string, styleLabel: string): string | null {
    const c = /^(.*) colou?r$/i.exec(colorLabel);
    const st = /^(.*) style$/i.exec(styleLabel);
    return c && st && c[1] === st[1] ? c[1]! : null;
}

/** The shared name of an upper / lower color pair ("Upper band color" + "Lower band color" →
 *  "Bands", "Upper fill" + "Lower fill" → "Fill"), or null when they don't pair up. */
function upperLowerBase(upper: string, lower: string): string | null {
    const u = /^Upper (.+)$/i.exec(upper);
    const l = /^Lower (.+)$/i.exec(lower);
    if (!u || !l || u[1] !== l[1]) return null;
    const name = u[1]!.replace(/ colou?r$/i, '');
    const word = name.charAt(0).toUpperCase() + name.slice(1);
    return /fill$/i.test(word) ? word : `${word}s`;
}

function modeOf(showOn: readonly string[] | undefined): ShowMode {
    if (!showOn) return 'all';
    const same = (a: readonly string[]): boolean => a.length === showOn.length && a.every((k) => showOn.includes(k));
    if (same(INTRADAY)) return 'intraday';
    if (same(HIGHER)) return 'higher';
    return 'custom';
}
