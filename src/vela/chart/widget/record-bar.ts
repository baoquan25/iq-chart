// Record bar — the floating pill a shell shows at the bottom of its charts while a screen
// recording runs: Stop with the running time, and Pause / Resume.
// A view only: the shell owns the recorder, pushes what to show (`render`) and receives
// the clicks through the callbacks.
import { msg } from '../core/i18n/message';
import { textOf } from '../core/i18n/text';
import type { MessageLike, Translator } from '../core/i18n/types';
import { Tooltip } from '@luxalgo/vela-ui/tooltip';
import { iconEl } from '@luxalgo/vela-ui/icons';
import { css } from '@luxalgo/vela-ui/css';
import { injectChromeStyles } from '../ui/chromeStyles';

const TEXT = {
    stop: msg('widget.recordBar.stop', 'Stop recording'),
    pause: msg('widget.recordBar.pause', 'Pause recording'),
    resume: msg('widget.recordBar.resume', 'Resume recording'),
    micOn: msg('widget.recordBar.micOn', 'Turn on microphone'),
    micOff: msg('widget.recordBar.micOff', 'Turn off microphone'),
};

const STYLE_ID = 'widget-record-bar';
// Always the dark pill, whatever the chart theme: it must read as a
// recorder control floating over the chart, not as part of it.
const CSS = css`@layer chrome {

.record-bar {
    position: absolute;
    inset-inline-start: 50%;
    bottom: 20px;
    transform: translateX(-50%);
    z-index: 40;
    display: flex;
    align-items: center;
    gap: 6px;
    animation: record-bar-in .18s ease-out;
}
@keyframes record-bar-in { from { opacity: 0; transform: translate(-50%, 6px); } }
.record-bar .rec-pill,
.record-bar .rec-round {
    height: 36px;
    box-sizing: border-box;
    border: 1px solid rgba(255, 255, 255, .08);
    background: #1c1c1e;
    color: #f2f2f2;
    box-shadow: 0 4px 16px rgba(0, 0, 0, .28);
    font: inherit;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    transition: background .12s ease;
}
.record-bar .rec-pill:hover,
.record-bar .rec-round:hover { background: #2c2c2e; }
.record-bar .rec-pill {
    gap: 8px;
    padding: 0 14px 0 8px;
    border-radius: 6px;
}
.record-bar .rec-round {
    width: 36px;
    padding: 0;
    border-radius: 50%;
}
/* Every icon: the same light, unfilled outline — no accent colour on any of them. */
.record-bar .icon { width: 20px; height: 20px; font-size: 20px; color: #c7c7cc; }
.record-bar .rec-time {
    font-size: 14px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    letter-spacing: .02em;
    min-width: 38px;
}
/* Paused: the time blinks, as a recorder does. */
.record-bar[data-paused] .rec-time { animation: record-bar-blink 1s steps(2, start) infinite; }
@keyframes record-bar-blink { to { visibility: hidden; } }

}`;

export interface RecordBarState {
    elapsedMs: number;
    paused: boolean;
    /** Microphone being recorded. False also covers "no microphone" (denied / none). */
    mic: boolean;
}

export interface RecordBarOptions {
    host: HTMLElement;
    i18n?: Translator | null;
    onStop: () => void;
    onPauseToggle: () => void;
    onMicToggle: () => void;
}

/** `mm:ss`, or `h:mm:ss` past the hour. */
export function formatRecordTime(ms: number): string {
    const total = Math.floor(Math.max(0, ms) / 1000);
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    const pad = (n: number): string => String(n).padStart(2, '0');
    return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

export class RecordBar {
    readonly el: HTMLElement;
    private readonly time: HTMLElement;
    private readonly pauseBtn: HTMLButtonElement;
    private readonly micBtn: HTMLButtonElement;
    private readonly micTip: Tooltip;
    private readonly pauseTip: Tooltip;
    private readonly tips: Tooltip[] = [];
    private i18n: Translator | null;
    private state: RecordBarState = { elapsedMs: 0, paused: false, mic: false };

    constructor(opts: RecordBarOptions) {
        const { host } = opts;
        const doc = host.ownerDocument;
        this.i18n = opts.i18n ?? null;
        injectChromeStyles(STYLE_ID, CSS, doc);

        this.el = doc.createElement('div');
        this.el.className = 'record-bar';
        this.el.setAttribute('role', 'toolbar');

        const button = (cls: string, onClick: () => void): HTMLButtonElement => {
            const b = doc.createElement('button');
            b.type = 'button';
            b.className = cls;
            b.addEventListener('click', onClick);
            return b;
        };

        const stopBtn = button('rec-pill', opts.onStop);
        this.time = doc.createElement('span');
        this.time.className = 'rec-time';
        stopBtn.append(iconEl('rec-stop', doc), this.time);
        stopBtn.setAttribute('aria-label', this.t(TEXT.stop));
        this.tips.push(new Tooltip(stopBtn, { content: this.t(TEXT.stop), triggerId: 'rec-stop', host, placement: 'top' }));

        this.pauseBtn = button('rec-round', opts.onPauseToggle);
        this.pauseTip = new Tooltip(this.pauseBtn, { content: '', triggerId: 'rec-pause', host, placement: 'top' });
        this.micBtn = button('rec-round', opts.onMicToggle);
        this.micTip = new Tooltip(this.micBtn, { content: '', triggerId: 'rec-mic', host, placement: 'top' });
        this.tips.push(this.pauseTip, this.micTip);

        this.el.append(stopBtn, this.pauseBtn, this.micBtn);
        host.appendChild(this.el);
        this.render(this.state, true);
    }

    private t(text: MessageLike): string {
        return textOf(this.i18n, text);
    }

    /** Show `state`. Cheap to call every tick: only what changed touches the DOM. */
    render(state: RecordBarState, force = false): void {
        const prev = this.state;
        this.state = state;
        const doc = this.el.ownerDocument;
        this.time.textContent = formatRecordTime(state.elapsedMs);
        if (force || prev.paused !== state.paused) {
            if (state.paused) this.el.dataset.paused = '1';
            else delete this.el.dataset.paused;
            this.pauseBtn.replaceChildren(iconEl(state.paused ? 'rec-play' : 'rec-pause', doc));
            const label = this.t(state.paused ? TEXT.resume : TEXT.pause);
            this.pauseBtn.setAttribute('aria-label', label);
            this.pauseTip.setContent(label);
        }
        if (force || prev.mic !== state.mic) {
            this.micBtn.replaceChildren(iconEl(state.mic ? 'rec-mic' : 'rec-mic-off', doc));
            const label = this.t(state.mic ? TEXT.micOff : TEXT.micOn);
            this.micBtn.setAttribute('aria-label', label);
            this.micBtn.setAttribute('aria-pressed', String(state.mic));
            this.micTip.setContent(label);
        }
    }

    destroy(): void {
        for (const tip of this.tips) tip.destroy();
        this.el.remove();
    }
}
