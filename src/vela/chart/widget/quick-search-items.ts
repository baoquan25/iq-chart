// What the quick search lists: a pure builder that turns the shell's live state (the drawing
// toolbar, the chart styles, the timeframes, the indicator library, the keymap) into
// `QuickSearchItem`s. The workspace hands it the data and the verbs; nothing here reaches
// into the workspace, so a host with its own shell can build the same palette.
import type { KeymapManager } from '../ui/keymap';
import type { DrawingTypeKey } from '../core/drawings';
import type { ToolbarDefinition } from '../core/drawings/toolbar';
import type { Translator } from '../core/i18n/types';
import { toolShortcutHints } from './tool-shortcuts';
import { priceStyleIcon, priceStyleLabel } from './topbar';
import { priceStyleIds } from '../renderers/native/core/chartConfig';
import { timeframeLabel } from './timeframe';
import type { IndicatorRow } from './indicator-picker';
import type { QuickSearchItem } from './quick-search-model';

/** A chart setting the palette flips: its name, and how to read and write it. */
export interface QuickSearchSwitch {
    /** Stable (it is what "recent" remembers): `setting:currentPriceLine`. */
    id: string;
    /** The name in the shell's language. */
    label: string;
    /** Other names (the English one). */
    aliases?: readonly string[];
    get: () => boolean;
    set: (on: boolean) => void;
}

export interface QuickSearchSources {
    /** The shell's translator: labels and key names come out in its language. */
    i18n: Translator;
    keymap: KeymapManager;
    /** The drawing toolbar as configured (empty when drawings are off). Every tool in it is listed. */
    toolbar: () => ToolbarDefinition | null;
    armTool: (type: DrawingTypeKey) => void;
    /** The indicator library, in the index space `addIndicator` takes; null when the shell has none. */
    indicators: () => readonly IndicatorRow[] | null;
    addIndicator: (libraryIndex: number) => void;
    timeframes: () => readonly string[];
    setTimeframe: (tf: string) => void;
    setPriceStyle: (style: string) => void;
    /** The chart's on/off settings (the active chart's), listed as switches. Null when there is no chart. */
    switches?: () => readonly QuickSearchSwitch[] | null;
    /** Commands the keymap does not carry (open symbol search, chart settings…). */
    commands?: () => readonly QuickSearchItem[];
}

/** Keymap bindings that are not commands worth listing: the palette itself, per-tool chords the
 *  tool entries already carry, and the cursor-relative placements (they need a pointer on the chart). */
const SKIPPED_BINDINGS = /^(quicksearch\.|drawings\.|view\.pan-)/;

function dedupe(list: readonly string[]): string[] {
    return [...new Set(list.filter((s) => s !== ''))];
}

/** Every entry the palette can run right now. */
export function buildQuickSearchItems(src: QuickSearchSources): QuickSearchItem[] {
    const { i18n } = src;
    const items: QuickSearchItem[] = [];

    // Drawing tools — one entry per toolbar tool, the group as context, the chord as the hint.
    const toolbar = src.toolbar();
    if (toolbar) {
        const hints = toolShortcutHints(src.keymap, i18n);
        const seen = new Set<string>();
        for (const group of toolbar.groups) {
            for (const tool of group.tools) {
                if (seen.has(tool.type)) continue;
                seen.add(tool.type);
                const hint = hints[tool.type];
                items.push({
                    id: `drawing:${tool.type}`,
                    label: tool.label,
                    section: 'drawing',
                    aliases: [tool.type],
                    detail: group.label,
                    iconSvg: tool.icon,
                    ...(hint ? { hint } : {}),
                    run: () => src.armTool(tool.type),
                });
            }
        }
    }

    // Indicators — the library rows carry their own aliases (the short title, the English name).
    const indicators = src.indicators();
    if (indicators) {
        indicators.forEach((row, index) => {
            items.push({
                id: `indicator:${row.nativeType ?? row.name}`,
                label: row.name,
                section: 'indicator',
                aliases: row.aliases ?? [],
                ...(row.category ? { detail: row.category } : {}),
                iconId: 'indicators',
                run: () => src.addIndicator(index),
            });
        });
    }

    // Chart styles — the name in the reader's language and in English, plus the raw id.
    for (const id of priceStyleIds()) {
        const iconId = priceStyleIcon(id);
        items.push({
            id: `style:${id}`,
            label: priceStyleLabel(id, i18n),
            section: 'style',
            aliases: dedupe([priceStyleLabel(id), id]),
            ...(iconId ? { iconId } : {}),
            run: () => src.setPriceStyle(id),
        });
    }

    // Timeframes — "1h" and "60" and "1 hour" all find the same entry.
    for (const tf of src.timeframes()) {
        const label = timeframeLabel(tf, i18n);
        items.push({
            id: `tf:${tf}`,
            label,
            section: 'timeframe',
            aliases: dedupe([timeframeLabel(tf), tf, tf.toLowerCase()]),
            run: () => src.setTimeframe(tf),
        });
    }

    // Commands — whatever the keymap carries (a plugin's chords appear on their own), then
    // the shell's own list.
    const taken = new Set<string>();
    for (const b of src.keymap.bindings(i18n)) {
        if (!b.enabled || SKIPPED_BINDINGS.test(b.id)) continue;
        if (b.scope !== 'chart' && b.scope !== 'global') continue;
        const id = b.id;
        taken.add(id);
        items.push({
            id: `command:${id}`,
            label: b.label,
            section: 'command',
            detail: b.category,
            ...(b.display[0] ? { hint: b.display[0] } : {}),
            run: () => void src.keymap.invoke(id),
        });
    }
    for (const c of src.commands?.() ?? []) {
        if (!taken.has(c.id)) items.push(c);
    }

    // Settings — every on/off option of the chart, with its state. "show" / "hide" / "toggle"
    // find them all, so `hide watermark` and `toggle grid` read the way they are meant.
    for (const sw of src.switches?.() ?? []) {
        items.push({
            id: sw.id,
            label: sw.label,
            section: 'setting',
            aliases: dedupe([...(sw.aliases ?? []), 'show', 'hide', 'toggle']),
            checked: sw.get,
            run: () => sw.set(!sw.get()),
        });
    }
    return items;
}
