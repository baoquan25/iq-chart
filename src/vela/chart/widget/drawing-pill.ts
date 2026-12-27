// Floating drawing pill (mobile) — the on-chart remnant of the hidden drawing toolbar.
// While a tool is armed it floats over the plot with the armed
// tool's glyph, the magnet cycle, stay-in-drawing-mode, and a ✕ to disarm.
// Widget chrome over the PUBLIC drawings facade only: it drives `chart.drawings` and
// follows the drawing:* events, so any path that arms/disarms a tool (drawer, keyboard
// shortcut, API) keeps it truthful. Only shown in the mobile size class — desktop keeps
// the docked toolbar.
import type { Chart } from '../Vela';
import { iconEl, iconMarkup } from '@luxalgo/vela-ui/icons';
import { injectChromeStyles } from '../ui/chromeStyles';
import { getDrawingType, type SnapMode } from '../core/drawings';
import { msg } from '../core/i18n/message';
import { textOf } from '../core/i18n/text';
import type { MessageLike } from '../core/i18n/types';
import { css } from '@luxalgo/vela-ui/css';
import { t } from '@luxalgo/vela-ui/t';

const TEXT = {
    magnet: msg('widget.drawingPill.magnet', 'Magnet snap'),
    stay: msg('widget.drawingPill.stay', 'Stay in drawing mode'),
    exit: msg('widget.drawingPill.exit', 'Exit drawing mode'),
};

const STYLE_ID = 'widget-drawing-pill';
const CSS = css`@layer chrome {

.drawpill { display: none; }
[data-layout='mobile'] .drawpill {
    position: absolute;
    inset-inline-start: 50%;
    bottom: 10px;
    transform: translateX(-50%);
    z-index: 7;
    display: flex;
    align-items: center;
    gap: 2px;
    padding: 4px;
    border: 1px solid ${t.border.strong};
    border-radius: 6px;
    background: ${t.surface};
    box-shadow: ${t.shadow.dialog};
    color: ${t.fg};
}
[data-layout='mobile'] .drawpill[hidden] { display: none !important; }
.drawpill-tool {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 36px;
    height: 36px;
    border-radius: 6px;
    background: ${t.hover};
    color: ${t.accent};
}
.drawpill-tool svg { width: 22px; height: 22px; }
.drawpill-btn {
    all: unset;
    box-sizing: border-box;
    width: 36px;
    height: 36px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: 6px;
    color: ${t.fg.muted};
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    position: relative;
}
.drawpill-btn:active { background: ${t.hover}; }
.drawpill-btn[data-on='1'] { color: ${t.accent}; background: ${t.hover}; }
.drawpill-btn .icon { font-size: 17px; width: 17px; height: 17px; }
.drawpill-badge {
    position: absolute;
    top: 5px;
    inset-inline-end: 5px;
    display: none;
    align-items: flex-end;
    gap: 1px;
    color: ${t.accent};
}
.drawpill-badge[data-strength] { display: inline-flex; }
.drawpill-badge > i { display: block; width: 2px; height: 4px; border-radius: 1px; background: currentColor; }
.drawpill-badge > i + i { height: 7px; opacity: 0.3; }
.drawpill-badge[data-strength='strong'] > i + i { opacity: 1; }

}`;

export class DrawingPill {
    private readonly el: HTMLElement;
    private readonly toolGlyph: HTMLElement;
    private readonly magnetBtn: HTMLButtonElement;
    private readonly magnetBadge: HTMLElement;
    private readonly stayBtn: HTMLButtonElement;
    private chart: Chart | null = null;

    constructor(host: HTMLElement) {
        const doc = host.ownerDocument;
        injectChromeStyles(STYLE_ID, CSS, doc);
        this.el = doc.createElement('div');
        this.el.className = 'drawpill';
        this.el.hidden = true;

        this.toolGlyph = doc.createElement('span');
        this.toolGlyph.className = 'drawpill-tool';

        const btn = (icon: string, label: MessageLike, onClick: () => void): HTMLButtonElement => {
            const b = doc.createElement('button');
            b.className = 'drawpill-btn';
            b.setAttribute('aria-label', this.t(label));
            this.labels.push({ el: b, label });
            b.appendChild(iconEl(icon, doc));
            b.addEventListener('click', onClick);
            return b;
        };

        this.magnetBtn = btn('magnet', TEXT.magnet, () => {
            const order: SnapMode[] = ['off', 'weak', 'strong'];
            const cur = this.chart?.drawings.getSnapMode() ?? 'off';
            this.chart?.drawings.setSnapMode(order[(order.indexOf(cur) + 1) % order.length]!);
        });
        // The magnet's strength as signal bars, one lit for weak and both for strong: a
        // letter cannot tell them apart in languages where both words share an initial.
        this.magnetBadge = doc.createElement('span');
        this.magnetBadge.className = 'drawpill-badge';
        this.magnetBadge.setAttribute('aria-hidden', 'true');
        this.magnetBadge.append(doc.createElement('i'), doc.createElement('i'));
        this.magnetBtn.appendChild(this.magnetBadge);
        this.stayBtn = btn(iconMarkup('pen-lock') ? 'pen-lock' : 'pen', TEXT.stay, () => {
            this.chart?.drawings.setStayMode(!this.chart.drawings.getStayMode());
        });
        const close = btn('close', TEXT.exit, () => {
            this.chart?.drawings.setTool(null);
            this.chart?.drawings.setMode(null);
        });

        this.el.append(this.toolGlyph, this.magnetBtn, this.stayBtn, close);
        host.appendChild(this.el);
    }

    private chartSubs: Array<() => void> = [];
    /** Each button's accessible name, re-read in the chart's language on every sync. */
    private readonly labels: Array<{ el: HTMLElement; label: MessageLike }> = [];

    private t(text: MessageLike): string {
        return textOf(this.chart?.i18n, text);
    }

    /** Rebind to another chart (a rebuild, or the workspace's active cell changing) —
     *  the previous chart's subscriptions are dropped so only one chart drives the pill. */
    onChart(chart: Chart): void {
        for (const off of this.chartSubs) off();
        this.chart = chart;
        this.chartSubs = [
            chart.on('drawing:tool', () => this.sync()),
            chart.on('drawing:snap', () => this.sync()),
            chart.on('drawing:stay', () => this.sync()),
            chart.on('drawing:mode', () => this.sync()),
        ];
        this.sync();
    }

    /** Re-read the labels in the chart's language. */
    relocalize(): void {
        this.sync();
    }

    private sync(): void {
        for (const { el, label } of this.labels) el.setAttribute('aria-label', this.t(label));
        const drawings = this.chart?.drawings;
        if (!drawings || !drawings.supported) {
            this.el.hidden = true;
            return;
        }
        const tool = drawings.getTool();
        this.el.hidden = tool === null;
        if (tool === null) return;
        this.toolGlyph.innerHTML = getDrawingType(tool)?.icon ?? '';
        const snap = drawings.getSnapMode();
        this.magnetBtn.dataset.on = snap !== 'off' ? '1' : '';
        if (snap === 'off') delete this.magnetBadge.dataset.strength;
        else this.magnetBadge.dataset.strength = snap;
        this.stayBtn.dataset.on = drawings.getStayMode() ? '1' : '';
    }

    destroy(): void {
        for (const off of this.chartSubs) off();
        this.chartSubs = [];
        this.el.remove();
    }
}
