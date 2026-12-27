// Indicator picker — a dialog over the widget's indicator manifest: clicking an entry adds it
// to the current chart. A side column switches the list between the starred entries, the live
// instances on the chart (removable there) and the built-in library. In the mobile layout the
// same content sits in a bottom sheet, the side column turned into a row of tabs.
import { msg } from '../core/i18n/message';
import { textOf } from '../core/i18n/text';
import type { MessageArgs, MessageLike, Translator } from '../core/i18n/types';
import { Dialog } from '@luxalgo/vela-ui/dialog';
import { Drawer } from '@luxalgo/vela-ui/drawer';
import { injectChromeStyles } from '../ui/chromeStyles';
import { iconEl } from '@luxalgo/vela-ui/icons';
import { css } from '@luxalgo/vela-ui/css';
import { t } from '@luxalgo/vela-ui/t';

export interface IndicatorRow {
    /** The name the picker shows, in the shell's language. */
    name: string;
    /** The compact name (`EMA`), shown beside {@link name} in the picker. */
    shortTitle?: string;
    /** Other names search matches: the English name when {@link name} is a translation, and
     *  the short title (`RSI`) in both languages. A reader of any language still finds an
     *  indicator by the names its literature uses. */
    aliases?: readonly string[];
    language?: string;
    category?: string;
    /** Core-computed (native) indicator — accent styling + 'native' routing. */
    native?: boolean;
    /** Native type id (routing key for add/remove). */
    nativeType?: string;
    /** Beta badge (native catalog flag). */
    beta?: boolean;
}

const TEXT = {
    title: msg('widget.indicatorPicker.title', 'Indicators'),
    close: msg('ui.dialog.close', 'Close'),
    search: msg('widget.indicatorPicker.search', 'Search…'),
    beta: msg('widget.indicatorPicker.beta', 'beta'),
    onChart: msg('widget.indicatorPicker.onChart', 'On chart'),
    general: msg('widget.indicatorPicker.general', 'General'),
    noMatch: msg('widget.indicatorPicker.noMatch', 'No indicators match.'),
    empty: msg('widget.indicatorPicker.empty', 'No indicators in the manifest.'),
    personal: msg('widget.indicatorPicker.personal', 'Personal'),
    favorites: msg('widget.indicatorPicker.favorites', 'Favorites'),
    builtIn: msg('widget.indicatorPicker.builtIn', 'Built-in'),
    basic: msg('widget.indicatorPicker.basic', 'Basic'),
    addFavorite: msg('widget.indicatorPicker.addFavorite', 'Add to favorites'),
    removeFavorite: msg('widget.indicatorPicker.removeFavorite', 'Remove from favorites'),
    noFavorites: msg('widget.indicatorPicker.noFavorites', 'No favorites yet. Star an indicator to keep it here.'),
    noneOnChart: msg('widget.indicatorPicker.noneOnChart', 'No indicators on the chart.'),
    remove: msg('widget.objectTree.remove', 'Remove'),
};

/** The category of a row that declares none (an identity: the heading shows {@link TEXT.general}). */
const GENERAL = 'General';

type Section = 'favorites' | 'onChart' | 'basic';

/** The side column, top to bottom. */
const NAV: ReadonlyArray<{ heading: MessageLike; items: ReadonlyArray<{ id: Section; label: MessageLike; icon: string }> }> = [
    { heading: TEXT.builtIn, items: [{ id: 'basic', label: TEXT.basic, icon: 'indicators' }] },
    {
        heading: TEXT.personal,
        items: [
            { id: 'favorites', label: TEXT.favorites, icon: 'star' },
            { id: 'onChart', label: TEXT.onChart, icon: 'style-candles' },
        ],
    },
];

/** The stored identity of a starred row: a native by its type id, a script by its name. */
const favoriteKey = (r: IndicatorRow): string => (r.native ? `native:${r.nativeType}` : `script:${r.name}`);

const STYLE_ID = 'widget-indpicker';
const CSS = css`@layer chrome {

/* Header: the same type and height as the chart settings card. */
.ip-dialog [data-slot='dialog-header'] { min-height: 60px; padding-inline: 24px 16px; border-bottom: 1px solid ${t.border}; }
.ip-dialog [data-slot='dialog-title'] { font-size: 17px; line-height: 24px; font-weight: 600; letter-spacing: -0.01em; }
.ip-dialog [data-slot='dialog-close'] { width: 32px; height: 32px; color: ${t.fg.muted}; }

.ip-head { display: flex; flex: none; align-items: center; gap: ${t.space[2]}; margin-bottom: ${t.space[2]}; }
/* The sheet's own header: the dialog brings one of its own. */
.ip-bar { display: none; flex: none; align-items: center; gap: ${t.space[2]}; padding: 0 8px 8px 16px; }
.ip-bartitle { flex: 1; min-width: 0; color: ${t.fg}; font-size: 18px; font-weight: 700; line-height: 24px; }
.ip-close { all: unset; box-sizing: border-box; display: flex; flex: none; align-items: center; justify-content: center; width: 40px; height: 40px; border-radius: 10px; cursor: pointer; color: ${t.fg}; font-size: 22px; }
.ip-searchrow {
    display: flex;
    flex: 1;
    min-width: 0;
    align-items: center;
    gap: 8px;
    height: 40px;
    padding: 0 12px;
    background: ${t.surface.elev};
    border: 1px solid ${t.border};
    border-radius: 6px;
}
.ip-searchrow:focus-within { border-color: ${t.border.strong}; }
.ip-searchrow .icon { color: ${t.fg.muted}; }
.ip-search { flex: 1; min-width: 0; background: transparent; color: ${t.fg}; border: none; font-size: 14px; outline: none; }
.ip-dialog { width: min(680px, 92vw); max-width: min(680px, 92vw); }
.ip-main { display: flex; gap: ${t.space[3]}; height: 50vh; }
.ip-nav { flex: none; width: 180px; overflow: auto; }
.ip-navhead {
    color: ${t.fg.muted};
    font-size: 11px;
    text-transform: uppercase;
    letter-spacing: 0.07em;
    padding: 10px 10px 4px;
}
.ip-navitem {
    all: unset;
    box-sizing: border-box;
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    padding: 8px 10px;
    border-radius: 6px;
    cursor: pointer;
    color: ${t.fg};
    font-size: 14px;
}
/* The glyphs come on different grids; one box keeps the labels in line. */
.ip-navitem .icon, .ip-navitem .icon svg { flex: none; width: 20px; height: 20px; }
/* Their ink differs inside that box (16x12, 14x14 and 9x14px): fit the other two to the star's. */
.ip-navitem[data-section='basic'] .icon svg { transform: scale(0.9, 1.1); }
.ip-navitem[data-section='basic'] .icon svg path { stroke-width: 0.95; }
.ip-navitem[data-section='onChart'] .icon svg { transform: scale(1.6, 0.98); }
/* Its two candles, pulled together: the first two paths draw the right one, the rest the left. */
.ip-navitem[data-section='onChart'] .icon svg path:nth-child(-n+2) { transform: translateX(-0.75px); }
.ip-navitem[data-section='onChart'] .icon svg path:nth-child(n+3) { transform: translateX(0.75px); }
.ip-navitem:hover { background: ${t.hover}; }
.ip-navitem:focus-visible { outline: 2px solid ${t.accent}; }
.ip-navitem[aria-pressed='true'] { background: ${t.hover}; font-weight: 600; }
.ip-list { flex: 1; min-width: 0; overflow: auto; }
.ip-count { display: none; }
/* Mobile (bottom sheet): header, search and tabs stay put, the list scrolls under them. The
   drawer's own title is there for assistive technology only; .ip-bar is the visible one. */
.ip-sheet { height: 93%; max-height: 93%; border-radius: 16px 16px 0 0; }
.ip-sheet [data-slot='drawer-title'] { position: absolute; width: 1px; height: 1px; padding: 0; overflow: hidden; clip-path: inset(50%); }
.ip-sheet [data-slot='drawer-body'] { display: flex; flex-direction: column; overflow: hidden; padding: 0 0 env(safe-area-inset-bottom, 0px); }
.ip-sheet .ip-bar { display: flex; }
.ip-sheet .ip-head { margin: 0; padding: 0 12px 12px; border-bottom: 1px solid ${t.border}; }
.ip-sheet .ip-searchrow { height: 44px; border-color: transparent; border-radius: 10px; }
.ip-sheet .ip-search { font-size: 16px; }
.ip-sheet .ip-main { flex: 1; flex-direction: column; gap: 0; height: auto; min-height: 0; }
.ip-sheet .ip-nav { display: flex; width: auto; gap: 4px; padding: 8px 12px; overflow: auto hidden; scrollbar-width: none; touch-action: pan-x; }
.ip-sheet .ip-nav::-webkit-scrollbar { display: none; }
.ip-sheet .ip-navhead { display: none; }
.ip-sheet .ip-navitem { flex: none; width: auto; gap: 8px; padding: 10px 14px; border-radius: 10px; color: ${t.fg.muted}; font-size: 15px; }
.ip-sheet .ip-navitem[aria-pressed='true'] { color: ${t.fg}; }
.ip-sheet .ip-count:not(:empty) { display: inline; font-size: 12px; font-weight: 400; color: ${t.fg.muted}; }
.ip-sheet .ip-list { padding: 0 8px 8px; }
.ip-sheet .ip-row { padding: 12px 8px; }
.ip-group {
    color: ${t.fg.muted};
    font-size: 12px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.07em;
    padding: 10px 4px 4px;
    border-bottom: 1px solid ${t.border};
    margin-bottom: 2px;
}
.ip-row {
    display: flex;
    align-items: center;
    gap: ${t.space[2]};
    padding: 8px;
    border-radius: ${t.radius.sm};
    cursor: pointer;
}
.ip-row:hover { background: ${t.hover}; }
/* An on-chart row only offers its trash button: clicking the row itself does nothing. */
.ip-row[data-instance] { cursor: default; }
.ip-trash {
    all: unset;
    box-sizing: border-box;
    display: flex;
    flex: none;
    cursor: pointer;
    color: ${t.fg};
    padding: 2px;
    border-radius: ${t.radius.sm};
    opacity: 0;
}
.ip-trash svg { display: block; width: 18px; height: 18px; }
.ip-trash:hover { color: ${t.down}; }
.ip-row:hover .ip-trash, .ip-trash:focus-visible { opacity: 1; }
[data-layout='mobile'] .ip-trash { opacity: 1; }
.ip-name { flex: 1; min-width: 0; font-weight: 400; color: ${t.fg}; font-size: 14px; }
.ip-short { margin-left: 6px; color: ${t.fg.muted}; font-size: 12px; }
.ip-onchart { flex: none; color: ${t.fg.muted}; font-size: 12px; }
.ip-badge {
    flex: none;
    padding: 1px 7px;
    border-radius: ${t.radius.sm};
    background: ${t.surface.elev};
    border: 1px solid ${t.border};
    color: ${t.accent};
    font-size: 9px;
    font-weight: 400;
    letter-spacing: 0.06em;
    text-transform: uppercase;
}
.ip-star {
    all: unset;
    box-sizing: border-box;
    display: flex;
    flex: none;
    cursor: pointer;
    color: ${t.fg};
    padding: 2px;
    border-radius: ${t.radius.sm};
    opacity: 0;
}
/* The star keeps its space and shows on row hover; a set one stays. Touch has no hover. */
.ip-row:hover .ip-star, .ip-star:focus-visible, .ip-star[aria-pressed='true'] { opacity: 1; }
[data-layout='mobile'] .ip-star { opacity: 1; }
.ip-empty { padding: ${t.space[3]}; color: ${t.fg.muted}; text-align: center; }

}`;

export interface IndicatorPickerOptions {
    /** The manifest library — clicking a row ADDS an instance (repeatable). */
    library: () => readonly IndicatorRow[];
    /** The live instances on the chart — listed under "On chart", where the trash removes one;
     *  their library rows read "On chart". */
    onChart: () => readonly IndicatorRow[];
    onAdd: (libraryIndex: number) => void;
    onRemove: (instanceIndex: number) => void;
    /** The starred library entries, as the keys {@link onFavorite} reported. */
    favorites: () => readonly string[];
    onFavorite: (key: string, on: boolean) => void;
    onOpenChange?: (open: boolean) => void;
    host?: HTMLElement;
    /** The shell's translator. Absent: English. */
    i18n?: Translator;
}

export class IndicatorPicker {
    private readonly dialog: Dialog;
    private readonly drawer: Drawer;
    /** Search, tabs and list: moved into whichever surface the layout calls for. */
    private readonly content: HTMLElement;
    private readonly sheetTitle: HTMLElement;
    private readonly sheetClose: HTMLElement;
    private readonly list: HTMLElement;
    private readonly search: HTMLInputElement;
    private readonly nav: HTMLElement;
    /** The side column's selection; kept while the dialog is closed. */
    private section: Section = 'basic';
    private readonly opts: IndicatorPickerOptions;
    private isOpen = false;

    constructor(opts: IndicatorPickerOptions) {
        this.opts = opts;
        const doc = (opts.host ?? document.body).ownerDocument;
        injectChromeStyles(STYLE_ID, CSS, doc);
        this.search = doc.createElement('input');
        this.search.className = 'ip-search';
        this.search.placeholder = this.t(TEXT.search);
        this.search.spellcheck = false;
        this.search.addEventListener('input', () => this.refresh());
        const searchRow = doc.createElement('div');
        searchRow.className = 'ip-searchrow';
        searchRow.append(iconEl('search', doc), this.search);
        const close = doc.createElement('button');
        close.type = 'button';
        close.className = 'ip-close';
        close.appendChild(iconEl('close', doc));
        close.addEventListener('click', () => this.close());
        const head = doc.createElement('div');
        head.className = 'ip-head';
        head.append(searchRow);
        this.sheetClose = close;
        this.sheetTitle = doc.createElement('span');
        this.sheetTitle.className = 'ip-bartitle';
        this.sheetTitle.setAttribute('aria-hidden', 'true'); // the drawer's title already names the sheet
        const bar = doc.createElement('div');
        bar.className = 'ip-bar';
        bar.append(this.sheetTitle, close);
        this.list = doc.createElement('div');
        this.list.className = 'ip-list';
        this.nav = doc.createElement('nav');
        this.nav.className = 'ip-nav';
        this.nav.addEventListener('click', (e) => {
            const item = (e.target as HTMLElement).closest<HTMLElement>('.ip-navitem');
            if (!item) return;
            this.section = item.dataset.section as Section;
            this.renderNav();
            this.refresh();
            this.list.scrollTop = 0;
        });
        const main = doc.createElement('div');
        main.className = 'ip-main';
        main.append(this.nav, this.list);
        this.content = doc.createElement('div');
        this.content.style.display = 'contents';
        this.content.append(bar, head, main);
        const onOpenChange = (open: boolean): void => {
            this.isOpen = open;
            if (open) {
                this.search.value = '';
                this.relabel();
                this.refresh();
                // Desktop only: focusing the search on a touch device would pop the
                // on-screen keyboard over the just-opened sheet.
                if (!this.search.closest('[data-layout="mobile"]')) setTimeout(() => this.search.focus(), 0);
            }
            opts.onOpenChange?.(open);
        };
        this.drawer = new Drawer({ host: opts.host, onOpenChange });
        this.drawer.body.parentElement!.classList.add('ip-sheet');
        this.dialog = new Dialog({
            title: this.t(TEXT.title),
            ...(opts.i18n ? { i18n: opts.i18n } : {}),
            host: opts.host,
            draggable: true,
            className: 'ip-dialog',
            closeOnInteractOutside: true,
            // The picker adds/removes indicators live — keep the chart undimmed behind it.
            onOpenChange,
        });
        this.list.addEventListener('click', (e) => {
            const star = (e.target as HTMLElement).closest<HTMLElement>('.ip-star');
            const trash = (e.target as HTMLElement).closest<HTMLElement>('.ip-trash');
            const row = (e.target as HTMLElement).closest<HTMLElement>('.ip-row');
            if (!row) return;
            if (star) {
                this.opts.onFavorite(star.dataset.key!, star.getAttribute('aria-pressed') !== 'true');
            } else if (trash) {
                this.opts.onRemove(Number(row.dataset.instance));
            } else if (row.dataset.library !== undefined) {
                this.opts.onAdd(Number(row.dataset.library));
            }
            this.refresh();
        });
    }

    open(): void {
        const mobile = this.dialog.positioner.closest('[data-layout="mobile"]') !== null;
        (mobile ? this.drawer.body : this.dialog.body).append(this.content);
        if (mobile) this.drawer.show();
        else this.dialog.show();
    }

    /** The dialog's fixed text in the shell's language, re-read on every open. */
    relabel(): void {
        this.dialog.titleEl.textContent = this.t(TEXT.title);
        this.sheetTitle.textContent = this.t(TEXT.title);
        this.drawer.setTitle(this.sheetTitle.textContent);
        this.sheetClose.setAttribute('aria-label', this.t(TEXT.close));
        this.dialog.setI18n(this.opts.i18n ?? null);
        this.search.placeholder = this.t(TEXT.search);
        this.renderNav();
    }

    private renderNav(): void {
        const doc = this.nav.ownerDocument;
        this.nav.replaceChildren();
        for (const { heading, items } of NAV) {
            const head = doc.createElement('div');
            head.className = 'ip-navhead';
            head.textContent = this.t(heading);
            this.nav.append(head);
            for (const { id, label, icon } of items) {
                const item = doc.createElement('button');
                item.type = 'button';
                item.className = 'ip-navitem';
                item.dataset.section = id;
                item.setAttribute('aria-pressed', String(id === this.section));
                const text = doc.createElement('span');
                text.textContent = this.t(label);
                const count = doc.createElement('span');
                count.className = 'ip-count';
                item.append(iconEl(icon, doc), text, count);
                this.nav.append(item);
            }
        }
    }

    private t(text: MessageLike, values?: MessageArgs): string {
        return textOf(this.opts.i18n, text, values);
    }

    /** Re-render the lists if the dialog is open (async catalog updates land late). */
    sync(): void {
        if (this.isOpen) this.refresh();
    }

    close(): void {
        this.dialog.hide();
        this.drawer.hide();
    }

    destroy(): void {
        this.dialog.destroy();
        this.drawer.destroy();
    }

    /** The tab badges (mobile): how many entries a tab holds, blank for none. */
    private setCount(section: Section, count: number): void {
        const badge = this.nav.querySelector(`[data-section='${section}'] .ip-count`);
        if (badge) badge.textContent = count ? String(count) : '';
    }

    private refresh(): void {
        const doc = this.list.ownerDocument;
        const raw = this.search.value.trim();
        const locale = this.opts.i18n?.locale;
        const lower = (s: string): string => {
            try {
                return s.toLocaleLowerCase(locale);
            } catch {
                return s.toLowerCase();
            }
        };
        // A row matches by its shown name or by any of its aliases. Text folds by the reader's
        // casing rules and by the default ones, so a Latin name typed under Turkish rules
        // (where `I` lowers to `ı`) still matches.
        const q = lower(raw);
        const qPlain = raw.toLowerCase();
        const library = this.opts.library();
        const instances = this.opts.onChart();
        const present = new Set(instances.map(favoriteKey));
        const starred = new Set(this.opts.favorites());
        const favoritesOnly = this.section === 'favorites';
        this.setCount('favorites', library.filter((r) => starred.has(favoriteKey(r))).length);
        this.setCount('onChart', instances.length);
        this.list.replaceChildren();
        const match = (r: IndicatorRow): boolean =>
            !raw || [r.name, ...(r.aliases ?? [])].some((n) => lower(n).includes(q) || n.toLowerCase().includes(qPlain));

        /** A row with the indicator's names and badges; the caller appends its controls. */
        const baseRow = (r: IndicatorRow): HTMLElement => {
            const row = doc.createElement('div');
            row.className = 'ip-row';
            if (r.native) row.dataset.native = '1';
            const name = doc.createElement('span');
            name.className = 'ip-name';
            name.textContent = r.name;
            if (r.shortTitle && r.shortTitle !== r.name) {
                const short = doc.createElement('span');
                short.className = 'ip-short';
                short.textContent = r.shortTitle;
                name.appendChild(short);
            }
            row.appendChild(name);
            if (r.beta) {
                const beta = doc.createElement('span');
                beta.className = 'ip-badge';
                beta.textContent = this.t(TEXT.beta);
                row.appendChild(beta);
            }
            return row;
        };

        const libraryRow = (r: IndicatorRow, index: number): HTMLElement => {
            const key = favoriteKey(r);
            const row = baseRow(r);
            row.dataset.library = String(index);
            if (present.has(key)) {
                const tag = doc.createElement('span');
                tag.className = 'ip-onchart';
                tag.textContent = this.t(TEXT.onChart);
                row.appendChild(tag);
            }
            const on = starred.has(key);
            const star = doc.createElement('button');
            star.type = 'button';
            star.className = 'ip-star';
            star.dataset.key = key;
            star.setAttribute('aria-pressed', String(on));
            star.title = this.t(on ? TEXT.removeFavorite : TEXT.addFavorite);
            star.setAttribute('aria-label', star.title);
            star.appendChild(iconEl(on ? 'star-filled' : 'star', doc));
            row.appendChild(star);
            return row;
        };

        const emptyNote = (text: MessageLike): void => {
            const empty = doc.createElement('div');
            empty.className = 'ip-empty';
            empty.textContent = this.t(text);
            this.list.appendChild(empty);
        };

        // Every live instance (the same indicator may be listed several times).
        if (this.section === 'onChart') {
            instances.forEach((r, i) => {
                if (!match(r)) return;
                const row = baseRow(r);
                row.dataset.instance = String(i);
                if (!r.native && r.language) {
                    const badge = doc.createElement('span');
                    badge.className = 'ip-badge';
                    badge.textContent = r.language;
                    row.appendChild(badge);
                }
                const trash = doc.createElement('button');
                trash.type = 'button';
                trash.className = 'ip-trash';
                trash.title = this.t(TEXT.remove);
                trash.setAttribute('aria-label', trash.title);
                trash.appendChild(iconEl('trash', doc));
                row.appendChild(trash);
                this.list.appendChild(row);
            });
            if (!this.list.childElementCount) emptyNote(instances.length ? TEXT.noMatch : TEXT.noneOnChart);
            return;
        }

        // The library, grouped by category — clicking ADDS an instance (repeatable). Natives
        // need no heading (the side column already says "Built-in"); script rows without a
        // category join "General", which the picker names in the shell's language.
        const byCat = new Map<string, Array<readonly [IndicatorRow, number]>>();
        library.forEach((r, i) => {
            if (!match(r) || (favoritesOnly && !starred.has(favoriteKey(r)))) return;
            const cat = r.native ? '' : (r.category ?? GENERAL);
            const bucket = byCat.get(cat) ?? [];
            bucket.push([r, i] as const);
            byCat.set(cat, bucket);
        });
        for (const [cat, bucket] of byCat) {
            if (cat) {
                const title = doc.createElement('div');
                title.className = 'ip-group';
                title.textContent = cat === GENERAL ? this.t(TEXT.general) : cat;
                this.list.appendChild(title);
            }
            for (const [r, i] of bucket) this.list.appendChild(libraryRow(r, i));
        }
        if (byCat.size === 0) {
            const noFavorites = favoritesOnly && !library.some((r) => starred.has(favoriteKey(r)));
            emptyNote(!library.length ? TEXT.empty : noFavorites ? TEXT.noFavorites : TEXT.noMatch);
        }
    }
}
