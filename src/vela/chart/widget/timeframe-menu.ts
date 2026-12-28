// Timeframe panel — what the topbar's timeframe button opens: the presets as buttons grouped
// by unit, the timeframes the user entered recently above them, and a field for any other one.
import { msg } from '../core/i18n/message';
import { textOf } from '../core/i18n/text';
import type { MessageLike, Translator } from '../core/i18n/types';
import { injectChromeStyles } from '../ui/chromeStyles';
import { iconEl } from '@luxalgo/vela-ui/icons';
import { Popover } from '@luxalgo/vela-ui/popover';
import { TimeframeCustom } from './timeframe-custom';
import { presetTimeframeOf, timeframeGroupOf, timeframeLabel, type TimeframeGroup } from './timeframe';
import { css } from '@luxalgo/vela-ui/css';
import { t } from '@luxalgo/vela-ui/t';

const STYLE_ID = 'widget-tf-menu';
/** Buttons per row (the arrow keys move by it too). */
const COLS = 4;
const CSS = css`@layer chrome {

.tfm {
    width: 240px; /* four buttons a row, inside the padding and border */
    padding: 10px;
    background: ${t.surface};
    color: ${t.fg};
    border: 1px solid ${t.border.strong};
    border-radius: 6px;
    box-shadow: ${t.shadow};
    font-size: 12px;
    user-select: none;
}
.tfm-heading {
    margin-bottom: 5px;
    font-size: 10px;
    font-weight: 500;
    letter-spacing: 0.6px;
    text-transform: uppercase;
    color: ${t.fg.muted};
}
.tfm-row { display: grid; grid-template-columns: repeat(${String(COLS)}, 50px); gap: 6px; margin-bottom: 8px; }
.tfm-cell { position: relative; display: flex; }
.tfm-chip {
    all: unset;
    box-sizing: border-box;
    flex: 1;
    height: 26px;
    border: 1px solid ${t.border};
    border-radius: 6px;
    font-weight: 500;
    text-align: center;
    line-height: 24px;
    white-space: nowrap;
    color: ${t.fg};
    cursor: pointer;
    transition: background ${t.dur.fast} ease, border-color ${t.dur.fast} ease;
}
.tfm-chip:hover:not(:disabled) { background: ${t.hover}; border-color: ${t.border.strong}; }
/* The chosen one: solid black on the light theme, inverted on the dark one. */
.tfm-chip[aria-pressed='true'], .tfm-chip[aria-pressed='true']:hover { background: ${t.fg.bright}; border-color: ${t.fg.bright}; color: ${t.bg}; font-weight: 600; }
.tfm-chip:disabled { opacity: 0.38; cursor: not-allowed; }
.tfm-chip:focus-visible, .tfm-star:focus-visible { outline: 2px solid ${t.fg.muted}; outline-offset: 1px; }
/* The favorite star sits on the button's corner: on hover or focus, and always once starred. */
.tfm-star {
    all: unset;
    box-sizing: border-box;
    position: absolute;
    top: -5px;
    inset-inline-end: -5px;
    display: grid;
    place-items: center;
    width: 13px;
    height: 13px;
    border-radius: 50%;
    background: ${t.surface};
    color: ${t.fg.muted};
    cursor: pointer;
    opacity: 0;
    transition: opacity ${t.dur.fast} ease;
}
.tfm-star .icon { display: block; width: 10px; height: 10px; font-size: 10px; line-height: 0; }
.tfm-star .icon > svg { display: block; width: 100%; height: 100%; }
.tfm-star:hover { color: ${t.fg.bright}; }
.tfm-cell:hover .tfm-star, .tfm-star:focus-visible, .tfm-star[aria-pressed='true'] { opacity: 1; }

}`;

const TEXT = {
    title: msg('widget.topbar.timeframes', 'Timeframes'),
    recent: msg('widget.quickSearch.recent', 'Recent'),
    custom: msg('widget.timeframeMenu.custom', 'Custom'),
    unavailable: msg('widget.topbar.timeframeUnavailable', 'Not available for this symbol'),
    addFavorite: msg('ui.menu.addFavorite', 'Add to favorites'),
    removeFavorite: msg('ui.menu.removeFavorite', 'Remove from favorites'),
};

const GROUPS: ReadonlyArray<{ id: TimeframeGroup; title: MessageLike }> = [
    { id: 'ticks', title: msg('widget.timeframeDrawer.group.ticks', 'Ticks') },
    { id: 'seconds', title: msg('widget.timeframeDrawer.group.seconds', 'Seconds') },
    { id: 'minutes', title: msg('widget.timeframeDrawer.group.minutes', 'Minutes') },
    { id: 'hours', title: msg('widget.timeframeDrawer.group.hours', 'Hours') },
    { id: 'days', title: msg('widget.timeframeMenu.daysAndUp', 'Days and up') },
];

/** What the panel shows; pushed whole on every change. */
export interface TimeframeMenuState {
    current: string;
    /** Timeframes outside the presets the user applied, newest first. */
    recents: readonly string[];
    /** Starred timeframes; null shows no stars. */
    favorites: readonly string[] | null;
    /** Timeframes the active symbol cannot serve (greyed). */
    unavailable: ReadonlySet<string>;
}

export interface TimeframeMenuOptions {
    trigger: HTMLElement;
    /** Theming host (the panel portals inside it). */
    host: HTMLElement;
    presets: readonly string[];
    onSelect: (tf: string) => void;
    onFavorite: (tf: string, on: boolean) => void;
    /** See {@link TimeframeCustom}: asked before an entered timeframe applies. */
    isAvailable?: (tf: string) => Promise<boolean | undefined>;
    /** The shell's translator. Absent: English. */
    i18n?: Translator | null;
}

export class TimeframeMenu {
    private readonly doc: Document;
    private readonly popover: Popover;
    private readonly groupsEl: HTMLElement;
    private readonly customHeading: HTMLElement;
    private readonly custom: TimeframeCustom;

    constructor(private readonly opts: TimeframeMenuOptions, private state: TimeframeMenuState) {
        this.doc = opts.trigger.ownerDocument;
        injectChromeStyles(STYLE_ID, CSS, this.doc);
        this.groupsEl = this.doc.createElement('div');
        this.customHeading = this.heading(TEXT.custom);
        this.custom = new TimeframeCustom({
            doc: this.doc,
            i18n: opts.i18n ?? null,
            onApply: (tf) => this.select(tf),
            ...(opts.isAvailable ? { isAvailable: opts.isAvailable } : {}),
        });
        this.popover = new Popover({
            trigger: opts.trigger,
            host: opts.host,
            className: 'tfm',
            align: 'start',
            content: (body) => body.append(this.groupsEl, this.customHeading, this.custom.el),
            onClose: () => this.onClose(),
        });
        this.popover.el.setAttribute('role', 'dialog');
        this.groupsEl.addEventListener('keydown', (e) => this.onArrow(e));
        opts.trigger.setAttribute('aria-haspopup', 'dialog');
        opts.trigger.setAttribute('aria-expanded', 'false');
        opts.trigger.addEventListener('click', this.onTrigger);
        this.relabel();
    }

    setState(state: TimeframeMenuState): void {
        this.state = state;
        this.render();
    }

    /** Every label in the current language. */
    relabel(): void {
        this.popover.el.setAttribute('aria-label', this.t(TEXT.title));
        this.customHeading.textContent = this.t(TEXT.custom);
        this.custom.relabel();
        this.render();
    }

    destroy(): void {
        this.opts.trigger.removeEventListener('click', this.onTrigger);
        this.custom.destroy();
        this.popover.destroy();
    }

    private readonly onTrigger = (): void => {
        this.popover.toggle();
        if (!this.popover.open) return;
        this.opts.trigger.setAttribute('aria-expanded', 'true');
        (this.groupsEl.querySelector<HTMLElement>('.tfm-chip[aria-pressed="true"]') ?? this.chips()[0])?.focus({ preventScroll: true });
    };

    private onClose(): void {
        this.custom.reset();
        this.opts.trigger.setAttribute('aria-expanded', 'false');
        // Focus was in the panel that is leaving: hand it back to the button.
        const active = this.doc.activeElement;
        if (!active || active === this.doc.body || this.popover.el.contains(active)) this.opts.trigger.focus({ preventScroll: true });
    }

    private select(tf: string): void {
        this.popover.hide();
        this.opts.onSelect(tf);
    }

    private t(text: MessageLike): string {
        return textOf(this.opts.i18n, text);
    }

    private heading(text: MessageLike): HTMLElement {
        const el = this.doc.createElement('div');
        el.className = 'tfm-heading';
        el.textContent = this.t(text);
        return el;
    }

    private chips(): HTMLButtonElement[] {
        return [...this.groupsEl.querySelectorAll<HTMLButtonElement>('.tfm-chip:not(:disabled)')];
    }

    private render(): void {
        // A star toggled in place redraws the panel: keep the focus on the same control.
        const focused = this.doc.activeElement;
        const at = focused instanceof HTMLElement && this.groupsEl.contains(focused) ? { tf: focused.dataset.tf, cls: focused.className } : null;

        const { presets } = this.opts;
        const current = presetTimeframeOf(this.state.current, presets);
        const recents = this.state.recents.filter((tf) => !presets.includes(tf));
        // A chart restored on a timeframe entered before has it neither as preset nor as recent.
        if (!presets.includes(current) && !recents.includes(current)) recents.unshift(current);

        this.groupsEl.replaceChildren();
        this.addGroup(TEXT.recent, recents.slice(0, COLS), current);
        for (const { id, title } of GROUPS) this.addGroup(title, presets.filter((tf) => timeframeGroupOf(tf) === id), current);

        if (at) [...this.groupsEl.querySelectorAll<HTMLElement>('button')].find((b) => b.dataset.tf === at.tf && b.className === at.cls)?.focus({ preventScroll: true });
    }

    private addGroup(title: MessageLike, timeframes: readonly string[], current: string): void {
        if (timeframes.length === 0) return;
        const row = this.doc.createElement('div');
        row.className = 'tfm-row';
        for (const tf of timeframes) row.appendChild(this.cell(tf, tf === current));
        this.groupsEl.append(this.heading(title), row);
    }

    private cell(tf: string, active: boolean): HTMLElement {
        const { doc } = this;
        const cell = doc.createElement('span');
        cell.className = 'tfm-cell';
        const chip = doc.createElement('button');
        chip.className = 'tfm-chip';
        chip.dataset.tf = tf;
        chip.textContent = timeframeLabel(tf, this.opts.i18n);
        chip.setAttribute('aria-pressed', String(active));
        if (this.state.unavailable.has(tf)) {
            chip.disabled = true;
            cell.title = this.t(TEXT.unavailable);
        }
        chip.addEventListener('click', () => this.select(tf));
        cell.appendChild(chip);
        if (this.state.favorites) {
            const on = this.state.favorites.includes(tf);
            const star = doc.createElement('button');
            star.className = 'tfm-star';
            star.dataset.tf = tf;
            star.setAttribute('aria-pressed', String(on));
            star.setAttribute('aria-label', this.t(on ? TEXT.removeFavorite : TEXT.addFavorite));
            star.appendChild(iconEl(on ? 'star-filled' : 'star', doc));
            star.addEventListener('click', () => this.opts.onFavorite(tf, !on));
            cell.appendChild(star);
        }
        return cell;
    }

    /** Arrow keys walk the buttons: sideways in reading order, up and down by column. */
    private onArrow(e: KeyboardEvent): void {
        const chips = this.chips();
        const from = chips.indexOf(e.target as HTMLButtonElement);
        if (from < 0) return;
        const rtl = this.doc.defaultView?.getComputedStyle(this.groupsEl).direction === 'rtl';
        let to: HTMLButtonElement | undefined;
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') to = chips[from + ((e.key === 'ArrowRight') !== rtl ? 1 : -1)];
        else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            const box = chips[from]!.getBoundingClientRect();
            const down = e.key === 'ArrowDown';
            const distance = (chip: HTMLElement): number => {
                const r = chip.getBoundingClientRect();
                const dy = down ? r.top - box.top : box.top - r.top;
                return dy > 1 ? dy * 10 + Math.abs(r.left - box.left) : Infinity;
            };
            to = chips.filter((chip) => Number.isFinite(distance(chip))).sort((a, b) => distance(a) - distance(b))[0];
        } else return;
        e.preventDefault();
        e.stopPropagation(); // the chart pans on the arrow keys
        to?.focus();
    }
}
