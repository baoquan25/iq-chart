// The SIDEBAR — the shell's right-edge toolbar, the counterpart of the topbar, the bottom bar
// and the drawing toolbar on the fourth side. It hosts the side-panel toggles (the dock
// drives it through {@link PanelChrome}, as it drives the topbar) and the actions plugins
// register with `target: 'sidebar'`, laid out by the host's `sidebar` composition. Desktop
// only: on the mobile layout the panels keep their menu rows and the actions join them.
import { Tooltip } from '@luxalgo/vela-ui/tooltip';
import { iconEl } from '@luxalgo/vela-ui/icons';
import { injectChromeStyles } from '../ui/chromeStyles';
import { msg } from '../core/i18n/message';
import { textOf } from '../core/i18n/text';
import type { MessageLike, Translator } from '../core/i18n/types';
import type { PanelChrome } from './panel-dock';
import { widgetActions, type SidebarControl, type SidePanelButton, type WidgetActionDescriptor, type WidgetContext } from './contributions';
import { composeSidebar, SIDEBAR_ALERTS, type SidebarComposition } from './sidebar-composition';
import { css } from '@luxalgo/vela-ui/css';
import { t } from '@luxalgo/vela-ui/t';

const TEXT = {
    sidebar: msg('sidebar.label', 'Sidebar'),
} as const;

export const SIDEBAR_WIDTH_PX = 50;

const STYLE_ID = 'sidebar';
const CSS = css`@layer chrome {

.sidebar {
    order: 1;
    width: ${SIDEBAR_WIDTH_PX}px;
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 12px;
    /* Paddings and gaps here give the buttons the drawing toolbar's rhythm: 38px apart, 51px across a separator. */
    padding: 11px 0;
    border-inline-start: 1px solid ${t.border.soft};
    color: ${t.fg.muted};
    overflow-y: auto;
    overflow-x: hidden;
    scrollbar-width: none;
    user-select: none;
}
.sidebar::-webkit-scrollbar { display: none; }
[data-layout='mobile'] .sidebar { display: none; }
.sidebar-section, .sidebar-group { display: flex; flex-direction: column; align-items: center; gap: 4px; }
.sidebar-section { gap: 8px; }
.sidebar-sep { width: 25px; height: 1px; background: ${t.border}; }
.sidebar-btn {
    all: unset;
    box-sizing: border-box;
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 34px;
    height: 34px;
    border-radius: 6px;
    cursor: pointer;
    color: ${t.fg.muted};
    /* Icons draw at 1em: the drawing toolbar's 28px. */
    font-size: 28px;
    transition: background ${t.dur.fast} ease, color ${t.dur.fast} ease, transform ${t.dur.fast} ease;
}
/* The drawing toolbar's glyphs show about 22px on their longer side. The built-in icons fill
   their box less, so they take a bigger one to show as large. */
.sidebar-btn[data-id='objects'] { font-size: 32.4px; }
.sidebar-btn[data-id='${SIDEBAR_ALERTS}'] { font-size: 35.2px; }
/* A 1.2px line on screen, like the topbar's, whatever grid the icon is drawn on. */
.sidebar-btn svg * { vector-effect: non-scaling-stroke; }
.sidebar-btn svg[stroke], .sidebar-btn svg :is([stroke], [stroke-width]) { stroke-width: 1.2px; }
/* One ink for the whole icon: the object tree's lower layers are drawn faded. */
.sidebar-btn svg [opacity] { opacity: 1; }
/* Hover, press and focus as on the drawing toolbar: the glyph grows and darkens a hair, the
   button sinks while pressed. */
.sidebar-btn svg { transition: transform ${t.dur.fast} ease, filter ${t.dur.fast} ease; }
.sidebar-btn:hover { background: ${t.hover}; color: ${t.fg.bright}; }
.sidebar-btn:hover svg { transform: scale(1.08); filter: drop-shadow(0.15px 0 0 currentColor); }
.sidebar-btn:active { transform: scale(0.92); }
/* An open panel's button is pressed like a drawing toolbar tool: the theme's inverse. */
.sidebar-btn[data-active='1'], .sidebar-btn[data-active='1']:hover { background: ${t.fg.bright}; color: ${t.bg}; }
.sidebar-btn:focus-visible { box-shadow: 0 0 0 2px color-mix(in srgb, ${t.selected.bg} 45%, transparent); }
.sidebar-badge {
    position: absolute;
    top: 1px;
    inset-inline-end: 1px;
    min-width: 13px;
    height: 13px;
    padding: 0 3px;
    box-sizing: border-box;
    border-radius: 7px;
    background: ${t.accent};
    color: ${t.fg.onFill};
    font-size: 9px;
    font-weight: 700;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    pointer-events: none;
}

}`;

export interface SidebarOptions {
    /** The host's layout of the entries (default: panels on top, the inspection panels and
     *  the actions at the bottom). */
    composition?: SidebarComposition;
    /** Where the tooltips mount (the shell root: it carries the theme tokens). */
    host: HTMLElement;
    /** The shell's translator. Absent: English. */
    i18n?: Translator;
    /** The live widget context, handed to the actions. */
    context(): WidgetContext;
    /** The shell's alerts bell, shown when the composition names `'alerts'`. */
    alerts?: { title: MessageLike; onClick(anchor: HTMLElement): void };
}

interface Entry {
    id: string;
    kind: 'panel' | 'action';
    order: number;
    title: string;
    icon: string;
    active: boolean;
    run(): void;
}

export class Sidebar implements PanelChrome {
    readonly el: HTMLElement;
    private readonly topEl: HTMLElement;
    private readonly bottomEl: HTMLElement;
    private panels: SidePanelButton[] = [];
    private onPanel: (id: string) => void = () => {};
    private readonly open = new Set<string>();
    private readonly badges = new Map<string, string>();
    /** Entries a plugin hid at runtime (`ctx.sidebar.setVisible`). */
    private readonly hidden = new Set<string>();
    private readonly buttons = new Map<string, HTMLButtonElement>();
    private tooltips: Tooltip[] = [];
    /** The shell finished building: the actions (which read the context) may show. */
    private live = false;

    constructor(private readonly opts: SidebarOptions) {
        const doc = opts.host.ownerDocument;
        injectChromeStyles(STYLE_ID, CSS, doc);
        this.el = doc.createElement('nav');
        this.el.className = 'sidebar';
        this.topEl = doc.createElement('div');
        this.topEl.className = 'sidebar-section';
        this.topEl.dataset.section = 'top';
        this.bottomEl = doc.createElement('div');
        this.bottomEl.className = 'sidebar-section';
        this.bottomEl.dataset.section = 'bottom';
        this.el.append(this.topEl, this.bottomEl);
        this.relocalize();
    }

    setPanelButtons(buttons: readonly SidePanelButton[], onClick: (id: string) => void): void {
        this.panels = [...buttons];
        this.onPanel = onClick;
        this.render();
    }

    setPanelActive(id: string, open: boolean): void {
        if (open) this.open.add(id);
        else this.open.delete(id);
        const b = this.buttons.get(id);
        if (b) this.paintActive(b, open);
    }

    setBadge(id: string, badge: string | number | null): void {
        const text = badge == null || badge === 0 || badge === '' ? null : typeof badge === 'number' && badge > 99 ? '99+' : String(badge);
        if ((this.badges.get(id) ?? null) === text) return;
        if (text === null) this.badges.delete(id);
        else this.badges.set(id, text);
        this.render();
    }

    isVisible(id: string): boolean {
        return this.buttons.has(id);
    }

    setVisible(id: string, visible: boolean): void {
        if (visible === !this.hidden.has(id)) return;
        if (visible) this.hidden.delete(id);
        else this.hidden.add(id);
        this.render();
    }

    /** The shell is built: show the actions from now on. */
    activate(): void {
        this.live = true;
        this.render();
    }

    /** Redraw from the dock's panels and the registered sidebar actions. */
    render(): void {
        for (const t of this.tooltips) t.destroy();
        this.tooltips = [];
        this.buttons.clear();
        const entries: Entry[] = [
            ...this.panels.map((p, i) => ({ id: p.id, kind: 'panel' as const, order: i, title: p.title, icon: p.icon, active: this.open.has(p.id), run: () => this.onPanel(p.id) })),
            ...(this.live ? this.actions(this.opts.context()) : []),
            ...this.alertsEntry(),
        ];
        const layout = composeSidebar(
            entries.filter((e) => !this.hidden.has(e.id)),
            this.opts.composition,
        );
        this.topEl.replaceChildren(...this.groups(layout.top));
        this.bottomEl.replaceChildren(...this.groups(layout.bottom));
    }

    relocalize(): void {
        this.el.setAttribute('aria-label', this.t(TEXT.sidebar));
        this.render();
    }

    destroy(): void {
        for (const t of this.tooltips) t.destroy();
        this.tooltips = [];
        this.el.remove();
    }

    /** The bell never joins the `'actions'` flow slot: it shows only where the host placed it. */
    private alertsEntry(): Entry[] {
        const { alerts, composition } = this.opts;
        if (!alerts || ![...(composition?.top ?? []), ...(composition?.bottom ?? [])].includes(SIDEBAR_ALERTS)) return [];
        return [{ id: SIDEBAR_ALERTS, kind: 'action', order: 0, title: this.t(alerts.title), icon: 'bell', active: false, run: () => alerts.onClick(this.buttons.get(SIDEBAR_ALERTS)!) }];
    }

    private actions(ctx: WidgetContext): Entry[] {
        const out: Entry[] = [];
        // `widgetActions` is the registry's order; the index keeps it as the flow order.
        for (const [i, a] of sidebarActions(ctx).entries()) {
            out.push({
                id: a.id,
                kind: 'action',
                order: i,
                title: this.t(a.label),
                icon: a.icon ?? 'kebab',
                active: safe(() => a.active?.(ctx) ?? false),
                run: () => {
                    a.run(this.opts.context());
                    this.render();
                },
            });
        }
        return out;
    }

    private groups(groups: Entry[][]): HTMLElement[] {
        const doc = this.el.ownerDocument;
        const out: HTMLElement[] = [];
        groups.forEach((g, i) => {
            if (i > 0) {
                const sep = doc.createElement('div');
                sep.className = 'sidebar-sep';
                sep.setAttribute('role', 'separator');
                out.push(sep);
            }
            const group = doc.createElement('div');
            group.className = 'sidebar-group';
            group.append(...g.map((e) => this.button(e)));
            out.push(group);
        });
        return out;
    }

    private button(e: Entry): HTMLButtonElement {
        const doc = this.el.ownerDocument;
        const b = doc.createElement('button');
        b.type = 'button';
        b.className = 'sidebar-btn';
        b.dataset.id = e.id;
        b.dataset.kind = e.kind;
        // The same hooks as the topbar's and the mobile bar's buttons: a plugin anchors its
        // popover to `[data-action-id="<its id>"]`.
        if (e.kind === 'action') b.dataset.actionId = e.id;
        else b.dataset.panelId = e.id;
        b.setAttribute('aria-label', e.title);
        b.appendChild(iconEl(e.icon, doc));
        const badge = this.badges.get(e.id);
        if (badge) {
            const span = doc.createElement('span');
            span.className = 'sidebar-badge';
            span.textContent = badge;
            b.appendChild(span);
        }
        this.paintActive(b, e.active);
        b.addEventListener('click', () => e.run());
        this.tooltips.push(new Tooltip(b, { content: e.title, side: 'left', triggerId: `sidebar-${e.id}`, host: this.opts.host }));
        this.buttons.set(e.id, b);
        return b;
    }

    private paintActive(b: HTMLButtonElement, on: boolean): void {
        b.dataset.active = on ? '1' : '';
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
    }

    private t(m: MessageLike): string {
        return textOf(this.opts.i18n ?? null, m);
    }
}

/** `ctx.sidebar` over a shell's sidebar, if it has one (read at call time). */
export function sidebarControl(get: () => Sidebar | null): SidebarControl {
    return {
        get enabled() {
            return get() !== null;
        },
        setBadge: (id, badge) => get()?.setBadge(id, badge),
        refresh: () => get()?.render(),
        isVisible: (id) => get()?.isVisible(id) ?? false,
        setVisible: (id, visible) => get()?.setVisible(id, visible),
    };
}

/** The actions contributed to the sidebar, `when`-filtered. */
export function sidebarActions(ctx: WidgetContext): WidgetActionDescriptor[] {
    return widgetActions('sidebar', ctx);
}

function safe(fn: () => boolean): boolean {
    try {
        return fn();
    } catch {
        return false;
    }
}
