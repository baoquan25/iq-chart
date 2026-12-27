import { msg } from '../i18n/message';
import type { DrawingTypeKey } from './Drawing';
import { textOf } from '../i18n/text';
import type { MessageLike, Translator } from '../i18n/types';
import { drawingGroupEntries, drawingGroupEntry, drawingTypeEntries, drawingTypeEntry, isBuiltinDrawingType } from './registry';

/**
 * Inert, renderer-neutral toolbar data. The core builds it from the type registry;
 * the renderer paints a vertical bar where each {@link ToolGroup} is one button with
 * a flyout listing its {@link ToolDefinition}s. One tool is armed
 * at a time across all groups.
 */
export interface ToolDefinition {
    type: DrawingTypeKey;
    /** The tool's name, in the language the definition was built for. */
    label: string;
    /** Inline SVG markup (no DOM). */
    icon: string;
}

/** A labelled subsection inside a toolbar group's flyout (e.g. "Fibonacci" within Fibonacci & Gann). */
export interface ToolSection {
    label: string;
    tools: ToolDefinition[];
}

/** A row at the foot of a group's menu that runs a command instead of arming a tool. The
 *  shell that owns the bar adds them; the core's own definitions carry none. */
export interface ToolGroupAction {
    id: string;
    label: string;
    /** Icon id from the icon registry. */
    icon?: string;
    run: () => void;
}

export interface ToolGroup {
    id: string;
    label: string;
    /** Empty for a host group kept on the bar before its first tool (`showEmpty`). */
    tools: ToolDefinition[];
    /** When set, the flyout renders non-clickable headers between sections. */
    sections?: ToolSection[];
    /** Inline SVG markup for the group's button while it has no tool. */
    icon?: string;
    actions?: ToolGroupAction[];
}

export interface ToolbarDefinition {
    groups: ToolGroup[];
}

/** A toolbar whose labels are still messages: what the chart keeps, and reads in its
 *  language whenever it hands the toolbar out ({@link resolveToolbar}). */
type ToolSource = Omit<ToolDefinition, 'label'> & { label: MessageLike };
type ToolSectionSource = { label: MessageLike; tools: ToolSource[] };
type ToolGroupSource = Omit<ToolGroup, 'label' | 'tools' | 'sections' | 'actions'> & { label: MessageLike; tools: ToolSource[]; sections?: ToolSectionSource[] };
export interface ToolbarSource {
    groups: ToolGroupSource[];
}

/** A developer-supplied explicit group (just type keys; the registry fills the rest). */
export interface ToolbarGroupConfig {
    id: string;
    /** The group's name; a message (`msg()`) reads in the chart's language. */
    label: MessageLike;
    tools: DrawingTypeKey[];
}

/** Public `options.drawings` shape. `true` = default toolbar; object = customize. */
export type DrawingsOption =
    | boolean
    | {
          toolbar?: boolean;
          tools?: DrawingTypeKey[];
          groups?: ToolbarGroupConfig[];
          /**
           * The drawings belong to the chart's SYMBOL: switching to another symbol removes
           * them all (a timeframe or session change keeps them). Default false: drawings
           * stay on the chart across symbols. They are removed as the switch starts, with
           * the undo history, and `drawing:replaced` stands in for a `drawing:removed` per
           * drawing, so a host that keeps a document per symbol saves on the drawing events
           * and loads the new symbol's document on `market:changed`. Also set at runtime
           * with `chart.drawings.setClearOnSymbolChange()`.
           */
          clearOnSymbolChange?: boolean;
      };

// The common sections come first, in the toolbar's order; the more specialised
// ones (Price Action, Geometry, Harmonics) come last.
const LINE_ORDER: DrawingTypeKey[] = ['trendline', 'ray', 'infoline', 'extendedline', 'trendangle', 'hline', 'hray', 'vline', 'crossline'];
const CHANNEL_ORDER: DrawingTypeKey[] = ['parallelchannel', 'regressionchannel', 'flattopbottom', 'disjointchannel'];
const PITCHFORK_ORDER: DrawingTypeKey[] = ['pitchfork', 'schiffpitchfork', 'modifiedschiffpitchfork', 'insidepitchfork'];

const FIBONACCI_TYPES: DrawingTypeKey[] = [
    'fibretracement',
    'fibextensiontrend',
    'fibchannel',
    'fibtimezones',
    'fibspeedfan',
    'trendfibtime',
    'fibcircles',
    'fibspiral',
    'fibarcs',
    'fibwedge',
    'pitchfan',
    'fibextension',
    'fibfan',
];

const PRICE_ACTION_TYPES: DrawingTypeKey[] = ['fairvaluegap', 'orderblock', 'liquidity'];

const GANN_TYPES: DrawingTypeKey[] = ['gannsquare', 'gannfixed', 'gannbox', 'gannfan'];

const GEOMETRY_TYPES: DrawingTypeKey[] = ['dedekind', 'sonic', 'supersonic', 'goldensonic', 'goldensupersonic'];

const PATTERN_TYPES: DrawingTypeKey[] = ['xabcd', 'cypher', 'headshoulders', 'abcd', 'trianglepattern', 'threedrives'];
const ELLIOTT_TYPES: DrawingTypeKey[] = ['elliottimpulse', 'elliottcorrection', 'elliotttriangle', 'elliottdoublecombo', 'elliotttriplecombo'];
const CYCLE_TYPES: DrawingTypeKey[] = ['cycliclines', 'timecycles', 'sineline'];
const HARMONIC_TYPES: DrawingTypeKey[] = ['gartley', 'bat', 'butterfly', 'crab', 'shark'];

const FORECAST_TYPES: DrawingTypeKey[] = ['position', 'positionshort', 'forecast', 'barspattern', 'ghostfeed', 'projection'];
const VOLUME_TYPES: DrawingTypeKey[] = ['anchoredvwap', 'fixedrangevp'];
const MEASURER_TYPES: DrawingTypeKey[] = ['pricerange', 'daterange', 'datepricerange', 'magnifier'];

const BRUSH_TYPES: DrawingTypeKey[] = ['freehand', 'highlighter'];
const ARROW_TYPES: DrawingTypeKey[] = ['arrowmarker', 'arrow', 'arrowmarkup', 'arrowmarkdown', 'arrowmarkleft', 'arrowmarkright'];
const SHAPE_TYPES: DrawingTypeKey[] = ['box', 'rotatedrect', 'path', 'circle', 'ellipse', 'polyline', 'triangle', 'arc', 'curve', 'beziercubic'];

const TEXT_TYPES: DrawingTypeKey[] = ['text', 'anchoredtext', 'note', 'anchorednote', 'callout', 'comment', 'pricelabel', 'pricenote', 'signpost', 'flagmark'];
const ICON_TYPES: DrawingTypeKey[] = ['iconstamp'];

/** A section filled from a registry group lists every tool of it (a host's too); `order`
 *  puts the named ones first, in that order. */
type SectionSource = { label: MessageLike; registryGroup: string; order?: readonly DrawingTypeKey[] } | { label: MessageLike; types: readonly DrawingTypeKey[] };

interface ToolbarGroupLayout {
    id: string;
    label: MessageLike;
    sections: readonly SectionSource[];
}

/** Canonical toolbar layout — seven top-level buttons, each with labelled flyout sections. */
const TOOLBAR_LAYOUT: readonly ToolbarGroupLayout[] = [
    {
        id: 'lines-channels-pitchforks',
        label: msg('drawing.toolbar.group.linesChannelsPitchforks', 'Lines'),
        sections: [
            { label: msg('drawing.toolbar.section.lines', 'Lines'), registryGroup: 'lines', order: LINE_ORDER },
            { label: msg('drawing.toolbar.section.channels', 'Channels'), registryGroup: 'channels', order: CHANNEL_ORDER },
            { label: msg('drawing.toolbar.section.pitchforks', 'Pitchforks'), registryGroup: 'pitchforks', order: PITCHFORK_ORDER },
        ],
    },
    {
        id: 'fibonacci-gann',
        label: msg('drawing.toolbar.group.fibonacciGann', 'Fibonacci'),
        sections: [
            { label: msg('drawing.toolbar.section.fibonacci', 'Fibonacci'), types: FIBONACCI_TYPES },
            { label: msg('drawing.toolbar.section.gann', 'Gann'), types: GANN_TYPES },
            { label: msg('drawing.toolbar.section.priceAction', 'Price Action'), types: PRICE_ACTION_TYPES },
            { label: msg('drawing.toolbar.section.geometry', 'Geometry'), types: GEOMETRY_TYPES },
        ],
    },
    {
        id: 'patterns-waves-harmonics',
        label: msg('drawing.toolbar.group.patternsWavesHarmonics', 'Patterns'),
        sections: [
            { label: msg('drawing.toolbar.section.chartPatterns', 'Chart patterns'), types: PATTERN_TYPES },
            { label: msg('drawing.toolbar.section.elliottWaves', 'Elliott waves'), types: ELLIOTT_TYPES },
            { label: msg('drawing.toolbar.section.cycles', 'Cycles'), types: CYCLE_TYPES },
            { label: msg('drawing.toolbar.section.harmonics', 'Harmonics'), types: HARMONIC_TYPES },
        ],
    },
    {
        id: 'measurements',
        label: msg('drawing.toolbar.group.measurements', 'Forecasting and measurement'),
        sections: [
            { label: msg('drawing.toolbar.section.forecasting', 'Forecasting'), types: FORECAST_TYPES },
            { label: msg('drawing.toolbar.section.volumeBased', 'Volume-based'), types: VOLUME_TYPES },
            { label: msg('drawing.toolbar.section.measurer', 'Measurer'), types: MEASURER_TYPES },
        ],
    },
    {
        id: 'brushes-arrows-shapes',
        label: msg('drawing.toolbar.group.brushesArrowsShapes', 'Geometric shapes'),
        sections: [
            { label: msg('drawing.toolbar.section.brushes', 'Brushes'), types: BRUSH_TYPES },
            { label: msg('drawing.toolbar.section.arrows', 'Arrows'), types: ARROW_TYPES },
            { label: msg('drawing.toolbar.section.shapes', 'Shapes'), types: SHAPE_TYPES },
        ],
    },
    {
        id: 'text',
        label: msg('drawing.toolbar.group.text', 'Annotation'),
        sections: [{ label: msg('drawing.toolbar.section.textNotes', 'Text & Notes'), types: TEXT_TYPES }],
    },
    {
        id: 'icons',
        label: msg('drawing.toolbar.group.icons', 'Icons'),
        sections: [{ label: msg('drawing.toolbar.section.icons', 'Icons'), types: ICON_TYPES }],
    },
];

/** Resolve a type key to a {@link ToolSource}, or null if unregistered. */
function toolFor(type: DrawingTypeKey): ToolSource | null {
    const meta = drawingTypeEntry(type);
    return meta ? { type: meta.type, label: meta.label, icon: meta.icon } : null;
}

/** Index registered tools by their declared registry group (registration order preserved). */
function toolsByRegistryGroup(allowed?: ReadonlySet<DrawingTypeKey>): Map<string, ToolSource[]> {
    const byGroup = new Map<string, ToolSource[]>();
    for (const meta of drawingTypeEntries()) {
        if (allowed && !allowed.has(meta.type)) continue;
        const tool = { type: meta.type, label: meta.label, icon: meta.icon };
        if (!byGroup.has(meta.group)) byGroup.set(meta.group, []);
        byGroup.get(meta.group)!.push(tool);
    }
    return byGroup;
}

function resolveSection(source: SectionSource, byGroup: Map<string, ToolSource[]>, toolMap: Map<DrawingTypeKey, ToolSource>): ToolSource[] {
    if ('registryGroup' in source) {
        const tools = byGroup.get(source.registryGroup) ?? [];
        const order = source.order;
        if (!order) return tools;
        const rank = (type: DrawingTypeKey): number => {
            const i = order.indexOf(type);
            return i < 0 ? order.length : i;
        };
        return [...tools].sort((x, y) => rank(x.type) - rank(y.type));
    }
    return source.types.map((type) => toolMap.get(type)).filter((t): t is ToolSource => t != null);
}

/** Where a host's tool lands when it names one of the built-in registry groups: the layout
 *  group and the section of it that lists that kind of tool. */
const SECTION_OF_GROUP: Readonly<Record<string, readonly [group: string, section: number]>> = {
    fibonacci: ['fibonacci-gann', 0],
    priceaction: ['fibonacci-gann', 2],
    geometry: ['fibonacci-gann', 3],
    patterns: ['patterns-waves-harmonics', 0],
    measure: ['measurements', 0],
    shapes: ['brushes-arrows-shapes', 2],
    annotations: ['text', 0],
    stamps: ['icons', 0],
};

/** A group id as a name, for a group nobody labelled (`'my-tools'` → `'My tools'`). */
function groupName(id: string): string {
    const words = id.replace(/[-_.]+/g, ' ').trim();
    return words ? words.charAt(0).toUpperCase() + words.slice(1) : id;
}

/** Build the canonical seven-group toolbar, optionally restricted to a type subset. Tools a
 *  host registered join the section their `group` names, or a group of their own after the
 *  built-in ones. */
function assembleToolbar(allowed?: ReadonlySet<DrawingTypeKey>): ToolbarSource {
    // A type kept off the toolbar is left out, unless the caller's own list names it.
    const offToolbar = new Set(allowed ? [] : drawingTypeEntries().filter((meta) => meta.toolbar === false).map((meta) => meta.type));
    const byGroup = toolsByRegistryGroup(allowed);
    for (const [group, tools] of byGroup) byGroup.set(group, tools.filter((tool) => !offToolbar.has(tool.type)));
    const toolMap = new Map<DrawingTypeKey, ToolSource>();
    for (const tools of byGroup.values()) {
        for (const tool of tools) toolMap.set(tool.type, tool);
    }
    // A host's tools, by the registry group they name. The sections filled from a registry
    // group list them already; the fixed lists and unknown groups are handled below.
    const hosted = new Map<string, ToolSource[]>();
    for (const meta of drawingTypeEntries()) {
        if (isBuiltinDrawingType(meta.type) || (allowed && !allowed.has(meta.type))) continue;
        const tool = toolMap.get(meta.type);
        if (!tool) continue;
        if (!hosted.has(meta.group)) hosted.set(meta.group, []);
        hosted.get(meta.group)!.push(tool);
    }
    const placed = new Set<string>();

    const groups: ToolGroupSource[] = [];
    for (const layout of TOOLBAR_LAYOUT) {
        const sections: ToolSectionSource[] = [];
        const flat: ToolSource[] = [];
        layout.sections.forEach((source, at) => {
            const tools = [...resolveSection(source, byGroup, toolMap)];
            if ('registryGroup' in source) placed.add(source.registryGroup);
            for (const [group, target] of Object.entries(SECTION_OF_GROUP)) {
                if (target[0] !== layout.id || target[1] !== at) continue;
                tools.push(...(hosted.get(group) ?? []));
                placed.add(group);
            }
            // A tool that names the toolbar group itself (its id) joins the group's first
            // section: a second group under the same id would shadow this one.
            if (at === 0 && !placed.has(layout.id)) {
                tools.push(...(hosted.get(layout.id) ?? []));
                placed.add(layout.id);
            }
            if (tools.length === 0) return;
            sections.push({ label: source.label, tools });
            flat.push(...tools);
        });
        if (flat.length === 0) continue;
        groups.push({
            id: layout.id,
            label: layout.label,
            tools: flat,
            sections: sections.length > 0 ? sections : undefined,
        });
    }
    // A registered group keeps its place by registration order, with or without tools, so
    // its button does not move when its first tool arrives. Groups nobody registered follow.
    for (const group of new Set([...drawingGroupEntries().map((entry) => entry.id), ...hosted.keys()])) {
        if (placed.has(group)) continue;
        const source = hostGroup(group, hosted.get(group) ?? []);
        if (source) groups.push(source);
    }
    return { groups };
}

/** A host's group as the toolbar lists it, or null when it has no tool and is not kept
 *  on the bar empty. */
function hostGroup(id: string, tools: ToolSource[], label?: MessageLike): ToolGroupSource | null {
    const entry = drawingGroupEntry(id);
    if (tools.length === 0 && !entry?.showEmpty) return null;
    const source: ToolGroupSource = { id, label: label ?? entry?.label ?? groupName(id), tools };
    if (entry?.icon) source.icon = entry.icon;
    return source;
}

/** Group a flat list of type keys into the canonical seven-group layout (drops unregistered types). */
function groupTools(tools: readonly DrawingTypeKey[]): ToolbarSource {
    const allowed = new Set<DrawingTypeKey>();
    for (const type of tools) {
        if (drawingTypeEntry(type)) allowed.add(type);
    }
    return assembleToolbar(allowed);
}

/** Build explicit groups from developer config (drops unregistered types, and empty groups
 *  unless the group is registered to stay on the bar empty). */
function resolveGroups(groups: readonly ToolbarGroupConfig[]): ToolbarSource {
    const out: ToolGroupSource[] = [];
    for (const g of groups) {
        const source = hostGroup(g.id, g.tools.map(toolFor).filter((t): t is ToolSource => t != null), g.label);
        if (source) out.push(source);
    }
    return { groups: out };
}

/** The toolbar with every label read in `i18n`'s language (English without one). A tool
 *  listed both in its group and in a section stays one object. */
export function resolveToolbar(source: ToolbarSource, i18n?: Translator | null): ToolbarDefinition {
    const tools = new Map<ToolSource, ToolDefinition>();
    const tool = (t: ToolSource): ToolDefinition => {
        let out = tools.get(t);
        if (!out) {
            out = { type: t.type, label: textOf(i18n, t.label), icon: t.icon };
            tools.set(t, out);
        }
        return out;
    };
    return {
        groups: source.groups.map((g) => {
            const group: ToolGroup = {
                id: g.id,
                label: textOf(i18n, g.label),
                tools: g.tools.map(tool),
                sections: g.sections?.map((s) => ({ label: textOf(i18n, s.label), tools: s.tools.map(tool) })),
            };
            if (g.icon) group.icon = g.icon;
            return group;
        }),
    };
}

/** The default toolbar — every registered type, grouped into the canonical seven-button
 *  layout, labelled in `i18n`'s language (English without one). */
export function defaultToolbar(i18n?: Translator | null): ToolbarDefinition {
    return resolveToolbar(assembleToolbar(), i18n);
}

/**
 * Resolve `options.drawings` into a concrete toolbar definition + initial visibility.
 * Default (undefined) ⇒ toolbar VISIBLE; `false` ⇒ subsystem available but toolbar hidden
 * (headless use still works via `chart.drawings.add(...)`); object ⇒ `toolbar ?? true`.
 */
export function buildToolbar(option: DrawingsOption | undefined, i18n?: Translator | null): { definition: ToolbarDefinition; visible: boolean } {
    const { definition, visible } = toolbarSource(option);
    return { definition: resolveToolbar(definition, i18n), visible };
}

/** {@link buildToolbar} with the labels still messages, for a chart to read in its language. */
export function toolbarSource(option: DrawingsOption | undefined): { definition: ToolbarSource; visible: boolean } {
    if (option === false) return { definition: assembleToolbar(), visible: false };
    if (option === undefined || option === true) return { definition: assembleToolbar(), visible: true };
    const visible = option.toolbar ?? true;
    if (option.groups) return { definition: resolveGroups(option.groups), visible };
    if (option.tools) return { definition: groupTools(option.tools), visible };
    return { definition: assembleToolbar(), visible };
}
