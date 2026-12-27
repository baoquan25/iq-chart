// The right-click menu of a drawing, in order: its saved looks, its place in the
// stack, the intervals it shows on, then copy / lock / hide / remove and its settings. It stands in
// for the chart's own menu while the pointer is over a drawing.
import type { Chart } from '../Vela';
import { getDrawingType, timeframeBandOf, TIMEFRAME_BANDS, type SerializedDrawing } from '../core/drawings';
import { msg } from '../core/i18n/message';
import { textOf } from '../core/i18n/text';
import type { MessageDescriptor } from '../core/i18n/types';
import type { MenuItemDescriptor } from '@luxalgo/vela-ui/dropdown-menu';
import { createButton } from '@luxalgo/vela-ui/button';
import { Dialog } from '@luxalgo/vela-ui/dialog';

const TEXT = {
    template: msg('widget.drawingMenu.template', 'Template'),
    saveTemplate: msg('widget.drawingMenu.saveTemplate', 'Save as…'),
    saveTemplateTitle: msg('widget.drawingMenu.saveTemplateTitle', 'Save drawing template'),
    templateName: msg('widget.drawingMenu.templateName', 'Template name'),
    save: msg('widget.drawingMenu.save', 'Save'),
    applyDefaults: msg('widget.drawingMenu.applyDefaults', 'Apply defaults'),
    visualOrder: msg('widget.drawingMenu.visualOrder', 'Visual order'),
    front: msg('widget.drawingMenu.front', 'Bring to front'),
    forward: msg('widget.drawingMenu.forward', 'Bring forward'),
    back: msg('widget.drawingMenu.back', 'Send to back'),
    backward: msg('widget.drawingMenu.backward', 'Send backward'),
    intervals: msg('widget.drawingMenu.intervals', 'Visibility on intervals'),
    above: msg('widget.drawingMenu.above', 'Current interval and above'),
    below: msg('widget.drawingMenu.below', 'Current interval and below'),
    only: msg('widget.drawingMenu.only', 'Current interval only'),
    all: msg('widget.drawingMenu.allIntervals', 'All intervals'),
    objectTree: msg('widget.drawingMenu.objectTree', 'Object tree…'),
    clone: msg('widget.drawingMenu.clone', 'Clone'),
    cloneHint: msg('widget.drawingMenu.cloneHint', 'Ctrl + Drag'),
    copy: msg('widget.drawingMenu.copy', 'Copy'),
    lock: msg('widget.drawingMenu.lock', 'Lock'),
    unlock: msg('widget.drawingMenu.unlock', 'Unlock'),
    hide: msg('widget.drawingMenu.hide', 'Hide'),
    remove: msg('widget.drawingMenu.remove', 'Remove'),
    settings: msg('widget.drawingMenu.settings', 'Settings…'),
};

/** The prefix of every row id below, so the chart's menu can tell them from its own. */
export const DRAWING_MENU_PREFIX = 'drawing:';

/** The bands `showOn` takes for a menu choice on a chart whose bars last `barMs`. */
function bandsFor(choice: 'above' | 'below' | 'only', barMs: number): string[] {
    const keys = TIMEFRAME_BANDS.map((b) => b.key);
    const at = keys.indexOf(timeframeBandOf(barMs) ?? '');
    if (at < 0) return keys;
    return choice === 'only' ? [keys[at]!] : choice === 'above' ? keys.slice(at) : keys.slice(0, at + 1);
}

const same = (a: readonly string[] | undefined, b: readonly string[]): boolean => a != null && a.length === b.length && a.every((k, i) => k === b[i]);

export interface DrawingMenuState {
    chart: Chart;
    /** The drawing under the pointer. */
    drawing: SerializedDrawing;
    /** Every drawing the menu acts on: the whole selection when the one clicked is part of it. */
    ids: readonly string[];
    /** The chart's bar duration, in ms (0 when unknown). */
    barMs: number;
    /** Whether the shell has an object tree to open. */
    objectTree: boolean;
}

/** The menu's rows. */
export function drawingMenuRows(s: DrawingMenuState): MenuItemDescriptor[] {
    const t = (m: MessageDescriptor): string => textOf(s.chart.i18n, m);
    const id = (name: string): string => `${DRAWING_MENU_PREFIX}${name}`;
    const d = s.drawing;
    const saved = s.chart.drawings.toolTemplates()[d.type] ?? [];
    const one = s.ids.length === 1;
    const interval = (choice: 'above' | 'below' | 'only'): boolean => same(d.showOn, bandsFor(choice, s.barMs));
    const peers = s.chart.drawings.all().filter((x) => x.paneId === d.paneId);
    const first = peers[0]?.id === d.id;
    const last = peers[peers.length - 1]?.id === d.id;
    return [
        {
            id: id('template'),
            label: t(TEXT.template),
            submenu: [
                { id: id('save-template'), label: t(TEXT.saveTemplate), disabled: !one },
                { id: id('defaults'), label: t(TEXT.applyDefaults) },
                ...saved.map((tpl, i) => ({ id: id(`template:${tpl.name}`), label: tpl.label ? textOf(s.chart.i18n, tpl.label) : tpl.name, separatorBefore: i === 0 })),
            ],
        },
        {
            id: id('order'),
            label: t(TEXT.visualOrder),
            separatorBefore: true,
            submenu: [
                { id: id('front'), label: t(TEXT.front) },
                { id: id('back'), label: t(TEXT.back) },
                { id: id('forward'), label: t(TEXT.forward), disabled: !one || last },
                { id: id('backward'), label: t(TEXT.backward), disabled: !one || first },
            ],
        },
        {
            id: id('intervals'),
            label: t(TEXT.intervals),
            submenu: [
                { id: id('show:above'), label: t(TEXT.above), checked: interval('above') },
                { id: id('show:below'), label: t(TEXT.below), checked: interval('below') },
                { id: id('show:only'), label: t(TEXT.only), checked: interval('only') },
                { id: id('show:all'), label: t(TEXT.all), checked: d.showOn == null },
            ],
        },
        ...(s.objectTree ? [{ id: id('objects'), label: t(TEXT.objectTree) }] : []),
        { id: id('clone'), label: t(TEXT.clone), icon: 'clone', hint: t(TEXT.cloneHint), separatorBefore: true },
        { id: id('copy'), label: t(TEXT.copy), hint: 'Ctrl + C' },
        { id: id('lock'), label: t(d.locked ? TEXT.unlock : TEXT.lock), icon: d.locked ? 'unlock' : 'lock', separatorBefore: true },
        { id: id('hide'), label: t(TEXT.hide), icon: 'eye-off' },
        { id: id('remove'), label: t(TEXT.remove), icon: 'trash', hint: 'Del', separatorBefore: true },
        { id: id('settings'), label: t(TEXT.settings), icon: 'gear', disabled: !one, separatorBefore: true },
    ];
}

/** Run the row `id` (with its prefix). `openObjectTree` belongs to the shell. */
export function runDrawingMenu(id: string, s: DrawingMenuState, openObjectTree: () => void, host: HTMLElement): void {
    const { drawings } = s.chart;
    const { drawing: d } = s;
    const ids = [...s.ids];
    const what = id.slice(DRAWING_MENU_PREFIX.length);
    const patch = (p: Partial<SerializedDrawing>): void => void drawings.updateMany(ids.map((x) => ({ id: x, patch: p })));
    if (what.startsWith('template:')) {
        const tpl = (drawings.toolTemplates()[d.type] ?? []).find((x) => x.name === what.slice('template:'.length));
        if (tpl) drawings.applyToolSettings(ids, tpl.settings);
    } else if (what.startsWith('show:')) {
        const choice = what.slice('show:'.length);
        patch({ showOn: choice === 'all' ? undefined : bandsFor(choice as 'above' | 'below' | 'only', s.barMs) });
    } else if (what === 'save-template') askTemplateName(s, host);
    else if (what === 'defaults') drawings.applyToolSettings(ids, null);
    else if (what === 'front') drawings.reorder(ids, 'front');
    else if (what === 'back') drawings.reorder(ids, 'back');
    else if (what === 'forward') drawings.reorder(ids, 'forward');
    else if (what === 'backward') drawings.reorder(ids, 'backward');
    else if (what === 'objects') openObjectTree();
    else if (what === 'clone') drawings.duplicate(ids);
    else if (what === 'copy') drawings.copyToClipboard(ids);
    else if (what === 'lock') patch({ locked: !d.locked });
    else if (what === 'hide') patch({ visible: false });
    else if (what === 'remove') drawings.removeMany(ids);
    else if (what === 'settings') drawings.openSettings(d.id, { dialog: true });
}

/** Ask for the name the drawing's look is saved under. */
function askTemplateName(s: DrawingMenuState, host: HTMLElement): void {
    const t = (m: MessageDescriptor): string => textOf(s.chart.i18n, m);
    const form = host.ownerDocument.createElement('form');
    form.style.cssText = 'display:flex;gap:8px;align-items:center;';
    const input = host.ownerDocument.createElement('input');
    input.type = 'text';
    input.maxLength = 60;
    input.placeholder = t(TEXT.templateName);
    input.setAttribute('aria-label', t(TEXT.templateName));
    input.style.cssText = 'flex:1;min-width:0;height:34px;box-sizing:border-box;padding:0 10px;border-radius:6px;border:1px solid var(--border-strong,var(--border));background:transparent;color:inherit;font:inherit;';
    const save = (): void => {
        const name = input.value.trim();
        if (!name) return;
        s.chart.drawings.saveToolTemplate(s.drawing.id, name);
        dialog.hide();
    };
    form.addEventListener('submit', (e) => {
        e.preventDefault();
        save();
    });
    form.append(input, createButton({ text: t(TEXT.save), variant: 'default', onClick: save }).el);
    const name = textOf(s.chart.i18n, getDrawingType(s.drawing.type)?.label ?? s.drawing.type);
    const dialog = new Dialog({
        title: `${t(TEXT.saveTemplateTitle)} · ${name}`,
        content: form,
        host,
        i18n: s.chart.i18n,
        align: 'center',
        closeOnBackdrop: true,
        initialFocusEl: () => input,
        onOpenChange: (open) => {
            if (!open) setTimeout(() => dialog.destroy(), 300);
        },
    });
    dialog.show();
}
