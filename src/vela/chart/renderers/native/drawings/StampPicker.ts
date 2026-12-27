import type { ToolGroup } from '../../../core/drawings';
import { ICON_CODES } from '../../../core/drawings/stamps/catalog';
import { stampIcon } from '../../../core/drawings/stamps/artwork';
import { msg } from '../../../core/i18n/message';
import { upperCase } from '../../../core/i18n/text';
import type { MessageLike } from '../../../core/i18n/types';
import { css } from '@luxalgo/vela-ui/css';
import { t } from '@luxalgo/vela-ui/t';

const TEXT = {
    recent: msg('drawing.stamp.recent', 'Recently used'),
    gestures: msg('drawing.stamp.icon.gestures', 'Gestures & smileys'),
    symbols: msg('drawing.stamp.icon.symbols', 'Symbols & flags'),
    nature: msg('drawing.stamp.icon.nature', 'Nature'),
    currency: msg('drawing.stamp.icon.currency', 'Currency'),
    objects: msg('drawing.stamp.icon.objects', 'Objects'),
    arrows: msg('drawing.stamp.icon.arrows', 'Arrows'),
};

interface Category {
    id: string;
    label: MessageLike;
    items: readonly string[];
}

const LABELS: Readonly<Record<string, MessageLike>> = TEXT;

function categories(): Category[] {
    return Object.entries(ICON_CODES).map(([id, items]) => ({ id, label: LABELS[id]!, items }));
}

// ── what was picked last: shared by every picker of the page, and kept across visits ──
const STORE_KEY = 'vela.drawing.stamps';
const MAX_RECENT = 18;

let recentIcons: string[] | null = null;

function recent(): string[] {
    if (recentIcons) return recentIcons;
    let list: unknown = null;
    try {
        list = (JSON.parse(localStorage.getItem(STORE_KEY) ?? 'null') as { recent?: unknown } | null)?.recent;
    } catch {
        /* no storage, or not ours: start empty */
    }
    return (recentIcons = Array.isArray(list) ? list.filter((v): v is string => typeof v === 'string').slice(0, MAX_RECENT) : []);
}

function remember(glyph: string): void {
    recentIcons = [glyph, ...recent().filter((g) => g !== glyph)].slice(0, MAX_RECENT);
    try {
        localStorage.setItem(STORE_KEY, JSON.stringify({ recent: recentIcons }));
    } catch {
        /* storage refused: remembered for this page only */
    }
}

/** Whether a group's tools are stamps alone: it opens the icon picker, not a list of tools. */
export function picksStamps(group: ToolGroup): boolean {
    return group.tools.length > 0 && !group.actions?.length && group.tools.every((tool) => tool.type === 'iconstamp');
}

export interface StampPickerOptions {
    /** The icon in use, marked in the grid. */
    selected?: string;
    t(m: MessageLike): string;
    locale?: string;
    onPick(glyph: string): void;
}

/**
 * The picker of the icon stamp: one scrolling list of titled sections. It fills the element it is put
 * in; that element sets its size.
 */
export class StampPicker {
    readonly el: HTMLDivElement;
    private readonly list = document.createElement('div');

    constructor(private readonly opts: StampPickerOptions) {
        ensureStyles();
        this.el = document.createElement('div');
        this.el.className = 'stp';
        this.list.className = 'stp-list';
        this.el.append(this.list);
        this.list.addEventListener('click', (e) => {
            const glyph = (e.target as Element).closest<HTMLElement>('[data-glyph]')?.dataset.glyph;
            if (!glyph) return;
            remember(glyph);
            this.opts.onPick(glyph);
        });
        this.render();
    }

    private render(): void {
        const { opts } = this;
        const used = recent();
        const all = categories();
        const cats: Category[] = used.length > 0 ? [{ id: 'recent', label: TEXT.recent, items: used }, ...all] : all;
        for (const cat of cats) {
            const name = opts.t(cat.label);
            const el = document.createElement('section');
            el.className = 'stp-sec';
            const title = document.createElement('div');
            title.className = 'stp-title';
            title.textContent = upperCase(name, opts.locale);
            const grid = document.createElement('div');
            grid.className = 'stp-grid';
            // Off-screen sections are not laid out; their height is known from the item count.
            el.style.containIntrinsicSize = `auto ${36 + Math.ceil(cat.items.length / 9) * 38}px`;
            for (const glyph of cat.items) grid.appendChild(this.item(glyph, cat.id !== 'recent' && glyph === opts.selected));
            el.append(title, grid);
            this.list.appendChild(el);
        }
    }

    private item(glyph: string, selected: boolean): HTMLButtonElement {
        const b = button('stp-item', glyph);
        b.dataset.glyph = glyph;
        if (selected) b.dataset.active = '1';
        paintStamp(b, glyph);
        return b;
    }
}

/** Put a stamp's icon in `el` (it takes the text color), now or once the artwork is in. */
export function paintStamp(el: HTMLElement, glyph: string): void {
    const art = stampIcon(glyph, () => {
        if (el.isConnected) paintStamp(el, glyph);
    });
    if (art) el.innerHTML = `<svg viewBox="0 0 ${art.box} ${art.box}" width="24" height="24"><path fill="currentColor"${art.evenodd ? ' fill-rule="evenodd"' : ''} d="${art.d}"/></svg>`;
    else if (art === null) el.textContent = glyph; // a plain character of an older drawing
}

function button(className: string, label: string): HTMLButtonElement {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = className;
    b.setAttribute('aria-label', label);
    return b;
}

const STYLE_ID = 'drawing-stamp-picker-styles';
function ensureStyles(): void {
    if (document.getElementById(STYLE_ID)) return;
    const s = document.createElement('style');
    s.id = STYLE_ID;
    s.textContent = css`@layer chrome {

.stp{display:flex;flex-direction:column;min-height:0;width:354px;max-width:100%;height:100%;font-family:${t.font};color:${t.fg};}
.stp button{all:unset;box-sizing:border-box;cursor:pointer;display:flex;align-items:center;justify-content:center;}
.stp button:focus-visible{box-shadow:inset 0 0 0 2px ${t.accent};}
.stp-list{flex:1 1 auto;min-height:0;overflow-y:auto;overscroll-behavior:contain;padding:0 6px 8px;}
.stp-sec{content-visibility:auto;}
.stp-title{padding:12px 12px 6px;font-size:11px;line-height:16px;letter-spacing:.4px;color:${t.fg.muted};user-select:none;}
.stp-grid{display:grid;grid-template-columns:repeat(9,38px);}
.stp .stp-item{width:38px;height:38px;border-radius:6px;color:${t.fg};}
.stp .stp-item:hover{background:${t.hover};}
.stp .stp-item[data-active='1']{background:${t.active};}
}`;
    document.head.appendChild(s);
}
