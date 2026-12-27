// Timeframe drawer (mobile) — the bottom-sheet counterpart of the topbar timeframe menu
// PLUS the desktop bottombar's range chips. The timeframe presets come grouped by unit
// (seconds, minutes, hours, days), each group one horizontally scrolling row of pills with a
// rule between groups; the date ranges close the sheet as one more row. The chosen pill is the
// inverse chip (black on the light theme, white on the dark one). Selection state is re-read
// on every open, so it always mirrors whatever path last changed the timeframe (quick entry,
// API, a range chip).
import { msg } from '../core/i18n/message';
import { textOf } from '../core/i18n/text';
import type { MessageLike, Translator } from '../core/i18n/types';
import { Drawer } from '@luxalgo/vela-ui/drawer';
import { injectChromeStyles } from '../ui/chromeStyles';
import { rangeLabel, type RangePreset } from './bottombar';
import { parseTimeframe, timeframeLabel } from './timeframe';
import { css } from '@luxalgo/vela-ui/css';
import { t } from '@luxalgo/vela-ui/t';

const STYLE_ID = 'widget-tf-drawer';
const CSS = css`@layer chrome {

.tfd-title {
    padding: 2px 2px 4px;
    font-size: 12px;
    font-weight: 500;
    color: ${t.fg.muted};
}
.tfd-group { padding: 10px 0 12px; }
.tfd-group + .tfd-group { border-top: 1px solid ${t.border.faint}; }
.tfd-heading {
    padding: 0 2px 8px;
    font-size: 15px;
    font-weight: 600;
    color: ${t.fg.bright};
}
.tfd-row {
    position: relative;
    display: flex;
    gap: 6px;
    overflow-x: auto;
    scrollbar-width: none;
    /* Sideways-scrolling strip: keep its touches native scroll (the drawer body is pan-y). */
    touch-action: pan-x;
    overscroll-behavior-x: contain;
    padding: 0 2px;
}
.tfd-row::-webkit-scrollbar { display: none; }
.tfd-chip {
    all: unset;
    box-sizing: border-box;
    min-width: 54px;
    min-height: 32px;
    padding: 0 12px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: none;
    border-radius: 6px;
    background: ${t.hover};
    font-size: 13px;
    font-weight: 600;
    color: ${t.fg};
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
}
.tfd-chip:active { background: ${t.hover.strong}; }
/* The chosen pill: the inverse chip — no accent colour, black on light and white on dark. */
.tfd-chip[data-active='1'], .tfd-chip[data-active='1']:active {
    background: ${t.selected.bg};
    color: ${t.selected.fg};
}
.tfd-chip:disabled {
    opacity: 0.38;
    cursor: not-allowed;
}

}`;

const TEXT = {
    dateRange: msg('widget.timeframeDrawer.dateRange', 'Date Range'),
    timeframes: msg('widget.timeframeDrawer.timeframes', 'Timeframes'),
};

type TfGroupId = 'ticks' | 'seconds' | 'minutes' | 'hours' | 'days';
/** Group order on the sheet, with each group's heading. */
const TF_GROUPS: ReadonlyArray<{ id: TfGroupId; title: MessageLike }> = [
    { id: 'ticks', title: msg('widget.timeframeDrawer.group.ticks', 'Ticks') },
    { id: 'seconds', title: msg('widget.timeframeDrawer.group.seconds', 'Seconds') },
    { id: 'minutes', title: msg('widget.timeframeDrawer.group.minutes', 'Minutes') },
    { id: 'hours', title: msg('widget.timeframeDrawer.group.hours', 'Hours') },
    { id: 'days', title: msg('widget.timeframeDrawer.group.days', 'Days') },
];

/** Which group a timeframe belongs to: by its duration (so "60" reads as an hour, "1440" as a
 *  day). A value that does not parse goes with the longest group. */
function groupOf(tf: string): TfGroupId {
    const parsed = parseTimeframe(tf);
    if (!parsed.valid) return 'days';
    if (parsed.unit === 'T') return 'ticks';
    if (parsed.unit === 'S') return 'seconds';
    const ms = parsed.ms ?? 0;
    if (ms < 3_600_000) return 'minutes';
    if (ms < 86_400_000) return 'hours';
    return 'days';
}

export interface TimeframeDrawerOptions {
    host: HTMLElement;
    timeframes: readonly string[];
    ranges: readonly RangePreset[];
    /** Read live at open — the current timeframe (highlights its chip). */
    currentTimeframe: () => string;
    /** Read live at open — the active range chip id, or null. */
    activeRange: () => string | null;
    /** Read live at open — timeframes unavailable for the active symbol. */
    unavailableTimeframes?: () => readonly string[];
    onTimeframe: (tf: string) => void;
    onRange: (preset: RangePreset) => void;
    onOpenChange?: (open: boolean) => void;
    /** The shell's translator. Absent: English. */
    i18n?: Translator;
}

export class TimeframeDrawer {
    private readonly drawer: Drawer;
    private readonly rangeChips = new Map<string, HTMLButtonElement>();
    private readonly tfChips = new Map<string, HTMLButtonElement>();
    private readonly headings: Array<{ el: HTMLElement; text: MessageLike }> = [];
    private readonly rows: HTMLElement[] = [];

    constructor(private readonly opts: TimeframeDrawerOptions) {
        const doc = opts.host.ownerDocument;
        injectChromeStyles(STYLE_ID, CSS, doc);
        this.drawer = new Drawer({ host: opts.host, onOpenChange: opts.onOpenChange });

        const title = doc.createElement('div');
        title.className = 'tfd-title';
        this.headings.push({ el: title, text: TEXT.timeframes });
        this.drawer.body.appendChild(title);

        const chipFor = (label: string, onClick: () => void): HTMLButtonElement => {
            const chip = doc.createElement('button');
            chip.className = 'tfd-chip';
            chip.textContent = label;
            chip.addEventListener('click', () => {
                onClick();
                this.drawer.hide();
            });
            return chip;
        };
        const group = (heading: MessageLike): { el: HTMLElement; row: HTMLElement } => {
            const el = doc.createElement('div');
            el.className = 'tfd-group';
            const h = doc.createElement('div');
            h.className = 'tfd-heading';
            this.headings.push({ el: h, text: heading });
            const row = doc.createElement('div');
            row.className = 'tfd-row';
            this.rows.push(row);
            el.append(h, row);
            this.drawer.body.appendChild(el);
            return { el, row };
        };

        // The presets, one row per unit (only the units that have a preset).
        for (const { id, title: heading } of TF_GROUPS) {
            const members = opts.timeframes.filter((tf) => groupOf(tf) === id);
            if (members.length === 0) continue;
            const { row } = group(heading);
            for (const tf of members) {
                const chip = chipFor(timeframeLabel(tf, opts.i18n), () => opts.onTimeframe(tf));
                this.tfChips.set(tf, chip);
                row.appendChild(chip);
            }
        }

        // The date ranges close the sheet.
        if (opts.ranges.length > 0) {
            const { row } = group(TEXT.dateRange);
            for (const preset of opts.ranges) {
                const chip = chipFor(rangeLabel(preset.id, opts.i18n), () => opts.onRange(preset));
                this.rangeChips.set(preset.id, chip);
                row.appendChild(chip);
            }
        }
        this.relabel();
    }

    /** Headings and chips in the current language. */
    private relabel(): void {
        const i18n = this.opts.i18n;
        for (const { el, text } of this.headings) el.textContent = textOf(i18n, text);
        for (const [id, chip] of this.rangeChips) chip.textContent = rangeLabel(id, i18n);
        for (const [tf, chip] of this.tfChips) chip.textContent = timeframeLabel(tf, i18n);
    }

    open(): void {
        this.relabel();
        const tf = this.opts.currentTimeframe();
        const range = this.opts.activeRange();
        const unavailable = new Set(this.opts.unavailableTimeframes?.() ?? []);
        for (const [id, chip] of this.rangeChips) {
            if (range !== null && id === range) chip.dataset.active = '1';
            else delete chip.dataset.active;
        }
        for (const [id, chip] of this.tfChips) {
            if (range === null && id === tf) chip.dataset.active = '1';
            else delete chip.dataset.active;
            chip.disabled = unavailable.has(id);
        }
        this.drawer.show();
        // A long row opens with its chosen pill in view (it may sit past the right edge).
        for (const row of this.rows) {
            const active = row.querySelector<HTMLElement>('.tfd-chip[data-active="1"]');
            row.scrollLeft = active && active.offsetLeft + active.offsetWidth > row.clientWidth ? Math.max(0, active.offsetLeft - 16) : 0;
        }
    }

    close(): void {
        this.drawer.hide();
    }

    destroy(): void {
        this.drawer.destroy();
    }
}
