// Quick search — the Ctrl/⌘+K palette: one box that finds a drawing tool, an indicator, a
// chart style, a timeframe or a command and runs it. The model (`quick-search-model.ts`)
// ranks; this file is the dialog around it: the list, the keyboard, the recent entries.
//
// Keys, in the box: ↑/↓ move (wrapping), PageUp/PageDown jump, Enter runs the highlighted
// row, Esc closes. The pointer highlights on hover and runs on click. While an input method
// is composing (Telex, pinyin, kana) Enter belongs to it, not to the list.
import { Dialog } from '@luxalgo/vela-ui/dialog';
import { iconEl } from '@luxalgo/vela-ui/icons';
import { css } from '@luxalgo/vela-ui/css';
import { t } from '@luxalgo/vela-ui/t';
import { injectChromeStyles } from '../ui/chromeStyles';
import { chordKeyOf } from '../ui/keymap';
import { msg } from '../core/i18n/message';
import { textOf } from '../core/i18n/text';
import type { MessageArgs, MessageLike, Translator } from '../core/i18n/types';
import {
    QUICK_SEARCH_SECTIONS,
    groupHits,
    loadRecent,
    recentHits,
    saveRecent,
    searchQuickItems,
    withRecent,
    type QuickSearchHit,
    type QuickSearchItem,
    type QuickSearchRange,
} from './quick-search-model';

const TEXT = {
    title: msg('widget.quickSearch.title', 'Quick search'),
    placeholder: msg('widget.quickSearch.placeholder', 'Search tools, indicators, timeframes, commands…'),
    recent: msg('widget.quickSearch.recent', 'Recent'),
    intro: msg('widget.quickSearch.intro', 'Type to search drawing tools, indicators, chart styles, timeframes and commands.'),
    noMatch: msg('widget.quickSearch.noMatch', 'Nothing matches “{query}”.'),
    more: msg('widget.quickSearch.more', '{count, plural, one {# more match — keep typing to narrow it down} other {# more matches — keep typing to narrow them down}}'),
    searchSymbol: msg('widget.quickSearch.searchSymbol', 'Search the symbol “{query}”'),
    label: msg('widget.quickSearch.label', 'Search results'),
    navigate: msg('widget.quickSearch.navigate', 'navigate'),
    run: msg('widget.quickSearch.run', 'run'),
    close: msg('widget.quickSearch.close', 'close'),
    drawing: msg('widget.quickSearch.section.drawing', 'Drawing tools'),
    indicator: msg('widget.quickSearch.section.indicator', 'Indicators'),
    style: msg('widget.quickSearch.section.style', 'Chart styles'),
    timeframe: msg('widget.quickSearch.section.timeframe', 'Timeframes'),
    command: msg('widget.quickSearch.section.command', 'Commands'),
    setting: msg('widget.quickSearch.section.setting', 'Settings'),
    symbol: msg('widget.quickSearch.section.symbol', 'Symbols'),
};

const SECTION_TEXT: Readonly<Record<string, MessageLike>> = {
    drawing: TEXT.drawing,
    indicator: TEXT.indicator,
    style: TEXT.style,
    timeframe: TEXT.timeframe,
    command: TEXT.command,
    setting: TEXT.setting,
    symbol: TEXT.symbol,
};

/** Rows one section shows while a query is typed; the rest are one keystroke from view. */
const PER_SECTION = 12;
/** How long a switch entry keeps the palette open after it runs. Another switch inside it starts the wait over. */
const SWITCH_CLOSE_DELAY_MS = 200;
const DEFAULT_STORAGE_KEY = 'vela.quickSearch.recent';
/** The id of the trailing "search this as a symbol" row — never remembered as recent. */
const SYMBOL_ROW_ID = 'symbol:search';

const STYLE_ID = 'widget-quicksearch';
const CSS = css`@layer chrome {

/* Header: the same type and height as the chart settings card. */
.qs-dialog [data-slot='dialog-header'] { min-height: 60px; padding-inline: 24px 16px; border-bottom: 1px solid ${t.border}; }
.qs-dialog [data-slot='dialog-title'] { font-size: 17px; line-height: 24px; font-weight: 600; letter-spacing: -0.01em; }
.qs-dialog [data-slot='dialog-close'] { width: 32px; height: 32px; color: ${t.fg.muted}; }
[data-layout='mobile'] .qs-dialog [data-slot='dialog-header'] { min-height: 56px; padding-inline: 16px 10px; }
[data-layout='mobile'] .qs-dialog [data-slot='dialog-title'] { font-size: 18px; font-weight: 700; }
[data-layout='mobile'] .qs-dialog [data-slot='dialog-close'] { width: 40px; height: 40px; }

.qs-searchrow {
    display: flex;
    align-items: center;
    gap: 8px;
    height: 44px;
    padding: 0 12px;
    margin-bottom: ${t.space[2]};
    background: ${t.surface.elev};
    border: 1px solid ${t.border};
    border-radius: 6px;
}
.qs-searchrow:focus-within { border-color: ${t.border.strong}; }
.qs-searchrow .icon { color: ${t.fg.muted}; }
.qs-input { flex: 1; min-width: 0; background: transparent; color: ${t.fg}; border: none; font-size: 14px; outline: none; }
.qs-list { max-height: 46vh; min-width: 480px; overflow: auto; }
[data-layout='mobile'] .qs-list { min-width: 0; max-height: none; }
.qs-group {
    color: ${t.fg.muted};
    font-size: 12px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.07em;
    padding: 10px 6px 4px;
}
.qs-row {
    display: flex;
    align-items: center;
    gap: ${t.space[2]};
    min-height: 34px;
    padding: 4px 8px;
    border-radius: ${t.radius.sm};
    cursor: pointer;
    scroll-margin: 28px 0 4px;
}
.qs-row[aria-selected='true'] { background: ${t.hover.strong}; }
.qs-icon { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 24px; height: 24px; color: ${t.fg.muted}; }
.qs-icon svg { width: 22px; height: 22px; }
.qs-row[aria-selected='true'] .qs-icon { color: ${t.fg.bright}; }
.qs-text { flex: 1; min-width: 0; display: flex; align-items: baseline; gap: ${t.space[2]}; }
.qs-label { color: ${t.fg}; font-size: 14px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.qs-hl { color: ${t.accent}; font-weight: 600; }
.qs-detail { color: ${t.fg.muted}; font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.qs-key {
    flex: none;
    background: ${t.surface.overlay};
    border: 1px solid ${t.border.soft};
    border-radius: ${t.radius.sm};
    padding: 1px 7px;
    color: ${t.fg.muted};
    font-size: ${t.fontSize.sm};
    font-variant-numeric: tabular-nums;
}
.qs-switch {
    flex: none;
    position: relative;
    width: 28px;
    height: 16px;
    border-radius: 8px;
    background: ${t.border.strong};
    transition: background ${t.dur.fast} ease;
}
.qs-switch::after {
    content: '';
    position: absolute;
    top: 2px;
    left: 2px;
    width: 12px;
    height: 12px;
    border-radius: 50%;
    background: ${t.surface.elev};
    transition: transform ${t.dur.fast} ease;
}
.qs-switch[data-on] { background: ${t.selected.bg}; }
.qs-switch[data-on]::after { transform: translateX(12px); }
.qs-note { padding: ${t.space[3]}; color: ${t.fg.muted}; text-align: center; font-size: ${t.fontSize.sm}; }
.qs-more { padding: 2px 8px 4px 40px; color: ${t.fg.faint}; font-size: ${t.fontSize.sm}; }
.qs-foot {
    display: flex;
    gap: ${t.space[3]};
    padding: ${t.space[2]} 6px 0;
    margin-top: ${t.space[2]};
    border-top: 1px solid ${t.border.faint};
    color: ${t.fg.faint};
    font-size: ${t.fontSize.sm};
}
.qs-foot .qs-key { margin-right: 4px; padding: 0 5px; }
[data-layout='mobile'] .qs-foot { display: none; }

}`;

export interface QuickSearchOptions {
    /** Every entry the palette can run, read each time it opens (the chart's tools, its
     *  indicators and styles change with the active chart and the language). */
    items: () => readonly QuickSearchItem[];
    /** With this, a typed query also offers "Search the symbol …" as the last row — the
     *  fallback the list ends in. */
    searchSymbol?: (query: string) => void;
    host?: HTMLElement;
    /** The shell's translator. Absent: English. */
    i18n?: Translator;
    onOpenChange?: (open: boolean) => void;
    /** Where the recent entries are kept (default `localStorage`; `null` keeps none). */
    storage?: Pick<Storage, 'getItem' | 'setItem'> | null;
    storageKey?: string;
}

export class QuickSearch {
    private readonly dialog: Dialog;
    private readonly input: HTMLInputElement;
    private readonly list: HTMLElement;
    private readonly foot: HTMLElement;
    private readonly opts: QuickSearchOptions;
    private readonly storage: Pick<Storage, 'getItem' | 'setItem'> | null;
    private readonly storageKey: string;
    private items: readonly QuickSearchItem[] = [];
    private recent: string[] = [];
    /** The rows on screen, in keyboard order. */
    private rows: Array<{ hit: QuickSearchHit; el: HTMLElement }> = [];
    private active = 0;
    private opened = false;
    private destroyed = false;
    /** The pending close after a switch entry ran. */
    private closeTimer: ReturnType<typeof setTimeout> | null = null;

    constructor(opts: QuickSearchOptions) {
        this.opts = opts;
        this.storageKey = opts.storageKey ?? DEFAULT_STORAGE_KEY;
        this.storage = opts.storage !== undefined ? opts.storage : safeLocalStorage();
        const doc = (opts.host ?? document.body).ownerDocument;
        injectChromeStyles(STYLE_ID, CSS, doc);

        this.input = doc.createElement('input');
        this.input.className = 'qs-input';
        this.input.spellcheck = false;
        this.input.autocomplete = 'off';
        this.input.setAttribute('role', 'combobox');
        this.input.setAttribute('aria-autocomplete', 'list');
        this.input.setAttribute('aria-expanded', 'true');
        this.input.addEventListener('input', () => {
            this.active = 0;
            this.render();
        });
        this.input.addEventListener('keydown', (e) => this.onKeydown(e));

        const searchRow = doc.createElement('div');
        searchRow.className = 'qs-searchrow';
        searchRow.append(iconEl('search', doc), this.input);

        this.list = doc.createElement('div');
        this.list.className = 'qs-list';
        this.list.id = `qs-list-${nextId()}`;
        this.list.setAttribute('role', 'listbox');
        this.input.setAttribute('aria-controls', this.list.id);
        // Keep the caret in the box: pressing a row must not steal focus from the input.
        this.list.addEventListener('mousedown', (e) => e.preventDefault());
        this.list.addEventListener('mousemove', (e) => {
            const i = this.rowIndexOf(e.target);
            if (i >= 0 && i !== this.active) this.setActive(i, false);
        });
        this.list.addEventListener('click', (e) => {
            const i = this.rowIndexOf(e.target);
            if (i >= 0) this.activate(i);
        });

        this.foot = doc.createElement('div');
        this.foot.className = 'qs-foot';

        this.dialog = new Dialog({
            title: this.t(TEXT.title),
            ...(opts.i18n ? { i18n: opts.i18n } : {}),
            host: opts.host,
            closeOnInteractOutside: true,
            className: 'qs-dialog',
            content: (body) => body.append(searchRow, this.list, this.foot),
            onOpenChange: (open) => {
                this.opened = open;
                if (open) {
                    this.cancelClose();
                    this.items = opts.items();
                    this.recent = loadRecent(this.storage, this.storageKey);
                    this.active = 0;
                    this.relabel();
                    this.render();
                    // Desktop only: on a touch device focusing would raise the keyboard over the sheet.
                    if (!this.input.closest('[data-layout="mobile"]')) {
                        setTimeout(() => {
                            this.input.focus();
                            this.input.select();
                        }, 0);
                    }
                }
                opts.onOpenChange?.(open);
            },
        });
    }

    get isOpen(): boolean {
        return this.opened;
    }

    /** Open the palette, with `query` already typed (the symbol search's seed, a recalled search). */
    open(query = ''): void {
        this.input.value = query;
        this.dialog.show();
    }

    close(): void {
        this.cancelClose();
        this.dialog.hide();
    }

    /** What the Ctrl+K chord does: open it, or close it when it is already up. */
    toggle(): void {
        if (this.opened) this.close();
        else this.open();
    }

    /** The dialog's fixed text in the shell's language, re-read on every open. */
    relabel(): void {
        this.dialog.titleEl.textContent = this.t(TEXT.title);
        this.dialog.setI18n(this.opts.i18n ?? null);
        this.input.placeholder = this.t(TEXT.placeholder);
        this.input.setAttribute('aria-label', this.t(TEXT.label));
        this.list.setAttribute('aria-label', this.t(TEXT.label));
        this.renderFoot();
    }

    destroy(): void {
        this.destroyed = true;
        this.cancelClose();
        this.dialog.destroy();
    }

    private t(text: MessageLike, values?: MessageArgs): string {
        return textOf(this.opts.i18n, text, values);
    }

    // ── rendering ───────────────────────────────────────────────────────────────────────

    private render(): void {
        const doc = this.list.ownerDocument;
        const query = this.input.value.trim();
        this.list.replaceChildren();
        this.rows = [];

        if (!query) {
            const recent = recentHits(this.items, this.recent);
            if (recent.length) {
                this.list.appendChild(this.groupHeading(this.t(TEXT.recent)));
                for (const hit of recent) this.addRow(hit);
            } else {
                this.list.appendChild(this.note(this.t(TEXT.intro)));
            }
            this.finishRender();
            return;
        }

        const sectionNames = new Map<string, string>();
        for (const [id, text] of Object.entries(SECTION_TEXT)) sectionNames.set(id, this.t(text));
        const hits = searchQuickItems(this.items, query, { locale: this.opts.i18n?.locale, recent: this.recent, sectionNames });
        for (const group of groupHits(hits, QUICK_SEARCH_SECTIONS, PER_SECTION)) {
            this.list.appendChild(this.groupHeading(sectionNames.get(group.section) ?? group.section));
            for (const hit of group.hits) this.addRow(hit);
            if (group.hidden > 0) {
                const more = doc.createElement('div');
                more.className = 'qs-more';
                more.textContent = this.t(TEXT.more, { count: group.hidden });
                this.list.appendChild(more);
            }
        }
        const searchSymbol = this.opts.searchSymbol;
        if (searchSymbol) {
            const item: QuickSearchItem = {
                id: SYMBOL_ROW_ID,
                label: this.t(TEXT.searchSymbol, { query: query.toUpperCase() }),
                section: 'symbol',
                iconId: 'search',
                run: () => searchSymbol(query),
            };
            if (this.rows.length) this.list.appendChild(this.groupHeading(this.t(TEXT.symbol)));
            this.addRow({ item, score: 0, ranges: [] });
        }
        if (!this.rows.length) this.list.appendChild(this.note(this.t(TEXT.noMatch, { query })));
        this.finishRender();
    }

    private finishRender(): void {
        if (this.active >= this.rows.length) this.active = Math.max(0, this.rows.length - 1);
        this.setActive(this.active, false);
        this.list.scrollTop = 0;
    }

    private groupHeading(text: string): HTMLElement {
        const el = this.list.ownerDocument.createElement('div');
        el.className = 'qs-group';
        el.setAttribute('role', 'presentation');
        el.textContent = text;
        return el;
    }

    private note(text: string): HTMLElement {
        const el = this.list.ownerDocument.createElement('div');
        el.className = 'qs-note';
        el.textContent = text;
        return el;
    }

    private addRow(hit: QuickSearchHit): void {
        const doc = this.list.ownerDocument;
        const { item } = hit;
        const el = doc.createElement('div');
        el.className = 'qs-row';
        el.id = `${this.list.id}-${this.rows.length}`;
        el.setAttribute('role', 'option');
        el.setAttribute('aria-selected', 'false');
        el.dataset.id = item.id;

        const icon = doc.createElement('span');
        icon.className = 'qs-icon';
        icon.setAttribute('aria-hidden', 'true');
        if (item.iconSvg) icon.innerHTML = item.iconSvg;
        else if (item.iconId) icon.appendChild(iconEl(item.iconId, doc));
        el.appendChild(icon);

        const text = doc.createElement('span');
        text.className = 'qs-text';
        const label = doc.createElement('span');
        label.className = 'qs-label';
        appendHighlighted(label, item.label, hit.ranges);
        text.appendChild(label);
        // The detail repeats the label for a tool named after its own group; show it only when it adds something.
        if (item.detail && item.detail !== item.label) {
            const detail = doc.createElement('span');
            detail.className = 'qs-detail';
            detail.textContent = item.detail;
            text.appendChild(detail);
        }
        el.appendChild(text);

        if (item.checked) {
            const sw = doc.createElement('span');
            sw.className = 'qs-switch';
            el.appendChild(sw);
            paintSwitch(el, item.checked());
        }
        if (item.hint) {
            const key = doc.createElement('span');
            key.className = 'qs-key';
            key.textContent = item.hint;
            el.appendChild(key);
        }
        this.list.appendChild(el);
        this.rows.push({ hit, el });
    }

    private renderFoot(): void {
        const doc = this.foot.ownerDocument;
        this.foot.replaceChildren();
        const add = (key: string, text: string): void => {
            const span = doc.createElement('span');
            const k = doc.createElement('span');
            k.className = 'qs-key';
            k.textContent = key;
            span.append(k, doc.createTextNode(text));
            this.foot.appendChild(span);
        };
        add('↑↓', this.t(TEXT.navigate));
        add('Enter', this.t(TEXT.run));
        add('Esc', this.t(TEXT.close));
    }

    // ── interaction ─────────────────────────────────────────────────────────────────────

    private rowIndexOf(target: EventTarget | null): number {
        const row = (target as HTMLElement | null)?.closest?.<HTMLElement>('.qs-row');
        return row ? this.rows.findIndex((r) => r.el === row) : -1;
    }

    private setActive(i: number, scroll: boolean): void {
        if (!this.rows.length) {
            this.input.removeAttribute('aria-activedescendant');
            return;
        }
        this.active = i;
        this.rows.forEach((r, n) => r.el.setAttribute('aria-selected', n === i ? 'true' : 'false'));
        const el = this.rows[i]!.el;
        this.input.setAttribute('aria-activedescendant', el.id);
        if (scroll) {
            // The first row sits under its group heading: show the heading too.
            if (i === 0) this.list.scrollTop = 0;
            else el.scrollIntoView({ block: 'nearest' });
        }
    }

    private cancelClose(): void {
        if (this.closeTimer === null) return;
        clearTimeout(this.closeTimer);
        this.closeTimer = null;
    }

    /** Redraw every switch from its entry's live state (running one can move another). */
    private syncSwitches(): void {
        for (const { hit, el } of this.rows) {
            if (hit.item.checked) paintSwitch(el, hit.item.checked());
        }
    }

    private move(delta: number): void {
        const n = this.rows.length;
        if (!n) return;
        this.setActive((this.active + delta + n) % n, true);
    }

    private onKeydown(e: KeyboardEvent): void {
        // An input method owns Enter and the arrows while it composes a character.
        if (e.isComposing || e.keyCode === 229) return;
        // The dialog keeps every key but Escape from reaching the shell's keymap, so the chord that
        // opened the palette has to close it from here.
        if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && chordKeyOf(e) === 'k') {
            e.preventDefault();
            if (!e.repeat) this.close();
            return;
        }
        switch (e.key) {
            case 'ArrowDown':
                e.preventDefault();
                this.move(1);
                break;
            case 'ArrowUp':
                e.preventDefault();
                this.move(-1);
                break;
            case 'PageDown':
                e.preventDefault();
                this.setActive(Math.min(this.rows.length - 1, this.active + 8), true);
                break;
            case 'PageUp':
                e.preventDefault();
                this.setActive(Math.max(0, this.active - 8), true);
                break;
            case 'Enter':
                e.preventDefault();
                this.activate(this.active);
                break;
        }
    }

    /** Remember the entry, close, then run it — after the dialog has let go of focus, so an
     *  entry that opens another dialog or arms a tool is not fighting this one's close. */
    private activate(i: number): void {
        const row = this.rows[i];
        if (!row) return;
        const { item } = row.hit;
        if (item.id !== SYMBOL_ROW_ID) {
            this.recent = withRecent(this.recent, item.id);
            saveRecent(this.storage, this.storageKey, this.recent);
        }
        if (item.checked) {
            // A switch runs while the palette is still up, redraws, and closes a beat later.
            try {
                item.run();
            } catch (err) {
                console.warn(`quick search entry "${item.id}" failed:`, err);
            }
            this.syncSwitches();
            this.cancelClose();
            this.closeTimer = setTimeout(() => {
                this.closeTimer = null;
                if (!this.destroyed) this.dialog.hide();
            }, SWITCH_CLOSE_DELAY_MS);
            return;
        }
        this.close();
        setTimeout(() => {
            if (this.destroyed) return;
            try {
                item.run();
            } catch (err) {
                console.warn(`quick search entry "${item.id}" failed:`, err);
            }
        }, 0);
    }
}

/** A switch row's state: the ARIA value and the knob. */
function paintSwitch(row: HTMLElement, on: boolean): void {
    row.setAttribute('aria-checked', String(on));
    row.querySelector('.qs-switch')?.toggleAttribute('data-on', on);
}

/** `text` into `el`, the `ranges` wrapped for the highlight. */
function appendHighlighted(el: HTMLElement, text: string, ranges: readonly QuickSearchRange[]): void {
    const doc = el.ownerDocument;
    let at = 0;
    for (const [start, end] of ranges) {
        if (start > at) el.appendChild(doc.createTextNode(text.slice(at, start)));
        const mark = doc.createElement('span');
        mark.className = 'qs-hl';
        mark.textContent = text.slice(start, end);
        el.appendChild(mark);
        at = end;
    }
    if (at < text.length) el.appendChild(doc.createTextNode(text.slice(at)));
}

let idCounter = 0;
function nextId(): number {
    idCounter += 1;
    return idCounter;
}

function safeLocalStorage(): Storage | null {
    try {
        return typeof localStorage === 'undefined' ? null : localStorage;
    } catch {
        return null; // access itself can throw (blocked third-party storage)
    }
}
