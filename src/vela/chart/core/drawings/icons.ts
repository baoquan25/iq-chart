// The chart's icons live as .svg files in `chart/icons/<group>/<name>.svg`; this module reads them
// as strings, so replacing a file replaces the icon. next.config.ts makes `*.svg?raw` a string.
//
// Attributes on an icon's <svg> tag:
//   data-own="1"           the icon sets its own line thickness; the toolbar's CSS leaves it alone
//   data-top="fill|line"   (topbar only) a filled shape or stroked lines, which the topbar
//                          stylesheet thickens differently
//
// The `ui` group is read by the icon registry (`vela/ui/lib/icons.ts`), under the file names.

type SvgFiles = Record<string, string>;

/** `…/trendline.svg` → `trendline`. */
function byName(files: SvgFiles): Record<string, string> {
    return Object.fromEntries(Object.entries(files).map(([path, svg]) => [path.slice(path.lastIndexOf('/') + 1, -'.svg'.length), svg.trim()]));
}

/** The icons the code asks for by name: a missing file fails here, naming the file. */
function named<K extends string>(group: string, files: SvgFiles, names: readonly K[]): Readonly<Record<K, string>> {
    const icons = byName(files);
    for (const name of names) if (!icons[name]) throw new Error(`Missing icon: chart/icons/${group}/${name}.svg`);
    return icons as Record<K, string>;
}

/** Drawing tools, by drawing type. */
export const TOOL_ICONS: Readonly<Record<string, string>> = byName(import.meta.glob<string>('../../icons/tools/*.svg', { query: '?raw', import: 'default', eager: true }));

/** Drawing-toolbar icons (cursor, modes, toggles, remove, object tree, flyout arrow). */
export const TOOLBAR_ICONS = named('toolbar', import.meta.glob<string>('../../icons/toolbar/*.svg', { query: '?raw', import: 'default', eager: true }), [
    'arrow', 'cursor', 'snow', 'hand', 'dot', 'eraser', 'groupArrow', 'hide', 'hideActive', 'lock', 'lockActive', 'magnet',
    'measure', 'objects', 'remove', 'smile', 'star', 'starFilled', 'stay', 'stayActive', 'strongMagnet', 'sync', 'zoom', 'zoomOut', 'customTool',
]);

/** Price styles, by style id. */
export const STYLE_ICONS: Readonly<Record<string, string>> = byName(import.meta.glob<string>('../../icons/styles/*.svg', { query: '?raw', import: 'default', eager: true }));

/** Chart settings dialog tab icons. */
export const SETTINGS_ICONS = named('settings', import.meta.glob<string>('../../icons/settings/*.svg', { query: '?raw', import: 'default', eager: true }), [
    'symbol', 'statusLine', 'scales', 'canvas', 'advanced', 'events',
]);

/** Topbar button glyphs. */
export const TOPBAR_ICONS = named('topbar', import.meta.glob<string>('../../icons/topbar/*.svg', { query: '?raw', import: 'default', eager: true }), [
    'compare', 'indicators', 'replay', 'undo', 'redo', 'layout', 'settings', 'screenshot', 'search', 'fullscreen',
]);

/** Small glyphs of the panels, menus and pickers. */
export const PANEL_ICONS = named('panel', import.meta.glob<string>('../../icons/panel/*.svg', { query: '?raw', import: 'default', eager: true }), [
    'chevronDown', 'chevronUp', 'extendBoth', 'extendLeft', 'extendNone', 'extendRight', 'grip', 'info',
]);

/** The drawing wheel's slices, by drawing type. Only the shapes are used: the wheel's CSS sets
 *  their color and line thickness. */
export const WHEEL_ICONS = named('wheel', import.meta.glob<string>('../../icons/wheel/*.svg', { query: '?raw', import: 'default', eager: true }), [
    'trendline', 'hline', 'vline', 'ray', 'box', 'cursor', 'freehand', 'text', 'fibretracement', 'parallelchannel',
]);
