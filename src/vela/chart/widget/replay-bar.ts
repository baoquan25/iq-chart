// Replay bar — the strip of bar-replay controls a shell docks between its charts and its
// bottom bar while replay mode is on: pick the starting point (a bar on the chart, or a
// date), the replay speed, step back one bar, play / pause, step forward one bar, the
// timeframe, and leave. The bar is a view: it owns no replay state. The shell pushes what it shows
// (`render`) and receives what the user asked for through the callbacks.
import { msg } from '../core/i18n/message';
import { textOf } from '../core/i18n/text';
import type { MessageLike, Translator } from '../core/i18n/types';
import { DropdownMenu, type MenuItemDescriptor } from '@luxalgo/vela-ui/dropdown-menu';
import { Tooltip } from '@luxalgo/vela-ui/tooltip';
import { iconEl } from '@luxalgo/vela-ui/icons';
import { css } from '@luxalgo/vela-ui/css';
import { t } from '@luxalgo/vela-ui/t';
import { injectChromeStyles } from '../ui/chromeStyles';
import { timeframeLabel } from './timeframe';

/** One replay speed: `ms` between two updates, read as `updates` per `seconds`. */
export interface ReplaySpeed {
    id: string;
    ms: number;
    updates: number;
    seconds: number;
}

/** The speeds the bar offers, fastest first (`1x` is one bar a second). */
export const REPLAY_SPEEDS: readonly ReplaySpeed[] = [
    { id: '20x', ms: 50, updates: 20, seconds: 1 },
    { id: '10x', ms: 100, updates: 10, seconds: 1 },
    { id: '7x', ms: 143, updates: 7, seconds: 1 },
    { id: '5x', ms: 200, updates: 5, seconds: 1 },
    { id: '3x', ms: 333, updates: 3, seconds: 1 },
    { id: '1x', ms: 1000, updates: 1, seconds: 1 },
    { id: '0.5x', ms: 2000, updates: 1, seconds: 2 },
    { id: '0.3x', ms: 3000, updates: 1, seconds: 3 },
    { id: '0.2x', ms: 5000, updates: 1, seconds: 5 },
    { id: '0.1x', ms: 10000, updates: 1, seconds: 10 },
];

/** The timeframes the bar's timeframe menu offers. */
export const REPLAY_TIMEFRAMES: readonly string[] = ['1', '5', '15', '60', '240', 'D', 'W', 'M'];

/** How the main button picks the replay's starting point. */
export type ReplayPickMode = 'bar' | 'date';

/** What the bar shows — pushed by the shell on every change ({@link ReplayBar.render}). */
export interface ReplayBarState {
    /** A replay runs: the chart hides the bars after the cut. */
    active: boolean;
    playing: boolean;
    /** Bars are still hidden — play and step have something to reveal. */
    canStep: boolean;
    /** An older bar is loaded left of the cursor — step back has somewhere to go. */
    canStepBack: boolean;
    /** The shell waits for the user to pick the starting point. */
    picking: boolean;
    pickMode: ReplayPickMode;
    intervalMs: number;
    /** The active chart's timeframe. */
    timeframe: string;
    /** The open time of the bar the replay was cut at, formatted; null when none. */
    cutLabel: string | null;
}

export interface ReplayBarOptions {
    /** The shell's root: menus and tooltips mount under it, inside the theme variables. */
    host: HTMLElement;
    /** The shell's translator. Absent: English. */
    i18n?: Translator;
    /** The main button: pick the starting point the current way (again, while picking: cancel). */
    onPick: () => void;
    /** The starting-point menu switched how the main button picks. */
    onPickMode: (mode: ReplayPickMode) => void;
    onPlayPause: () => void;
    onStep: () => void;
    onStepBack: () => void;
    onSpeed: (ms: number) => void;
    onTimeframe: (tf: string) => void;
    /** Leave replay mode. */
    onClose: () => void;
}

const TEXT = {
    region: msg('widget.replay.region', 'Bar replay'),
    selectBar: msg('widget.replay.selectBar', 'Select bar'),
    selectDate: msg('widget.replay.selectDate', 'Select date'),
    pickBarToStart: msg('widget.replay.pickBarToStart', 'Select a bar to start replay'),
    pickDateToStart: msg('widget.replay.pickDateToStart', 'Select a date to start replay'),
    pickAnotherBar: msg('widget.replay.pickAnotherBar', 'Select another bar (cut at {time})'),
    pickAnotherDate: msg('widget.replay.pickAnotherDate', 'Select another date (cut at {time})'),
    startOptions: msg('widget.replay.startOptions', 'Starting point options'),
    pickByBar: msg('widget.replay.pickByBar', 'Bar'),
    pickByDate: msg('widget.replay.pickByDate', 'Date…'),
    play: msg('widget.replay.play', 'Play'),
    pause: msg('widget.replay.pause', 'Pause'),
    step: msg('widget.replay.step', 'Forward one bar'),
    stepBack: msg('widget.replay.stepBack', 'Back one bar'),
    speed: msg('widget.replay.speed', 'Replay speed'),
    updates: msg('widget.replay.updates', '{count} updates per {seconds} sec'),
    update: msg('widget.replay.update', '1 update per {seconds} sec'),
    timeframe: msg('widget.replay.timeframe', 'Interval'),
    exit: msg('widget.replay.exit', 'Exit replay mode'),
};

const STYLE_ID = 'widget-replay-bar';
const CSS = css`@layer chrome {

.replay-bar {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 2px;
    height: 40px;
    padding: 0 48px;
    border-top: 1px solid ${t.border};
    color: ${t.fg.bright};
    font-size: 13px;
    flex: none;
    box-sizing: border-box;
    white-space: nowrap;
}
.rb-btn {
    all: unset;
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 30px;
    padding: 0 8px;
    border-radius: ${t.radius.sm};
    font-weight: 400;
    cursor: pointer;
}
.rb-btn:disabled { opacity: 0.35; cursor: default; }
.rb-btn:focus-visible { outline: 2px solid ${t.focus}; outline-offset: -2px; }
.rb-btn:hover:not(:disabled) { background: ${t.hover}; }
.rb-btn[data-active='1'] { background: ${t.hover}; }
.rb-icon { width: 32px; padding: 0; justify-content: center; font-size: 16px; }
/* The "Select bar" glyph, a little larger than the label's 1em (the menu row keeps its own size). */
.rb-pick .icon svg { width: 15px; height: 15px; }
.rb-caret { width: 20px; padding: 0; justify-content: center; margin-inline-start: -2px; color: ${t.fg.muted}; }
.rb-speed, .rb-tf { min-width: 44px; justify-content: center; font-variant-numeric: tabular-nums; }
.rb-sep { width: 1px; height: 20px; margin: 0 6px; flex: none; background: ${t.border.faint}; }
.rb-close { position: absolute; inset-inline-end: 10px; top: 50%; transform: translateY(-50%); color: ${t.fg.muted}; }
.rb-close:hover { color: ${t.fg.bright}; }
/* The surface of the starting-date calendar the shell opens over the pick button. */
.replay-cal {
    padding: 10px 12px;
    border: 1px solid ${t.border.soft};
    border-radius: ${t.radius.md};
    background: ${t.surface.elev};
    color: ${t.fg};
    box-shadow: ${t.shadow};
}

}`;

export class ReplayBar {
    readonly el: HTMLElement;
    private readonly i18n: Translator | null;
    private readonly pickBtn: HTMLButtonElement;
    private readonly pickIcon: HTMLElement;
    private readonly pickLabel: HTMLElement;
    private readonly caretBtn: HTMLButtonElement;
    private readonly stepBackBtn: HTMLButtonElement;
    private readonly playBtn: HTMLButtonElement;
    private readonly stepBtn: HTMLButtonElement;
    private readonly speedBtn: HTMLButtonElement;
    private readonly tfBtn: HTMLButtonElement;
    private readonly closeBtn: HTMLButtonElement;
    private readonly pickTip: Tooltip;
    private readonly playTip: Tooltip;
    private readonly tips: Array<{ tip: Tooltip; text: MessageLike }> = [];
    private readonly pickMenu: DropdownMenu;
    private readonly speedMenu: DropdownMenu;
    private readonly tfMenu: DropdownMenu;
    /** What each repainted part last showed (see {@link changed}). */
    private readonly painted = new Map<string, string>();
    private state: ReplayBarState = {
        active: false,
        playing: false,
        canStep: false,
        canStepBack: false,
        picking: false,
        pickMode: 'bar',
        intervalMs: 1000,
        timeframe: '60',
        cutLabel: null,
    };

    constructor(opts: ReplayBarOptions) {
        const { host } = opts;
        this.i18n = opts.i18n ?? null;
        const doc = host.ownerDocument;
        injectChromeStyles(STYLE_ID, CSS, doc);

        this.el = doc.createElement('div');
        this.el.className = 'replay-bar';
        this.el.setAttribute('role', 'toolbar');

        const button = (cls: string, onClick: () => void): HTMLButtonElement => {
            const b = doc.createElement('button');
            b.type = 'button';
            b.className = `rb-btn ${cls}`;
            b.addEventListener('click', onClick);
            return b;
        };
        const tip = (el: HTMLElement, text: MessageLike, id: string): Tooltip => {
            const tooltip = new Tooltip(el, { content: this.t(text), triggerId: id, host, placement: 'top' });
            this.tips.push({ tip: tooltip, text });
            return tooltip;
        };
        const sep = (): HTMLElement => {
            const s = doc.createElement('span');
            s.className = 'rb-sep';
            s.setAttribute('aria-hidden', 'true');
            return s;
        };

        this.pickBtn = button('rb-pick', opts.onPick);
        this.pickIcon = doc.createElement('span');
        this.pickIcon.style.display = 'inline-flex';
        this.pickLabel = doc.createElement('span');
        this.pickBtn.append(this.pickIcon, this.pickLabel);
        this.pickTip = new Tooltip(this.pickBtn, { content: '', triggerId: 'rb-pick', host, placement: 'top' });

        this.caretBtn = button('rb-caret', () => undefined);
        this.caretBtn.append(iconEl('chevron-down', doc));
        tip(this.caretBtn, TEXT.startOptions, 'rb-caret');

        this.stepBackBtn = button('rb-icon rb-step-back', opts.onStepBack);
        this.stepBackBtn.append(iconEl('replay-step-back', doc));
        tip(this.stepBackBtn, TEXT.stepBack, 'rb-step-back');

        this.playBtn = button('rb-icon rb-play', opts.onPlayPause);
        this.playTip = new Tooltip(this.playBtn, { content: '', triggerId: 'rb-play', host, placement: 'top' });

        this.stepBtn = button('rb-icon rb-step', opts.onStep);
        this.stepBtn.append(iconEl('replay-step', doc));
        tip(this.stepBtn, TEXT.step, 'rb-step');

        this.speedBtn = button('rb-speed', () => undefined);
        tip(this.speedBtn, TEXT.speed, 'rb-speed');

        this.tfBtn = button('rb-tf', () => undefined);
        tip(this.tfBtn, TEXT.timeframe, 'rb-tf');

        this.closeBtn = button('rb-icon rb-close', opts.onClose);
        this.closeBtn.append(iconEl('close', doc));
        tip(this.closeBtn, TEXT.exit, 'rb-close');

        // `tfBtn` is deliberately left out: the interval control is hidden from the bar, its wiring stays.
        this.el.append(this.pickBtn, this.caretBtn, sep(), this.speedBtn, sep(), this.stepBackBtn, this.playBtn, this.stepBtn, this.closeBtn);

        const menu = (trigger: HTMLElement, id: string, onSelect: (id: string) => void): DropdownMenu =>
            new DropdownMenu({ trigger, triggerId: id, host, side: 'top', align: 'start', items: [], onSelect });
        this.pickMenu = menu(this.caretBtn, 'rb-pick-menu', (id) => opts.onPickMode(id === 'date' ? 'date' : 'bar'));
        this.speedMenu = menu(this.speedBtn, 'rb-speed-menu', (id) => {
            const speed = REPLAY_SPEEDS.find((s) => s.id === id);
            if (speed) opts.onSpeed(speed.ms);
        });
        this.tfMenu = menu(this.tfBtn, 'rb-tf-menu', (tf) => opts.onTimeframe(tf));

        this.paint();
    }

    /** Show `state` (merged over what the bar showed). */
    render(state: Partial<ReplayBarState>): void {
        this.state = { ...this.state, ...state };
        this.paint();
    }

    /** Re-read every label in the current language. */
    relocalize(): void {
        for (const { tip, text } of this.tips) tip.setContent(this.t(text));
        this.paint();
    }

    destroy(): void {
        this.pickMenu.destroy();
        this.speedMenu.destroy();
        this.tfMenu.destroy();
        this.pickTip.destroy();
        this.playTip.destroy();
        for (const { tip } of this.tips) tip.destroy();
        this.el.remove();
    }

    private paint(): void {
        const s = this.state;
        const doc = this.el.ownerDocument;
        const byDate = s.pickMode === 'date';
        this.el.setAttribute('aria-label', this.t(TEXT.region));

        if (this.changed('pickIcon', String(byDate))) this.pickIcon.replaceChildren(iconEl(byDate ? 'calendar' : 'replay-select', doc));
        this.pickLabel.textContent = this.t(byDate ? TEXT.selectDate : TEXT.selectBar);
        if (s.picking) this.pickBtn.dataset.active = '1';
        else delete this.pickBtn.dataset.active;
        this.pickBtn.setAttribute('aria-pressed', String(s.picking));
        const pickTip = s.active && s.cutLabel
            ? this.t(byDate ? TEXT.pickAnotherDate : TEXT.pickAnotherBar, { time: s.cutLabel })
            : this.t(byDate ? TEXT.pickDateToStart : TEXT.pickBarToStart);
        this.pickTip.setContent(pickTip);
        this.pickBtn.setAttribute('aria-label', pickTip);
        this.setMenu(this.pickMenu, 'pickMenu', [
            { id: 'bar', label: this.t(TEXT.pickByBar), icon: 'replay-select', checked: !byDate },
            { id: 'date', label: this.t(TEXT.pickByDate), icon: 'calendar', checked: byDate },
        ]);

        if (this.changed('playIcon', String(s.playing))) this.playBtn.replaceChildren(iconEl(s.playing ? 'replay-pause' : 'replay-play', doc));
        const playText = this.t(s.playing ? TEXT.pause : TEXT.play);
        this.playTip.setContent(playText);
        this.playBtn.setAttribute('aria-label', playText);
        this.playBtn.disabled = !s.active || (!s.playing && !s.canStep);
        this.stepBtn.disabled = !s.active || !s.canStep;
        this.stepBtn.setAttribute('aria-label', this.t(TEXT.step));
        this.stepBackBtn.disabled = !s.active || !s.canStepBack;
        this.stepBackBtn.setAttribute('aria-label', this.t(TEXT.stepBack));

        const speed = REPLAY_SPEEDS.find((sp) => sp.ms === s.intervalMs);
        this.speedBtn.textContent = speed ? speed.id : `${s.intervalMs}ms`;
        this.speedBtn.setAttribute('aria-label', this.t(TEXT.speed));
        this.setMenu(this.speedMenu, 'speedMenu', REPLAY_SPEEDS.map((sp) => this.speedItem(sp, sp.ms === s.intervalMs)));

        this.tfBtn.textContent = timeframeLabel(s.timeframe, this.i18n);
        this.tfBtn.setAttribute('aria-label', this.t(TEXT.timeframe));
        const tfs = REPLAY_TIMEFRAMES.includes(s.timeframe) ? REPLAY_TIMEFRAMES : [...REPLAY_TIMEFRAMES, s.timeframe];
        this.setMenu(this.tfMenu, 'tfMenu', tfs.map((tf) => ({ id: tf, label: timeframeLabel(tf, this.i18n), checked: tf === s.timeframe })));

        this.closeBtn.setAttribute('aria-label', this.t(TEXT.exit));
    }

    /**
     * Whether `sig` differs from what `key` showed at the last paint (and remember it). The bar
     * repaints on every replayed bar: replacing the element under a press, or the rows of an
     * open menu, would lose the click, so only what changed is touched.
     */
    private changed(key: string, sig: string): boolean {
        if (this.painted.get(key) === sig) return false;
        this.painted.set(key, sig);
        return true;
    }

    private setMenu(menu: DropdownMenu, key: string, items: MenuItemDescriptor[]): void {
        if (this.changed(key, JSON.stringify(items))) menu.setItems(items);
    }

    private speedItem(sp: ReplaySpeed, checked: boolean): MenuItemDescriptor {
        const hint = sp.updates === 1 ? this.t(TEXT.update, { seconds: sp.seconds }) : this.t(TEXT.updates, { count: sp.updates, seconds: sp.seconds });
        return { id: sp.id, label: sp.id, hint, checked };
    }

    private t(m: MessageLike, values?: Record<string, string | number>): string {
        return textOf(this.i18n, m, values);
    }
}
