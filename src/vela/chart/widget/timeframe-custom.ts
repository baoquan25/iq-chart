// Custom timeframe entry — a count, a unit and an Apply button: any period, not only the
// presets. Shared by the topbar's timeframe panel and the mobile timeframe sheet. The unit is
// picked by name, so a minute (`m`) and a month (`M`) cannot be mistaken for each other.
import { msg } from '../core/i18n/message';
import { textOf } from '../core/i18n/text';
import type { MessageLike, Translator } from '../core/i18n/types';
import { injectChromeStyles } from '../ui/chromeStyles';
import { parseTimeframe } from './timeframe';
import { DropdownMenu } from '@luxalgo/vela-ui/dropdown-menu';
import { iconEl } from '@luxalgo/vela-ui/icons';
import { ensureUIHost } from '@luxalgo/vela-ui/theme';
import { css } from '@luxalgo/vela-ui/css';
import { t } from '@luxalgo/vela-ui/t';

const STYLE_ID = 'widget-tf-custom';
const CSS = css`@layer chrome {

.tfc-row { display: flex; align-items: stretch; gap: 6px; }
.tfc-num, .tfc-unit {
    box-sizing: border-box;
    width: 0;
    min-width: 0;
    height: 26px;
    margin: 0;
    padding: 0 8px;
    border: 1px solid ${t.border};
    border-radius: 6px;
    background: ${t.surface};
    color: ${t.fg};
    font: inherit;
    font-size: 12px;
    outline: none;
}
.tfc-num { flex: 1 1 0; }
.tfc-unit-box { position: relative; display: flex; flex: 1.4 1 0; min-width: 0; }
.tfc-unit { display: flex; flex: 1; align-items: center; justify-content: space-between; gap: 4px; padding: 0 6px 0 8px; font-weight: 500; text-align: start; cursor: pointer; transition: background ${t.dur.fast} ease, border-color ${t.dur.fast} ease; }
.tfc-unit:hover { background: ${t.hover}; border-color: ${t.border.strong}; }
.tfc-unit > span:first-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tfc-unit .icon { flex: none; width: 12px; height: 12px; font-size: 12px; line-height: 0; color: ${t.fg.muted}; transition: transform ${t.dur.fast} ease; }
.tfc-unit .icon > svg { display: block; width: 100%; height: 100%; }
.tfc-unit[aria-expanded='true'] .icon { transform: rotate(180deg); }
/* The unit list, in the panel's own look: rounded, the chosen row solid like a chosen button. */
.tfc-unit-box .menu { padding: 4px; border-radius: 6px; font-size: 12px; font-weight: 500; }
.tfc-unit-box .menu-item { margin: 0; padding: 4px 8px; border-radius: 6px; }
.tfc-unit-box .menu-item + .menu-item { margin-top: 2px; }
.tfc-unit-box .menu-item[data-checked] { background: ${t.fg.bright}; color: ${t.bg}; }
.tfc-num:focus, .tfc-unit:focus-visible, .tfc-unit[aria-expanded='true'] { border-color: ${t.border.strong}; }
.tfc-num[aria-invalid='true'] { border-color: ${t.danger}; }
.tfc-apply {
    all: unset;
    box-sizing: border-box;
    flex: none;
    height: 26px;
    padding: 0 10px;
    border-radius: 6px;
    background: ${t.fg.bright};
    color: ${t.bg};
    font-size: 12px;
    font-weight: 600;
    line-height: 26px;
    cursor: pointer;
}
.tfc-apply:hover { opacity: 0.88; }
.tfc-apply:focus-visible { outline: 2px solid ${t.fg.muted}; outline-offset: 1px; }
.tfc-error { margin-top: 6px; font-size: 12px; color: ${t.danger}; }
.tfc-error:empty { display: none; }

}`;

const TEXT = {
    count: msg('widget.timeframeMenu.count', 'Number of units'),
    unit: msg('widget.timeframeMenu.unit', 'Unit'),
    apply: msg('widget.timeframeMenu.apply', 'Apply'),
    invalid: msg('widget.timeframeQuick.invalid', 'Not a timeframe'),
    unavailable: msg('widget.topbar.timeframeUnavailable', 'Not available for this symbol'),
};

/** The units offered; `code` is the letter the timeframe grammar reads (a bare count is minutes). */
const UNITS: ReadonlyArray<{ code: string; label: MessageLike }> = [
    { code: '', label: msg('widget.timeframeDrawer.group.minutes', 'Minutes') },
    { code: 'H', label: msg('widget.timeframeDrawer.group.hours', 'Hours') },
    { code: 'D', label: msg('widget.timeframeDrawer.group.days', 'Days') },
    { code: 'W', label: msg('widget.timeframeMenu.unit.weeks', 'Weeks') },
    { code: 'M', label: msg('widget.timeframeMenu.unit.months', 'Months') },
];

export interface TimeframeCustomOptions {
    doc: Document;
    onApply: (canonical: string) => void;
    /** Whether the active symbol can serve `canonical`: `false` says so under the field,
     *  `undefined` drops the entry (the market changed meanwhile). Omitted, all apply. */
    isAvailable?: (canonical: string) => Promise<boolean | undefined>;
    /** The shell's translator. Absent: English. */
    i18n?: Translator | null;
}

export class TimeframeCustom {
    readonly el: HTMLElement;
    private readonly count: HTMLInputElement;
    private readonly unitBtn: HTMLButtonElement;
    private readonly unitLabel: HTMLElement;
    private readonly unitMenu: DropdownMenu;
    /** The picked unit's `code`. */
    private unit = '';
    private readonly applyBtn: HTMLButtonElement;
    private readonly error: HTMLElement;
    /** Bumped by every edit, submit and reset, so a late availability answer is dropped. */
    private submission = 0;

    constructor(private readonly opts: TimeframeCustomOptions) {
        const { doc } = opts;
        injectChromeStyles(STYLE_ID, CSS, doc);
        this.count = doc.createElement('input');
        this.count.className = 'tfc-num';
        this.count.type = 'text';
        this.count.inputMode = 'numeric';
        this.count.maxLength = 4;
        this.count.autocomplete = 'off';
        this.unitBtn = doc.createElement('button');
        this.unitBtn.className = 'tfc-unit';
        this.unitLabel = doc.createElement('span');
        this.unitBtn.append(this.unitLabel, iconEl('chevron-down', doc));
        // The list lives beside its button, not in the shell: a press on it is then a press
        // inside the panel or sheet around it, which would otherwise close.
        const unitBox = doc.createElement('div');
        unitBox.className = 'tfc-unit-box';
        ensureUIHost(unitBox); // the menu mounts on the nearest kit host
        unitBox.appendChild(this.unitBtn);
        this.applyBtn = doc.createElement('button');
        this.applyBtn.className = 'tfc-apply';
        this.error = doc.createElement('div');
        this.error.className = 'tfc-error';
        this.error.setAttribute('aria-live', 'polite');

        const row = doc.createElement('div');
        row.className = 'tfc-row';
        row.append(this.count, unitBox, this.applyBtn);
        this.el = doc.createElement('div');
        this.el.append(row, this.error);

        this.count.addEventListener('input', () => {
            const digits = this.count.value.replace(/\D/g, '');
            if (digits !== this.count.value) this.count.value = digits;
            this.fail(null);
        });
        this.count.addEventListener('keydown', (e) => {
            if (e.key !== 'Enter' || e.isComposing) return;
            e.preventDefault();
            void this.submit();
        });
        this.applyBtn.addEventListener('click', () => void this.submit());
        this.unitMenu = new DropdownMenu({
            trigger: this.unitBtn,
            host: unitBox,
            i18n: opts.i18n ?? null,
            items: [],
            minWidth: '78px',
            onSelect: (id) => {
                this.unit = UNITS[Number(id)]!.code;
                this.fail(null);
                this.renderUnit();
            },
            onOpenChange: (open) => {
                const win = doc.defaultView;
                if (open) win?.addEventListener('keydown', this.onMenuEscape, true);
                else win?.removeEventListener('keydown', this.onMenuEscape, true);
            },
        });
        this.relabel();
    }

    /** Labels in the current language. */
    relabel(): void {
        this.count.placeholder = '12';
        this.count.setAttribute('aria-label', this.t(TEXT.count));
        this.renderUnit();
        this.applyBtn.textContent = this.t(TEXT.apply);
    }

    /** Empty the field and drop a check still running. The unit stays as last picked. */
    reset(): void {
        this.count.value = '';
        this.unitMenu.close();
        this.fail(null);
    }

    destroy(): void {
        this.unitMenu.destroy();
        this.opts.doc.defaultView?.removeEventListener('keydown', this.onMenuEscape, true);
    }

    /** Escape closes the open unit list only: caught on the window, ahead of the panel or
     *  sheet around it, which closes on the same key. */
    private readonly onMenuEscape = (e: KeyboardEvent): void => {
        if (e.key !== 'Escape') return;
        e.preventDefault();
        e.stopImmediatePropagation();
        this.unitMenu.close();
        this.unitBtn.focus({ preventScroll: true });
    };

    /** The button and the list, showing the picked unit. */
    private renderUnit(): void {
        const picked = this.t(UNITS.find(({ code }) => code === this.unit)!.label);
        this.unitLabel.textContent = picked;
        this.unitBtn.setAttribute('aria-label', `${this.t(TEXT.unit)}: ${picked}`);
        this.unitMenu.setItems(UNITS.map(({ code, label }, i) => ({ id: String(i), label: this.t(label), checked: code === this.unit })));
    }

    private t(text: MessageLike): string {
        return textOf(this.opts.i18n, text);
    }

    /** Show `text` under the field, or clear it. */
    private fail(text: MessageLike | null): void {
        ++this.submission;
        this.error.textContent = text === null ? '' : this.t(text);
        this.count.setAttribute('aria-invalid', String(text !== null));
    }

    private async submit(): Promise<void> {
        const { canonical } = parseTimeframe(this.count.value ? this.count.value + this.unit : '');
        if (canonical === undefined) {
            this.fail(TEXT.invalid);
            this.count.focus();
            return;
        }
        this.fail(null);
        if (this.opts.isAvailable) {
            const submission = this.submission;
            const available = await this.opts.isAvailable(canonical);
            if (submission !== this.submission || available === undefined) return;
            if (!available) {
                this.fail(TEXT.unavailable);
                return;
            }
        }
        this.opts.onApply(canonical);
    }
}
