// Replay MODE — the workspace's bar-replay chrome. The topbar's replay button turns it on:
// the replay bar docks under the charts and the user picks the starting point, a bar on
// the active chart (the bars after the pointer dim) or a date. From there the bar plays,
// steps (either way) and paces `workspace.replay`, which keeps every cell on one clock.
// Leaving the mode while bars are still hidden asks first.
import type { Chart } from '../Vela';
import { msg } from '../core/i18n/message';
import { textOf } from '../core/i18n/text';
import type { MessageLike, Translator } from '../core/i18n/types';
import type { KeymapManager } from '../ui/keymap';
import { isEditableTarget } from '../ui/keymap';
import { Dialog } from '@luxalgo/vela-ui/dialog';
import { createButton } from '@luxalgo/vela-ui/button';
import { Popover } from '@luxalgo/vela-ui/popover';
import { DatePicker } from '@luxalgo/vela-ui/date-picker';
import type { DockedStrip } from '../widget/contributions';
import { ReplayBar, type ReplayPickMode } from '../widget/replay-bar';
import { timeframeMs } from '../widget/timeframe';
import type { WorkspaceReplay } from './WorkspaceReplay';

/** What replay mode reads from, and does through, its workspace. */
export interface ReplayModeHost {
    /** The workspace root: the bar's menus, the dialogs and the key listener live under it. */
    root: HTMLElement;
    i18n: Translator;
    keymap: KeymapManager;
    replay: WorkspaceReplay;
    /** The active cell, or null before the first one exists. */
    active(): { id: string; chart: Chart; timeframe: string } | null;
    setTimeframe(tf: string): void;
    /** The zone the chrome shows times in. */
    timeZone(): string;
    dockStrip(el: HTMLElement): DockedStrip;
    /** The topbar button's pressed look. */
    setButtonActive(on: boolean): void;
    /** A dialog of the mode opened or closed (the shell's dialog key scope). */
    trackDialog(open: boolean): void;
    toast(message: string): void;
}

const TEXT = {
    leaveTitle: msg('widget.replay.leaveTitle', 'Leave the current replay session?'),
    leaveExit: msg('widget.replay.leaveExit', 'The replay session ends and the chart returns to real-time data.'),
    leave: msg('widget.replay.leave', 'Leave'),
    stay: msg('widget.replay.stay', 'Stay'),
    stepKey: msg('widget.replay.key.step', 'Replay: forward one bar'),
    stepBackKey: msg('widget.replay.key.stepBack', 'Replay: back one bar'),
    playKey: msg('widget.replay.key.playPause', 'Replay: play or pause'),
    category: msg('widget.replay.key.category', 'Bar replay'),
    clamped: msg('widget.replay.clamped', 'The history does not reach that date: the replay starts at the oldest bars available.'),
};

/** The future bars dim to this share of the chart background while a bar is picked. */
const PICK_SHADE_OPACITY = 0.6;
/** The vertical line's width while a bar is picked (px). */
const PICK_LINE_WIDTH = 2;
/** Where the cut bar settles after a start, as a share of the plot width from its left edge. */
const CUT_POSITION = 0.5;

export class ReplayMode {
    private on = false;
    private bar: ReplayBar | null = null;
    private strip: DockedStrip | null = null;
    private pickMode: ReplayPickMode = 'bar';
    /** The pick armed on a chart: its teardown. */
    private picking: { chart: Chart; off: () => void } | null = null;
    private datePop: Popover | null = null;
    private confirm: Dialog | null = null;
    /** The pace the next `play` uses — the bar's speed menu sets it. */
    private speedMs: number;
    private readonly offs: Array<() => void> = [];
    /** The active chart's bar-reveal subscription (see {@link fillCutSpace}). */
    private chartSteps: { chart: Chart; off: () => void } | null = null;

    constructor(private readonly host: ReplayModeHost) {
        this.speedMs = host.replay.state.intervalMs;
        const replay = host.replay;
        const refresh = (): void => this.refresh();
        this.offs.push(
            replay.on('replay:start', (e) => {
                if (e.clamped && this.on) host.toast(this.t(TEXT.clamped));
                refresh();
            }),
            replay.on('replay:step', refresh),
            replay.on('replay:play', refresh),
            replay.on('replay:pause', refresh),
            replay.on('replay:end', (e) => {
                if (e.reason !== 'market') this.backToLiveEdge();
                refresh();
            }),
        );
        // Capture phase: the chart pans on Shift+Arrow itself, so the replay keys are taken
        // before they reach it, and only while the mode is on.
        host.root.addEventListener('keydown', this.onKeydownCapture, true);
        this.offs.push(
            host.keymap.register({ id: 'replay.step', keys: 'shift+arrowright', label: TEXT.stepKey, category: TEXT.category, when: () => this.on, run: () => this.step() }),
            host.keymap.register({ id: 'replay.step-back', keys: 'shift+arrowleft', label: TEXT.stepBackKey, category: TEXT.category, when: () => this.on, run: () => this.stepBack() }),
            host.keymap.register({ id: 'replay.play-pause', keys: 'shift+arrowdown', label: TEXT.playKey, category: TEXT.category, when: () => this.on, run: () => this.playPause() }),
        );
    }

    get isOn(): boolean {
        return this.on;
    }

    /** The topbar button: enter the mode, or leave it (asking first while bars are hidden). */
    toggle(): void {
        if (this.on) this.confirmLeave(TEXT.leaveExit, () => this.setOn(false));
        else this.setOn(true);
    }

    /** Enter or leave the mode without asking. */
    setOn(on: boolean): void {
        if (on === this.on) return;
        if (on) {
            if (!this.host.active()) return;
            this.on = true;
            this.bar = new ReplayBar({
                host: this.host.root,
                i18n: this.host.i18n,
                onPick: () => this.pick(),
                onPickMode: (mode) => {
                    this.pickMode = mode;
                    this.cancelPick();
                    this.pick();
                },
                onPlayPause: () => this.playPause(),
                onStep: () => this.step(),
                onStepBack: () => this.stepBack(),
                onSpeed: (ms) => this.setSpeed(ms),
                onTimeframe: (tf) => this.host.setTimeframe(tf),
                onClose: () => this.confirmLeave(TEXT.leaveExit, () => this.setOn(false)),
            });
            this.strip = this.host.dockStrip(this.bar.el);
            this.host.setButtonActive(true);
            this.watchActiveChart();
            this.refresh();
            this.pick();
            return;
        }
        this.chartSteps?.off();
        this.chartSteps = null;
        this.cancelPick();
        this.closeConfirm();
        this.on = false;
        if (this.host.replay.state.active) this.host.replay.stop();
        this.strip?.();
        this.strip = null;
        this.bar?.destroy();
        this.bar = null;
        this.host.setButtonActive(false);
    }

    /** Re-read the replay and the active chart into the bar. */
    refresh(): void {
        if (!this.bar) return;
        const state = this.host.replay.state;
        const bounds = this.host.replay.bounds;
        const cell = this.host.active();
        const timeframe = cell?.timeframe ?? '60';
        this.bar.render({
            active: state.active,
            playing: state.playing,
            canStep: state.active && (state.remaining > 0 || state.nextTime != null),
            canStepBack: state.cursorTime != null && bounds != null && state.cursorTime > bounds.first,
            picking: this.picking != null || this.datePop != null,
            pickMode: this.pickMode,
            intervalMs: state.playing ? state.intervalMs : this.speedMs,
            timeframe,
            cutLabel: state.cursorTime != null ? this.formatTime(state.cursorTime, timeframe) : null,
        });
    }

    /** The active cell changed: a bar being picked moves to the new active chart. */
    onActiveCell(): void {
        if (this.on) this.watchActiveChart();
        if (this.picking && this.picking.chart !== this.host.active()?.chart) {
            this.cancelPick();
            this.pickBar();
        }
        this.refresh();
    }

    relocalize(): void {
        this.bar?.relocalize();
        this.refresh();
    }

    destroy(): void {
        this.setOn(false);
        this.host.root.removeEventListener('keydown', this.onKeydownCapture, true);
        for (const off of this.offs.splice(0)) off();
    }

    // ── picking the starting point ──

    private pick(): void {
        if (this.pickMode === 'date') this.pickDate();
        else this.pickBar();
    }

    /** Arm the bar pick on the active chart (again while armed: cancel). */
    private pickBar(): void {
        if (this.picking) {
            this.cancelPick();
            return;
        }
        const cell = this.host.active();
        if (!cell) return;
        const chart = cell.chart;
        chart.renderer.set({
            crosshairOverride: { horizontal: false, style: 'solid', width: PICK_LINE_WIDTH, shadeRight: { color: this.shadeColor(), opacity: PICK_SHADE_OPACITY } },
            drawingsInteractive: false,
            cursorOverride: 'scissors',
        });
        const offClick = chart.renderer.onClick(({ time }) => {
            if (time == null) return; // past the bars: keep waiting
            this.cancelPick();
            void this.start(time);
        });
        this.picking = {
            chart,
            off: () => {
                offClick();
                chart.renderer.set({ crosshairOverride: null, drawingsInteractive: true, cursorOverride: null });
            },
        };
        this.refresh();
    }

    private pickDate(): void {
        if (this.datePop) {
            this.cancelPick();
            return;
        }
        const anchor = this.bar?.el.querySelector<HTMLElement>('.rb-pick');
        if (!anchor) return;
        const cursor = this.host.replay.state.cursorTime;
        const pop = new Popover({
            trigger: anchor,
            host: this.host.root,
            side: 'top',
            align: 'start',
            className: 'replay-cal',
            sideOffset: 6,
            boundaryInset: 8,
            onClose: () => {
                if (this.datePop !== pop) return;
                this.datePop = null;
                this.refresh();
            },
            content: (el) => {
                const picker = new DatePicker({
                    value: isoDay(cursor ?? Date.now()),
                    i18n: this.host.i18n,
                    onPick: (iso) => {
                        pop.hide();
                        const time = Date.parse(`${iso}T00:00:00Z`);
                        if (Number.isFinite(time)) void this.start(time);
                    },
                });
                el.append(picker.el);
            },
        });
        this.datePop = pop;
        pop.show();
        this.refresh();
    }

    private cancelPick(): void {
        const picking = this.picking;
        this.picking = null;
        picking?.off();
        const pop = this.datePop;
        this.datePop = null;
        pop?.hide();
        if (picking || pop) this.refresh();
    }

    private async start(time: number): Promise<void> {
        const cell = this.host.active();
        if (!this.on || !cell) return;
        const chart = cell.chart;
        const before = readViewport(chart);
        try {
            await this.host.replay.start({ from: time, cell: cell.id });
        } finally {
            this.refresh();
        }
        if (this.on && before) this.slideCutToCenter(chart, before);
    }

    /**
     * The cut leaves the newest bar shown at the chart's right offset, so the bar the user
     * picked would jump there. It goes back where it was on screen at once (it stays where
     * it landed when it was off screen), then glides to the middle of the chart at the same
     * zoom: the empty half on its right is where the replayed bars arrive.
     */
    private slideCutToCenter(chart: Chart, before: ViewportReading): void {
        const after = readViewport(chart);
        if (!after || !chart.replay.state.active || chart !== this.host.active()?.chart) return;
        const visibleBars = after.width / after.pxPerBar;
        // Bars between the cut bar and the right edge before the cut: the ones the cut hid, plus the offset.
        const was = before.rightOffset + chart.replay.state.remaining;
        const onScreen = was >= 0 && was <= before.width / before.pxPerBar;
        if (onScreen && Math.abs(was - after.rightOffset) > 0.01) chart.renderer.set('viewport', { rightOffset: was });
        const target = visibleBars * (1 - CUT_POSITION);
        chart.renderer.set('viewport', { rightOffset: target, animate: true });
    }

    /** The full history is back: the space the cut left closes, gliding to the usual right offset. */
    private backToLiveEdge(): void {
        const chart = this.host.active()?.chart;
        const v = chart ? readViewport(chart) : null;
        if (!chart || !v || v.target <= v.restOffset) return;
        chart.renderer.set('viewport', { rightOffset: v.restOffset, animate: true });
    }

    private watchActiveChart(): void {
        const chart = this.host.active()?.chart;
        if (!chart || this.chartSteps?.chart === chart) return;
        this.chartSteps?.off();
        this.chartSteps = { chart, off: chart.on('replay:step', () => this.fillCutSpace(chart)) };
    }

    /**
     * A revealed bar keeps the chart's right offset, which would scroll the whole history
     * one bar left. While the space the cut left is wider than the chart's usual right
     * margin, the offset shrinks by that bar instead: the history stays put and the new
     * bar takes the next slot on the right.
     */
    private fillCutSpace(chart: Chart): void {
        const v = readViewport(chart);
        if (!v) return;
        const next = v.target - 1;
        if (next < v.restOffset) return;
        const gliding = Math.abs(v.target - v.rightOffset) > 0.01;
        chart.renderer.set('viewport', gliding ? { rightOffset: next, animate: true } : { rightOffset: next });
    }

    /**
     * The inverse of {@link fillCutSpace}: the bar taken back leaves its slot empty and the
     * history stays put, until the space on the right is as wide as a fresh cut leaves it.
     * From there the history scrolls instead, so the cursor never walks off to the left.
     */
    private reopenCutSpace(chart: Chart, before: ViewportReading): void {
        const next = before.target + 1;
        if (next > (before.width / before.pxPerBar) * (1 - CUT_POSITION) + 0.01) return;
        const gliding = Math.abs(before.target - before.rightOffset) > 0.01;
        chart.renderer.set('viewport', gliding ? { rightOffset: next, animate: true } : { rightOffset: next });
    }

    // ── playback ──

    private playPause(): void {
        const replay = this.host.replay;
        if (!replay.state.active) return;
        if (replay.state.playing) replay.pause();
        else replay.play(this.speedMs);
    }

    private step(): void {
        const replay = this.host.replay;
        if (!replay.state.active) return;
        replay.pause();
        replay.step();
    }

    private stepBack(): void {
        const replay = this.host.replay;
        if (!replay.state.active) return;
        const chart = this.host.active()?.chart;
        const before = chart ? readViewport(chart) : null;
        if (replay.stepBack() && chart && before) this.reopenCutSpace(chart, before);
    }

    private setSpeed(ms: number): void {
        this.speedMs = ms;
        const replay = this.host.replay;
        if (replay.state.playing) replay.play(ms); // changes the pace in flight
        else this.refresh();
    }

    // ── leaving ──

    /** Run `leave` — after asking, while the replay still hides bars. */
    private confirmLeave(message: MessageLike, leave: () => void): void {
        const state = this.host.replay.state;
        const hidesBars = state.remaining > 0 || state.nextTime != null;
        if (!state.active || !hidesBars) {
            leave();
            return;
        }
        this.closeConfirm();
        let left = false;
        const button = (text: MessageLike, primary: boolean, onClick: () => void) =>
            createButton({ text: this.t(text), variant: primary ? 'default' : 'outline', onClick }).el;
        const dialog = new Dialog({
            host: this.host.root,
            title: this.t(TEXT.leaveTitle),
            i18n: this.host.i18n,
            contained: true,
            align: 'center',
            dimBackdrop: true,
            closeOnEscape: true,
            footer: (foot) => {
                foot.append(
                    button(TEXT.stay, false, () => dialog.hide()),
                    button(TEXT.leave, true, () => {
                        left = true;
                        dialog.hide();
                    }),
                );
            },
            onOpenChange: (open) => {
                if (open) return;
                if (this.confirm === dialog) this.closeConfirm();
                if (left) leave();
            },
        });
        const text = this.host.root.ownerDocument.createElement('p');
        text.style.cssText = 'margin:0;max-width:360px;line-height:1.45;';
        text.textContent = this.t(message);
        dialog.body.append(text);
        this.confirm = dialog;
        this.host.trackDialog(true);
        dialog.show();
    }

    private closeConfirm(): void {
        const dialog = this.confirm;
        if (!dialog) return;
        this.confirm = null;
        this.host.trackDialog(false);
        dialog.destroy();
    }

    // ── helpers ──

    private readonly onKeydownCapture = (ev: KeyboardEvent): void => {
        if (!this.on) return;
        if (ev.key === 'Escape' && (this.picking || this.datePop)) {
            ev.preventDefault();
            ev.stopPropagation();
            this.cancelPick();
            return;
        }
        if (!ev.shiftKey || ev.ctrlKey || ev.metaKey || ev.altKey) return;
        if (ev.key !== 'ArrowRight' && ev.key !== 'ArrowLeft' && ev.key !== 'ArrowDown') return;
        if (isEditableTarget(ev)) return;
        this.host.keymap.handleKeydown(ev); // stops the event when a replay binding runs
    };

    /** The chart background, so the dimmed bars fade into it in either theme. */
    private shadeColor(): string {
        const bg = getComputedStyle(this.host.root).getPropertyValue('--bg').trim();
        return bg || 'rgb(0, 0, 0)';
    }

    private formatTime(ms: number, timeframe: string): string {
        const intraday = timeframeMs(timeframe) < 86_400_000;
        return this.host.i18n.format.timeStamp(ms, { withTime: intraday, timeZone: this.host.timeZone() });
    }

    private t(m: MessageLike): string {
        return textOf(this.host.i18n, m);
    }
}

/** The renderer's viewport: `rightOffset` bars of space between the newest bar and the right edge. */
interface ViewportReading {
    rightOffset: number;
    /** Where a glide in flight takes `rightOffset` (itself when none). */
    target: number;
    /** The chart's usual right offset — the space past the newest bar at the live edge. */
    restOffset: number;
    pxPerBar: number;
    width: number;
}

/** The chart's viewport, or null on a renderer without the `viewport` feature or before a layout. */
function readViewport(chart: Chart): ViewportReading | null {
    if (!chart.renderer.supports('viewport')) return null;
    const v = chart.renderer.get('viewport') as Partial<ViewportReading> | undefined;
    if (!v || typeof v.rightOffset !== 'number' || !v.pxPerBar || !v.width) return null;
    return { rightOffset: v.rightOffset, target: v.target ?? v.rightOffset, restOffset: v.restOffset ?? 0, pxPerBar: v.pxPerBar, width: v.width };
}

/** `YYYY-MM-DD` of an epoch-ms time, in UTC. */
function isoDay(ms: number): string {
    return new Date(ms).toISOString().slice(0, 10);
}
