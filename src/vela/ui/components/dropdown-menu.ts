// DropdownMenu: MenuItemDescriptor[] projected into a floating list over Zag's menu machine
// (keyboard navigation, typeahead and dismissal belong to the machine). Items are data
// descriptors, the plugin contribution currency. An item carrying `submenu` becomes a
// trigger row owning a nested machine and list, registered as this machine's child: Zag
// drives hover intent, arrow-key traversal and the dismiss chain across levels.
import * as zagMenu from '@zag-js/menu';
import { msg } from '../lib/i18n';
import { textOf } from '../lib/i18n';
import type { Translator } from '../lib/i18n';
import { iconEl } from '../lib/icons';
import { kitTranslator } from '../lib/kit-text';
import { css, defineStyles } from '../lib/css';
import { defineComponent } from '../lib/define';
import { addSlot } from '../lib/h';
import { t } from '../lib/t';
import { announceSurface } from '../lib/surface-events';
import { holdForExit, type SurfaceExit } from '../lib/surface-exit';
import { floatingLayerHost } from '../lib/theme';
import { nextUid, normalizeProps, runMachine, spreadProps, type HandleOf } from '../lib/zag';
import { splitPlacement, zagPositioning, type PlacementProps } from '../lib/placement';

/** One menu entry. `id` is the selection value reported to `onSelect`. */
export interface MenuItemDescriptor {
    id: string;
    label: string;
    disabled?: boolean;
    /** The row's tooltip, e.g. why a disabled row is unavailable. */
    title?: string;
    /** Draw a separator line above this item. */
    separatorBefore?: boolean;
    /** Right-aligned hint (e.g. a shortcut display from KeymapManager). */
    hint?: string;
    /** A muted second line under the label — the row becomes a two-line card
     *  (title + description), with its icon drawn larger beside both. */
    description?: string;
    /** Selected state (undefined = plain item). A plain checked item renders as a
     *  highlighted row (brighter surface + bright ink) — or, in a menu built with
     *  `checkmarks`, as a leading ✓ with the row surface left free for hover. */
    checked?: boolean;
    /** Render as a SWITCH row (a right-aligned toggle pill reflecting `checked`)
     *  instead of the selected-row highlight, and keep the menu OPEN on selection —
     *  the shape for boolean settings living inside a dropdown. */
    toggle?: boolean;
    /** Icon id (see the `/ui` icon registry) rendered before the label. A level where
     *  any row has one gives its iconless rows an empty slot, so the labels align. */
    icon?: string;
    /** Favorite-star affordance at the row's right edge: `false` renders an outline
     *  star revealed on row hover, `true` a filled star that stays visible. Clicking
     *  it reports through the menu's `onFavorite` WITHOUT selecting (or closing) the
     *  row — undefined rows carry no star at all. */
    favorite?: boolean;
    /** Nested entries — the row becomes a submenu trigger opening its own list to the side.
     *  A branch is not selectable itself: `onSelect` only ever reports leaf ids. */
    submenu?: readonly MenuItemDescriptor[];
}

export interface DropdownMenuControllerOptions extends PlacementProps {
    items: readonly MenuItemDescriptor[];
    onSelect?: (id: string) => void;
    /** @deprecated Use `side` and `align`. */
    placement?: zagMenu.Props['positioning'] extends infer P | undefined ? (P extends { placement?: infer PL } ? PL : never) : never;
    onOpenChange?: (open: boolean) => void;
    /** Pin the floating list to this rect (viewport coords). Used to keep an open
     *  menu still when its trigger moves — starring a timeframe adds a chip and
     *  would otherwise drag the list with the caret. `null` falls through to the
     *  live trigger. */
    getAnchorRect?: () => { x: number; y: number; width: number; height: number } | null;
    /** Share the trigger's DOM id with other machines composed on the same element. */
    triggerId?: string;
    /** Pin the machine's own id instead of taking a fresh one. A parent registers its
     *  submenus under this key, so rebuilding a branch replaces its entry rather than
     *  piling a new one on top. */
    id?: string;
}

export type DropdownMenuService = zagMenu.Service;
export type DropdownMenuApi = zagMenu.Api;

export interface DropdownMenuController {
    machine: typeof zagMenu.machine;
    props: Partial<zagMenu.Props>;
    connect(service: DropdownMenuService): DropdownMenuApi;
}

/** Zag's menu machine with the options mapped onto it, for any view layer. */
export function dropdownMenuController(opts: DropdownMenuControllerOptions): DropdownMenuController {
    return {
        machine: zagMenu.machine,
        props: {
            id: opts.id ?? nextUid('menu'),
            ids: opts.triggerId ? { trigger: opts.triggerId } : undefined,
            positioning: {
                ...zagPositioning(opts, opts.placement ? splitPlacement(opts.placement) : { side: 'bottom', align: 'start' }),
                ...(opts.getAnchorRect ? { getAnchorRect: () => opts.getAnchorRect!() } : {}),
            },
            onSelect: (d: zagMenu.SelectionDetails) => opts.onSelect?.(d.value),
            onOpenChange: (d: zagMenu.OpenChangeDetails) => opts.onOpenChange?.(d.open),
        } satisfies Partial<zagMenu.Props>,
        connect: (service: DropdownMenuService): DropdownMenuApi => zagMenu.connect(service, normalizeProps),
    };
}

export const dropdownMenuDef = defineComponent({
    name: 'dropdown-menu',
    parts: ['content', 'item', 'icon', 'label', 'description', 'hint', 'mark', 'badge', 'star', 'switch', 'arrow', 'separator'],
    settings: { radius: '6px', 'switch-radius': '9px' },
});

const injectStyles = defineStyles(
    'ui-menu',
    css`
        @layer ui {
            [data-slot~='dropdown-menu-content'] {
                /* The list is a <ul>: without this, block rows (the separator) paint a ::marker dot. */
                list-style: none;
                margin: 0;
                background: ${t.surface};
                color: ${t.fg};
                border: 1px solid ${t.border};
                border-radius: ${dropdownMenuDef.vars.radius};
                box-shadow: ${t.shadow};
                padding: 6px 0;
                min-width: 180px;
                /* Never past the room its clipping container leaves on the side it opened on
                   (Zag measures it onto the positioner): a menu in a short chart scrolls inside
                   itself instead of overflowing the chart and scrolling the page around it. */
                max-height: min(60vh, var(--available-height, 60vh));
                overflow-y: auto;
                font-size: 14px;
                z-index: ${t.z.menu};
                outline: 2px solid transparent;

                &[data-state='open'] {
                    animation: menu-in ${t.dur.fast} ${t.ease};
                }
            }
            @keyframes menu-in {
                from {
                    opacity: 0;
                    transform: translateY(-3px);
                }
                to {
                    opacity: 1;
                    transform: translateY(0);
                }
            }
            [data-slot~='dropdown-menu-item'] {
                display: flex;
                align-items: center;
                gap: 6px;
                padding: 6px 10px 6px 8px;
                margin: 0 6px;
                border-radius: 6px;
                cursor: pointer;
                user-select: none;
                white-space: nowrap;

                &[data-highlighted] {
                    background: ${t.hover};
                }
                &[data-disabled] {
                    opacity: 0.4;
                    cursor: default;
                }
                & [data-slot~='dropdown-menu-icon'] {
                    width: 16px;
                    height: 16px;
                    font-size: 16px;
                    justify-content: center;
                    color: inherit;
                }
                & [data-slot~='dropdown-menu-label'] {
                    flex: 1 1 auto;
                }
                & [data-slot~='dropdown-menu-hint'] {
                    color: ${t.fg.faint};
                    font-size: ${t.fontSize.sm};
                }
                /* Two-line row: title over a muted description, the icon larger and top-aligned. */
                &[data-described] {
                    align-items: flex-start;
                    gap: 12px;
                    padding: 10px 14px 10px 12px;
                    white-space: normal;
                }
                &[data-described] > [data-slot~='dropdown-menu-icon'] {
                    width: 22px;
                    height: 22px;
                    font-size: 22px;
                    margin-top: 1px;
                    color: ${t.fg.muted};
                }
                &[data-described] [data-slot~='dropdown-menu-label'] {
                    display: flex;
                    flex-direction: column;
                    gap: 3px;
                    font-size: 15px;
                    color: ${t.fg.bright};
                }
                & [data-slot~='dropdown-menu-description'] {
                    font-size: ${t.fontSize.sm};
                    line-height: 1.35;
                    color: ${t.fg.muted};
                    max-width: 260px;
                }
                /* The active entry: the inverse chip (white row, dark ink).
                   After the hover rule, so a selected row stays selected while highlighted. */
                &[data-checked] {
                    background: ${t.selected.bg};
                    color: ${t.selected.fg};
                }
                /* Checkmark mode (context and action menus): every row reserves the leading
                   mark column so labels align; a checked row fills it with a ✓ and brightens
                   its ink, leaving the row surface free for the hover wash. */
                & [data-slot~='dropdown-menu-mark'] {
                    width: 14px;
                    flex: none;
                    display: inline-flex;
                    align-items: center;
                    justify-content: center;
                }
                & [data-slot~='dropdown-menu-mark'] [data-slot~='dropdown-menu-icon'] {
                    width: 14px;
                    height: 14px;
                    font-size: 14px;
                    color: ${t.fg.bright};
                }
                &[data-checkmark] {
                    color: ${t.fg.bright};
                }
                /* Badge mode: a 28px icon slot with no tile; 28px glyphs fill it, other
                   icons keep their own size and sit centered. An icon-less row of the same level keeps
                   an empty slot, so labels align. */
                & [data-slot~='dropdown-menu-badge'] {
                    width: 28px;
                    height: 28px;
                    flex: none;
                    display: inline-flex;
                    align-items: center;
                    justify-content: center;
                    color: inherit;
                }
                & [data-slot~='dropdown-menu-badge'] [data-slot~='dropdown-menu-icon']:has(svg[data-own]) {
                    width: 28px;
                    height: 28px;
                    font-size: 28px;
                }
                /* The favorite star: reserved space always (it fades in on row hover instead
                   of shifting the layout), and a starred row keeps its filled star visible. */
                & [data-slot~='dropdown-menu-star'] {
                    order: 98;
                    width: 22px;
                    height: 22px;
                    margin-block: -2px;
                    margin-inline: 0 -4px;
                    border-radius: 6px;
                    color: ${t.fg.muted};
                    opacity: 0;
                    transition:
                        opacity ${t.dur.fast} ease,
                        background ${t.dur.fast} ease,
                        color ${t.dur.fast} ease;
                }
                /* The star shows on row hover, and its own hover lights a 22px tile. */
                &[data-highlighted] [data-slot~='dropdown-menu-star'] {
                    opacity: 1;
                }
                & [data-slot~='dropdown-menu-star']:hover {
                    opacity: 1;
                    background: ${t.hover.strong};
                    color: ${t.fg};
                }
                & [data-slot~='dropdown-menu-star'][data-fav] {
                    opacity: 1;
                    color: ${t.selected.bg};
                }
                /* On the selected (white) row the star is dark and its hover tile a light gray. */
                &[data-checked] [data-slot~='dropdown-menu-star'] {
                    color: ${t.selected.fg};
                }
                &[data-checked] [data-slot~='dropdown-menu-star']:hover {
                    background: color-mix(in srgb, ${t.selected.fg} 10%, ${t.selected.bg});
                    color: ${t.selected.fg};
                }
                /* A submenu trigger row: a chevron at the end, and the row stays highlighted
                   while its own list is open, so the path you came down remains readable. */
                & [data-slot~='dropdown-menu-arrow'] {
                    order: 99;
                    margin-inline-start: auto;
                    width: 12px;
                    flex: none;
                    font-size: 11px;
                    color: ${t.fg.faint};
                }
                &[data-state='open'] {
                    background: ${t.hover};
                }
            }
            /* Framed icons: the drawing toolbar's menu look. */
            [data-slot~='dropdown-menu-content'][data-framed] {
                & [data-slot~='dropdown-menu-item'] {
                    gap: 10px;
                }
                & [data-slot~='dropdown-menu-badge'] {
                    box-sizing: border-box;
                    width: 24px;
                    height: 24px;
                    border: 1px solid ${t.border};
                    border-radius: 6px;
                    background: color-mix(in srgb, ${t.fg} 6%, transparent);
                    transition: transform ${t.dur.fast} ease;
                }
                & [data-slot~='dropdown-menu-badge']:empty {
                    border-color: transparent;
                    background: transparent;
                }
                & [data-slot~='dropdown-menu-badge'] [data-slot~='dropdown-menu-icon']:has(svg[data-own]) {
                    width: 22px;
                    height: 22px;
                    font-size: 22px;
                }
                & [data-slot~='dropdown-menu-item'][data-highlighted]:not([data-disabled]) [data-slot~='dropdown-menu-badge']:not(:empty) {
                    transform: scale(1.08);
                }
                /* The checked row fills its frame only; the row keeps the menu's ink and hover wash. */
                & [data-slot~='dropdown-menu-item'][data-checked] {
                    background: transparent;
                    color: inherit;
                }
                & [data-slot~='dropdown-menu-item'][data-checked][data-highlighted] {
                    background: ${t.hover};
                }
                & [data-slot~='dropdown-menu-item'][data-checked] [data-slot~='dropdown-menu-badge'] {
                    background: ${t.selected.bg};
                    border-color: ${t.selected.bg};
                    color: ${t.selected.fg};
                }
                & [data-slot~='dropdown-menu-item'][data-checked] [data-slot~='dropdown-menu-star']:not([data-fav]) {
                    color: ${t.fg.muted};
                }
                & [data-slot~='dropdown-menu-item'][data-checked] [data-slot~='dropdown-menu-star'][data-fav] {
                    color: ${t.selected.bg};
                }
                & [data-slot~='dropdown-menu-item'][data-checked] [data-slot~='dropdown-menu-star']:hover {
                    background: ${t.hover.strong};
                    color: ${t.fg};
                }
            }
            /* Switch rows (boolean settings in a dropdown): a toggle pill at the row's end,
               the same control language as the settings dialog's toggles. */
            [data-slot~='dropdown-menu-switch'] {
                order: 99;
                margin-inline-start: auto;
                position: relative;
                flex: none;
                width: 34px;
                height: 18px;
                border-radius: ${dropdownMenuDef.vars['switch-radius']};
                background: ${t.surface.overlay};
                border: 1px solid ${t.border.soft};
                transition:
                    background ${t.dur.med} ease,
                    border-color ${t.dur.med} ease;

                &::after {
                    content: '';
                    position: absolute;
                    top: 2px;
                    inset-inline-start: 2px;
                    width: 12px;
                    height: 12px;
                    border-radius: 50%;
                    background: ${t.fg.muted};
                    transition:
                        transform ${t.dur.med} ease,
                        background ${t.dur.med} ease;
                }
                &[data-on] {
                    background: ${t.selected.bg};
                    border-color: ${t.selected.bg};
                }
                &[data-on]::after {
                    transform: translateX(16px);
                    background: ${t.selected.fg};
                }
            }
            [data-slot~='dropdown-menu-separator'] {
                height: 1px;
                margin: 6px 0;
                background: ${t.border.strong};
            }
        }
    `,
);

/** An icon in a menu row, carrying the row icon part. */
function menuIcon(id: string, doc: Document): HTMLElement {
    const el = iconEl(id, doc);
    el.dataset.slot = dropdownMenuDef.slot('icon');
    return el;
}

const TEXT = {
    addFavorite: msg('ui.menu.addFavorite', 'Add to favorites'),
    removeFavorite: msg('ui.menu.removeFavorite', 'Remove from favorites'),
};

export type DropdownMenuProps = DropdownMenuOptions;

export interface DropdownMenuOptions extends DropdownMenuControllerOptions {
    /** Element that opens the menu on click (gets the machine's trigger props). */
    trigger?: HTMLElement;
    host?: HTMLElement;
    /** Override the root list's min-width (the stylesheet default suits full-word labels;
     *  compact lists like the timeframe dropdown pass something snug). Submenus keep the
     *  default. */
    minWidth?: string;
    /** Star-toggle reports from items carrying `favorite` (the menu stays open — starring
     *  is a side action on a row, never a selection). */
    onFavorite?: (id: string, on: boolean) => void;
    /** Mark checked items with a leading ✓ instead of the selected-row background wash —
     *  the shape for pointer-anchored action menus (right-click context menus), where a
     *  washed row reads as hover state. A level holding checkable rows reserves the mark
     *  column on all its rows so labels align; an all-action level keeps its natural left
     *  edge. Submenus inherit the mode. Dropdown menus (a trigger button opening a
     *  picker) keep the default wash. */
    checkmarks?: boolean;
    /** Give each row's icon a 28px slot (28px glyphs fill it) instead of the bare
     *  16px glyph. A
     *  level where some rows carry an icon reserves the badge column on all its rows so
     *  labels align; a level with no icon keeps its natural left edge. With `checkmarks`,
     *  the mark column leads and the badge follows. Submenus inherit the mode. */
    iconBadges?: boolean;
    /** Draw each badge as a small framed square that zooms a little on hover; a checked row fills
     *  its frame instead of the whole row. Only with `iconBadges`. */
    framedIcons?: boolean;
    /** The translator of the menu's own words (a star's name). Default: the kit build's, else English. */
    i18n?: Translator | null;
}

/** Where a menu level opens: the shadcn props, or the deprecated `placement`. */
type MenuPlacement = PlacementProps & Pick<DropdownMenuControllerOptions, 'placement'>;

interface SurfaceOptions {
    host: HTMLElement;
    placement: MenuPlacement;
    onSelect: (id: string) => void;
    onOpenChange?: (open: boolean) => void;
    trigger?: HTMLElement;
    /** A submenu's branch row — announced as its opener (it takes trigger-ITEM props, not `trigger`'s). */
    opener?: HTMLElement;
    triggerId?: string;
    id?: string;
    minWidth?: string;
    onFavorite?: (id: string, on: boolean) => void;
    checkmarks?: boolean;
    iconBadges?: boolean;
    framedIcons?: boolean;
    i18n: Translator | null;
    /** A branch's level, opened beside its row. */
    submenu?: boolean;
}

/** The rectangle a menu level is placed against. */
interface AnchorRect {
    x: number;
    y: number;
    width: number;
    height: number;
}

/** How far a row sits inside its list: the list's padding (6px) plus its border (1px). */
const ROW_INSET_PX = 7;
/** The space between a submenu and the list it opened from. */
const SUBMENU_GAP_PX = 4;

/**
 * One menu level: a Zag machine plus the floating list it projects onto. The root menu is a
 * surface and every branch spawns another, so nesting is depth-agnostic. Private — `Menu`
 * is the public face.
 */
class Surface {
    readonly list: HTMLElement;
    readonly handle: HandleOf<typeof zagMenu.machine>;
    private readonly positioner: HTMLElement;
    private readonly ctrl: DropdownMenuController;
    private readonly mid: string;
    private readonly doc: Document;
    private readonly host: HTMLElement;
    private readonly onSelect: (id: string) => void;
    private readonly onFavorite?: (id: string, on: boolean) => void;
    private readonly i18n: Translator | null;
    private readonly checkmarks: boolean;
    private readonly iconBadges: boolean;
    private readonly framedIcons: boolean;
    private items: readonly MenuItemDescriptor[] = [];
    /** Branch item id → the surface it opens. */
    private readonly subs = new Map<string, Surface>();
    /** What this level opened against, as an offset inside the host: its trigger's rect, or
     *  the point or rectangle `openAt` was given. Held in the host's space, not the
     *  viewport's, so the list keeps its place in the host: a trigger that then moves leaves
     *  it still (favorite chips shifting the caret), and a page that scrolls the host carries
     *  it along. Null on a submenu, which follows its row. */
    private pinnedAnchor: AnchorRect | null = null;
    /** The open state last announced — see {@link announce}. */
    private shown = false;
    /** The list's exit animation after a close; a reopen cancels it. */
    private exit: SurfaceExit | null = null;
    private readonly opener: HTMLElement | null;

    constructor(doc: Document, opts: SurfaceOptions) {
        this.doc = doc;
        this.host = opts.host;
        this.onSelect = opts.onSelect;
        this.onFavorite = opts.onFavorite;
        this.i18n = opts.i18n;
        this.checkmarks = opts.checkmarks === true;
        this.iconBadges = opts.iconBadges === true;
        this.framedIcons = opts.framedIcons === true;

        this.positioner = doc.createElement('div');
        this.positioner.className = 'ui-layer';
        this.list = doc.createElement('ul');
        this.list.className = 'menu';
        this.list.dataset.slot = dropdownMenuDef.slot('content');
        if (opts.framedIcons) this.list.dataset.framed = '1';
        if (opts.minWidth) this.list.style.minWidth = opts.minWidth;
        this.positioner.appendChild(this.list);
        this.host.appendChild(this.positioner);

        const trigger = opts.trigger;
        this.opener = trigger ?? opts.opener ?? null;
        this.ctrl = dropdownMenuController({
            items: [],
            id: opts.id,
            ...opts.placement,
            onSelect: (id) => this.onSelect(id),
            getAnchorRect: () => this.anchorRect(),
            onOpenChange: (open) => {
                // An anchor already there is the point this opening was asked at.
                if (!open) this.pinnedAnchor = null;
                else if (trigger && !this.pinnedAnchor) this.pin(trigger.getBoundingClientRect());
                opts.onOpenChange?.(open);
            },
            triggerId: opts.triggerId,
        });
        if (opts.submenu) {
            // Zag lays a submenu against its row, which sits inside the parent list: push it out
            // past the list's edge (on whichever side it opens) so it never covers the parent,
            // and up by the same inset so its first row lines up with the row it opened from.
            // Zag sets a submenu's gutter itself; an explicit offset outranks it.
            this.ctrl.props.positioning = {
                ...this.ctrl.props.positioning,
                offset: { mainAxis: ROW_INSET_PX + SUBMENU_GAP_PX },
                shift: -ROW_INSET_PX,
            };
        }
        this.mid = String(this.ctrl.props.id);
        if (opts.triggerId && trigger) trigger.id = opts.triggerId;
        this.handle = runMachine(this.ctrl.machine, this.ctrl.props, (service) => {
            const api = this.ctrl.connect(service);
            // Close announces while the list still shows, open once it does.
            const closing = this.shown && !api.open;
            if (closing) this.announce(false);
            if (api.open && this.exit) {
                this.exit.cancel();
                this.exit = null;
            }
            if (trigger) spreadProps(trigger, api.getTriggerProps(), this.mid);
            spreadProps(this.positioner, api.getPositionerProps(), this.mid);
            spreadProps(this.list, api.getContentProps(), this.mid);
            this.project(api);
            if (closing) this.holdExit();
            if (api.open && !this.shown) this.announce(true);
        });
    }

    /** Keep the just-closed list up through its exit animation. `spreadProps` re-applies
     *  `hidden` only when the machine's value for it changes, so the list stays shown until
     *  the exit ends — or until a reopen, which projects `hidden: false` itself. */
    private holdExit(): void {
        this.list.hidden = false;
        this.exit = holdForExit(this.list, () => {
            this.exit = null;
            if (!this.shown) this.list.hidden = true;
        });
    }

    get api(): zagMenu.Api {
        return this.ctrl.connect(this.handle.service);
    }

    /** Anchor this level to `rect`, given in viewport coordinates. */
    pin(rect: AnchorRect): void {
        const origin = this.host.getBoundingClientRect();
        this.pinnedAnchor = { x: rect.x - origin.x, y: rect.y - origin.y, width: rect.width, height: rect.height };
    }

    /** The anchor in viewport coordinates, where the host stands now. */
    anchorRect(): AnchorRect | null {
        const anchor = this.pinnedAnchor;
        if (!anchor) return null;
        const origin = this.host.getBoundingClientRect();
        return { x: origin.x + anchor.x, y: origin.y + anchor.y, width: anchor.width, height: anchor.height };
    }

    private announce(open: boolean): void {
        this.shown = open;
        announceSurface(this.list, open, 'menu', this.opener);
    }

    setItems(items: readonly MenuItemDescriptor[]): void {
        this.items = items;
        for (const sub of this.subs.values()) sub.destroy();
        this.subs.clear();
        this.build();
        const api = this.api;
        for (const sub of this.subs.values()) {
            api.setChild(sub.handle.service);
            sub.api.setParent(this.handle.service);
        }
        this.handle.flush();
        // Those two are queued sends: a child only learns it IS a submenu on the next
        // microtask, and a branch row's props (hover intent, the trigger-item part) are
        // derived from that. Re-project once the queue has drained.
        if (this.subs.size > 0) queueMicrotask(() => this.handle.flush());
    }

    destroy(): void {
        for (const sub of this.subs.values()) sub.destroy();
        this.subs.clear();
        this.exit?.finish();
        this.handle.stop();
        // Torn down while open: the stopped machine never projects the close.
        if (this.shown) this.announce(false);
        this.positioner.remove();
    }

    private byId(id: string): MenuItemDescriptor | undefined {
        return this.items.find((i) => i.id === id);
    }

    /** Push the machine's item props onto the rendered rows. A branch takes the submenu
     *  trigger props, which carry the child's ids and hover handlers; a leaf takes plain ones. */
    private project(api: zagMenu.Api): void {
        for (const li of this.list.children) {
            const id = (li as HTMLElement).dataset.veiId;
            if (!id) continue;
            const sub = this.subs.get(id);
            if (sub) {
                spreadProps(li as HTMLElement, api.getTriggerItemProps(sub.api), this.mid);
                continue;
            }
            const item = this.byId(id);
            // Switch rows keep the menu OPEN on selection — flip, see, flip again.
            spreadProps(li as HTMLElement, api.getItemProps({ value: id, disabled: item?.disabled, closeOnSelect: item?.toggle ? false : undefined }), this.mid);
        }
    }

    private build(): void {
        const doc = this.doc;
        this.list.replaceChildren();
        // Reserve the leading mark column only when THIS level actually holds checkable
        // rows — an all-action list (e.g. the chart-body context menu) keeps its natural
        // left edge instead of carrying an empty gutter.
        const markable = this.checkmarks
            && this.items.some((i) => !(i.submenu && i.submenu.length > 0) && !i.toggle && i.checked !== undefined);
        // Same for icons: once a row of this level carries one, the others keep an empty
        // icon slot (an empty badge in badge mode) so every label shares one left edge.
        const iconic = this.items.some((i) => !!i.icon);
        const badged = this.iconBadges && iconic;
        if (badged) this.list.dataset.badges = '1';
        else delete this.list.dataset.badges;
        for (const item of this.items) {
            if (item.separatorBefore) {
                const sep = doc.createElement('li');
                sep.className = 'menu-sep';
                sep.dataset.slot = dropdownMenuDef.slot('separator');
                sep.setAttribute('role', 'separator');
                this.list.appendChild(sep);
            }
            const branch = item.submenu !== undefined && item.submenu.length > 0;
            const li = doc.createElement('li');
            li.className = 'menu-item';
            li.dataset.slot = dropdownMenuDef.slot('item');
            li.dataset.veiId = item.id;
            if (item.title) li.title = item.title;
            if (item.toggle) {
                // Switch row: the pill carries the state.
                // (Zag owns the item's ARIA props; the pill below is decorative.)
                li.dataset.toggle = '1';
            }
            if (markable) {
                // Mark mode: a leading ✓ slot on every row of this level (empty when
                // unchecked, so labels share a left edge); the row surface stays free
                // for hover.
                const mark = doc.createElement('span');
                mark.className = 'menu-mark';
                mark.dataset.slot = dropdownMenuDef.slot('mark');
                if (!branch && !item.toggle && item.checked) {
                    mark.appendChild(menuIcon('check', doc));
                    li.dataset.checkmark = '1';
                }
                li.appendChild(mark);
            } else if (!branch && !item.toggle && item.checked) {
                // Selection reads from the row surface: a stronger background wash
                // marks the active entry (hover stays the lighter wash).
                li.dataset.checked = '1';
            }
            if (badged) {
                const badge = doc.createElement('span');
                badge.className = 'menu-badge';
                badge.dataset.slot = dropdownMenuDef.slot('badge');
                if (item.icon) badge.appendChild(menuIcon(item.icon, doc));
                li.appendChild(badge);
            } else if (item.icon) {
                li.appendChild(menuIcon(item.icon, doc));
            } else if (iconic) {
                li.appendChild(menuIcon('', doc));
            }
            const label = doc.createElement('span');
            label.className = 'menu-label';
            label.dataset.slot = dropdownMenuDef.slot('label');
            if (item.description) {
                li.dataset.described = '1';
                const title = doc.createElement('span');
                title.textContent = item.label;
                const description = doc.createElement('span');
                description.className = 'menu-description';
                description.dataset.slot = dropdownMenuDef.slot('description');
                description.textContent = item.description;
                label.append(title, description);
            } else {
                label.textContent = item.label;
            }
            li.appendChild(label);
            if (item.hint) {
                const hint = doc.createElement('span');
                hint.className = 'menu-hint';
                hint.dataset.slot = dropdownMenuDef.slot('hint');
                hint.textContent = item.hint;
                li.appendChild(hint);
            }
            if (item.favorite !== undefined && this.onFavorite) {
                const on = item.favorite;
                const star = menuIcon(on ? 'star-filled' : 'star', doc);
                star.classList.add('menu-star');
                addSlot(star, dropdownMenuDef.slot('star'));
                if (on) {
                    star.classList.add('fav');
                    star.dataset.fav = '';
                }
                star.removeAttribute('aria-hidden'); // iconEl hides decorative icons; this one is a control
                star.setAttribute('role', 'button');
                star.setAttribute('aria-label', textOf(this.i18n, on ? TEXT.removeFavorite : TEXT.addFavorite));
                star.setAttribute('aria-pressed', on ? 'true' : 'false');
                // Swallow the whole pointer sequence: the machine selects rows on click,
                // and a press that starts on the star must never reach the row.
                for (const ev of ['pointerdown', 'pointerup', 'mousedown', 'mouseup'] as const) {
                    star.addEventListener(ev, (e) => e.stopPropagation());
                }
                star.addEventListener('click', (e) => {
                    e.stopPropagation();
                    e.preventDefault();
                    this.onFavorite?.(item.id, !on);
                });
                li.appendChild(star);
            }
            if (item.toggle) {
                const sw = doc.createElement('span');
                sw.className = 'menu-switch' + (item.checked ? ' on' : '');
                sw.dataset.slot = dropdownMenuDef.slot('switch');
                if (item.checked) sw.dataset.on = '';
                sw.setAttribute('aria-hidden', 'true');
                li.appendChild(sw);
            }
            if (branch) {
                li.dataset.branch = '1';
                const arrow = menuIcon('chevron-right', doc);
                arrow.classList.add('menu-arrow');
                addSlot(arrow, dropdownMenuDef.slot('arrow'));
                li.appendChild(arrow);
                const sub = new Surface(doc, {
                    host: this.host,
                    placement: { placement: 'right-start' },
                    submenu: true,
                    opener: li,
                    onSelect: this.onSelect,
                    onFavorite: this.onFavorite,
                    i18n: this.i18n,
                    checkmarks: this.checkmarks,
                    iconBadges: this.iconBadges,
                    framedIcons: this.framedIcons,
                    id: `${this.mid}--${item.id}`,
                });
                sub.setItems(item.submenu ?? []);
                this.subs.set(item.id, sub);
            }
            this.list.appendChild(li);
        }
    }
}

export class DropdownMenu {
    private readonly root: Surface;

    constructor(opts: DropdownMenuOptions) {
        const anchor = opts.trigger ?? opts.host ?? document.body;
        const doc = anchor.ownerDocument;
        injectStyles(doc);
        const host = floatingLayerHost(opts.host ?? anchor, doc.body);
        this.root = new Surface(doc, {
            host,
            placement: {
                placement: opts.placement,
                side: opts.side,
                align: opts.align,
                sideOffset: opts.sideOffset,
                alignOffset: opts.alignOffset,
                avoidCollisions: opts.avoidCollisions,
                collisionPadding: opts.collisionPadding,
                collisionBoundary: opts.collisionBoundary,
            },
            onSelect: (id) => opts.onSelect?.(id),
            onOpenChange: opts.onOpenChange,
            trigger: opts.trigger,
            triggerId: opts.triggerId,
            id: opts.id,
            minWidth: opts.minWidth,
            onFavorite: opts.onFavorite,
            i18n: opts.i18n ?? kitTranslator(),
            framedIcons: opts.framedIcons,
            checkmarks: opts.checkmarks,
            iconBadges: opts.iconBadges,
        });
        this.root.setItems(opts.items);
    }

    get api(): zagMenu.Api {
        return this.root.api;
    }

    open(): void {
        this.api.setOpen(true);
    }

    /** Open anchored to a viewport point (context menus). */
    openAt(clientX: number, clientY: number): void;
    /** Open against a rectangle in viewport coordinates, such as the box of a button the menu
     *  does not own as its trigger (`button.getBoundingClientRect()`): on the menu's side of
     *  it, with its alignment and offsets, and on the rectangle's other side when that one
     *  lacks room. */
    openAt(rect: { x: number; y: number; width: number; height: number }): void;
    openAt(at: number | { x: number; y: number; width: number; height: number }, clientY = 0): void {
        // Read now: the caller's rectangle may be one it goes on changing.
        const rect: AnchorRect = typeof at === 'number' ? { x: at, y: clientY, width: 0, height: 0 } : { x: at.x, y: at.y, width: at.width, height: at.height };
        const api = this.api;
        // Queued, as the machine's own events are: a close still under way lands first, and
        // must not take this anchor with it.
        queueMicrotask(() => this.root.pin(rect));
        api.setOpen(true);
        api.reposition({ getAnchorRect: () => this.root.anchorRect() });
    }

    close(): void {
        this.api.setOpen(false);
    }

    /** Swap the item descriptors (e.g. checked states) and re-project. */
    setItems(items: readonly MenuItemDescriptor[]): void {
        this.root.setItems(items);
    }

    destroy(): void {
        this.root.destroy();
    }
}

export function createDropdownMenu(props: DropdownMenuProps): DropdownMenu {
    return new DropdownMenu(props);
}
