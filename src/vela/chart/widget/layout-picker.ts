// Layout picker — the topbar's LAYOUT SETUP dropdown, in two columns. Left: a bounded 4×4
// grid canvas (hover previews the full rows×cols rectangle from the top-left, the
// table-insert idiom; a click applies it) over the uneven presets, drawn as blocks. Right:
// the workspace SYNC switches, which flip in place. An info icon beside each heading explains it.
//
// The panel is a lightweight anchored popover (outside-pointerdown + Escape dismiss)
// rather than a kit Menu: it mixes a canvas and switch rows, which is beyond the menu
// machine's item model. The host element provides the theme tokens (the panel portals
// inside it, same as the menu positioner).
import { msg } from '../core/i18n/message';
import { textOf } from '../core/i18n/text';
import type { Translator } from '../core/i18n/types';
import { PANEL_ICONS } from '../core/drawings/icons';
import { injectChromeStyles } from '../ui/chromeStyles';
import { Tooltip } from '@luxalgo/vela-ui/tooltip';
import { announceSurface } from '@luxalgo/vela-ui/surface-events';
import { holdForExit, type SurfaceExit } from '@luxalgo/vela-ui/surface-exit';
import { css } from '@luxalgo/vela-ui/css';
import { t } from '@luxalgo/vela-ui/t';

const TEXT = {
    layout: msg('widget.layoutPicker.layout', 'Layout'),
    sync: msg('widget.layoutPicker.sync', 'Sync in layout'),
    gridHint: msg('widget.layoutPicker.gridHint', 'Click a square to apply that columns × rows layout.'),
    presetHint: msg('widget.layoutPicker.presetHint', 'Click a shape under the grid for charts of different sizes.'),
    gridSize: msg('widget.layoutPicker.gridSize', '{cols} × {rows}'),
};

const STYLE_ID = 'widget-layout-picker-v17';
// One monochrome selection language across the panel: lit squares, the current preset and
// sync ON switches all speak --selected-*.
const CSS = css`@layer chrome {

.lp-layer { position: absolute; z-index: ${t.z.menu}; }
.lp {
    box-sizing: border-box;
    overflow-y: auto;
    background: ${t.surface};
    color: ${t.fg};
    border: 1px solid ${t.border.strong};
    border-radius: 6px;
    box-shadow: ${t.shadow};
    padding: 12px;
    font-size: 13px;
    user-select: none;
    transform-origin: top;
    animation: lp-in ${t.dur.fast} ${t.ease};
}
@keyframes lp-in {
    from { opacity: 0; transform: translateY(-4px) scale(0.98); }
    to { opacity: 1; transform: translateY(0) scale(1); }
}
.lp-cols { display: flex; align-items: stretch; gap: 14px; }
.lp-vsep { width: 1px; flex: none; background: ${t.border.faint}; }
.lp-heading {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 10px;
    font-weight: 600;
    letter-spacing: 1.2px;
    text-transform: uppercase;
    color: ${t.fg.faint};
    margin-bottom: 10px;
}
/* Info icon (Lucide info, circle included): hover or focus it for what the column does. */
.lp-badge {
    all: unset;
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: none;
    width: 14px;
    height: 14px;
    border-radius: 50%;
    color: ${t.fg.muted};
    cursor: help;
    transition: color ${t.dur.fast} ${t.ease};
}
.lp-badge svg { display: block; width: 14px; height: 14px; }
.lp-badge:hover, .lp-badge:focus-visible { color: ${t.fg.bright}; }
.lp-tip { display: flex; flex-direction: column; gap: 6px; max-width: 250px; white-space: normal; }
.lp-tip b { font-weight: 600; }
.lp-layout { width: 132px; display: flex; flex-direction: column; align-items: center; }
.lp-layout > .lp-heading { align-self: stretch; }
.lp-grid { display: grid; grid-template-columns: repeat(4, 24px); grid-auto-rows: 24px; gap: 4px; }
.lp-sq {
    all: unset;
    box-sizing: border-box;
    border-radius: ${t.radius.sm};
    background: ${t.hover};
    border: 1px solid ${t.border.faint};
    cursor: pointer;
    transition: background ${t.dur.fast} ${t.ease}, border-color ${t.dur.fast} ${t.ease};
}
.lp-sq:hover { background: ${t.hover.strong}; border-color: ${t.border.strong}; }
/* Selected/previewed squares — the shared monochrome selection chip. */
.lp-sq[data-on='1'] { background: ${t.selected.bg}; border-color: ${t.selected.bg}; }
/* Uneven presets: each button draws its charts as blocks. */
.lp-presets {
    display: grid;
    grid-template-columns: repeat(3, 36px);
    justify-content: center;
    align-self: stretch;
    gap: 2px;
    margin-top: 10px;
    padding-top: 8px;
    border-top: 1px solid ${t.border.faint};
}
.lp-preset { all: unset; box-sizing: border-box; display: grid; place-items: center; height: 30px; border-radius: ${t.radius.sm}; cursor: pointer; }
.lp-shape { --lp-gap: 2px; position: relative; width: 28px; height: 22px; }
.lp-block {
    position: absolute;
    box-sizing: border-box;
    border-radius: 2px;
    background: ${t.hover};
    border: 1px solid ${t.border.strong};
    transition: background ${t.dur.fast} ${t.ease}, border-color ${t.dur.fast} ${t.ease};
}
.lp-preset:hover .lp-block { background: ${t.hover.strong}; border-color: ${t.fg.muted}; }
.lp-preset[aria-pressed='true'] .lp-block { background: ${t.selected.bg}; border-color: ${t.selected.bg}; }
.lp-sq:focus-visible, .lp-preset:focus-visible, .lp-sync-row:focus-visible { outline: 2px solid ${t.fg.muted}; outline-offset: 1px; }
.lp-sync-row:focus-visible { outline-offset: -2px; }
.lp-sync { display: flex; flex-direction: column; gap: 4px; min-width: 126px; }
/* The rows' hover wash reaches past the heading's edge, so labels line up under it. */
.lp-sync-row { all: unset; box-sizing: border-box; display: flex; align-items: center; gap: 14px; margin: 0 -8px; padding: 6px 8px; border-radius: 6px; cursor: pointer; white-space: nowrap; }
.lp-sync-row:hover { background: ${t.hover}; }
/* Toggle pill — same control language as the menu's switch rows, monochrome ON state. */
.lp-switch {
    position: relative;
    flex: none;
    margin-inline-start: auto;
    width: 34px;
    height: 18px;
    border-radius: 9px;
    background: ${t.hover};
    border: 1px solid ${t.border.soft};
    transition: background 0.16s ease, border-color 0.16s ease;
}
.lp-switch::after {
    content: '';
    position: absolute;
    top: 2px;
    inset-inline-start: 2px;
    width: 12px;
    height: 12px;
    border-radius: 50%;
    background: ${t.fg.muted};
    transition: transform 0.16s ease, background 0.16s ease;
}
.lp-switch.on { background: ${t.selected.bg}; border-color: ${t.selected.bg}; }
.lp-switch.on::after { transform: translateX(16px); background: ${t.selected.fg}; }

}`;

/** The picker canvas is a fixed 4×4 — 16 cells, the workspace pool capacity. */
const GRID = 4;

/** The current layout's footprint on the canvas (mirrors the workspace's LayoutShape). */
export type LayoutPickerShape = { rows: number; cols: number };

/** One chart of a preset's drawing, in fractions of the whole. */
export interface LayoutPickerBlock {
    x: number;
    y: number;
    w: number;
    h: number;
}

/** A layout the canvas cannot express, offered as a drawing of its charts. */
export interface LayoutPickerPreset {
    id: string;
    label: string;
    blocks: LayoutPickerBlock[];
    checked: boolean;
}

/** One SYNC switch; `hint` says what it links. */
export interface LayoutPickerSync {
    id: string;
    label: string;
    hint: string;
    checked: boolean;
}

/** Build the bare 4×4 canvas (16 squares, row-major). Interaction wiring stays with the
 *  caller — the desktop popover adds hover previews, the mobile drawer taps to apply. */
export function layoutGridCanvas(doc: Document, onSelect: (rows: number, cols: number) => void, i18n?: Translator | null): { el: HTMLElement; squares: HTMLButtonElement[] } {
    injectChromeStyles(STYLE_ID, CSS, doc);
    const el = doc.createElement('div');
    el.className = 'lp-grid';
    const squares: HTMLButtonElement[] = [];
    for (let r = 0; r < GRID; r += 1) {
        for (let c = 0; c < GRID; c += 1) {
            const sq = doc.createElement('button');
            sq.className = 'lp-sq';
            sq.dataset.r = String(r);
            sq.dataset.c = String(c);
            sq.setAttribute('aria-label', textOf(i18n, TEXT.gridSize, { cols: c + 1, rows: r + 1 }));
            sq.addEventListener('click', () => onSelect(r + 1, c + 1));
            squares.push(sq);
            el.appendChild(sq);
        }
    }
    return { el, squares };
}

/** Light the `shape` rectangle from the top-left (null = nothing lit). */
export function paintLayoutGrid(squares: readonly HTMLButtonElement[], shape: LayoutPickerShape | null): void {
    for (const sq of squares) {
        const on = shape !== null && Number(sq.dataset.r) < shape.rows && Number(sq.dataset.c) < shape.cols;
        if (on) sq.dataset.on = '1';
        else delete sq.dataset.on;
    }
}

/** The preset buttons, shared by the desktop popover and the mobile drawer. */
export function layoutPresetsEl(doc: Document, presets: readonly LayoutPickerPreset[], onSelect: (id: string) => void): HTMLElement {
    injectChromeStyles(STYLE_ID, CSS, doc);
    const el = doc.createElement('div');
    el.className = 'lp-presets';
    for (const preset of presets) {
        const b = doc.createElement('button');
        b.className = 'lp-preset';
        b.title = preset.label;
        b.setAttribute('aria-label', preset.label);
        b.setAttribute('aria-pressed', String(preset.checked));
        b.addEventListener('click', () => onSelect(preset.id));
        const shape = doc.createElement('span');
        shape.className = 'lp-shape';
        // Every block gives up one gap, on a box one gap larger than the drawing: the blocks
        // end flush with its edges.
        const at = (f: number): string => `calc(${f} * (100% + var(--lp-gap)))`;
        const size = (f: number): string => `calc(${f} * (100% + var(--lp-gap)) - var(--lp-gap))`;
        for (const { x, y, w, h } of preset.blocks) {
            const block = doc.createElement('span');
            block.className = 'lp-block';
            Object.assign(block.style, { left: at(x), top: at(y), width: size(w), height: size(h) });
            shape.appendChild(block);
        }
        b.appendChild(shape);
        el.appendChild(b);
    }
    return el;
}

export interface LayoutPickerOptions {
    /** Topbar button that toggles the panel. */
    trigger: HTMLElement;
    /** Positioning/theming host (the widget root — the panel portals inside it). */
    host: HTMLElement;
    /** Current layout's canvas shape (null = one the canvas cannot express). */
    shape: () => LayoutPickerShape | null;
    /** Layouts the canvas cannot express (re-read on every open). */
    presets: () => LayoutPickerPreset[];
    onSelectGrid: (rows: number, cols: number) => void;
    onSelectPreset: (id: string) => void;
    /** SYNC switch rows (re-read on every open and after every toggle). */
    syncs: () => LayoutPickerSync[];
    onToggleSync: (id: string) => void;
    /** The shell's translator. Absent: English. */
    i18n?: Translator;
}

export class LayoutPicker {
    private readonly opts: LayoutPickerOptions;
    private readonly doc: Document;
    private readonly layer: HTMLElement;
    /** The picker card inside the layer — the element open/close are announced on. */
    private readonly panel: HTMLElement;
    private readonly layoutEl: HTMLElement;
    private readonly syncEl: HTMLElement;
    private readonly layoutHelp: { el: HTMLElement; text: HTMLElement; tip: Tooltip };
    private readonly syncHelp: { el: HTMLElement; text: HTMLElement; tip: Tooltip };

    private isOpen = false;
    /** The card's exit animation after a close; a reopen cancels it. */
    private exit: SurfaceExit | null = null;

    private readonly onDocPointerDown = (e: PointerEvent): void => {
        const t = e.target as Node | null;
        if (t && (this.layer.contains(t) || this.opts.trigger.contains(t))) return;
        this.close();
    };
    private readonly onDocKeydown = (e: KeyboardEvent): void => {
        if (e.key === 'Escape') this.close();
    };

    constructor(opts: LayoutPickerOptions) {
        this.opts = opts;
        this.doc = opts.host.ownerDocument;
        injectChromeStyles(STYLE_ID, CSS, this.doc);
        const doc = this.doc;

        this.layer = doc.createElement('div');
        this.layer.className = 'ui-layer lp-layer';
        this.layer.style.display = 'none';
        this.panel = doc.createElement('div');
        this.panel.className = 'lp';
        this.layer.appendChild(this.panel);

        const cols = doc.createElement('div');
        cols.className = 'lp-cols';
        this.layoutEl = doc.createElement('div');
        this.layoutEl.className = 'lp-layout';
        const vsep = doc.createElement('div');
        vsep.className = 'lp-vsep';
        this.syncEl = doc.createElement('div');
        this.syncEl.className = 'lp-sync';
        cols.append(this.layoutEl, vsep, this.syncEl);
        this.panel.appendChild(cols);
        this.layoutHelp = this.heading();
        this.syncHelp = this.heading();

        opts.trigger.addEventListener('click', () => this.toggle());
        opts.trigger.setAttribute('aria-haspopup', 'true');
        opts.trigger.setAttribute('aria-expanded', 'false');
        opts.host.appendChild(this.layer);
    }

    toggle(): void {
        if (this.isOpen) this.close();
        else this.open();
    }

    open(): void {
        if (this.isOpen) return;
        this.isOpen = true;
        this.exit?.cancel();
        this.exit = null;
        this.refresh();
        this.layer.style.display = '';
        this.position();
        this.opts.trigger.setAttribute('aria-expanded', 'true');
        this.doc.addEventListener('pointerdown', this.onDocPointerDown, true);
        this.doc.addEventListener('keydown', this.onDocKeydown, true);
        announceSurface(this.panel, true, 'popover', this.opts.trigger);
    }

    close(): void {
        if (!this.isOpen) return;
        this.isOpen = false;
        // Still showing — the close bubbles before the layer hides.
        announceSurface(this.panel, false, 'popover', this.opts.trigger);
        this.exit = holdForExit(this.panel, () => {
            this.exit = null;
            if (!this.isOpen) this.layer.style.display = 'none';
        });
        this.opts.trigger.setAttribute('aria-expanded', 'false');
        this.doc.removeEventListener('pointerdown', this.onDocPointerDown, true);
        this.doc.removeEventListener('keydown', this.onDocKeydown, true);
    }

    /** Re-read the layouts, the switches and the language (no-op while closed — `open` re-reads). */
    refresh(): void {
        if (!this.isOpen) return;
        this.renderLayouts();
        this.renderSyncs();
    }

    destroy(): void {
        this.close();
        this.exit?.finish();
        this.layoutHelp.tip.destroy();
        this.syncHelp.tip.destroy();
        this.layer.remove();
    }

    // ── internals ──
    /** A column heading with its "?" badge; the render passes fill in the text. */
    private heading(): { el: HTMLElement; text: HTMLElement; tip: Tooltip } {
        const doc = this.doc;
        const el = doc.createElement('div');
        el.className = 'lp-heading';
        const text = doc.createElement('span');
        const badge = doc.createElement('button');
        badge.className = 'lp-badge';
        badge.innerHTML = PANEL_ICONS.info;
        el.append(text, badge);
        // To the left: the switches the copy explains stay readable beside it.
        return { el, text, tip: new Tooltip(badge, { host: this.opts.host, side: 'left', align: 'start', content: '' }) };
    }

    /** Help copy, one paragraph per entry; a `term` leads its paragraph in bold. */
    private tipNode(entries: ReadonlyArray<{ term?: string; text: string }>): HTMLElement {
        const tip = this.doc.createElement('div');
        tip.className = 'lp-tip';
        for (const { term, text } of entries) {
            const p = this.doc.createElement('div');
            if (term) {
                const b = this.doc.createElement('b');
                b.textContent = term;
                p.append(b, ' — ');
            }
            p.append(text);
            tip.appendChild(p);
        }
        return tip;
    }

    private renderLayouts(): void {
        const { i18n, shape, presets, onSelectGrid, onSelectPreset } = this.opts;
        this.layoutHelp.text.textContent = textOf(i18n, TEXT.layout);
        this.layoutHelp.tip.setContent(this.tipNode([{ text: textOf(i18n, TEXT.gridHint) }, { text: textOf(i18n, TEXT.presetHint) }]));
        const { el: grid, squares } = layoutGridCanvas(
            this.doc,
            (rows, cols) => {
                this.close();
                onSelectGrid(rows, cols);
            },
            i18n,
        );
        const current = shape();
        paintLayoutGrid(squares, current);
        // Pointer or keyboard, the square under it previews its rectangle.
        const preview = (e: Event): void => {
            const sq = (e.target as Element | null)?.closest?.<HTMLElement>('.lp-sq');
            if (sq) paintLayoutGrid(squares, { rows: Number(sq.dataset.r) + 1, cols: Number(sq.dataset.c) + 1 });
        };
        const restore = (): void => paintLayoutGrid(squares, current);
        grid.addEventListener('pointerover', preview);
        grid.addEventListener('pointerleave', restore);
        grid.addEventListener('focusin', preview);
        grid.addEventListener('focusout', restore);
        const presetsEl = layoutPresetsEl(this.doc, presets(), (id) => {
            this.close();
            onSelectPreset(id);
        });
        this.layoutEl.replaceChildren(this.layoutHelp.el, grid, presetsEl);
    }

    private renderSyncs(): void {
        const doc = this.doc;
        const focused = (doc.activeElement as HTMLElement | null)?.dataset?.sync;
        const syncs = this.opts.syncs();
        this.syncHelp.text.textContent = textOf(this.opts.i18n, TEXT.sync);
        this.syncHelp.tip.setContent(this.tipNode(syncs.map((s) => ({ term: s.label, text: s.hint }))));
        this.syncEl.replaceChildren(this.syncHelp.el);
        for (const s of syncs) {
            const row = doc.createElement('button');
            row.className = 'lp-sync-row';
            row.dataset.sync = s.id;
            const pill = doc.createElement('span');
            pill.className = 'lp-switch' + (s.checked ? ' on' : '');
            pill.setAttribute('aria-hidden', 'true');
            row.setAttribute('role', 'switch');
            row.setAttribute('aria-checked', String(s.checked));
            row.setAttribute('aria-description', s.hint);
            row.append(s.label, pill);
            // Switches stay open — flip, see, flip again.
            row.addEventListener('click', () => this.opts.onToggleSync(s.id));
            this.syncEl.appendChild(row);
            if (s.id === focused) row.focus();
        }
    }

    /** Anchor under the trigger, clamped to the host's right edge and scrolling past its foot. */
    private position(): void {
        const hostRect = this.opts.host.getBoundingClientRect();
        const trigRect = this.opts.trigger.getBoundingClientRect();
        let left = trigRect.left - hostRect.left;
        // The kit menus' positioning gutter, so every topbar dropdown clears the bar alike.
        const top = trigRect.bottom - hostRect.top + 8;
        this.panel.style.maxHeight = `${hostRect.height - top - 8}px`;
        const width = this.layer.offsetWidth;
        if (left + width > hostRect.width - 8) left = Math.max(8, hostRect.width - 8 - width);
        this.layer.style.left = `${left}px`;
        this.layer.style.top = `${top}px`;
    }
}
