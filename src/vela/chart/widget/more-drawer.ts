// The three-dots drawer (mobile) — the catch-all for everything the hidden topbar and
// desktop bottombar used to carry: undo/redo/screenshot as an action row, then rows for
// chart type, the multi-chart layout (workspace shells), the side panels (data window,
// object tree, contributed), alerts, every contributed topbar action, and Chart settings
// last. Chart type,
// layout and alerts open as IN-DRAWER sub-views with a back button — a drawer inside a
// drawer would stack sheets. Time zone lives on a long-press of the time axis (see
// `timezone-drawer.ts`), not here.
import { msg } from '../core/i18n/message';
import { eventTimeText, textOf } from '../core/i18n/text';
import type { MessageArgs, MessageLike, Translator } from '../core/i18n/types';
import { Drawer } from '@luxalgo/vela-ui/drawer';
import { iconEl } from '@luxalgo/vela-ui/icons';
import { injectChromeStyles } from '../ui/chromeStyles';
import { layoutGridCanvas, layoutPresetsEl, paintLayoutGrid, type LayoutPickerPreset, type LayoutPickerShape, type LayoutPickerSync } from './layout-picker';
import { css } from '@luxalgo/vela-ui/css';
import { t } from '@luxalgo/vela-ui/t';

const TEXT = {
    compare: msg('widget.moreDrawer.compare', 'Compare symbol'),
    chartType: msg('widget.moreDrawer.chartType', 'Chart type'),
    layout: msg('widget.moreDrawer.layout', 'Layout'),
    alerts: msg('widget.moreDrawer.alerts', 'Alerts'),
    undo: msg('widget.moreDrawer.undo', 'Undo'),
    redo: msg('widget.moreDrawer.redo', 'Redo'),
    screenshot: msg('widget.moreDrawer.screenshot', 'Screenshot'),
    // Same ids (and English) as the desktop capture menu: one translation for both.
    snapshot: msg('workspace.capture.screenshot', 'Screenshot'),
    record: msg('workspace.capture.record', 'Record'),
    stopRecording: msg('workspace.capture.stop', 'Stop recording'),
    // Same heading (and translations) as the desktop layout dropdown's sync column.
    sync: msg('widget.layoutPicker.sync', 'Sync in layout'),
    noAlerts: msg('widget.moreDrawer.noAlerts', 'No alerts yet.'),
    alert: msg('widget.moreDrawer.alert', '{title}: {message}'),
    // Same id as the bottom bar's former settings stop, so every locale already translates it.
    chartSettings: msg('widget.mobileBar.chartSettings', 'Chart settings'),
};

const STYLE_ID = 'widget-more-drawer';
const CSS = css`@layer chrome {

.md-actions {
    display: flex;
    gap: 6px;
    padding: 2px 2px 10px;
    border-bottom: 1px solid ${t.border};
}
.md-action {
    all: unset;
    box-sizing: border-box;
    flex: 1 1 0;
    min-height: 48px;
    display: inline-flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 4px;
    border-radius: 6px;
    font-size: 11px;
    color: ${t.fg};
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
}
.md-action:active { background: ${t.hover}; }
.md-action:disabled { opacity: 0.35; cursor: default; }
.md-action .icon { font-size: 17px; width: 17px; height: 17px; }
/* The topbar camera is drawn on a 28 grid with margins: a larger box gives it the glyph size of
   the 16-grid icons beside it, and the stroke is set to their weight (the topbar's own rule). */
:is(.md-action, .md-back) .icon:has(> svg[data-top]) { font-size: 21px; width: 21px; height: 21px; margin-block: -2px; }
:is(.md-action, .md-back) .icon > svg[data-top='line'] path { stroke-width: 1.5px; }
.md-list { padding: 6px 0 4px; }
.md-row {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 46px;
    padding: 0 2px;
    border-radius: 6px;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
}
.md-row:active { background: ${t.hover}; }
.md-row[data-checked='1'] { background: ${t.hover.strong}; }
.md-row[data-disabled] { opacity: 0.4; cursor: default; }
.md-row[data-disabled]:active { background: transparent; }
.md-row .icon { flex: none; font-size: 17px; width: 17px; height: 17px; color: ${t.fg.muted}; }
/* A glyph drawn small inside its grid (the candles): a bigger icon, with the margin taking back the
   extra width so the label stays where every other row's label is. */
.md-row[data-big-icon] > .icon { font-size: 20px; width: 20px; height: 20px; margin-inline: -2px -1px; }
.md-row-label { flex: 1 1 auto; min-width: 0; font-size: 14px; color: ${t.fg.bright}; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.md-row-text { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
.md-row-description { font-size: 12.5px; line-height: 1.35; color: ${t.fg.muted}; }
.md-row[data-described] { align-items: flex-start; padding-block: 12px; }
.md-row[data-described] .md-row-label { white-space: normal; font-size: 15px; }
.md-row[data-described] > .icon { font-size: 22px; width: 22px; height: 22px; margin-top: 1px; }
.md-row-value { flex: none; font-size: 13px; color: ${t.fg.muted}; }
.md-back {
    all: unset;
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 42px;
    padding: 0 2px;
    font-size: 14px;
    font-weight: 600;
    color: ${t.fg.bright};
    cursor: pointer;
    border-bottom: 1px solid ${t.border};
    width: 100%;
    box-sizing: border-box;
    -webkit-tap-highlight-color: transparent;
}
/* The layout sub-view's buttons, touch-sized (the base ones are popover-sized for a mouse). */
.md-layouts { display: flex; flex-direction: column; align-items: center; padding: 14px 0 10px; }
.md-layouts .lp-grid { grid-template-columns: repeat(4, 44px); grid-auto-rows: 44px; gap: 8px; }
.md-layouts .lp-presets { grid-template-columns: repeat(3, 64px); gap: 6px; margin-top: 14px; padding-top: 10px; }
.md-layouts .lp-preset { height: 52px; }
.md-layouts .lp-shape { --lp-gap: 3px; width: 48px; height: 38px; }
.md-section {
    padding: 12px 2px 4px;
    font-size: 12px;
    font-weight: 600;
    letter-spacing: 0.4px;
    text-transform: uppercase;
    color: ${t.fg.muted};
}
.md-row[data-described] > .lp-switch { align-self: center; margin-inline-start: 0; }
.md-empty { padding: 18px 2px; color: ${t.fg.muted}; font-size: 13px; }

}`;

export interface MoreDrawerAction {
    label: string;
    icon?: string;
    run: () => void;
}

export interface MoreDrawerOptions {
    host: HTMLElement;
    /** Omitted (with onRedo) ⇒ no undo/redo action buttons — the shell's topbar
     *  composition removed `'undo-redo'`; the keyboard chords are the shell's call. */
    onUndo?: () => void;
    onRedo?: () => void;
    /** Omitted ⇒ no Screenshot row (composition removed `'screenshot'`). Used when a plugin
     *  overrides the screenshot slot (then there is no Record row). */
    onScreenshot?: () => void;
    /** Omitted ⇒ no Screenshot / Record rows. Given, the two sit as separate rows above
     *  Chart settings (Record reads Stop while a recording runs, read at render). */
    capture?: {
        onSnapshot: () => void;
        onRecord: () => void;
        onStopRecording: () => void;
        recording: () => boolean;
    };
    /** Omitted ⇒ no Compare symbol row (composition removed `'compare'`). */
    onCompare?: () => void;
    /** Omitted ⇒ no Chart settings row. Given, the last row of the list. */
    onSettings?: () => void;
    canUndo: () => boolean;
    canRedo: () => boolean;
    /** Chart style list + current selection (read live at open). An `unavailable` style is
     *  listed greyed, with `title` as its tooltip, and cannot be picked. */
    priceStyles: () => Array<{ id: string; label: string; icon?: string; unavailable?: boolean; title?: string }>;
    priceStyle: () => string;
    onPriceStyle: (id: string) => void;
    /** Docked side panels (built-in + contributed), toggled by id. */
    panels: () => Array<{ id: string; title: string; icon: string }>;
    onTogglePanel: (id: string) => void;
    /** Omitted ⇒ no Alerts row (composition removed `'alerts'`). */
    alerts?: () => Array<{ title: string; message: string; time: number }>;
    /** Contributed topbar actions, projected as plain rows at the end of the list. */
    actions: () => MoreDrawerAction[];
    /** Contributed PRIMARY actions (left cluster, menu-placed) — rows right after Layout. */
    primaryActions?: () => MoreDrawerAction[];
    /** Multi-chart layout switching (workspace shells) — the row is hidden when omitted.
     *  The sub-view carries the SAME surface as the desktop layout dropdown: the grid
     *  canvas, the uneven presets and the sync switches. Everything is read live at open. */
    layout?: {
        /** The current layout's name, shown on the Layout row. */
        label: () => string;
        /** Current layout's canvas shape (null = one the canvas cannot express). */
        shape: () => LayoutPickerShape | null;
        presets: () => LayoutPickerPreset[];
        onSelectGrid: (rows: number, cols: number) => void;
        onSelectPreset: (id: string) => void;
        syncs?: () => LayoutPickerSync[];
        onToggleSync?: (id: string) => void;
        /** The current layout's 16px glyph (`<svg>` markup) for the Layout row. Omitted
         *  ⇒ the registered `'layout'` icon. */
        glyph?: () => string;
    };
    onOpenChange?: (open: boolean) => void;
    /** The shell's translator. Absent: English. */
    i18n?: Translator;
}

type MoreView = 'main' | 'style' | 'layout' | 'alerts';

export class MoreDrawer {
    private readonly drawer: Drawer;
    private view: MoreView = 'main';

    constructor(private readonly opts: MoreDrawerOptions) {
        injectChromeStyles(STYLE_ID, CSS, opts.host.ownerDocument);
        this.drawer = new Drawer({ host: opts.host, onOpenChange: opts.onOpenChange });
    }

    open(): void {
        this.view = 'main';
        this.render();
        this.drawer.show();
    }

    close(): void {
        this.drawer.hide();
    }

    destroy(): void {
        this.drawer.destroy();
    }

    private t(text: MessageLike, values?: MessageArgs): string {
        return textOf(this.opts.i18n, text, values);
    }

    private show(view: MoreView): void {
        this.view = view;
        this.render();
    }

    private render(): void {
        const doc = this.drawer.body.ownerDocument;
        this.drawer.body.replaceChildren();

        if (this.view !== 'main') {
            const back = doc.createElement('button');
            back.className = 'md-back';
            back.appendChild(iconEl('chevron-left', doc));
            back.appendChild(doc.createTextNode(this.t(this.view === 'style' ? TEXT.chartType : this.view === 'layout' ? TEXT.layout : TEXT.alerts)));
            back.addEventListener('click', () => this.show('main'));
            this.drawer.body.appendChild(back);
        }

        if (this.view === 'main') this.renderMain(doc);
        else if (this.view === 'style') this.renderStyle(doc);
        else if (this.view === 'layout') this.renderLayout(doc);
        else this.renderAlerts(doc);
    }

    private row(doc: Document, label: string, opts: { icon?: string; bigIcon?: boolean; glyph?: string; description?: string; value?: string; chevron?: boolean; checked?: boolean; disabled?: boolean; title?: string; onClick: () => void }): HTMLElement {
        const el = doc.createElement('div');
        el.className = 'md-row';
        if (opts.title) el.title = opts.title;
        if (opts.icon) {
            const icon = iconEl(opts.icon, doc);
            if (opts.glyph) icon.innerHTML = opts.glyph;
            if (opts.bigIcon) el.dataset.bigIcon = '1';
            el.appendChild(icon);
        }
        const text = doc.createElement('span');
        text.className = 'md-row-label';
        text.textContent = label;
        if (opts.description) {
            // Two-line row: the title over a muted description (the capture view's cards).
            el.dataset.described = '1';
            const block = doc.createElement('span');
            block.className = 'md-row-text';
            const description = doc.createElement('span');
            description.className = 'md-row-description';
            description.textContent = opts.description;
            block.append(text, description);
            el.appendChild(block);
        } else {
            el.appendChild(text);
        }
        if (opts.value) {
            const value = doc.createElement('span');
            value.className = 'md-row-value';
            value.textContent = opts.value;
            el.appendChild(value);
        }
        if (opts.checked) el.dataset.checked = '1';
        if (opts.chevron) el.appendChild(iconEl('chevron-right', doc));
        if (opts.disabled) {
            el.dataset.disabled = '';
            el.setAttribute('aria-disabled', 'true');
            return el;
        }
        el.addEventListener('click', opts.onClick);
        return el;
    }

    private renderMain(doc: Document): void {
        const actions = doc.createElement('div');
        actions.className = 'md-actions';
        const action = (icon: string, label: MessageLike, enabled: boolean, run: () => void, stay = false): void => {
            const b = doc.createElement('button');
            b.className = 'md-action';
            b.disabled = !enabled;
            b.appendChild(iconEl(icon, doc));
            b.appendChild(doc.createTextNode(this.t(label)));
            b.addEventListener('click', () => {
                run();
                if (!stay) this.drawer.hide();
            });
            actions.appendChild(b);
        };
        if (this.opts.onUndo) action('undo', TEXT.undo, this.opts.canUndo(), this.opts.onUndo);
        if (this.opts.onRedo) action('redo', TEXT.redo, this.opts.canRedo(), this.opts.onRedo);
        if (actions.childElementCount > 0) this.drawer.body.appendChild(actions);

        const list = doc.createElement('div');
        list.className = 'md-list';
        if (this.opts.onCompare) {
            list.appendChild(
                this.row(doc, this.t(TEXT.compare), {
                    icon: 'circle-plus',
                    onClick: () => {
                        this.drawer.hide();
                        this.opts.onCompare?.();
                    },
                }),
            );
        }
        const current = this.opts.priceStyles().find((s) => s.id === this.opts.priceStyle());
        list.appendChild(this.row(doc, this.t(TEXT.chartType), { icon: current?.icon ?? 'style-candles', bigIcon: true, value: current?.label, chevron: true, onClick: () => this.show('style') }));
        if (this.opts.layout) {
            list.appendChild(this.row(doc, this.t(TEXT.layout), { icon: 'layout', glyph: this.opts.layout.glyph?.(), value: this.opts.layout.label(), chevron: true, onClick: () => this.show('layout') }));
        }
        for (const act of this.opts.primaryActions?.() ?? []) list.appendChild(this.actionRow(doc, act));
        for (const panel of this.opts.panels()) {
            list.appendChild(
                this.row(doc, panel.title, {
                    icon: panel.icon,
                    onClick: () => {
                        this.opts.onTogglePanel(panel.id);
                        this.drawer.hide();
                    },
                }),
            );
        }
        if (this.opts.alerts) {
            const alertCount = this.opts.alerts().length;
            list.appendChild(this.row(doc, this.t(TEXT.alerts), { icon: 'bell', value: alertCount > 0 ? String(alertCount) : undefined, chevron: true, onClick: () => this.show('alerts') }));
        }
        for (const act of this.opts.actions()) list.appendChild(this.actionRow(doc, act));
        // Screenshot and Record: two plain rows (a pick closes the drawer, then runs; a
        // recording then shows its bar over the charts).
        const capture = this.opts.capture;
        const pick = (run: () => void) => (): void => {
            this.drawer.hide();
            run();
        };
        if (capture) {
            list.appendChild(this.row(doc, this.t(TEXT.snapshot), { icon: 'rec-camera', onClick: pick(capture.onSnapshot) }));
            list.appendChild(
                capture.recording()
                    ? this.row(doc, this.t(TEXT.stopRecording), { icon: 'rec-stop', onClick: pick(capture.onStopRecording) })
                    : this.row(doc, this.t(TEXT.record), { icon: 'rec-video', onClick: pick(capture.onRecord) }),
            );
        } else if (this.opts.onScreenshot) {
            list.appendChild(this.row(doc, this.t(TEXT.screenshot), { icon: 'rec-camera', onClick: pick(this.opts.onScreenshot) }));
        }
        if (this.opts.onSettings) {
            list.appendChild(
                this.row(doc, this.t(TEXT.chartSettings), {
                    icon: 'gear',
                    onClick: () => {
                        // Close first: the settings dialog must not open under the drawer.
                        this.drawer.hide();
                        this.opts.onSettings?.();
                    },
                }),
            );
        }
        this.drawer.body.appendChild(list);
    }

    /** A contributed action's row: runs it and closes the drawer. */
    private actionRow(doc: Document, act: MoreDrawerAction): HTMLElement {
        return this.row(doc, act.label, {
            icon: act.icon,
            onClick: () => {
                act.run();
                this.drawer.hide();
            },
        });
    }

    private renderStyle(doc: Document): void {
        const list = doc.createElement('div');
        list.className = 'md-list';
        const current = this.opts.priceStyle();
        for (const style of this.opts.priceStyles()) {
            list.appendChild(
                this.row(doc, style.label, {
                    icon: style.icon,
                    checked: style.id === current,
                    disabled: style.unavailable,
                    title: style.title,
                    onClick: () => {
                        this.opts.onPriceStyle(style.id);
                        this.drawer.hide();
                    },
                }),
            );
        }
        this.drawer.body.appendChild(list);
    }

    private renderLayout(doc: Document): void {
        const layout = this.opts.layout;
        if (!layout) return;
        const list = doc.createElement('div');
        list.className = 'md-list';
        // The desktop dropdown's canvas and presets, touch-sized; a tap applies the layout.
        const wrap = doc.createElement('div');
        wrap.className = 'md-layouts';
        const { el: grid, squares } = layoutGridCanvas(
            doc,
            (rows, cols) => {
                layout.onSelectGrid(rows, cols);
                this.drawer.hide();
            },
            this.opts.i18n,
        );
        paintLayoutGrid(squares, layout.shape());
        const presets = layoutPresetsEl(doc, layout.presets(), (id) => {
            layout.onSelectPreset(id);
            this.drawer.hide();
        });
        wrap.append(grid, presets);
        list.appendChild(wrap);
        const syncs = layout.syncs?.() ?? [];
        if (syncs.length > 0) {
            const heading = doc.createElement('div');
            heading.className = 'md-section';
            heading.textContent = this.t(TEXT.sync);
            list.appendChild(heading);
            for (const s of syncs) {
                // The desktop dropdown's switch row; the hint (its "?" tooltip there) sits under the label.
                const row = this.row(doc, s.label, {
                    description: s.hint,
                    onClick: () => {
                        layout.onToggleSync?.(s.id);
                        this.render(); // a toggle stays in the drawer — reflect the flip in place
                    },
                });
                const pill = doc.createElement('span');
                pill.className = 'lp-switch' + (s.checked ? ' on' : '');
                pill.setAttribute('aria-hidden', 'true');
                row.setAttribute('role', 'switch');
                row.setAttribute('aria-checked', String(s.checked));
                row.appendChild(pill);
                list.appendChild(row);
            }
        }
        this.drawer.body.appendChild(list);
    }

    private renderAlerts(doc: Document): void {
        const alerts = this.opts.alerts?.() ?? [];
        if (alerts.length === 0) {
            const empty = doc.createElement('div');
            empty.className = 'md-empty';
            empty.textContent = this.t(TEXT.noAlerts);
            this.drawer.body.appendChild(empty);
            return;
        }
        const list = doc.createElement('div');
        list.className = 'md-list';
        for (const a of alerts) {
            list.appendChild(this.row(doc, this.t(TEXT.alert, { title: a.title, message: a.message }), { value: eventTimeText(a.time, this.opts.i18n), onClick: () => undefined }));
        }
        this.drawer.body.appendChild(list);
    }
}
