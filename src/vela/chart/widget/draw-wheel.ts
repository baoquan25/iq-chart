// Draw wheel — hold Alt over the shell and a radial menu of drawing tools opens around the
// pointer. Move toward a tool, then release Alt (or click) to arm it; releasing in the
// centre, Esc, a right-click or leaving the window cancels. Any other key pressed while Alt
// is held is a chord (Alt+T, Alt+H, …), so the wheel steps aside and the keymap gets it.
// Widget chrome only: what is armed, and how, is the host's (`DrawWheelDeps`).
import { getDrawingType, type DrawingTypeKey } from '../core/drawings';
import { WHEEL_ICONS } from '../core/drawings/icons';
import { msg } from '../core/i18n/message';
import type { MessageLike, Translator } from '../core/i18n/types';
import { injectChromeStyles } from '../ui/chromeStyles';
import { isEditableTarget } from '../ui/keymap';
import { css } from '@luxalgo/vela-ui/css';
import { t } from '@luxalgo/vela-ui/t';

const TEXT = {
    cursor: msg('drawing.toolbar.cursor', 'Cursor'),
    alt: msg('ui.keys.alt', 'Alt'),
    releaseToArm: msg('widget.drawWheel.releaseToArm', 'Release to arm'),
    moveToChoose: msg('widget.drawWheel.moveToChoose', 'Move to choose'),
    draw: msg('widget.drawWheel.draw', 'Draw'),
};

/** The slices, clockwise from the top. `null` is the cursor: it disarms. */
const TOOLS: ReadonlyArray<{ type: DrawingTypeKey | null; icon: string }> = [
    { type: 'trendline', icon: WHEEL_ICONS.trendline },
    { type: 'hline', icon: WHEEL_ICONS.hline },
    { type: 'vline', icon: WHEEL_ICONS.vline },
    { type: 'ray', icon: WHEEL_ICONS.ray },
    { type: 'box', icon: WHEEL_ICONS.box },
    { type: null, icon: WHEEL_ICONS.cursor },
    { type: 'freehand', icon: WHEEL_ICONS.freehand },
    { type: 'text', icon: WHEEL_ICONS.text },
    { type: 'fibretracement', icon: WHEEL_ICONS.fibretracement },
    { type: 'parallelchannel', icon: WHEEL_ICONS.parallelchannel },
];

/** The shapes inside an icon's `<svg>` tag: the wheel is one svg, and its CSS sets their colors. */
const shapesOf = (svg: string): string => svg.replace(/^<svg[^>]*>|<\/svg>$/g, '');

const SIZE = 460; // svg box
const C = SIZE / 2; // its centre
const R_CENTER = 58; // centre disc
const R_INNER = 122; // the slices start here
const R_OUTER = 212; // and end here
const DEAD_ZONE = 34; // px from the centre where nothing is chosen
const OPEN_DELAY = 140; // ms Alt is held before the wheel shows, so a quick chord never flashes it
const EDGE_MARGIN = 8; // px kept between the wheel and the window's edge
const STEP = 360 / TOOLS.length;
const LABEL_MAX = 84; // widest line in a slice
const LABEL_SIZE = 11.5;
const TITLE_MAX = 100; // widest line in the centre disc
const TITLE_SIZE = 12.5;
const SVG_NS = 'http://www.w3.org/2000/svg';

const STYLE_ID = 'widget-draw-wheel';
const CSS = css`@layer chrome {

.drawwheel { position: fixed; inset: 0; z-index: ${t.z.popover}; cursor: default; user-select: none; -webkit-user-select: none; }
.drawwheel[hidden] { display: none; }
.drawwheel-dial {
    position: absolute;
    width: ${SIZE}px;
    height: ${SIZE}px;
    margin: -${C}px 0 0 -${C}px;
    transform: scale(0.86);
    opacity: 0;
    transition: transform 0.14s cubic-bezier(0.2, 0.9, 0.3, 1.2), opacity 0.12s ease;
    font-family: ${t.font};
}
.drawwheel[data-open] .drawwheel-dial { transform: scale(1); opacity: 1; }
.drawwheel-dial svg { display: block; overflow: visible; filter: drop-shadow(0 2px 6px rgba(0, 0, 0, 0.3)); }
.drawwheel-ring { fill: none; stroke: ${t.border.strong}; stroke-width: 1; }
.drawwheel-center { fill: ${t.bg}; stroke: ${t.fg.muted}; stroke-width: 1.5; }
.drawwheel-item { --slice: ${t.bg}; --ink: ${t.fg}; }
.drawwheel-item[data-active] { --slice: color-mix(in srgb, ${t.fg} 20%, ${t.bg}); }
.drawwheel-item[data-hover] { --slice: ${t.selected.bg}; --ink: ${t.selected.fg}; }
.drawwheel-slice { fill: var(--slice); stroke: ${t.border.strong}; stroke-width: 1; transition: fill 0.1s ease; }
.drawwheel-icon { fill: none; stroke: var(--ink); stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
.drawwheel-icon circle { fill: var(--ink); stroke: none; }
.drawwheel-item text { fill: var(--ink); font-size: ${LABEL_SIZE}px; text-anchor: middle; }
.drawwheel-item[data-active] text,
.drawwheel-item[data-hover] text { font-weight: 600; }
.drawwheel-badge rect { fill: none; stroke: ${t.fg.muted}; stroke-width: 1; }
.drawwheel-badge text { fill: ${t.fg.muted}; font-size: 8.5px; font-weight: 700; letter-spacing: 0.5px; text-anchor: middle; text-transform: uppercase; }
.drawwheel-title { fill: ${t.fg}; font-size: ${TITLE_SIZE}px; font-weight: 600; text-anchor: middle; }
.drawwheel-hint { fill: ${t.fg.muted}; font-size: 9px; text-anchor: middle; }

}`;

/** The slice under a pointer `dx`,`dy` px from the wheel's centre, or -1 in the dead zone. */
export function wheelSliceAt(dx: number, dy: number): number {
    if (Math.hypot(dx, dy) < DEAD_ZONE) return -1;
    const angle = (Math.atan2(dx, -dy) * 180) / Math.PI; // 0 = up, clockwise
    return Math.floor(((angle + 360 + STEP / 2) % 360) / STEP) % TOOLS.length;
}

function polar(r: number, deg: number): [number, number] {
    const a = (deg * Math.PI) / 180;
    return [C + r * Math.sin(a), C - r * Math.cos(a)];
}

function slicePath(a0: number, a1: number): string {
    return `M${polar(R_OUTER, a0)}A${R_OUTER},${R_OUTER} 0 0 1 ${polar(R_OUTER, a1)}L${polar(R_INNER, a1)}A${R_INNER},${R_INNER} 0 0 0 ${polar(R_INNER, a0)}Z`;
}

/** Keep the wheel inside a span of `size` px (centred when it does not fit). */
function clampCenter(at: number, size: number): number {
    const min = C + EDGE_MARGIN;
    return size < min * 2 ? size / 2 : Math.min(Math.max(at, min), size - min);
}

export interface DrawWheelDeps {
    /** The shell's root: the wheel renders in it, and only opens with the pointer over it. */
    root: HTMLElement;
    i18n: Translator;
    /** Asked as Alt goes down: false leaves the key alone. */
    enabled: () => boolean;
    /** The armed tool, `null` for the plain cursor, `undefined` in a mode the wheel has no slice for. */
    current: () => DrawingTypeKey | null | undefined;
    /** A slice was chosen (`null` = the cursor). */
    onPick: (type: DrawingTypeKey | null) => void;
    /** The wheel is about to cover the chart. */
    onOpen?: () => void;
    /** Another key joined Alt while the wheel was open: the chord is about to reach the keymap. */
    onChord?: () => void;
}

interface WheelItem {
    type: DrawingTypeKey | null;
    el: SVGElement;
    icon: SVGElement;
    label: SVGTextElement;
    x: number;
    y: number;
}

export class DrawWheel {
    private readonly win: Window;
    private readonly overlay: HTMLElement;
    private readonly dial: HTMLElement;
    private readonly items: WheelItem[];
    private readonly badge: SVGTextElement;
    private readonly title: SVGTextElement;
    private readonly hint: SVGTextElement;
    // Last pointer state, window coordinates.
    private x = 0;
    private y = 0;
    private overRoot = false;
    private pressed = false;
    /** The wheel's centre, window coordinates. */
    private cx = 0;
    private cy = 0;
    /** Alt is down and still means the wheel (a chord, Esc or a click ends that). */
    private armed = false;
    /** The Alt press was taken from the browser, so its release is too (it would focus the menu bar). */
    private heldAlt = false;
    private openTimer: ReturnType<typeof setTimeout> | null = null;
    private isOpen = false;
    private hover = -1;

    constructor(private readonly deps: DrawWheelDeps) {
        const doc = deps.root.ownerDocument;
        this.win = doc.defaultView ?? window;
        injectChromeStyles(STYLE_ID, CSS, doc);

        this.overlay = doc.createElement('div');
        this.overlay.className = 'drawwheel';
        this.overlay.hidden = true;
        this.overlay.setAttribute('aria-hidden', 'true'); // pointer-only: the toolbar is the accessible route
        this.dial = doc.createElement('div');
        this.dial.className = 'drawwheel-dial';
        this.overlay.appendChild(this.dial);

        const svg = this.svg('svg', { width: SIZE, height: SIZE, viewBox: `0 0 ${SIZE} ${SIZE}` }, this.dial);
        this.items = TOOLS.map(({ type, icon }, i) => {
            const mid = i * STEP;
            const [x, y] = polar((R_INNER + R_OUTER) / 2, mid);
            const el = this.svg('g', { class: 'drawwheel-item' }, svg);
            this.svg('path', { class: 'drawwheel-slice', d: slicePath(mid - STEP / 2, mid + STEP / 2) }, el);
            const glyph = this.svg('g', { class: 'drawwheel-icon' }, el);
            glyph.innerHTML = shapesOf(icon);
            return { type, el, icon: glyph, label: this.svg('text', { x }, el), x, y };
        });
        this.svg('circle', { class: 'drawwheel-ring', cx: C, cy: C, r: R_INNER - 1 }, svg);
        this.svg('circle', { class: 'drawwheel-center', cx: C, cy: C, r: R_CENTER }, svg);
        const badge = this.svg('g', { class: 'drawwheel-badge' }, svg);
        this.svg('rect', { x: C - 14, y: C - 33, width: 28, height: 15, rx: 3 }, badge);
        this.badge = this.svg('text', { x: C, y: C - 22.5 }, badge);
        this.title = this.svg('text', { class: 'drawwheel-title', x: C }, svg);
        this.hint = this.svg('text', { class: 'drawwheel-hint', x: C }, svg);
        deps.root.appendChild(this.overlay);

        this.overlay.addEventListener('mousedown', this.onOverlayDown);
        this.overlay.addEventListener('contextmenu', this.onOverlayContext);
        // Window capture: Alt works without the chart holding the focus, and the wheel sees
        // a chord before the keymap does.
        this.win.addEventListener('keydown', this.onKeyDown, true);
        this.win.addEventListener('keyup', this.onKeyUp, true);
        for (const type of ['pointermove', 'pointerdown', 'pointerup'] as const) this.win.addEventListener(type, this.onPointer, true);
        this.win.addEventListener('blur', this.cancel);
        this.win.addEventListener('resize', this.cancel);
    }

    destroy(): void {
        this.cancel();
        this.win.removeEventListener('keydown', this.onKeyDown, true);
        this.win.removeEventListener('keyup', this.onKeyUp, true);
        for (const type of ['pointermove', 'pointerdown', 'pointerup'] as const) this.win.removeEventListener(type, this.onPointer, true);
        this.win.removeEventListener('blur', this.cancel);
        this.win.removeEventListener('resize', this.cancel);
        this.overlay.remove();
    }

    private svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>, parent: Element): SVGElementTagNameMap[K] {
        const el = this.deps.root.ownerDocument.createElementNS(SVG_NS, tag);
        for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, String(value));
        parent.appendChild(el);
        return el;
    }

    private t(text: MessageLike): string {
        return this.deps.i18n.t(text);
    }

    private labelOf(type: DrawingTypeKey | null): string {
        return type === null ? this.t(TEXT.cursor) : (getDrawingType(type, this.deps.i18n)?.label ?? type);
    }

    // ── input ───────────────────────────────────────────────────
    private readonly onPointer = (e: PointerEvent): void => {
        if (e.pointerType === 'touch') return;
        this.x = e.clientX;
        this.y = e.clientY;
        this.overRoot = e.composedPath().includes(this.deps.root);
        this.pressed = e.buttons !== 0;
        if (this.isOpen) this.updateHover();
        else if (this.pressed) this.disarm(); // Alt+press is a gesture of its own, not the wheel
    };

    private readonly onKeyDown = (e: KeyboardEvent): void => {
        if (e.key === 'Alt') {
            if (e.repeat) {
                if (this.heldAlt) e.preventDefault();
                return;
            }
            if (e.ctrlKey || e.metaKey || e.shiftKey || !this.overRoot || this.pressed || isEditableTarget(e) || !this.deps.enabled()) return;
            e.preventDefault();
            this.heldAlt = true;
            this.disarm(); // a release the window never saw may have left a timer behind
            this.armed = true;
            this.openTimer = setTimeout(() => this.open(), OPEN_DELAY);
            return;
        }
        if (!this.armed) return;
        const wasOpen = this.isOpen;
        this.cancel();
        if (!wasOpen) return;
        if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
        } else this.deps.onChord?.();
    };

    private readonly onKeyUp = (e: KeyboardEvent): void => {
        if (e.key !== 'Alt') return;
        if (this.heldAlt) e.preventDefault();
        this.heldAlt = false;
        this.commit();
    };

    private readonly onOverlayDown = (e: MouseEvent): void => {
        e.preventDefault(); // the chart keeps the focus
        if (e.button === 0) this.commit();
        else if (e.button === 1) this.cancel();
        // The right button cancels on `contextmenu`: closing here would hand that event to the chart.
    };

    private readonly onOverlayContext = (e: MouseEvent): void => {
        e.preventDefault();
        e.stopPropagation();
        this.cancel();
    };

    // ── open / close ────────────────────────────────────────────
    private open(): void {
        this.openTimer = null;
        if (!this.armed || this.isOpen) return;
        this.deps.onOpen?.();
        this.isOpen = true;
        this.overlay.hidden = false; // shown before anything is measured
        // Placed against the overlay's own box: a transformed ancestor moves what `fixed` means.
        const box = this.overlay.getBoundingClientRect();
        const left = clampCenter(this.x - box.left, box.width);
        const top = clampCenter(this.y - box.top, box.height);
        this.cx = box.left + left;
        this.cy = box.top + top;
        this.dial.style.left = `${left}px`;
        this.dial.style.top = `${top}px`;

        const current = this.deps.current();
        this.badge.textContent = this.t(TEXT.alt);
        for (const item of this.items) {
            item.el.toggleAttribute('data-active', item.type === current);
            item.label.style.fontWeight = '600'; // measured at the wider, highlighted weight
            const lines = this.wrapInto(item.label, this.labelOf(item.type), item.x, LABEL_MAX, LABEL_SIZE);
            item.label.style.fontWeight = '';
            const shift = (lines - 1) * -6; // icon + text stay centred in the slice
            item.label.setAttribute('y', String(item.y + 15 + shift));
            item.icon.setAttribute('transform', `translate(${item.x - 9},${item.y - 21 + shift}) scale(.75)`);
        }
        // Nothing is chosen until the pointer moves, even where the window's edge pushed the
        // wheel off it and it already rests on a slice: letting go of Alt there picks nothing.
        this.renderCenter();
        this.win.requestAnimationFrame(() => {
            if (this.isOpen) this.overlay.setAttribute('data-open', '');
        });
    }

    /** Alt no longer means the wheel; a pending open is dropped. */
    private disarm(): void {
        this.armed = false;
        if (this.openTimer !== null) clearTimeout(this.openTimer);
        this.openTimer = null;
    }

    private readonly cancel = (): void => {
        this.disarm();
        if (!this.isOpen) return;
        this.isOpen = false;
        this.setHover(-1);
        this.overlay.removeAttribute('data-open');
        this.overlay.hidden = true;
    };

    /** Close, arming the slice under the pointer if there is one. */
    private commit(): void {
        const chosen = this.isOpen ? this.items[this.hover] : undefined;
        this.cancel();
        if (chosen) this.deps.onPick(chosen.type);
    }

    // ── rendering ───────────────────────────────────────────────
    private updateHover(): void {
        this.setHover(wheelSliceAt(this.x - this.cx, this.y - this.cy));
    }

    private setHover(index: number): void {
        if (index === this.hover) return;
        this.items[this.hover]?.el.removeAttribute('data-hover');
        this.hover = index;
        this.items[index]?.el.setAttribute('data-hover', '');
        if (this.isOpen) this.renderCenter();
    }

    /** The centre disc: the tool about to be armed, else the one armed now. */
    private renderCenter(): void {
        const hovered = this.items[this.hover];
        const type = hovered ? hovered.type : this.deps.current();
        const lines = this.wrapInto(this.title, type === undefined ? this.t(TEXT.draw) : this.labelOf(type), C, TITLE_MAX, TITLE_SIZE);
        this.title.setAttribute('y', String(C + 4 - (lines - 1) * 6));
        this.hint.setAttribute('y', String(C + 20 + (lines - 1) * 10));
        this.hint.textContent = this.t(hovered ? TEXT.releaseToArm : TEXT.moveToChoose);
    }

    /** Write `text` as one or two centred lines no wider than `maxWidth`, split at the most
     *  balanced space; a word that still does not fit shrinks. Returns the number of lines. */
    private wrapInto(el: SVGTextElement, text: string, x: number, maxWidth: number, fontSize: number): number {
        const measure = (s: string): number => {
            el.textContent = s;
            return el.getComputedTextLength();
        };
        el.style.fontSize = '';
        let lines = [text];
        let width = measure(text);
        if (width > maxWidth) {
            const words = text.split(' ');
            for (let k = 1; k < words.length; k += 1) {
                const split = [words.slice(0, k).join(' '), words.slice(k).join(' ')];
                const w = Math.max(...split.map(measure));
                if (w < width) {
                    width = w;
                    lines = split;
                }
            }
        }
        el.textContent = '';
        lines.forEach((line, i) => {
            this.svg('tspan', { x, dy: i ? '1.2em' : 0 }, el).textContent = line;
        });
        if (width > maxWidth) el.style.fontSize = `${((fontSize * maxWidth) / width).toFixed(2)}px`;
        return lines.length;
    }
}
