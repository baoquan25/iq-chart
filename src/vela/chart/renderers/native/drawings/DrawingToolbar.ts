import type { Theme } from '../../../core/options';
import { type DrawingToolDefaults, type DrawingTypeKey, type SnapMode } from '../../../core/drawings';
import type { ToolbarDefinition, ToolGroup, ToolSection } from '../../../core/drawings';
import { icon } from '../../../core/icons';
import { TOOLBAR_ICONS } from '../../../core/drawings/icons';
import { applyChromeTokens } from '../../shared/theme-tokens';
import { attachChromeTooltip } from '../../shared/chrome-tooltip';
import { StampPicker, picksStamps } from './StampPicker';
import { announceSurface } from '@luxalgo/vela-ui/surface-events';
import { holdForExit, type SurfaceExit } from '@luxalgo/vela-ui/surface-exit';
import { msg } from '../../../core/i18n/message';
import { textOf, upperCase } from '../../../core/i18n/text';
import type { MessageLike, Translator } from '../../../core/i18n/types';
import { css } from '@luxalgo/vela-ui/css';
import { t } from '@luxalgo/vela-ui/t';


const TEXT = {
    cursor: msg('drawing.toolbar.cursor', 'Cursor'),
    measure: msg('drawing.toolbar.measure', 'Measure'),
    eraser: msg('drawing.toolbar.eraser', 'Eraser (click/drag to delete)'),
    stay: msg('drawing.toolbar.stay', 'Stay in drawing mode'),
    sync: msg('drawing.toolbar.sync', 'Sync drawings on all charts'),
    collapse: msg('drawing.toolbar.collapse', 'Collapse toolbar'),
    expand: msg('drawing.toolbar.expand', 'Expand toolbar'),
    showFavorites: msg('drawing.toolbar.showFavorites', 'Show favorite drawing tools'),
    hideFavorites: msg('drawing.toolbar.hideFavorites', 'Hide favorite drawing tools'),
    removeFavorite: msg('drawing.toolbar.removeFavorite', 'Remove from favorites'),
    addFavorite: msg('drawing.toolbar.addFavorite', 'Add to favorites'),
    magnetSnap: msg('drawing.toolbar.magnetSnap', 'Magnet snap'),
    magnetOff: msg('drawing.toolbar.magnetSnapOff', 'Magnet snap: Off'),
    magnetWeak: msg('drawing.toolbar.magnetSnapWeak', 'Magnet snap: Weak'),
    magnetStrong: msg('drawing.toolbar.magnetSnapStrong', 'Magnet snap: Strong'),
    weak: msg('drawing.toolbar.magnet.weakMagnet', 'Weak magnet'),
    strong: msg('drawing.toolbar.magnet.strongMagnet', 'Strong magnet'),
    lockAll: msg('drawing.toolbar.lockAll', 'Lock all drawings'),
    unlockAll: msg('drawing.toolbar.unlockAll', 'Unlock all drawings'),
    hideAll: msg('drawing.toolbar.hideAll', 'Hide all drawings'),
    showAll: msg('drawing.toolbar.showAll', 'Show all drawings'),
    hideIndicatorsTip: msg('drawing.toolbar.hideIndicatorsTip', 'Hide all indicators'),
    showIndicatorsTip: msg('drawing.toolbar.showIndicatorsTip', 'Show all indicators'),
    hideEverythingTip: msg('drawing.toolbar.hideEverythingTip', 'Hide all drawings and indicators'),
    showEverythingTip: msg('drawing.toolbar.showEverythingTip', 'Show all drawings and indicators'),
    hideDrawings: msg('drawing.toolbar.hideDrawings', 'Hide drawings'),
    hideIndicators: msg('drawing.toolbar.hideIndicators', 'Hide indicators'),
    hideBoth: msg('drawing.toolbar.hideBoth', 'Hide all'),
    remove: msg('drawing.toolbar.remove', 'Remove objects'),
    removeDrawings: msg('drawing.toolbar.removeDrawings', 'Remove drawings'),
    removeDrawingCount: msg('drawing.toolbar.removeDrawingCount', 'Remove {n, plural, one {# drawing} other {# drawings}}'),
    removeIndicatorCount: msg('drawing.toolbar.removeIndicatorCount', 'Remove {n, plural, one {# indicator} other {# indicators}}'),
    removeAllCount: msg('drawing.toolbar.removeAllCount', 'Remove {drawings, plural, one {# drawing} other {# drawings}} & {indicators, plural, one {# indicator} other {# indicators}}'),
    objectTree: msg('drawing.toolbar.objectTree', 'Object tree'),
    cross: msg('drawing.toolbar.cursor.cross', 'Cross'),
    dot: msg('drawing.toolbar.cursor.dot', 'Dot'),
    arrowCursor: msg('drawing.toolbar.cursor.arrow', 'Mouse'),
    hand: msg('drawing.toolbar.cursor.hand', 'Hand'),
    snow: msg('drawing.toolbar.cursor.snow', 'Snowflake'),
    zoomIn: msg('drawing.toolbar.zoomIn', 'Zoom in'),
    zoomOut: msg('drawing.toolbar.zoomOut', 'Zoom out'),
};


export const TOOLBAR_WIDTH = 50;
/** Collapsed width in px: the bar hides entirely; only the edge tab (`.dtb-hider`) stays, over the chart. */
export const TOOLBAR_COLLAPSED_WIDTH = 0;
/** Space between the bar's edge and an open flyout: the clearance the topbar dropdowns
 *  keep below the topbar. */
const FLYOUT_GAP = 3;
/** Dwell (ms) on a cell before its menu opens on hover, so sweeping along the bar doesn't flash menus. */
const HOVER_OPEN_DELAY = 80;
/** Grace (ms) after the pointer leaves a cell or its menu before the menu closes: time to cross the gap. */
const HOVER_CLOSE_DELAY = 200;


export type CursorStyle = 'cross' | 'dot' | 'arrow' | 'hand' | 'snow';

/** What the hide and the remove buttons act on. */
export type ObjectScope = 'drawings' | 'indicators' | 'all';

export interface DrawingToolbarOptions {
    /** Border/divider color. Default: the theme's border color (follows theme swaps). */
    borderColor?: string;
    /** Bar width in px. In docked (`'absolute'`) use it MUST match the host renderer's
     *  left-gutter reservation ({@link TOOLBAR_WIDTH}, 50). Default 50. */
    width?: number;
    /** `'absolute'` (default): pinned over the renderer's left gutter. `'static'`: a
     *  normal column child — a workspace docks ONE shared bar in its own layout. */
    dock?: 'absolute' | 'static';
    /** Collapse/expand notification — a docked host resizes its gutter reservation to
     *  {@link TOOLBAR_COLLAPSED_WIDTH} / the full width (a static bar reflows on its own). */
    onCollapse?: (collapsed: boolean) => void;
    edgeTab?: boolean;
    /** When given, a drawings-sync toggle renders below the stay button: enabled, every
     *  NEWLY CREATED drawing is copied onto the other linked charts and the set stays
     *  linked — edits and removals follow (a multi-chart host's concern — a
     *  single-chart bar omits the callback and never shows it). */
    onDrawingsSync?: (on: boolean) => void;
    /** When given, a "lock all drawings" toggle renders below the stay button. */
    onLockAll?: (on: boolean) => void;
    /** When given, a hide cell renders next to the lock button: its icon hides (or shows again)
     *  what was hidden last, its menu offers drawings / indicators / both. */
    onHide?: (what: ObjectScope, on: boolean) => void;
    /** When given, the eraser button becomes a trash cell: its icon removes the drawings, its
     *  menu offers drawings / indicators / both. */
    onRemove?: (what: ObjectScope) => void;
    /** How many drawings and indicators the chart holds, read as the remove menu opens. */
    counts?: () => { drawings: number; indicators: number };
    /** When given, the cursor button gets a menu (cross, dot, arrow, hand, snow) and
     *  reports the chosen pointer. */
    onCursorStyle?: (style: CursorStyle) => void;
    /** When given, the cursor menu rows (cross, dot, arrow, hand, snow) carry a favorite star. */
    onCursorFavorite?: (id: string, on: boolean) => void;
    /** When given, a Zoom in tool button renders after Measure (it arms the drag-a-box zoom). */
    onZoom?: () => void;
    /** When given with `onZoom`, a Zoom out button appears below it while the chart has a zoom to undo. */
    onZoomOut?: () => void;
    /** When given, a star button renders below the trash once something is starred; it shows or
     *  hides the floating favorites bar. */
    onFavoritesBar?: (shown: boolean) => void;
    /** When given, an object-tree button renders at the bottom of the bar. */
    onObjectTree?: () => void;
    /** The chart's (or the workspace's) translator, read each time the bar renders text.
     *  Absent: English. */
    i18n?: () => Translator;
}

/**
 * The vertical drawing toolbar (renderer chrome), docked as a flush bar in the left gutter. Each
 * {@link ToolGroup} is a cell: clicking the icon arms the group's last-used tool; hovering the cell
 * opens a flyout listing the group's tools (it closes once the pointer leaves cell and flyout). A
 * cursor button returns to select/idle; measure/eraser modes sit at the bottom, and the magnet is a
 * cell whose hover opens a weak/strong menu (its icon toggles the last-used strength on/off).
 * Below the magnet, a stay-in-drawing-mode toggle keeps tools armed after each placement.
 * Hover and active tints are CSS-driven (`:hover` + `[data-active]`) so they never lag. Every
 * icon carries a themed tooltip (the chrome default 700ms dwell); a group cell's tip names the
 * tool its icon arms (the last-used one). Pure vanilla DOM on the host (a `pointer-events:auto`
 * island).
 */
export class DrawingToolbar {
    private readonly root: HTMLDivElement;
    private def: ToolbarDefinition = { groups: [] };
    private active: DrawingTypeKey | null = null;
    private readonly lastUsed = new Map<string, DrawingTypeKey>();
    /** FAVORITE tool types (core-authoritative; pushed via setFavorites). */
    private favorites = new Set<DrawingTypeKey>();
    /** Per-tool shortcut display strings (host-pushed via setShortcuts). */
    private shortcuts = new Map<DrawingTypeKey, string>();
    /** Star elements of the currently open flyout, by tool type (live-updated, never stale). */
    private readonly starEls = new Map<string, { el: HTMLElement; isOn: () => boolean }>();
    /** Favorite cursor-menu entries (cross, dot, arrow, hand, snow); host-pushed via setCursorFavorites. */
    private cursorFavs = new Set<string>();
    private flyout: HTMLDivElement | null = null;
    private flyoutOwnerId: string | null = null; // group id (or MAGNET_ID) whose flyout is open
    private flyoutCell: HTMLElement | null = null; // the cell the open flyout is anchored to
    /** Closed flyouts still playing their exit animation, by owner id — reopening the same
     *  owner takes its element back instead of stacking a second one on it. */
    private readonly exitingFlyouts = new Map<string, { fly: HTMLDivElement; exit: SurfaceExit }>();
    private readonly groupCells = new Map<string, HTMLElement>(); // the composite cell (hover/active bg + flyout anchor)
    private readonly groupIcons = new Map<string, HTMLButtonElement>(); // the icon button inside each cell
    private cursorBtn: HTMLButtonElement | null = null;
    private cursorCell: HTMLElement | null = null;
    private cursorIcon: HTMLButtonElement | null = null;
    private cursorStyle: CursorStyle = 'cross';
    private magnetCell: HTMLElement | null = null;
    private magnetIcon: HTMLButtonElement | null = null;
    private magnetMode: SnapMode = 'off';
    private lastMagnetOn: SnapMode = 'weak'; // strength restored when the magnet icon toggles back on
    private measureBtn: HTMLButtonElement | null = null;
    private zoomBtn: HTMLButtonElement | null = null;
    private zoomActive = false;
    private zoomOutBtn: HTMLButtonElement | null = null;
    private zoomOutVisible = false;
    private measureActive = false;
    private eraserBtn: HTMLButtonElement | null = null;
    private eraserActive = false;
    private stayBtn: HTMLButtonElement | null = null;
    private stayActive = false;
    private syncBtn: HTMLButtonElement | null = null;
    private syncActive = false;
    private trashCell: HTMLElement | null = null;
    private objectsBtn: HTMLButtonElement | null = null;
    private lockBtn: HTMLButtonElement | null = null;
    private favBtn: HTMLButtonElement | null = null;
    /** Whether anything is starred (the star button only exists then) and whether the bar shows. */
    private favAvailable = false;
    private favShown = true;
    private lockActive = false;
    private hideCell: HTMLElement | null = null;
    private hideIcon: HTMLButtonElement | null = null;
    private hidden: Readonly<Record<'drawings' | 'indicators', boolean>> = { drawings: false, indicators: false };
    /** What the hide icon hides: the menu's last choice. */
    private hideScope: ObjectScope = 'drawings';
    private readonly hider: HTMLButtonElement | null;
    private hiderTipDispose: (() => void) | null = null;
    private collapsed = false;
    private visible = false;
    private readonly tipText = new WeakMap<HTMLElement, string>(); // per-anchor tooltip text (magnet's changes with mode)
    /** Chrome-tooltip disposers — flushed whenever the cells are recreated (rebuild/destroy). */
    private tipDisposers: Array<() => void> = [];

    /** Explicit border override from options; `null` follows the live theme's border. */
    private readonly borderOverride: string | null;
    private readonly width: number;
    private readonly dock: 'absolute' | 'static';
    private readonly onCollapse: (collapsed: boolean) => void;
    private readonly onDrawingsSync: ((on: boolean) => void) | null;
    private readonly onLockAll: ((on: boolean) => void) | null;
    private readonly onHide: ((what: ObjectScope, on: boolean) => void) | null;
    private readonly onRemove: ((what: ObjectScope) => void) | null;
    private readonly counts: () => { drawings: number; indicators: number };
    private readonly onObjectTree: (() => void) | null;
    private readonly onFavoritesBar: ((shown: boolean) => void) | null;
    private readonly onZoom: (() => void) | null;
    private readonly onZoomOut: (() => void) | null;
    private readonly onCursorStyle: ((style: CursorStyle) => void) | null;
    private readonly onCursorFavorite: ((id: string, on: boolean) => void) | null;
    private readonly i18n: (() => Translator) | null;

    constructor(
        private readonly host: HTMLElement,
        private theme: Theme,
        private readonly onArm: (type: DrawingTypeKey | null, seed?: DrawingToolDefaults) => void,
        private readonly onMagnet: (mode: SnapMode) => void = () => {},
        private readonly onMeasure: () => void = () => {},
        private readonly onEraser: () => void = () => {},
        private readonly onToggleFavorite: (type: DrawingTypeKey, on: boolean) => void = () => {},
        private readonly onStayMode: (on: boolean) => void = () => {},
        options: DrawingToolbarOptions = {},
    ) {
        this.borderOverride = options.borderColor ?? null;
        this.width = options.width ?? TOOLBAR_WIDTH;
        this.dock = options.dock ?? 'absolute';
        this.onCollapse = options.onCollapse ?? (() => {});
        this.onDrawingsSync = options.onDrawingsSync ?? null;
        this.onLockAll = options.onLockAll ?? null;
        this.onHide = options.onHide ?? null;
        this.onRemove = options.onRemove ?? null;
        this.counts = options.counts ?? (() => ({ drawings: 0, indicators: 0 }));
        this.onObjectTree = options.onObjectTree ?? null;
        this.onFavoritesBar = options.onFavoritesBar ?? null;
        this.onZoom = options.onZoom ?? null;
        this.onZoomOut = options.onZoomOut ?? null;
        this.onCursorStyle = options.onCursorStyle ?? null;
        this.onCursorFavorite = options.onCursorFavorite ?? null;
        this.i18n = options.i18n ?? null;
        ensureStyles();
        this.root = document.createElement('div');
        this.root.className = 'dtb';
        if (options.edgeTab === false) {
            this.hider = null;
        } else {
            const hider = document.createElement('button');
            hider.type = 'button';
            hider.className = 'dtb-hider';
            hider.innerHTML = HIDER_SVG;
            hider.addEventListener('click', () => this.toggleCollapsed());
            this.hiderTipDispose = attachChromeTooltip(hider, {
                host,
                theme: () => this.theme,
                text: () => this.t(this.collapsed ? TEXT.expand : TEXT.collapse),
                placement: 'right',
            });
            this.hider = hider;
        }
        this.styleRoot();
        host.appendChild(this.root);
        if (this.hider) host.appendChild(this.hider);
        this.paintCollapse();
    }

    private t(m: MessageLike, values?: Record<string, string | number>): string {
        return textOf(this.i18n?.() ?? null, m, values);
    }

    /** Re-read every label in the current language (the chart's language changed). */
    relabel(): void {
        this.closeFlyout();
        this.rebuild();
    }

    /** Live divider/border ink — the option override, else the current theme's border
     *  (so a theme swap re-inks the bar without a rebuild option). */
    private get borderColor(): string {
        return this.borderOverride ?? this.theme.borderColor;
    }

    /** Flush vertical bar pinned to the left gutter (full height, right border, no card chrome).
     *  The shared tokens are written on the root so the scoped stylesheet drives every
     *  hover/active state without per-frame JS — and so a workspace can dock the bar outside a
     *  chart container and still resolve them. */
    private styleRoot(): void {
        const t = this.theme;
        // Docked (default): pinned over the renderer's left gutter — width must match the
        // host's gutter reservation. Static: a normal column child (a workspace's
        // shared bar) — the host's own layout places it. Collapsed, the bar narrows to a
        // slim strip carrying only the expand chevron (the stylesheet hides the rest).
        const width = this.collapsed ? TOOLBAR_COLLAPSED_WIDTH : this.width;
        this.root.dataset.collapsed = this.collapsed ? '1' : '';
        const placement = this.dock === 'absolute'
            ? `position:absolute;left:0;top:0;height:100%;width:${width}px;z-index:21;`
            : `position:relative;height:100%;width:${width}px;flex:none;`;
        this.root.style.cssText =
            placement +
            `display:${this.visible && !this.collapsed ? 'flex' : 'none'};flex-direction:column;gap:2px;scrollbar-width:none;` +
            `padding:10px 0;box-sizing:border-box;background:${t.background};border-right:1px solid ${this.borderColor};color:var(--fg);` + // no h-padding → buttons span the bar width; the 1px edge matches the topbar's rule
            `pointer-events:auto;overflow-y:auto;overflow-x:hidden;`;
        // After the cssText write, which would otherwise wipe the tokens the stylesheet and dividers read.
        applyChromeTokens(this.root, t);
        this.placeHider();
    }

    /** The edge tab sits on the bar's right edge, 58px above the bottom, and at the
     *  host's left edge while the bar is collapsed. */
    private placeHider(): void {
        const h = this.hider;
        if (!h) return;
        applyChromeTokens(h, this.theme);
        h.style.display = this.visible ? 'block' : 'none';
        h.style.left = this.collapsed ? '0px' : `${this.width - 2 - 6}px`; // the bar is width - 2 wide; the tab overlaps it by 6px
        h.dataset.collapsed = this.collapsed ? '1' : '';
    }

    setDefinition(def: ToolbarDefinition): void {
        this.closeFlyout(); // it lists the previous definition's rows, anchored to a cell rebuilt below
        // A group with no tool and no action has nothing to arm and nothing to list.
        this.def = { groups: def.groups.filter((g) => g.tools.length > 0 || (g.actions?.length ?? 0) > 0) };
        for (const g of this.def.groups) {
            const first = g.tools[0];
            if (first && !this.lastUsed.has(g.id)) this.lastUsed.set(g.id, first.type);
        }
        this.rebuild();
    }

    /** Reflect the core's favorite set. An OPEN flyout updates its stars IN PLACE — starring
     *  is a side action, so it must never close the menu the user is still browsing. */
    setFavorites(types: readonly DrawingTypeKey[]): void {
        this.favorites = new Set(types);
        for (const star of this.starEls.values()) this.paintStar(star.el, star.isOn());
    }

    /** Per-tool shortcut hints (pre-formatted display strings, e.g. `'Alt+T'`) shown at the
     *  right edge of the flyout rows, beside the favorite star. */
    setShortcuts(map: Readonly<Partial<Record<DrawingTypeKey, string>>>): void {
        this.shortcuts = new Map(Object.entries(map) as [DrawingTypeKey, string][]);
    }

    /** Paint one star for the current favorite state (filled + gold, or outline). */
    private paintStar(el: HTMLElement, on: boolean): void {
        el.classList.toggle('fav', on);
        el.setAttribute('aria-label', this.t(on ? TEXT.removeFavorite : TEXT.addFavorite));
        el.setAttribute('aria-pressed', on ? 'true' : 'false');
        el.innerHTML = sizedIcon(on ? STAR_FILLED_ICON : STAR_ICON);
    }

    setVisible(visible: boolean): void {
        this.visible = visible;
        this.root.style.display = visible && !this.collapsed ? 'flex' : 'none';
        this.placeHider();
    }

    setActiveTool(type: DrawingTypeKey | null): void {
        this.active = type;
        if (type) {
            const group = this.def.groups.find((g) => g.tools.some((t) => t.type === type));
            if (group) {
                this.lastUsed.set(group.id, type);
                this.paintGroupIcon(group);
            }
        }
        this.closeFlyout();
        this.highlight();
    }

    setTheme(theme: Theme): void {
        this.theme = theme;
        this.styleRoot();
        this.rebuild();
    }

    destroy(): void {
        this.clearHoverTimers();
        this.closeFlyout();
        for (const { exit } of [...this.exitingFlyouts.values()]) exit.finish();
        for (const dispose of this.tipDisposers.splice(0)) dispose();
        this.hiderTipDispose?.();
        this.hiderTipDispose = null;
        this.hider?.remove();
        this.root.remove();
    }

    // ── internals ──
    private rebuild(): void {
        for (const dispose of this.tipDisposers.splice(0)) dispose(); // the cells are recreated below
        this.root.replaceChildren();
        this.groupCells.clear();
        this.groupIcons.clear();
        this.cursorBtn = null;
        this.cursorCell = null;
        this.cursorIcon = null;
        if (this.onCursorStyle) {
            const { cell, icon } = this.makeCell(this.t(TEXT.cursor), {
                iconSvg: CURSOR_ICONS[this.cursorStyle],
                onIcon: () => this.onCursorClick(),
                menu: { ownerId: CURSOR_ID, open: () => this.openCursorFlyout() },
            });
            this.cursorCell = cell;
            this.cursorIcon = icon;
            this.paintCursor();
            this.root.appendChild(cell);
        } else {
            this.cursorBtn = this.makeButton(CURSOR_ICON, this.t(TEXT.cursor), () => this.onCursorClick());
            this.root.appendChild(this.cursorBtn);
        }
        for (const g of this.def.groups) {
            const cell = this.makeGroupCell(g);
            this.root.appendChild(cell);
            this.paintGroupIcon(g);
        }
        // Measure ruler — a renderer-local mode, not a persistent-drawing tool.
        this.measureBtn = this.makeButton(RULER_ICON, this.t(TEXT.measure), () => this.onMeasure());
        this.root.appendChild(this.measureBtn);
        this.zoomBtn = null;
        this.zoomOutBtn = null;
        if (this.onZoom) {
            const zoom = this.onZoom;
            this.zoomBtn = this.makeButton(ZOOM_ICON, this.t(TEXT.zoomIn), () => zoom());
            this.root.appendChild(this.zoomBtn);
            if (this.onZoomOut) {
                const zoomOut = this.onZoomOut;
                this.zoomOutBtn = this.makeButton(ZOOM_OUT_ICON, this.t(TEXT.zoomOut), () => zoomOut());
                this.root.appendChild(this.zoomOutBtn);
            }
        }
        // Magnet, stay in drawing mode, lock / hide all drawings, remove — in that order.
        this.root.appendChild(this.divider());
        this.root.appendChild(this.makeMagnetCell());
        this.stayBtn = this.makeButton(STAY_ICON, this.t(TEXT.stay), () => this.toggleStay());
        this.root.appendChild(this.stayBtn);
        // Drawings-sync toggle — only a multi-chart host provides the callback.
        if (this.onDrawingsSync) {
            this.syncBtn = this.makeButton(SYNC_ICON, this.t(TEXT.sync), () => this.toggleDrawingsSync());
            this.root.appendChild(this.syncBtn);
        }
        this.lockBtn = null;
        if (this.onLockAll) {
            this.lockBtn = this.makeButton(UNLOCK_ICON, this.t(TEXT.lockAll), () => this.toggleLockAll());
            this.root.appendChild(this.lockBtn);
        }
        this.hideCell = null;
        this.hideIcon = null;
        if (this.onHide) {
            const { cell, icon } = this.makeCell(this.t(TEXT.hideAll), {
                iconSvg: EYE_ICON,
                onIcon: () => this.toggleHide(),
                menu: { ownerId: HIDE_ID, open: () => this.openHideFlyout() },
            });
            this.hideCell = cell;
            this.hideIcon = icon;
            this.root.appendChild(cell);
        }
        this.root.appendChild(this.divider());
        this.eraserBtn = null;
        this.trashCell = null;
        if (this.onRemove) {
            const remove = this.onRemove;
            const { cell } = this.makeCell(this.t(TEXT.remove), {
                iconSvg: TRASH_ICON,
                onIcon: () => remove('drawings'),
                menu: { ownerId: TRASH_ID, open: () => this.openTrashFlyout() },
            });
            this.tipText.set(cell, this.t(TEXT.removeDrawings));
            this.trashCell = cell;
            this.root.appendChild(cell);
        } else {
            this.eraserBtn = this.makeButton(ERASER_ICON, this.t(TEXT.eraser), () => this.onEraser());
            this.root.appendChild(this.eraserBtn);
        }
        // Favorites-bar toggle — a star below the trash, only while something is starred.
        this.favBtn = null;
        if (this.onFavoritesBar) {
            this.favBtn = this.makeButton('', this.t(TEXT.hideFavorites), () => this.toggleFavoritesBar());
            this.root.appendChild(this.favBtn);
        }
        // Object tree — pinned to the bottom of the bar.
        this.objectsBtn = null;
        if (this.onObjectTree) {
            const open = this.onObjectTree;
            this.objectsBtn = this.makeButton(OBJECTS_ICON, this.t(TEXT.objectTree), () => open());
            this.objectsBtn.classList.add('dtb-bottom');
            this.root.appendChild(this.objectsBtn);
        }
        this.paintMeasure();
        this.paintZoom();
        this.paintEraser();
        this.paintMagnet();
        this.paintStay();
        this.paintDrawingsSync();
        this.paintLock();
        this.paintFavoritesBar();
        this.paintHide();
        this.paintCollapse();
        this.highlight();
    }

    /** Collapse to a slim expand-strip / restore the full bar, and tell the host so a
     *  docked renderer can resize its gutter reservation. */
    toggleCollapsed(): void {
        this.setCollapsed(!this.collapsed);
    }

    /** Collapse or expand the bar (a host restoring its saved state); a no-op when already so. */
    setCollapsed(collapsed: boolean): void {
        if (collapsed === this.collapsed) return;
        this.collapsed = collapsed;
        this.closeFlyout();
        this.styleRoot();
        this.paintCollapse();
        this.onCollapse(this.collapsed);
    }

    /** Whether the bar is collapsed (hidden but for its edge tab, when it has one). */
    isCollapsed(): boolean {
        return this.collapsed;
    }

    private paintCollapse(): void {
        this.hider?.setAttribute('aria-label', this.t(this.collapsed ? TEXT.expand : TEXT.collapse));
        this.placeHider();
    }

    /** A cell: a full-width icon button (arms/toggles the primary action). When it has a
     *  {@link opts.menu}, hovering the cell (mouse/pen) opens that menu beside the bar, and leaving
     *  both the cell and the menu closes it again: there is no chevron to click. A touch tap on the
     *  icon opens the menu instead (no hover there), and ArrowRight opens it from the keyboard. The
     *  icon spans the whole cell so its glyph stays centered in the bar; the hover/active tint lives
     *  on a centered square (`.dtb-hit`) that hugs the glyph, not the whole row. */
    private makeCell(
        label: string,
        opts: {
            iconSvg?: string;
            onIcon: () => void;
            /** `iconOpens`: the icon's own press opens this same menu (it must not close it). */
            menu?: { ownerId: string; open: () => void; iconOpens?: boolean };
        },
    ): { cell: HTMLDivElement; icon: HTMLButtonElement } {
        const cell = document.createElement('div');
        cell.className = 'dtb-cell';
        const icon = document.createElement('button');
        icon.type = 'button';
        icon.className = 'dtb-icon';
        icon.setAttribute('aria-label', label);
        if (opts.iconSvg) icon.innerHTML = hitHtml(opts.iconSvg);
        const menu = opts.menu;
        let touchTap = false;
        icon.addEventListener('click', () => {
            // A touch has no hover: its first tap opens the menu, a tap while it is open acts.
            if (menu && touchTap && this.flyoutOwnerId !== menu.ownerId) {
                this.openMenu(menu.ownerId, menu.open);
                return;
            }
            // Acting from the icon dismisses its hover menu, whose rows would show the old state.
            if (menu && !menu.iconOpens && this.flyoutOwnerId === menu.ownerId) this.closeFlyout();
            opts.onIcon();
        });
        cell.appendChild(icon);
        if (menu) {
            icon.setAttribute('aria-haspopup', 'menu');
            icon.addEventListener('pointerdown', (e) => (touchTap = e.pointerType === 'touch'));
            icon.addEventListener('keydown', (e) => {
                if (e.key === 'ArrowRight') {
                    e.preventDefault();
                    this.openMenu(menu.ownerId, menu.open);
                }
            });
            cell.addEventListener('pointerenter', (e) => {
                if (e.pointerType !== 'touch') this.hoverMenu(menu.ownerId, menu.open);
            });
            cell.addEventListener('pointerleave', (e) => {
                if (e.pointerType !== 'touch') this.leaveMenu();
            });
        }
        this.tipDisposers.push(
            attachChromeTooltip(cell, { host: this.host, theme: () => this.theme, text: () => this.tipText.get(cell) ?? label, placement: 'right' }),
        );
        return { cell, icon };
    }

    // ── hover-to-open menus ──
    private hoverOpenTimer: ReturnType<typeof setTimeout> | null = null;
    private hoverCloseTimer: ReturnType<typeof setTimeout> | null = null;

    private clearHoverTimers(): void {
        if (this.hoverOpenTimer) clearTimeout(this.hoverOpenTimer);
        if (this.hoverCloseTimer) clearTimeout(this.hoverCloseTimer);
        this.hoverOpenTimer = this.hoverCloseTimer = null;
    }

    /** Open `ownerId`'s menu unless it is the one already open (another open menu closes). */
    private openMenu(ownerId: string, open: () => void): void {
        this.clearHoverTimers();
        if (this.flyoutOwnerId === ownerId) return;
        this.closeFlyout();
        open();
    }

    /** The pointer entered a cell with a menu: open it after a short dwell (so sweeping along the
     *  bar doesn't flash every menu), or at once when another menu is already open. */
    private hoverMenu(ownerId: string, open: () => void): void {
        this.clearHoverTimers();
        if (this.flyoutOwnerId === ownerId) return;
        if (this.flyout) this.openMenu(ownerId, open);
        else this.hoverOpenTimer = setTimeout(() => this.openMenu(ownerId, open), HOVER_OPEN_DELAY);
    }

    /** The pointer left a cell or its menu: close the menu after a grace period long enough to
     *  cross the gap between the bar and the menu. A menu whose text field has focus (the stamp
     *  picker's search) stays until an outside press. */
    private leaveMenu(): void {
        this.clearHoverTimers();
        this.hoverCloseTimer = setTimeout(() => {
            this.hoverCloseTimer = null;
            if (this.flyout?.querySelector('input:focus, textarea:focus')) return;
            this.closeFlyout();
        }, HOVER_CLOSE_DELAY);
    }

    private makeGroupCell(g: ToolGroup): HTMLElement {
        // A group with several entries opens their menu on hover beside an icon that arms a tool.
        // Without a tool, or for the stamps' picker, the menu is all the icon has to offer.
        const multi = g.tools.length > 0 && g.tools.length + (g.actions?.length ?? 0) > 1;
        const iconOpens = g.tools.length === 0 || picksStamps(g);
        const { cell, icon } = this.makeCell(this.t(g.label), {
            onIcon: () => this.onGroupIconClick(g),
            menu: multi || iconOpens ? { ownerId: g.id, open: () => this.openGroupMenu(g), iconOpens } : undefined,
        });
        cell.dataset.group = g.id; // a host finds a group's cell by id, never by its label
        this.groupCells.set(g.id, cell);
        this.groupIcons.set(g.id, icon);
        return cell;
    }

    private makeMagnetCell(): HTMLElement {
        const { cell, icon } = this.makeCell(this.t(TEXT.magnetSnap), {
            iconSvg: MAGNET_ICON,
            onIcon: () => this.toggleMagnet(),
            menu: { ownerId: MAGNET_ID, open: () => this.openMagnetFlyout() },
        });
        this.magnetCell = cell;
        this.magnetIcon = icon;
        return cell;
    }

    /** Cursor returns to select/idle: an active measure/eraser mode exits through its own
     *  toggle callback (disarming a tool via `onArm(null)` alone can't — the host treats a
     *  null arm as a no-op side effect of entering those modes), then the tool disarms. */
    private onCursorClick(): void {
        if (this.measureActive) this.onMeasure();
        if (this.eraserActive) this.onEraser();
        if (this.zoomActive) this.onZoom?.();
        this.onArm(null);
    }

    /** Clicking the icon arms the group's last-used tool (its menu opens on hover). A group
     *  with no tool yet has only its menu to offer, so there the icon opens it; so do the
     *  stamps, where a picture has to be picked first. */
    private onGroupIconClick(group: ToolGroup): void {
        if (group.tools.length === 0 || picksStamps(group)) {
            this.openMenu(group.id, () => this.openGroupMenu(group));
            return;
        }
        const type = this.toolOf(group)?.type;
        if (type) this.onArm(type);
    }

    /** The tool the group's icon shows and arms: its last-used one while that tool is still
     *  listed, else its first. */
    private toolOf(group: ToolGroup): ToolGroup['tools'][number] | undefined {
        const type = this.lastUsed.get(group.id);
        return group.tools.find((t) => t.type === type) ?? group.tools[0];
    }

    /** The group's menu: the stamp picker for the stamps, else the list of its tools. */
    private openGroupMenu(group: ToolGroup): void {
        if (picksStamps(group)) this.openStampFlyout(group);
        else this.openGroupFlyout(group);
    }

    /** The magnet icon toggles the last-used strength on/off; hovering it opens the strength menu. */
    private toggleMagnet(): void {
        this.applyMagnet(this.magnetMode === 'off' ? this.lastMagnetOn : 'off');
    }

    /** Set the magnet mode, notify the renderer, and repaint (used by the menu + icon toggle). */
    private applyMagnet(mode: SnapMode): void {
        this.magnetMode = mode;
        if (mode !== 'off') this.lastMagnetOn = mode;
        this.onMagnet(mode);
        this.paintMagnet();
        this.highlight();
    }

    /** Reflect the magnet mode externally (e.g. if set programmatically) without notifying back. */
    setMagnetMode(mode: SnapMode): void {
        this.magnetMode = mode;
        if (mode !== 'off') this.lastMagnetOn = mode;
        this.paintMagnet();
        this.highlight();
    }

    /** Highlight the Measure ruler button while the transient ruler is armed. */
    setMeasureActive(active: boolean): void {
        this.measureActive = active;
        this.paintMeasure();
        this.highlight();
    }

    /** Highlight the Zoom in button while the zoom tool is armed. */
    setZoomActive(active: boolean): void {
        this.zoomActive = active;
        this.paintZoom();
        this.highlight();
    }

    /** Show the Zoom out button while the chart has a zoom to go back to. */
    setZoomOutVisible(visible: boolean): void {
        this.zoomOutVisible = visible;
        this.paintZoom();
    }

    private paintZoom(): void {
        if (this.zoomBtn) this.zoomBtn.dataset.active = this.zoomActive ? '1' : '';
        if (this.zoomOutBtn) this.zoomOutBtn.style.display = this.zoomOutVisible ? '' : 'none';
    }

    private paintMeasure(): void {
        const b = this.measureBtn;
        if (!b) return;
        b.dataset.active = this.measureActive ? '1' : '';
    }

    /** Highlight the Eraser button while erase mode is active. */
    setEraserActive(active: boolean): void {
        this.eraserActive = active;
        this.paintEraser();
        this.highlight();
    }

    private paintEraser(): void {
        const b = this.eraserBtn;
        if (!b) return;
        b.dataset.active = this.eraserActive ? '1' : '';
    }

    private paintMagnet(): void {
        const cell = this.magnetCell;
        const icon = this.magnetIcon;
        if (!cell || !icon) return;
        this.tipText.set(cell, this.t(this.magnetMode === 'off' ? TEXT.magnetOff : this.magnetMode === 'weak' ? TEXT.magnetWeak : TEXT.magnetStrong));
        const on = this.magnetMode !== 'off';
        cell.dataset.active = on ? '1' : '';
        const svg = this.magnetMode === 'strong' ? STRONG_MAGNET_ICON : MAGNET_ICON;
        if (icon.dataset.glyph !== this.magnetMode) {
            icon.dataset.glyph = this.magnetMode;
            icon.innerHTML = hitHtml(svg);
        }
    }

    /** Toggle stay-in-drawing-mode on/off and notify the renderer. */
    private toggleStay(): void {
        this.stayActive = !this.stayActive;
        this.onStayMode(this.stayActive);
        this.paintStay();
    }

    /** Reflect stay-in-drawing-mode externally without notifying back. */
    setStayMode(on: boolean): void {
        this.stayActive = on;
        this.paintStay();
    }

    private paintStay(): void {
        const b = this.stayBtn;
        if (!b) return;
        b.dataset.active = this.stayActive ? '1' : '';
        b.innerHTML = hitHtml(this.stayActive ? STAY_ACTIVE_ICON : STAY_ICON);
    }

    /** Toggle drawings sync on/off and notify the host. */
    private toggleDrawingsSync(): void {
        this.syncActive = !this.syncActive;
        this.onDrawingsSync?.(this.syncActive);
        this.paintDrawingsSync();
    }

    /** Reflect drawings sync externally (e.g. set through the API) without notifying back. */
    setDrawingsSyncMode(on: boolean): void {
        this.syncActive = on;
        this.paintDrawingsSync();
    }

    private paintDrawingsSync(): void {
        const b = this.syncBtn;
        if (!b) return;
        b.dataset.active = this.syncActive ? '1' : '';
    }

    /** Lock (or unlock) every drawing of the chart and notify the host. */
    private toggleLockAll(): void {
        this.lockActive = !this.lockActive;
        this.onLockAll?.(this.lockActive);
        this.paintLock();
    }

    /** Reflect lock-all externally without notifying back. */
    setLockAll(on: boolean): void {
        this.lockActive = on;
        this.paintLock();
    }

    private paintLock(): void {
        const b = this.lockBtn;
        if (!b) return;
        b.dataset.active = this.lockActive ? '1' : '';
        const label = this.t(this.lockActive ? TEXT.unlockAll : TEXT.lockAll);
        b.innerHTML = hitHtml(this.lockActive ? LOCK_ICON : UNLOCK_ICON);
        b.setAttribute('aria-label', label);
        this.tipText.set(b, label);
    }

    private toggleFavoritesBar(): void {
        this.favShown = !this.favShown;
        this.onFavoritesBar?.(this.favShown);
        this.paintFavoritesBar();
    }

    /** Reflect the favorites bar from outside, without notifying back: whether anything is
     *  starred (shows the star button) and whether the bar is on screen (presses it). */
    setFavoritesBar(available: boolean, shown: boolean): void {
        this.favAvailable = available;
        this.favShown = shown;
        this.paintFavoritesBar();
    }

    private paintFavoritesBar(): void {
        const b = this.favBtn;
        if (!b) return;
        b.hidden = !this.favAvailable;
        b.dataset.active = this.favShown ? '1' : '';
        const label = this.t(this.favShown ? TEXT.hideFavorites : TEXT.showFavorites);
        b.innerHTML = hitHtml(STAR_ICON, 26, 'dtb-hit--thin');
        b.setAttribute('aria-label', label);
        this.tipText.set(b, label);
    }

    /** The icon's press: show what is hidden, or hide the last chosen kind. */
    private toggleHide(): void {
        const { drawings, indicators } = this.hidden;
        if (drawings || indicators) this.hide(drawings && indicators ? 'all' : drawings ? 'drawings' : 'indicators', false);
        else this.hide(this.hideScope, true);
    }

    private hide(what: ObjectScope, on: boolean): void {
        if (on) this.hideScope = what;
        this.onHide?.(what, on);
    }

    /** Reflect what the chart has hidden. The host reports it back after {@link onHide} too. */
    setHidden(hidden: Readonly<Record<'drawings' | 'indicators', boolean>>): void {
        this.hidden = hidden;
        this.paintHide();
    }

    private paintHide(): void {
        const cell = this.hideCell;
        const icon = this.hideIcon;
        if (!cell || !icon) return;
        const { drawings, indicators } = this.hidden;
        const on = drawings || indicators;
        const scope: ObjectScope = !on ? this.hideScope : drawings && indicators ? 'all' : drawings ? 'drawings' : 'indicators';
        const tips: Record<ObjectScope, readonly [MessageLike, MessageLike]> = {
            drawings: [TEXT.hideAll, TEXT.showAll],
            indicators: [TEXT.hideIndicatorsTip, TEXT.showIndicatorsTip],
            all: [TEXT.hideEverythingTip, TEXT.showEverythingTip],
        };
        const label = this.t(tips[scope][on ? 1 : 0]);
        cell.dataset.active = on ? '1' : '';
        icon.innerHTML = hitHtml(on ? EYE_OFF_ICON : EYE_ICON);
        icon.setAttribute('aria-label', label);
        this.tipText.set(cell, label);
    }

    private openHideFlyout(): void {
        const cell = this.hideCell;
        if (!cell) return;
        const fly = this.beginFlyout(HIDE_ID, cell);
        const both = this.hidden.drawings && this.hidden.indicators;
        const rows: readonly [ObjectScope, MessageLike][] = [
            ['drawings', TEXT.hideDrawings],
            ['indicators', TEXT.hideIndicators],
            ['all', TEXT.hideBoth],
        ];
        for (const [what, label] of rows) {
            const on = both ? what === 'all' : this.hidden.drawings ? what === 'drawings' : this.hidden.indicators && what === 'indicators';
            fly.appendChild(
                this.makeFlyoutItem({
                    label: this.t(label),
                    selected: on,
                    onSelect: () => {
                        this.closeFlyout();
                        // From "all", a single kind narrows down to it: the other shows again.
                        if (both && what !== 'all') {
                            this.hideScope = what;
                            this.onHide?.(what === 'drawings' ? 'indicators' : 'drawings', false);
                        } else this.hide(what, !on);
                    },
                }),
            );
        }
        announceSurface(fly, true, 'menu', cell);
    }

    /** Reflect the cursor style externally without notifying back. */
    setCursorStyle(style: CursorStyle): void {
        this.cursorStyle = style;
        this.paintCursor();
    }

    private paintCursor(): void {
        const cell = this.cursorCell;
        const icon = this.cursorIcon;
        if (!cell || !icon) return;
        icon.innerHTML = hitHtml(CURSOR_ICONS[this.cursorStyle]);
        const names: Record<CursorStyle, MessageLike> = { cross: TEXT.cross, dot: TEXT.dot, arrow: TEXT.arrowCursor, hand: TEXT.hand, snow: TEXT.snow };
        this.tipText.set(cell, this.t(names[this.cursorStyle]));
    }

    /** Reflect the favorite cursor-menu entries (an open menu repaints its stars in place). */
    setCursorFavorites(ids: readonly string[]): void {
        this.cursorFavs = new Set(ids);
        for (const star of this.starEls.values()) this.paintStar(star.el, star.isOn());
    }

    /** A cursor-menu row's star, when the host keeps cursor favorites. */
    private cursorFavorite(id: string): { key: string; isOn: () => boolean; toggle: () => void } | undefined {
        const report = this.onCursorFavorite;
        if (!report) return undefined;
        return { key: `cursor:${id}`, isOn: () => this.cursorFavs.has(id), toggle: () => report(id, !this.cursorFavs.has(id)) };
    }

    private openCursorFlyout(): void {
        const cell = this.cursorCell;
        if (!cell) return;
        const fly = this.beginFlyout(CURSOR_ID, cell);
        fly.appendChild(this.flyoutHeader(this.t(TEXT.cursor)));
        const rows: readonly [CursorStyle, MessageLike][] = [
            ['cross', TEXT.cross],
            ['arrow', TEXT.arrowCursor],
            ['hand', TEXT.hand],
            ['snow', TEXT.snow],
            ['dot', TEXT.dot],
        ];
        for (const [style, label] of rows) {
            fly.appendChild(
                this.makeFlyoutItem({
                    icon: CURSOR_ICONS[style],
                    label: this.t(label),
                    selected: style === this.cursorStyle && !this.eraserActive,
                    favorite: this.cursorFavorite(style),
                    onSelect: () => {
                        this.closeFlyout();
                        this.cursorStyle = style;
                        this.paintCursor();
                        this.onCursorStyle?.(style);
                        this.onCursorClick();
                    },
                }),
            );
        }
        announceSurface(fly, true, 'menu', cell);
    }

    private openTrashFlyout(): void {
        const cell = this.trashCell;
        const remove = this.onRemove;
        if (!cell || !remove) return;
        const fly = this.beginFlyout(TRASH_ID, cell);
        const { drawings, indicators } = this.counts();
        const rows: readonly [ObjectScope, string][] = [
            ['drawings', this.t(TEXT.removeDrawingCount, { n: drawings })],
            ['indicators', this.t(TEXT.removeIndicatorCount, { n: indicators })],
            ['all', this.t(TEXT.removeAllCount, { drawings, indicators })],
        ];
        for (const [what, label] of rows) {
            fly.appendChild(
                this.makeFlyoutItem({
                    label,
                    onSelect: () => {
                        this.closeFlyout();
                        remove(what);
                    },
                }),
            );
        }
        announceSurface(fly, true, 'menu', cell);
    }

    // ── flyout ──
    /** Create the positioned flyout panel anchored to a cell, register it as open, and start the
     *  outside-dismiss. Callers fill it with items. */
    private beginFlyout(ownerId: string, cell: HTMLElement): HTMLDivElement {
        const t = this.theme;
        const back = this.exitingFlyouts.get(ownerId);
        if (back) {
            this.exitingFlyouts.delete(ownerId);
            back.exit.cancel();
            back.fly.replaceChildren();
        }
        const fly = back?.fly ?? document.createElement('div');
        fly.className = 'dtb-flyout';
        // A detached card like the topbar dropdowns, on the bar's own surface: over a chart of
        // that same color its edge comes from the menu border + shadow.
        fly.style.cssText =
            `position:absolute;z-index:23;display:flex;flex-direction:column;gap:0;padding:8px 0;border-radius:6px;` +
            `background:var(--surface);border:1px solid var(--border);box-shadow:var(--shadow-dialog,var(--shadow));pointer-events:auto;` + // the chart's own color, edged by a thin border
            `overflow-y:auto;overscroll-behavior:contain;`;
        // The flyout is hosted OUTSIDE the bar root (it must escape its overflow), so it
        // carries its own copy of the tokens.
        applyChromeTokens(fly, t);
        // Hover-opened: the menu stays while the pointer is on it and closes once it leaves.
        // Assigned (not added) so a flyout taken back from its exit never stacks handlers.
        fly.onpointerenter = (e) => {
            if (e.pointerType !== 'touch' && this.flyout === fly) this.clearHoverTimers();
        };
        fly.onpointerleave = (e) => {
            if (e.pointerType !== 'touch' && this.flyout === fly) this.leaveMenu();
        };
        this.host.appendChild(fly);
        const r = cell.getBoundingClientRect();
        const rootR = this.root.getBoundingClientRect();
        const hostR = this.host.getBoundingClientRect();
        const top = r.top - hostR.top;
        fly.style.left = `${rootR.right - hostR.left + FLYOUT_GAP}px`;
        fly.style.top = `${top}px`;
        // Cap height to the remaining space in the host so long tool lists scroll instead of clipping.
        fly.style.maxHeight = `${Math.max(120, hostR.height - top - 8)}px`;
        this.flyout = fly;
        this.flyoutOwnerId = ownerId;
        this.flyoutCell = cell;
        cell.classList.add('open'); // keep the opening cell highlighted (+ square its right corners) while open
        this.highlight();
        // dismiss on the next OUTSIDE press; this click's pointerdown already fired, so add synchronously
        document.addEventListener('pointerdown', this.onOutside);
        return fly;
    }

    private openGroupFlyout(group: ToolGroup): void {
        const cell = this.groupCells.get(group.id);
        if (!cell) return;
        const fly = this.beginFlyout(group.id, cell);
        const sections: ToolSection[] = group.sections ?? [{ label: '', tools: group.tools }];
        const actions = group.actions ?? [];
        const badge = sections.some((s) => s.tools.some((tool) => !!tool.icon)) || actions.some((a) => !!a.icon);
        // Without a tool the menu would open on bare commands: the group's name says whose.
        if (group.tools.length === 0) fly.appendChild(this.flyoutHeader(this.t(group.label)));
        for (let si = 0; si < sections.length; si++) {
            const section = sections[si]!;
            // The header carries its own rule, so no separator goes above it.
            if (section.label) fly.appendChild(this.flyoutHeader(this.t(section.label)));
            for (const tool of section.tools) {
                fly.appendChild(
                    this.makeFlyoutItem({
                        icon: tool.icon,
                        badge,
                        label: this.t(tool.label),
                        selected: tool.type === this.active,
                        shortcut: this.shortcuts.get(tool.type),
                        onSelect: () => this.onArm(tool.type),
                        favorite: {
                            key: tool.type,
                            isOn: () => this.favorites.has(tool.type),
                            toggle: () => this.onToggleFavorite(tool.type, !this.favorites.has(tool.type)),
                        },
                    }),
                );
            }
        }
        if (actions.length > 0 && group.tools.length > 0) fly.appendChild(this.flyoutSeparator());
        for (const action of actions) {
            fly.appendChild(
                this.makeFlyoutItem({
                    icon: action.icon ? icon(action.icon) : undefined,
                    badge,
                    label: action.label,
                    action: action.id,
                    onSelect: () => {
                        this.closeFlyout();
                        action.run();
                    },
                }),
            );
        }
        announceSurface(fly, true, 'menu', cell);
    }

    /** The icon picker. A pick arms the stamp tool with it. */
    private openStampFlyout(group: ToolGroup): void {
        const cell = this.groupCells.get(group.id);
        if (!cell) return;
        const fly = this.beginFlyout(group.id, cell);
        fly.style.padding = '0';
        fly.style.overflow = 'hidden';
        // As tall as the host allows, sliding up from the cell to fit.
        const room = this.host.getBoundingClientRect().height - 16;
        const height = Math.min(STAMP_FLYOUT_H, Math.max(200, room));
        fly.style.height = `${height}px`;
        fly.style.maxHeight = `${height}px`;
        fly.style.top = `${Math.max(8, Math.min(parseFloat(fly.style.top) || 0, room + 8 - height))}px`;
        const picker = new StampPicker({
            t: (m) => this.t(m),
            locale: this.i18n?.().locale,
            onPick: (glyph) => {
                this.closeFlyout();
                this.onArm('iconstamp', { props: { glyph } });
            },
        });
        fly.appendChild(picker.el);
        announceSurface(fly, true, 'menu', cell);
    }

    private openMagnetFlyout(): void {
        const cell = this.magnetCell;
        if (!cell) return;
        const fly = this.beginFlyout(MAGNET_ID, cell);
        const modes: readonly [SnapMode, MessageLike, string][] = [
            ['weak', TEXT.weak, MAGNET_ICON],
            ['strong', TEXT.strong, STRONG_MAGNET_ICON],
        ];
        for (const [mode, label, icon] of modes) {
            const on = mode === this.magnetMode;
            fly.appendChild(
                this.makeFlyoutItem({
                    icon,
                    label: this.t(label),
                    selected: on,
                    onSelect: () => {
                        this.applyMagnet(on ? 'off' : mode); // picking the one in use turns the magnet off
                        this.closeFlyout();
                    },
                }),
            );
        }
        announceSurface(fly, true, 'menu', cell);
    }

    private flyoutHeader(text: string): HTMLElement {
        const t = this.theme;
        const header = document.createElement('div');
        header.className = 'dtb-section'; // the rule after the title is the stylesheet's ::after
        header.textContent = upperCase(text, this.i18n?.().locale);
        header.style.cssText =
            `display:flex;align-items:center;gap:8px;padding:8px 14px 4px 14px;font:11px ${t.fontFamily};` +
            `letter-spacing:0.07em;white-space:nowrap;color:var(--fg-muted);user-select:none;`;
        return header;
    }

    private flyoutSeparator(): HTMLElement {
        const div = document.createElement('div');
        div.style.cssText = `height:1px;margin:6px 8px;background:var(--border);`;
        return div;
    }

    /** A flyout row, left to right: optional leading icon badge, label, a check when it's the
     *  selected entry, an optional shortcut hint, and — at the far right — the favorite star (tool
     *  rows). Hover tint is CSS (`.dtb-item:hover`), so navigating the menu stays smooth. */
    private makeFlyoutItem(opts: {
        icon?: string;
        /** Reserve the badge column on an icon-less row (a flyout whose other rows carry icons),
         *  so labels align. A row with an icon always gets its badge. */
        badge?: boolean;
        label: string;
        selected?: boolean;
        /** Shortcut hint (pre-formatted display string) rendered right-aligned, left of the star. */
        shortcut?: string;
        onSelect: () => void;
        /** Star toggle (tool rows only — mode rows have no favorites). */
        favorite?: { key: string; isOn: () => boolean; toggle: () => void };
        /** A command row's action id, written as `data-action`: what tells it from a tool row. */
        action?: string;
    }): HTMLButtonElement {
        const t = this.theme;
        const item = document.createElement('button');
        item.type = 'button';
        item.className = 'dtb-item';
        item.setAttribute('aria-label', opts.label);
        const badged = opts.badge === true || !!opts.icon;
        // A badged row grows to the 24px badge; the wider gap keeps the label clear of its frame.
        const box = badged ? 'gap:10px;padding:6px 10px 6px 8px;' : 'gap:8px;padding:6px 10px 6px 8px;';
        item.style.cssText = `display:flex;align-items:center;${box}margin:0 6px;width:calc(100% - 12px);cursor:pointer;border-radius:6px;font:14px ${t.fontFamily};white-space:nowrap;min-width:196px;box-sizing:border-box;`;
        if (opts.selected) item.dataset.selected = '1';
        if (opts.icon) item.dataset.badged = '1'; // selection then fills the icon frame, not the row
        if (opts.action) item.dataset.action = opts.action;
        if (badged) {
            const badge = document.createElement('span');
            badge.className = 'dtb-badge';
            if (opts.icon) badge.innerHTML = opts.icon;
            item.appendChild(badge);
        }
        const label = document.createElement('span');
        label.textContent = opts.label;
        label.style.cssText = 'flex:1 1 auto;text-align:left;';
        item.appendChild(label);
        if (opts.shortcut) {
            const hint = document.createElement('span');
            hint.className = 'dtb-hint';
            hint.textContent = opts.shortcut;
            hint.style.cssText = `flex:none;margin-left:58px;font:12px ${t.fontFamily};`;
            item.appendChild(hint);
        }
        if (opts.favorite) {
            const star = document.createElement('span');
            star.className = 'dtb-star';
            star.setAttribute('role', 'button');
            this.paintStar(star, opts.favorite.isOn());
            this.starEls.set(opts.favorite.key, { el: star, isOn: opts.favorite.isOn });
            // Swallow the WHOLE pointer sequence: the row arms its tool on click, and a
            // pointerdown that starts on the star must never reach it (nor the flyout's
            // outside-dismiss listener).
            for (const ev of ['pointerdown', 'pointerup', 'mousedown', 'mouseup'] as const) {
                star.addEventListener(ev, (e) => e.stopPropagation());
            }
            star.addEventListener('click', (e) => {
                e.stopPropagation();
                e.preventDefault();
                opts.favorite!.toggle();
            });
            item.appendChild(star);
        }
        item.addEventListener('click', (e) => {
            e.stopPropagation();
            opts.onSelect();
        });
        return item;
    }

    private readonly onOutside = (e: PointerEvent): void => {
        const target = e.target as Node;
        // presses inside the toolbar (cells) are handled by their own click handlers — don't
        // dismiss here, or a cell's pointerdown would close the menu before its click can act.
        if (this.flyout && !this.flyout.contains(target) && !this.root.contains(target)) this.closeFlyout();
    };

    private closeFlyout(): void {
        if (this.hoverCloseTimer) {
            clearTimeout(this.hoverCloseTimer);
            this.hoverCloseTimer = null;
        }
        this.starEls.clear();
        const fly = this.flyout;
        if (fly) {
            // Cleared before announcing: a listener that closes the flyout must not re-enter.
            this.flyout = null;
            announceSurface(fly, false, 'menu', this.flyoutCell);
            const owner = this.flyoutOwnerId ?? '';
            const exit = holdForExit(fly, () => {
                if (this.exitingFlyouts.get(owner)?.fly === fly) this.exitingFlyouts.delete(owner);
                fly.remove();
            });
            if (exit) this.exitingFlyouts.set(owner, { fly, exit });
            this.flyoutCell?.classList.remove('open');
            this.flyoutCell = null;
            this.flyoutOwnerId = null;
            document.removeEventListener('pointerdown', this.onOutside);
            this.highlight();
        }
    }

    private paintGroupIcon(group: ToolGroup): void {
        const iconBtn = this.groupIcons.get(group.id);
        if (!iconBtn) return;
        const tool = this.toolOf(group);
        iconBtn.innerHTML = hitHtml(tool?.icon ?? group.icon ?? EMPTY_GROUP_ICON);
        // The tip names the tool the icon arms (the group's last-used), not the group label.
        const cell = this.groupCells.get(group.id);
        if (cell) this.tipText.set(cell, this.t(tool?.label ?? group.label));
    }

    /** Reconcile active tints from state (armed group / open flyout / cursor / modes). Active is a
     *  `data-active` attribute the stylesheet paints — no inline background, so hover never sticks. */
    private highlight(): void {
        const activeGroup = this.active ? this.def.groups.find((g) => g.tools.some((t) => t.type === this.active)) : null;
        for (const [id, cell] of this.groupCells) {
            const on = id === activeGroup?.id; // armed group only — an open flyout tints its cell via `.open`
            cell.dataset.active = on ? '1' : '';
        }
        if (this.trashCell) this.trashCell.dataset.active = this.eraserActive ? '1' : '';
        const cursorOn = this.active == null && !this.measureActive && !this.eraserActive && !this.zoomActive ? '1' : '';
        if (this.cursorBtn) this.cursorBtn.dataset.active = cursorOn;
        if (this.cursorCell) this.cursorCell.dataset.active = cursorOn;
        this.paintMeasure();
        this.paintZoom();
        this.paintEraser();
        this.paintMagnet();
        this.paintStay();
    }

    private makeButton(icon: string, title: string, onClick: () => void): HTMLButtonElement {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'dtb-btn';
        btn.setAttribute('aria-label', title); // not `title` — we render our own 2s-dwell tooltip
        this.tipText.set(btn, title);
        if (icon) btn.innerHTML = hitHtml(icon);
        this.tipDisposers.push(
            attachChromeTooltip(btn, { host: this.host, theme: () => this.theme, text: () => this.tipText.get(btn) ?? title, placement: 'right' }),
        );
        btn.addEventListener('click', onClick);
        return btn;
    }

    private divider(): HTMLElement {
        const d = document.createElement('div');
        d.style.cssText = `height:1px;margin:5px 12px;flex:none;background:var(--border);`;
        return d;
    }
}

/** The stamp picker's height when the host has the room. */
const STAMP_FLYOUT_H = 679;

const MAGNET_ID = '__magnet__';
const TRASH_ID = '__trash__';
const HIDE_ID = '__hide__';
const CURSOR_ID = '__cursor__';

const STYLE_ID = 'drawing-toolbar-styles';
/** Inject the scoped CSS that inline styles can't express: the centered hit-square that carries the
 *  hover/active/open tint (so the highlight hugs the icon rather than filling the row) — all
 *  `:hover`/`[data-active]`/`.open`-driven and transitioned so
 *  state changes never lag or stick. Colors come from CSS variables on the root (set in
 *  {@link DrawingToolbar.styleRoot}). Idempotent — one shared sheet for all toolbars. */
function ensureStyles(): void {
    if (typeof document === 'undefined') return;
    let s = document.getElementById(STYLE_ID) as HTMLStyleElement | null;
    if (!s) {
        s = document.createElement('style');
        s.id = STYLE_ID;
        document.head.appendChild(s);
    }
    s.textContent = css`@layer chrome {

.dtb{font-family:${t.font};}
.dtb-hit{width:34px;height:34px;display:flex;align-items:center;justify-content:center;border-radius:6px;color:${t.fg.muted};transition:background ${t.dur.fast} ease,color ${t.dur.fast} ease,transform ${t.dur.fast} ease;}
.dtb-btn:active .dtb-hit,.dtb-icon:active .dtb-hit{transform:scale(0.92);}
/* A 1.2px line on screen, like the topbar's. Stroked glyphs take it whole, whatever their grid.
   Filled ones are drawn with 1px lines on a 28px grid: an outline adds what is missing at the
   size they show (--glyph-scale: shown size / 28). */
:is(.dtb-hit,.dtb-badge) svg *{vector-effect:non-scaling-stroke;}
:is(.dtb-hit,.dtb-badge) :is(svg[stroke],svg [stroke],svg [stroke-width]){stroke-width:1.2px;}
:is(.dtb-hit,.dtb-badge) svg[data-own]:not([stroke]) :is(path,circle):not([stroke],[stroke] *){stroke:currentColor;stroke-width:calc(1.2px - 1px * var(--glyph-scale,1));}
.dtb-badge{--glyph-scale:.786;}
.dtb-hit .dtb-tilt{--glyph-scale:.88;}
.dtb-badge .dtb-tilt{--glyph-scale:.69;}
.dtb-btn{position:relative;width:100%;height:36px;flex:none;display:flex;align-items:center;justify-content:center;cursor:pointer;color:inherit;background:transparent;border:none;padding:0;transition:color ${t.dur.fast} ease;}
.dtb-btn[hidden]{display:none;}
/* Hover (chưa chọn): nền xám. Đang chọn: đảo màu theo theme — ô nền đậm + icon sáng ở theme light, ô nền sáng + icon tối ở theme dark. */
.dtb-btn:hover .dtb-hit{background:${t.hover};color:${t.fg.bright};}
.dtb-btn[data-active='1'] .dtb-hit{background:${t.fg.bright};color:${t.bg};}
.dtb-cell{position:relative;display:flex;align-items:center;justify-content:center;width:100%;height:36px;flex:none;}
.dtb-icon{flex:none;width:100%;height:36px;display:flex;align-items:center;justify-content:center;background:transparent;border:none;color:inherit;cursor:pointer;padding:0;transition:color ${t.dur.fast} ease;}
.dtb-cell.open .dtb-icon .dtb-hit{background:${t.hover};color:${t.fg.bright};}
.dtb-cell[data-active='1'] .dtb-icon .dtb-hit{background:${t.fg.bright};color:${t.bg};}
.dtb-icon:hover .dtb-hit{background:${t.hover};color:${t.fg.bright};}
.dtb-hit svg{transition:transform ${t.dur.fast} ease,filter ${t.dur.fast} ease;}
/* The glyphs are mostly filled paths, which stroke-width can't thicken: offset copies of the glyph do. */
.dtb-btn:hover .dtb-hit svg,.dtb-icon:hover .dtb-hit svg{transform:scale(1.08);filter:drop-shadow(0.15px 0 0 currentColor);}
.dtb-btn:hover .dtb-hit.dtb-hit--thin svg{filter:none;}
.dtb-btn:focus-visible .dtb-hit,.dtb-icon:focus-visible .dtb-hit{box-shadow:0 0 0 2px color-mix(in srgb,${t.selected.bg} 45%,transparent);}
.dtb-btn.dtb-bottom{margin-top:auto;}
.dtb-hider{all:unset;position:absolute;bottom:58px;z-index:22;display:block;width:9px;height:27px;line-height:0;cursor:pointer;}
.dtb-hider svg{display:block;filter:drop-shadow(0 1px 2px rgba(0,0,0,0.18));}
.dtb-hider svg path{transition:fill 60ms ease,stroke 60ms ease;}
.dtb-hider .dtb-hider-bg{fill:${t.bg};stroke:${t.border};}
.dtb-hider .dtb-hider-arrow{stroke:${t.fg};}
.dtb-hider:hover .dtb-hider-bg,.dtb-hider[data-collapsed='1'] .dtb-hider-bg{fill:${t.selected.bg};stroke:${t.selected.bg};}
.dtb-hider:hover .dtb-hider-arrow,.dtb-hider[data-collapsed='1'] .dtb-hider-arrow{stroke:${t.selected.fg};}
.dtb-hider[data-collapsed='1'] svg{transform:rotate(180deg);}
.dtb-item{background:transparent;border:none;color:${t.fg};transition:background ${t.dur.fast} ease;}
.dtb-item:hover{background:${t.hover};}
.dtb-item:not([data-badged])[data-selected='1']{background:${t.selected.bg};color:${t.selected.fg};}
.dtb-section::after{content:'';flex:1 1 auto;height:1px;background:${t.border};}
.dtb-badge{width:24px;height:24px;padding:0;box-sizing:border-box;display:flex;align-items:center;justify-content:center;flex:none;background:color-mix(in srgb,${t.fg} 6%,transparent);border:1px solid ${t.border};border-radius:6px;color:${t.fg.muted};transition:transform ${t.dur.fast} ease;}
.dtb-item:hover .dtb-badge:not(:empty){transform:scale(1.08);}
.dtb-badge:empty{background:transparent;border-color:transparent;}
.dtb-item[data-badged][data-selected='1'] .dtb-badge{background:${t.selected.bg};border-color:${t.selected.bg};color:${t.selected.fg};}
.dtb-badge svg{width:100%;height:100%;}
.dtb-hint{color:${t.fg.faint};}
.dtb-star{width:22px;height:22px;margin:-2px -4px -2px 0;box-sizing:border-box;display:flex;align-items:center;justify-content:center;flex:none;opacity:0;color:${t.fg.muted};border-radius:6px;transition:opacity .1s ease,color .1s ease,background .1s ease;}
.dtb-star svg{width:18px;height:18px;}
.dtb-item:hover .dtb-star{opacity:1;}
.dtb-star:hover{opacity:1;background:${t.hover.strong};color:${t.fg};}
.dtb-star.fav{opacity:1;color:${t.selected.bg};}
.dtb-item:not([data-badged])[data-selected='1'] .dtb-star{color:${t.selected.fg};}
.dtb-item:not([data-badged])[data-selected='1'] .dtb-star:hover{background:color-mix(in srgb,${t.selected.fg} 10%,${t.selected.bg});color:${t.selected.fg};}
}`;
}

// Toolbar glyphs (icons.ts), 28×28.
const CURSOR_ICON = TOOLBAR_ICONS.cursor;
const CURSOR_ICONS: Record<CursorStyle, string> = { cross: TOOLBAR_ICONS.cursor, dot: TOOLBAR_ICONS.dot, arrow: TOOLBAR_ICONS.arrow, hand: TOOLBAR_ICONS.hand, snow: TOOLBAR_ICONS.snow };
const RULER_ICON = TOOLBAR_ICONS.measure;
const ZOOM_ICON = TOOLBAR_ICONS.zoom;
const ZOOM_OUT_ICON = TOOLBAR_ICONS.zoomOut;
/** Lean a magnet 45° to the right. It is scaled down so the diagonal stays the size of its
 *  neighbours; `.dtb-tilt` makes up for the line the scaling thins out. */
const tiltMagnet = (svg: string): string =>
    svg
        .replace(/^(<svg[^>]*>)/, '$1<g class="dtb-tilt" transform="translate(14 14) rotate(45) scale(.88) translate(-14 -13.5)">')
        .replace('</svg>', '</g></svg>');
const MAGNET_ICON = tiltMagnet(TOOLBAR_ICONS.magnet);
const STRONG_MAGNET_ICON = tiltMagnet(TOOLBAR_ICONS.strongMagnet);
const STAY_ICON = TOOLBAR_ICONS.stay;
const STAY_ACTIVE_ICON = TOOLBAR_ICONS.stayActive;
const SYNC_ICON = TOOLBAR_ICONS.sync;
const ERASER_ICON = TOOLBAR_ICONS.eraser;
const LOCK_ICON = TOOLBAR_ICONS.lockActive;
const UNLOCK_ICON = TOOLBAR_ICONS.lock;
const EYE_ICON = TOOLBAR_ICONS.hide;
const EYE_OFF_ICON = TOOLBAR_ICONS.hideActive;
const TRASH_ICON = TOOLBAR_ICONS.remove;
const OBJECTS_ICON = TOOLBAR_ICONS.objects;
/** The edge tab's pill (9×27) with its chevron; colors come from the stylesheet. */
const HIDER_SVG =
    '<svg xmlns="http://www.w3.org/2000/svg" width="9" height="27" viewBox="0 0 9 27"><g fill="none" fill-rule="evenodd">' +
    '<path class="dtb-hider-bg" d="M4.5.5a4 4 0 0 1 4 4v18a4 4 0 1 1-8 0v-18a4 4 0 0 1 4-4z"/>' +
    '<path class="dtb-hider-arrow" d="M5.5 10l-2 3.5 2 3.5"/></g></svg>';
/** A host group kept on the bar empty, registered without an icon of its own. */
const EMPTY_GROUP_ICON = icon('plus');
const STAR_ICON = TOOLBAR_ICONS.star;
const STAR_FILLED_ICON = TOOLBAR_ICONS.starFilled;

/** Force an inline SVG icon to fill its 18px slot. */
function sizedIcon(svg: string): string {
    return svg.replace('<svg ', '<svg width="100%" height="100%" ');
}

/** Wrap an SVG in a centered, fixed-size span (default 18px) so it sits consistently in a button. */
function iconSpan(svg: string, size = 18): string {
    if (!svg) return '';
    return `<span style="width:${size}px;height:${size}px;display:flex;align-items:center;justify-content:center;">${sizedIcon(svg)}</span>`;
}

/** A button's inner content: the glyph inside a centered square (`.dtb-hit`) that carries the
 *  hover/active highlight, so the tint hugs the icon instead of stretching across the whole row. */
function hitHtml(svg: string, iconSize = 28, extraClass = ''): string {
    return `<span class="dtb-hit${extraClass ? ' ' + extraClass : ''}">${iconSpan(svg, iconSize)}</span>`;
}

