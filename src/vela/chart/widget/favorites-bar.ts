// The floating favorites bar: the starred cursor
// entries and drawing tools as one row of buttons over the charts, dragged by its grip. It is
// hidden while nothing is starred. The host says what is in it and what is armed.
import { Tooltip } from '@luxalgo/vela-ui/tooltip';
import { css } from '@luxalgo/vela-ui/css';
import { t } from '@luxalgo/vela-ui/t';
import { PANEL_ICONS } from '../core/drawings/icons';
import { injectChromeStyles } from '../ui/chromeStyles';

export interface FavoritesBarItem {
    id: string;
    label: string;
    /** Inline SVG markup. */
    icon: string;
    active: boolean;
}

export interface FavoritesBarOptions {
    onPick: (id: string) => void;
    /** The bar was dropped somewhere else (px from the host's top-left corner). */
    onMove?: (pos: { x: number; y: number }) => void;
    pos?: { x: number; y: number } | null;
}

const STYLE_ID = 'widget-favorites-bar';
const CSS = css`@layer chrome {

.favbar {
    position: absolute;
    z-index: 25;
    display: flex;
    align-items: center;
    height: 38px;
    border-radius: 6px;
    background: ${t.surface.elev};
    box-shadow: 0 2px 6px rgba(0, 0, 0, 0.6);
    color: ${t.fg};
    user-select: none;
}
.favbar[hidden], [data-layout='mobile'] .favbar { display: none; }
.favbar-grip {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 24px;
    height: 38px;
    color: ${t.border.strong};
    cursor: grab;
}
.favbar-grip:active { cursor: grabbing; }
.favbar-btn {
    all: unset;
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 38px;
    height: 38px;
    cursor: pointer;
}
.favbar-btn::before {
    content: '';
    position: absolute;
    inset: 2px;
    border-radius: 2px;
}
.favbar-btn:hover::before { background: ${t.hover}; }
.favbar-btn[data-active='1']::before { background: ${t.selected.bg}; border-radius: 6px; }
.favbar-btn[data-active='1'] { color: ${t.selected.fg}; }
.favbar-btn svg { position: relative; width: 28px; height: 28px; }

}`;

/** Where a fresh bar sits: centered, a little below the top of the charts. */
const DEFAULT_TOP = 56;

export class FavoritesBar {
    private readonly el: HTMLElement;
    private readonly row: HTMLElement;
    private tooltips: Tooltip[] = [];
    private pos: { x: number; y: number } | null;
    private items = 0;
    private shown = true;

    constructor(
        private readonly host: HTMLElement,
        private readonly opts: FavoritesBarOptions,
    ) {
        const doc = host.ownerDocument;
        injectChromeStyles(STYLE_ID, CSS, doc);
        this.pos = opts.pos ?? null;
        this.el = doc.createElement('div');
        this.el.className = 'favbar';
        this.el.hidden = true;
        const grip = doc.createElement('div');
        grip.className = 'favbar-grip';
        grip.innerHTML = PANEL_ICONS.grip;
        grip.addEventListener('pointerdown', (e) => this.drag(e));
        this.row = doc.createElement('div');
        this.row.style.display = 'flex';
        this.el.append(grip, this.row);
        host.appendChild(this.el);
    }

    setItems(items: readonly FavoritesBarItem[]): void {
        for (const tip of this.tooltips) tip.destroy();
        this.tooltips = [];
        this.row.replaceChildren();
        const doc = this.host.ownerDocument;
        for (const item of items) {
            const b = doc.createElement('button');
            b.type = 'button';
            b.className = 'favbar-btn';
            b.innerHTML = item.icon;
            b.setAttribute('aria-label', item.label);
            if (item.active) b.dataset.active = '1';
            b.addEventListener('click', () => this.opts.onPick(item.id));
            this.row.appendChild(b);
            this.tooltips.push(new Tooltip(b, { content: item.label, host: this.host }));
        }
        this.items = items.length;
        this.sync();
    }

    /** Show or hide the bar without losing what is starred (the toolbar's star button). */
    setShown(shown: boolean): void {
        this.shown = shown;
        this.sync();
    }

    private sync(): void {
        this.el.hidden = this.items === 0 || !this.shown;
        if (!this.el.hidden) this.place();
    }

    destroy(): void {
        for (const tip of this.tooltips) tip.destroy();
        this.el.remove();
    }

    /** Put the bar at its position, kept inside the host. */
    private place(): void {
        const w = this.el.offsetWidth;
        const h = this.el.offsetHeight;
        const x = this.pos?.x ?? (this.host.clientWidth - w) / 2;
        const y = this.pos?.y ?? DEFAULT_TOP;
        this.el.style.left = `${Math.round(Math.max(0, Math.min(x, this.host.clientWidth - w)))}px`;
        this.el.style.top = `${Math.round(Math.max(0, Math.min(y, this.host.clientHeight - h)))}px`;
    }

    private drag(e: PointerEvent): void {
        e.preventDefault();
        const startX = e.clientX;
        const startY = e.clientY;
        const left = this.el.offsetLeft;
        const top = this.el.offsetTop;
        const move = (ev: PointerEvent): void => {
            this.pos = { x: left + ev.clientX - startX, y: top + ev.clientY - startY };
            this.place();
        };
        const up = (): void => {
            this.host.ownerDocument.removeEventListener('pointermove', move);
            this.host.ownerDocument.removeEventListener('pointerup', up);
            this.pos = { x: this.el.offsetLeft, y: this.el.offsetTop };
            this.opts.onMove?.(this.pos);
        };
        this.host.ownerDocument.addEventListener('pointermove', move);
        this.host.ownerDocument.addEventListener('pointerup', up);
    }
}
