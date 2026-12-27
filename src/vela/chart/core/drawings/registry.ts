import { msg } from '../i18n/message';
import { TOOLBAR_ICONS, TOOL_ICONS } from './icons';
import { textOf } from '../i18n/text';
import type { MessageLike, Translator } from '../i18n/types';
import { Drawing, type DrawingTypeKey, type SerializedDrawing } from './Drawing';
import type { DrawingStyle } from './style';
import { DEFAULT_DRAWING_COLOR } from './style';
import { withAlpha } from '../color';
import { LEVEL_CYAN, LEVEL_GREEN, LEVEL_PINK, LEVEL_PURPLE } from './levelPalette';
import { ACCENT, BEARISH, BULLISH, INFO, MARKER, NEUTRAL, WARNING } from '../palette';
import { TrendLine } from './types/TrendLine';
import { HorizontalLine } from './types/HorizontalLine';
import { Ray } from './types/Ray';
import { ExtendedLine } from './types/ExtendedLine';
import { VerticalLine } from './types/VerticalLine';
import { HorizontalRay } from './types/HorizontalRay';
import { CrossLine } from './types/CrossLine';
import { InfoLine } from './types/InfoLine';
import { TrendAngle } from './types/TrendAngle';
import { Box } from './types/Box';
import { TextLabel } from './types/TextLabel';
import { Note } from './types/Note';
import { PriceLabel } from './types/PriceLabel';
import { Callout } from './types/Callout';
import { PriceNote } from './types/PriceNote';
import { Comment } from './types/Comment';
import { Signpost } from './types/Signpost';
import { ParallelChannel } from './types/ParallelChannel';
import { DisjointChannel } from './types/DisjointChannel';
import { FlatTopBottom } from './types/FlatTopBottom';
import { RegressionChannel } from './types/RegressionChannel';
import { AnchoredVwap } from './types/AnchoredVwap';
import { FixedRangeVolumeProfile } from './types/FixedRangeVolumeProfile';
import { Pitchfork } from './types/Pitchfork';
import { SchiffPitchfork } from './types/SchiffPitchfork';
import { ModifiedSchiffPitchfork } from './types/ModifiedSchiffPitchfork';
import { InsidePitchfork } from './types/InsidePitchfork';
import { Arrow } from './types/Arrow';
import { Ellipse } from './types/Ellipse';
import { Triangle } from './types/Triangle';
import { Polyline } from './types/Polyline';
import { Freehand } from './types/Freehand';
import { Highlighter } from './types/Highlighter';
import { Circle } from './types/Circle';
import { RotatedRect } from './types/RotatedRect';
import { Path } from './types/Path';
import { Arc } from './types/Arc';
import { Curve } from './types/Curve';
import { ArrowMarkUp, ArrowMarkDown, ArrowMarkLeft, ArrowMarkRight } from './types/ArrowMark';
import { FlagMark, IconStamp } from './types/GlyphStamp';
import { FibRetracement } from './types/FibRetracement';
import { FibExtension } from './types/FibExtension';
import { FibExtensionTrend } from './types/FibExtensionTrend';
import { FibFan } from './types/FibFan';
import { FibTimeZones } from './types/FibTimeZones';
import { FibChannel } from './types/FibChannel';
import { FibSpeedFan } from './types/FibSpeedFan';
import { TrendFibTime } from './types/TrendFibTime';
import { FibCircles } from './types/FibCircles';
import { FibArcs } from './types/FibArcs';
import { FibWedge } from './types/FibWedge';
import { FibSpiral } from './types/FibSpiral';
import { GannFan } from './types/GannFan';
import { GannBox } from './types/GannBox';
import { GannSquare } from './types/GannSquare';
import { DedekindTessellation } from './types/DedekindTessellation';
import { Sonic, Supersonic } from './types/MachFigure';
import { GoldenSonic, GoldenSupersonic } from './types/GoldenMach';
import { XABCD } from './types/XABCD';
import { ABCDPattern } from './types/ABCDPattern';
import { ElliottImpulse } from './types/ElliottImpulse';
import { ElliottCorrection } from './types/ElliottCorrection';
import { HeadShoulders } from './types/HeadShoulders';
import { Gartley } from './types/Gartley';
import { Bat } from './types/Bat';
import { Butterfly } from './types/Butterfly';
import { Crab } from './types/Crab';
import { Shark } from './types/Shark';
import { Cypher } from './types/Cypher';
import { DatePriceRange, PriceRange, DateRange } from './types/DatePriceRange';
import { PositionTool, PositionShort } from './types/PositionTool';
import { ElliottTriangle, ElliottDoubleCombo, ElliottTripleCombo, ThreeDrives, TrianglePattern } from './types/ExtraPatterns';
import { GannFixed } from './types/GannFixed';
import { AnchoredText, AnchoredNote } from './types/AnchoredLabels';
import { registerExtraTools } from './tools';
import { Magnifier } from './types/Magnifier';
import { FairValueGap } from './types/FairValueGap';
import { OrderBlock } from './types/OrderBlock';
import { Liquidity } from './types/Liquidity';
import { UnknownDrawing } from './types/UnknownDrawing';

/** What a drawing type contributes to the toolbar + factory (renderer-neutral). */
export interface DrawingTypeMeta {
    type: DrawingTypeKey;
    /** Toolbar group id (e.g. `'lines'`, `'shapes'`, `'annotations'`). */
    group: string;
    /** The tool's name (toolbar, settings, object tree); a message reads in the chart's language. */
    label: MessageLike;
    /** Inline SVG markup for the toolbar button — no DOM, renderer paints it. */
    icon: string;
    defaultStyle: DrawingStyle;
    /** The tool's body REPLACES the series pixels inside its area (an opaque inset): a fresh
     *  instance then starts ABOVE the pane's series stack instead of just under the candles —
     *  under them its content would be buried. The user can still reorder it afterwards. */
    coversSeries?: boolean;
    /** One short sentence prompting the placement gesture, shown by the renderer at the
     *  bottom of the chart while the tool is armed and no placement has started yet. */
    placementHint?: MessageLike;
    /** The tool stays armed after each placement, whatever stay-in-drawing-mode says (a
     *  brush: one stroke is rarely the whole drawing). */
    staysArmed?: boolean;
    /** `false` keeps the type off the default toolbar: the host arms it from its own
     *  interface. A toolbar configured with explicit `tools` or `groups` still lists it
     *  when they name it. */
    toolbar?: boolean;
    /** Build an instance from a (partial) serialized record. Serves create + deserialize. */
    create(init: Partial<SerializedDrawing> & { paneId: string }): Drawing;
}

/** A toolbar group a host adds for its own tools. */
export interface DrawingGroupMeta {
    /** The id the tools name as their `group`. */
    id: string;
    /** The group's name; a message reads in the chart's language. */
    label: MessageLike;
    /** Inline SVG markup for the group's toolbar button while the group has no tool. With
     *  tools, the button shows the last-used tool's icon, like the built-in groups. */
    icon?: string;
    /** Keep the group on the toolbar while it has no tool. Default false: a group shows
     *  once a tool names it. An empty group shows only where its menu has something to
     *  list (an action a shell contributes to it). */
    showEmpty?: boolean;
}

const REGISTRY = new Map<string, DrawingTypeMeta>();
let extraToolsRegistered = false;

const GROUPS = new Map<string, DrawingGroupMeta>();
const listeners = new Set<() => void>();

function changed(): void {
    for (const cb of [...listeners]) cb();
}

/**
 * Follow the registry: `cb` runs after a type or a group is registered, replaced or
 * unregistered. Charts follow it themselves (their toolbar and their drawings update);
 * a host needs it only for a tool list of its own. Returns the unsubscribe.
 */
export function onDrawingTypesChange(cb: () => void): () => void {
    listeners.add(cb);
    return () => {
        listeners.delete(cb);
    };
}

/** Register (or replace) a drawing type. Built-ins register at module load; new
 *  types (fibs/patterns) call this — no base/port/facade change. Every chart's toolbar
 *  follows, and drawings of the type that were waiting for it come back as themselves. */
export function registerDrawingType(meta: DrawingTypeMeta): void {
    const toolIcon = TOOL_ICONS[meta.type];
    REGISTRY.set(meta.type, toolIcon ? { ...meta, icon: toolIcon } : meta);
    changed();
}

/** Register a tool the chart ships with. Its icon is `chart/icons/tools/<type>.svg`. */
function registerBuiltin(meta: Omit<DrawingTypeMeta, 'icon'>): void {
    registerDrawingType({ ...meta, icon: TOOLBAR_ICONS.customTool });
}

/**
 * Unregister a drawing type. Its tool leaves the toolbars; the drawings of that type stay
 * in their charts and documents as placeholders, and come back when the type is registered
 * again. Returns whether a type was removed.
 */
export function unregisterDrawingType(type: string): boolean {
    const ok = REGISTRY.delete(type);
    if (ok) changed();
    return ok;
}

/** Register (or rename) a toolbar group for custom tools. A tool whose `group` names no
 *  registered group still gets one, labelled with the id. */
export function registerDrawingGroup(meta: DrawingGroupMeta): void {
    GROUPS.set(meta.id, meta);
    changed();
}

/** Remove a toolbar group's registration (its tools keep the group, labelled with its id). */
export function unregisterDrawingGroup(id: string): boolean {
    const ok = GROUPS.delete(id);
    if (ok) changed();
    return ok;
}

/** A registered toolbar group, exactly as registered. */
export function drawingGroupEntry(id: string): DrawingGroupMeta | undefined {
    return GROUPS.get(id);
}

/** Every registered toolbar group, in registration order. */
export function drawingGroupEntries(): DrawingGroupMeta[] {
    return [...GROUPS.values()];
}

/** A registered type as the read APIs hand it out: its label and hint as plain text. */
export type ResolvedDrawingTypeMeta = DrawingTypeMeta & { label: string; placementHint?: string };

function resolved(meta: DrawingTypeMeta, i18n: Translator | undefined): ResolvedDrawingTypeMeta {
    if (typeof meta.label === 'string' && (meta.placementHint === undefined || typeof meta.placementHint === 'string')) return meta as ResolvedDrawingTypeMeta;
    const out: ResolvedDrawingTypeMeta = { ...meta, label: textOf(i18n, meta.label), placementHint: undefined };
    if (meta.placementHint !== undefined) out.placementHint = textOf(i18n, meta.placementHint);
    else delete out.placementHint;
    return out;
}

/** A registered drawing type, its label and hint in `i18n`'s language (English without one). */
export function getDrawingType(type: string, i18n?: Translator): ResolvedDrawingTypeMeta | undefined {
    ensureExtraTools();
    const meta = REGISTRY.get(type);
    return meta ? resolved(meta, i18n) : undefined;
}

/** Every registered drawing type, labels in `i18n`'s language (English without one). */
export function drawingTypes(i18n?: Translator): ResolvedDrawingTypeMeta[] {
    ensureExtraTools();
    return [...REGISTRY.values()].map((meta) => resolved(meta, i18n));
}

/** A registered type exactly as registered, its label still a message. */
export function drawingTypeEntry(type: string): DrawingTypeMeta | undefined {
    ensureExtraTools();
    return REGISTRY.get(type);
}

/** Every registered type exactly as registered. */
export function drawingTypeEntries(): DrawingTypeMeta[] {
    ensureExtraTools();
    return [...REGISTRY.values()];
}

/** Build a fresh drawing of `type` on `paneId`, seeding the type's default style. */
export function createDrawing(type: DrawingTypeKey, init: Partial<SerializedDrawing> & { paneId: string }): Drawing | null {
    ensureExtraTools();
    const meta = REGISTRY.get(type);
    if (!meta) return null;
    // Merge any caller style onto the type's default so a partial override keeps the
    // rest (e.g. a box keeps its default fill when only the line color is set), and an
    // absent/undefined style doesn't clobber the default.
    const style = { ...meta.defaultStyle, ...(init.style ?? {}) };
    return meta.create({ ...init, style });
}

/**
 * Restore a drawing's cosmetics + type extras to the type's factory defaults.
 * Keeps identity / geometry / lock / visibility / z-order, and preserves typed
 * text content (`text.value`) when the type seeds a text block.
 */
export function resetDrawingSettings(drawing: Drawing): void {
    const fresh = createDrawing(drawing.type, { paneId: drawing.paneId });
    if (!fresh) return;
    drawing.style = { ...fresh.style };
    const keptValue = drawing.text?.value;
    if (fresh.text) {
        drawing.text = { ...fresh.text };
        if (keptValue !== undefined) drawing.text.value = keptValue;
    } else {
        // Drop lazily-created text styling (e.g. measure-box label color/size).
        drawing.text = undefined;
    }
    const props = fresh.serialize().props;
    if (props !== undefined) drawing.applyProps(props);
}

/** Rehydrate a {@link Drawing} from a plain record, or null for an unknown type. */
export function deserializeDrawing(doc: SerializedDrawing): Drawing | null {
    ensureExtraTools();
    const meta = REGISTRY.get(doc.type);
    return meta ? meta.create(doc) : null;
}

/**
 * Rebuild a drawing from its saved record, whatever its type: a registered type gives the
 * real drawing, any other a placeholder that keeps the record whole until the type is
 * registered. This is how documents load, so a drawing is never dropped for being unknown.
 */
export function reviveDrawing(doc: SerializedDrawing): Drawing {
    return deserializeDrawing(doc) ?? new UnknownDrawing(doc);
}

const BUILTIN = new Set<string>();

/** Whether `type` is one of the tools ships (as opposed to one a host registered). */
export function isBuiltinDrawingType(type: string): boolean {
    ensureExtraTools();
    return BUILTIN.has(type);
}

// ── built-in lean-core types ──

registerBuiltin({
    type: 'trendline',
    group: 'lines',
    label: msg('drawing.trendline.label', 'Trend Line'),
    defaultStyle: { lineColor: DEFAULT_DRAWING_COLOR, lineWidth: 2, lineStyle: 'solid' },
    create: (init) => new TrendLine(init),
});

registerBuiltin({
    type: 'hline',
    group: 'lines',
    label: msg('drawing.hline.label', 'Horizontal Line'),
    defaultStyle: { lineColor: DEFAULT_DRAWING_COLOR, lineWidth: 2, lineStyle: 'dashed' },
    create: (init) => new HorizontalLine(init),
});

registerBuiltin({
    type: 'ray',
    group: 'lines',
    label: msg('drawing.ray.label', 'Ray'),
    defaultStyle: { lineColor: DEFAULT_DRAWING_COLOR, lineWidth: 2, lineStyle: 'solid' },
    create: (init) => new Ray(init),
});

registerBuiltin({
    type: 'extendedline',
    group: 'lines',
    label: msg('drawing.extendedline.label', 'Extended Line'),
    defaultStyle: { lineColor: DEFAULT_DRAWING_COLOR, lineWidth: 2, lineStyle: 'solid' },
    create: (init) => new ExtendedLine(init),
});

registerBuiltin({
    type: 'vline',
    group: 'lines',
    label: msg('drawing.vline.label', 'Vertical Line'),
    defaultStyle: { lineColor: DEFAULT_DRAWING_COLOR, lineWidth: 2, lineStyle: 'solid' },
    create: (init) => new VerticalLine(init),
});

registerBuiltin({
    type: 'hray',
    group: 'lines',
    label: msg('drawing.hray.label', 'Horizontal Ray'),
    defaultStyle: { lineColor: DEFAULT_DRAWING_COLOR, lineWidth: 2, lineStyle: 'solid' },
    create: (init) => new HorizontalRay(init),
});

registerBuiltin({
    type: 'crossline',
    group: 'lines',
    label: msg('drawing.crossline.label', 'Cross Line'),
    defaultStyle: { lineColor: DEFAULT_DRAWING_COLOR, lineWidth: 1, lineStyle: 'solid' },
    create: (init) => new CrossLine(init),
});

registerBuiltin({
    type: 'infoline',
    group: 'lines',
    label: msg('drawing.infoline.label', 'Info Line'),
    defaultStyle: { lineColor: DEFAULT_DRAWING_COLOR, lineWidth: 2, lineStyle: 'solid' },
    create: (init) => new InfoLine(init),
});

registerBuiltin({
    type: 'trendangle',
    group: 'lines',
    label: msg('drawing.trendangle.label', 'Trend Angle'),
    defaultStyle: { lineColor: DEFAULT_DRAWING_COLOR, lineWidth: 2, lineStyle: 'solid' },
    create: (init) => new TrendAngle(init),
});

registerBuiltin({
    type: 'box',
    group: 'shapes',
    label: msg('drawing.box.label', 'Rectangle'),
    defaultStyle: { lineColor: LEVEL_PURPLE, lineWidth: 2, lineStyle: 'solid', fillColor: withAlpha(LEVEL_PURPLE, 0.2) },
    create: (init) => new Box(init),
});

registerBuiltin({
    type: 'text',
    group: 'annotations',
    label: msg('drawing.text.label', 'Text'),
    defaultStyle: { lineColor: DEFAULT_DRAWING_COLOR, lineWidth: 1, lineStyle: 'solid' },
    create: (init) => new TextLabel(init),
});

registerBuiltin({
    type: 'callout',
    group: 'annotations',
    label: msg('drawing.callout.label', 'Callout'),
    defaultStyle: { lineColor: '#0097a7', lineWidth: 2, lineStyle: 'solid', fillColor: withAlpha('#0097a7', 0.7) },
    create: (init) => new Callout(init),
});

registerBuiltin({
    type: 'note',
    group: 'annotations',
    label: msg('drawing.note.label', 'Note'),
    defaultStyle: { lineColor: DEFAULT_DRAWING_COLOR, lineWidth: 1, lineStyle: 'solid', fillColor: DEFAULT_DRAWING_COLOR },
    create: (init) => new Note(init),
});

registerBuiltin({
    type: 'pricenote',
    group: 'annotations',
    label: msg('drawing.pricenote.label', 'Price Note'),
    defaultStyle: { lineColor: DEFAULT_DRAWING_COLOR, lineWidth: 1, lineStyle: 'solid', fillColor: DEFAULT_DRAWING_COLOR },
    create: (init) => new PriceNote(init),
});

registerBuiltin({
    type: 'comment',
    group: 'annotations',
    label: msg('drawing.comment.label', 'Comment'),
    defaultStyle: { lineColor: DEFAULT_DRAWING_COLOR, lineWidth: 1, lineStyle: 'solid', fillColor: DEFAULT_DRAWING_COLOR },
    create: (init) => new Comment(init),
});

registerBuiltin({
    type: 'pricelabel',
    group: 'annotations',
    label: msg('drawing.pricelabel.label', 'Price Label'),
    defaultStyle: { lineColor: DEFAULT_DRAWING_COLOR, lineWidth: 1, lineStyle: 'solid', fillColor: DEFAULT_DRAWING_COLOR },
    create: (init) => new PriceLabel(init),
});

registerBuiltin({
    type: 'signpost',
    group: 'annotations',
    label: msg('drawing.signpost.label', 'Signpost'),
    defaultStyle: { lineColor: NEUTRAL, lineWidth: 1, lineStyle: 'solid' },
    create: (init) => new Signpost(init),
});

// ── lines & channels ──

registerBuiltin({
    type: 'parallelchannel',
    group: 'channels',
    label: msg('drawing.parallelchannel.label', 'Parallel Channel'),
    defaultStyle: { lineColor: DEFAULT_DRAWING_COLOR, lineWidth: 2, lineStyle: 'solid', fillColor: withAlpha(DEFAULT_DRAWING_COLOR, 0.2) },
    create: (init) => new ParallelChannel(init),
});

registerBuiltin({
    type: 'disjointchannel',
    group: 'channels',
    label: msg('drawing.disjointchannel.label', 'Disjoint Channel'),
    defaultStyle: { lineColor: BULLISH, lineWidth: 2, lineStyle: 'solid', fillColor: withAlpha(BULLISH, 0.2) },
    create: (init) => new DisjointChannel(init),
});

registerBuiltin({
    type: 'flattopbottom',
    group: 'channels',
    label: msg('drawing.flattopbottom.label', 'Flat Top/Bottom'),
    defaultStyle: { lineColor: WARNING, lineWidth: 2, lineStyle: 'solid', fillColor: withAlpha(WARNING, 0.2) },
    create: (init) => new FlatTopBottom(init),
});

registerBuiltin({
    type: 'regressionchannel',
    group: 'channels',
    label: msg('drawing.regressionchannel.label', 'Linear Regression'),
    defaultStyle: { lineColor: NEUTRAL, lineWidth: 1, lineStyle: 'solid' },
    create: (init) => new RegressionChannel(init),
});

registerBuiltin({
    type: 'pitchfork',
    group: 'pitchforks',
    label: msg('drawing.pitchfork.label', 'Pitchfork'),
    defaultStyle: { lineColor: BEARISH, lineWidth: 2, lineStyle: 'solid' },
    create: (init) => new Pitchfork(init),
});

registerBuiltin({
    type: 'schiffpitchfork',
    group: 'pitchforks',
    label: msg('drawing.schiffpitchfork.label', 'Schiff Pitchfork'),
    defaultStyle: { lineColor: BEARISH, lineWidth: 2, lineStyle: 'solid' },
    create: (init) => new SchiffPitchfork(init),
});

registerBuiltin({
    type: 'modifiedschiffpitchfork',
    group: 'pitchforks',
    label: msg('drawing.modifiedschiffpitchfork.label', 'Modified Schiff Pitchfork'),
    defaultStyle: { lineColor: BEARISH, lineWidth: 2, lineStyle: 'solid' },
    create: (init) => new ModifiedSchiffPitchfork(init),
});

registerBuiltin({
    type: 'insidepitchfork',
    group: 'pitchforks',
    label: msg('drawing.insidepitchfork.label', 'Inside Pitchfork'),
    defaultStyle: { lineColor: BEARISH, lineWidth: 2, lineStyle: 'solid' },
    create: (init) => new InsidePitchfork(init),
});

// ── shapes & annotations ──

registerBuiltin({
    type: 'arrow',
    group: 'shapes',
    label: msg('drawing.arrow.label', 'Arrow'),
    defaultStyle: { lineColor: DEFAULT_DRAWING_COLOR, lineWidth: 2, lineStyle: 'solid', arrowRight: true },
    create: (init) => new Arrow(init),
});

registerBuiltin({
    type: 'ellipse',
    group: 'shapes',
    label: msg('drawing.ellipse.label', 'Ellipse'),
    defaultStyle: { lineColor: BEARISH, lineWidth: 2, lineStyle: 'solid', fillColor: withAlpha(BEARISH, 0.2) },
    create: (init) => new Ellipse(init),
});

registerBuiltin({
    type: 'triangle',
    group: 'shapes',
    label: msg('drawing.triangle.label', 'Triangle'),
    defaultStyle: { lineColor: BULLISH, lineWidth: 2, lineStyle: 'solid', fillColor: withAlpha(BULLISH, 0.2) },
    create: (init) => new Triangle(init),
});

/** How a line of any number of points ends. */
const FINISH_HINT = msg('drawing.finishHint', 'Double-click to finish');

registerBuiltin({
    type: 'polyline',
    group: 'shapes',
    label: msg('drawing.polyline.label', 'Polyline'),
    placementHint: FINISH_HINT,
    defaultStyle: { lineColor: LEVEL_CYAN, lineWidth: 2, lineStyle: 'solid' },
    create: (init) => new Polyline(init),
});

registerBuiltin({
    type: 'freehand',
    group: 'shapes',
    label: msg('drawing.freehand.label', 'Brush'),
    defaultStyle: { lineColor: LEVEL_CYAN, lineWidth: 2, lineStyle: 'solid' },
    staysArmed: true,
    create: (init) => new Freehand(init),
});

registerBuiltin({
    type: 'highlighter',
    group: 'shapes',
    label: msg('drawing.highlighter.label', 'Highlighter'),
    // A marker: wide + translucent by default (the alpha in the color is the highlight's see-through).
    defaultStyle: { lineColor: withAlpha(BEARISH, 0.2), lineWidth: 20, lineStyle: 'solid' },
    staysArmed: true,
    create: (init) => new Highlighter(init),
});

registerBuiltin({
    type: 'circle',
    group: 'shapes',
    label: msg('drawing.circle.label', 'Circle'),
    defaultStyle: { lineColor: WARNING, lineWidth: 2, lineStyle: 'solid', fillColor: withAlpha(WARNING, 0.2) },
    create: (init) => new Circle(init),
});

registerBuiltin({
    type: 'rotatedrect',
    group: 'shapes',
    label: msg('drawing.rotatedrect.label', 'Rotated Rectangle'),
    defaultStyle: { lineColor: LEVEL_GREEN, lineWidth: 2, lineStyle: 'solid', fillColor: withAlpha(LEVEL_GREEN, 0.2) },
    create: (init) => new RotatedRect(init),
});

registerBuiltin({
    type: 'path',
    group: 'shapes',
    label: msg('drawing.path.label', 'Path'),
    placementHint: FINISH_HINT,
    defaultStyle: { lineColor: DEFAULT_DRAWING_COLOR, lineWidth: 2, lineStyle: 'solid' },
    create: (init) => new Path(init),
});

registerBuiltin({
    type: 'arc',
    group: 'shapes',
    label: msg('drawing.arc.label', 'Arc'),
    defaultStyle: { lineColor: LEVEL_PINK, lineWidth: 2, lineStyle: 'solid', fillColor: withAlpha(LEVEL_PINK, 0.2) },
    create: (init) => new Arc(init),
});

registerBuiltin({
    type: 'curve',
    group: 'shapes',
    label: msg('drawing.curve.label', 'Curve'),
    defaultStyle: { lineColor: DEFAULT_DRAWING_COLOR, lineWidth: 2, lineStyle: 'solid' },
    create: (init) => new Curve(init),
});

registerBuiltin({
    type: 'arrowmarkup',
    group: 'shapes',
    label: msg('drawing.arrowmarkup.label', 'Arrow Mark Up'),
    defaultStyle: { lineColor: BULLISH, lineWidth: 1, lineStyle: 'solid' },
    create: (init) => new ArrowMarkUp(init),
});

registerBuiltin({
    type: 'arrowmarkdown',
    group: 'shapes',
    label: msg('drawing.arrowmarkdown.label', 'Arrow Mark Down'),
    defaultStyle: { lineColor: BEARISH, lineWidth: 1, lineStyle: 'solid' },
    create: (init) => new ArrowMarkDown(init),
});

// ── stamps (single-click glyph markers) ──

registerBuiltin({
    type: 'flagmark',
    group: 'stamps',
    label: msg('drawing.flagmark.label', 'Flag'),
    defaultStyle: { lineColor: ACCENT, lineWidth: 1, lineStyle: 'solid' },
    create: (init) => new FlagMark(init),
});

registerBuiltin({
    type: 'iconstamp',
    group: 'stamps',
    label: msg('drawing.iconstamp.label', 'Icon'),
    defaultStyle: { lineColor: DEFAULT_DRAWING_COLOR, lineWidth: 1, lineStyle: 'solid' },
    create: (init) => new IconStamp(init),
});

// ── fibonacci ──

registerBuiltin({
    type: 'fibretracement',
    group: 'fibonacci',
    label: msg('drawing.fibretracement.label', 'Fib Retracement'),
    defaultStyle: { lineColor: DEFAULT_DRAWING_COLOR, lineWidth: 2, lineStyle: 'solid' },
    create: (init) => new FibRetracement(init),
});

registerBuiltin({
    type: 'fibextension',
    group: 'fibonacci',
    label: msg('drawing.fibextension.label', 'Fib Extension'),
    defaultStyle: { lineColor: DEFAULT_DRAWING_COLOR, lineWidth: 2, lineStyle: 'solid' },
    create: (init) => new FibExtension(init),
});

registerBuiltin({
    type: 'fibextensiontrend',
    group: 'fibonacci',
    label: msg('drawing.fibextensiontrend.label', 'Trend-Based Fib Extension'),
    defaultStyle: { lineColor: DEFAULT_DRAWING_COLOR, lineWidth: 2, lineStyle: 'solid' },
    create: (init) => new FibExtensionTrend(init),
});

registerBuiltin({
    type: 'fibfan',
    group: 'fibonacci',
    label: msg('drawing.fibfan.label', 'Fib Fan'),
    defaultStyle: { lineColor: DEFAULT_DRAWING_COLOR, lineWidth: 1, lineStyle: 'solid' },
    create: (init) => new FibFan(init),
});

registerBuiltin({
    type: 'fibtimezones',
    group: 'fibonacci',
    label: msg('drawing.fibtimezones.label', 'Fib Time Zones'),
    defaultStyle: { lineColor: DEFAULT_DRAWING_COLOR, lineWidth: 2, lineStyle: 'solid' },
    create: (init) => new FibTimeZones(init),
});

registerBuiltin({
    type: 'fibchannel',
    group: 'fibonacci',
    label: msg('drawing.fibchannel.label', 'Fib Channel'),
    defaultStyle: { lineColor: DEFAULT_DRAWING_COLOR, lineWidth: 2, lineStyle: 'solid' },
    create: (init) => new FibChannel(init),
});

registerBuiltin({
    type: 'fibspeedfan',
    group: 'fibonacci',
    label: msg('drawing.fibspeedfan.label', 'Fib Speed Resistance Fan'),
    defaultStyle: { lineColor: DEFAULT_DRAWING_COLOR, lineWidth: 2, lineStyle: 'solid' },
    create: (init) => new FibSpeedFan(init),
});

registerBuiltin({
    type: 'trendfibtime',
    group: 'fibonacci',
    label: msg('drawing.trendfibtime.label', 'Trend-Based Fib Time'),
    defaultStyle: { lineColor: DEFAULT_DRAWING_COLOR, lineWidth: 2, lineStyle: 'solid' },
    create: (init) => new TrendFibTime(init),
});

registerBuiltin({
    type: 'fibcircles',
    group: 'fibonacci',
    label: msg('drawing.fibcircles.label', 'Fib Circles'),
    defaultStyle: { lineColor: DEFAULT_DRAWING_COLOR, lineWidth: 2, lineStyle: 'solid' },
    create: (init) => new FibCircles(init),
});

registerBuiltin({
    type: 'fibarcs',
    group: 'fibonacci',
    label: msg('drawing.fibarcs.label', 'Fib Speed Resistance Arcs'),
    defaultStyle: { lineColor: DEFAULT_DRAWING_COLOR, lineWidth: 2, lineStyle: 'solid' },
    create: (init) => new FibArcs(init),
});

registerBuiltin({
    type: 'fibwedge',
    group: 'fibonacci',
    label: msg('drawing.fibwedge.label', 'Fib Wedge'),
    defaultStyle: { lineColor: DEFAULT_DRAWING_COLOR, lineWidth: 2, lineStyle: 'solid' },
    create: (init) => new FibWedge(init),
});

registerBuiltin({
    type: 'fibspiral',
    group: 'fibonacci',
    label: msg('drawing.fibspiral.label', 'Fib Spiral'),
    defaultStyle: { lineColor: LEVEL_CYAN, lineWidth: 2, lineStyle: 'solid' },
    create: (init) => new FibSpiral(init),
});

// ── gann ──

registerBuiltin({
    type: 'gannfan',
    group: 'fibonacci',
    label: msg('drawing.gannfan.label', 'Gann Fan'),
    defaultStyle: { lineColor: DEFAULT_DRAWING_COLOR, lineWidth: 2, lineStyle: 'solid' },
    create: (init) => new GannFan(init),
});

registerBuiltin({
    type: 'gannbox',
    group: 'fibonacci',
    label: msg('drawing.gannbox.label', 'Gann Box'),
    defaultStyle: { lineColor: DEFAULT_DRAWING_COLOR, lineWidth: 2, lineStyle: 'solid' },
    create: (init) => new GannBox(init),
});

registerBuiltin({
    type: 'gannsquare',
    group: 'fibonacci',
    label: msg('drawing.gannsquare.label', 'Gann Square'),
    defaultStyle: { lineColor: DEFAULT_DRAWING_COLOR, lineWidth: 2, lineStyle: 'solid' },
    create: (init) => new GannSquare(init),
});

registerBuiltin({
    type: 'dedekind',
    group: 'geometry',
    label: msg('drawing.dedekind.label', 'Dedekind Tessellation'),
    defaultStyle: { lineColor: DEFAULT_DRAWING_COLOR, lineWidth: 1, lineStyle: 'solid' },
    create: (init) => new DedekindTessellation(init),
});

registerBuiltin({
    type: 'sonic',
    group: 'geometry',
    label: msg('drawing.sonic.label', 'Sonic'),
    defaultStyle: { lineColor: DEFAULT_DRAWING_COLOR, lineWidth: 1, lineStyle: 'solid' },
    create: (init) => new Sonic(init),
});

registerBuiltin({
    type: 'supersonic',
    group: 'geometry',
    label: msg('drawing.supersonic.label', 'Supersonic'),
    defaultStyle: { lineColor: DEFAULT_DRAWING_COLOR, lineWidth: 1, lineStyle: 'solid' },
    create: (init) => new Supersonic(init),
});

registerBuiltin({
    type: 'goldensonic',
    group: 'geometry',
    label: msg('drawing.goldensonic.label', 'Golden Sonic'),
    defaultStyle: { lineColor: DEFAULT_DRAWING_COLOR, lineWidth: 1, lineStyle: 'solid' },
    create: (init) => new GoldenSonic(init),
});

registerBuiltin({
    type: 'goldensupersonic',
    group: 'geometry',
    label: msg('drawing.goldensupersonic.label', 'Golden Supersonic'),
    defaultStyle: { lineColor: DEFAULT_DRAWING_COLOR, lineWidth: 1, lineStyle: 'solid' },
    create: (init) => new GoldenSupersonic(init),
});

// ── patterns ──
/** The pattern families tell themselves apart by color. */
const WAVE_BLUE = '#3d85c6';
const WAVE_GREEN = '#6aa84f';
const PATTERN_PURPLE = '#673ab7';

registerBuiltin({
    type: 'xabcd',
    group: 'patterns',
    label: msg('drawing.xabcd.label', 'XABCD Pattern'),
    defaultStyle: { lineColor: DEFAULT_DRAWING_COLOR, lineWidth: 2, lineStyle: 'solid', fillColor: `${DEFAULT_DRAWING_COLOR}26` },
    create: (init) => new XABCD(init),
});

registerBuiltin({
    type: 'abcd',
    group: 'patterns',
    label: msg('drawing.abcd.label', 'ABCD Pattern'),
    defaultStyle: { lineColor: BULLISH, lineWidth: 2, lineStyle: 'solid' },
    create: (init) => new ABCDPattern(init),
});

registerBuiltin({
    type: 'elliottimpulse',
    group: 'patterns',
    label: msg('drawing.elliottimpulse.label', 'Elliott Impulse Wave (1-5)'),
    defaultStyle: { lineColor: WAVE_BLUE, lineWidth: 2, lineStyle: 'solid' },
    create: (init) => new ElliottImpulse(init),
});

registerBuiltin({
    type: 'elliottcorrection',
    group: 'patterns',
    label: msg('drawing.elliottcorrection.label', 'Elliott Correction Wave (ABC)'),
    defaultStyle: { lineColor: WAVE_BLUE, lineWidth: 2, lineStyle: 'solid' },
    create: (init) => new ElliottCorrection(init),
});

registerBuiltin({
    type: 'headshoulders',
    group: 'patterns',
    label: msg('drawing.headshoulders.label', 'Head & Shoulders'),
    defaultStyle: { lineColor: BULLISH, lineWidth: 2, lineStyle: 'solid', fillColor: `${BULLISH}26` },
    create: (init) => new HeadShoulders(init),
});

// Named harmonics (XABCD with validated Fibonacci bands).
const harmonic = { group: 'patterns' as const, defaultStyle: { lineColor: DEFAULT_DRAWING_COLOR, lineWidth: 2, lineStyle: 'solid' as const } };

registerBuiltin({ type: 'gartley', label: msg('drawing.gartley.label', 'Gartley'), ...harmonic, create: (init) => new Gartley(init) });
registerBuiltin({ type: 'bat', label: msg('drawing.bat.label', 'Bat'), ...harmonic, create: (init) => new Bat(init) });
registerBuiltin({ type: 'butterfly', label: msg('drawing.butterfly.label', 'Butterfly'), ...harmonic, create: (init) => new Butterfly(init) });
registerBuiltin({ type: 'crab', label: msg('drawing.crab.label', 'Crab'), ...harmonic, create: (init) => new Crab(init) });
registerBuiltin({ type: 'shark', label: msg('drawing.shark.label', 'Shark'), ...harmonic, create: (init) => new Shark(init) });
registerBuiltin({ type: 'cypher', label: msg('drawing.cypher.label', 'Cypher'), ...harmonic, defaultStyle: { ...harmonic.defaultStyle, fillColor: `${DEFAULT_DRAWING_COLOR}26` }, create: (init) => new Cypher(init) });

// ── measurement ──

registerBuiltin({
    type: 'datepricerange',
    group: 'measure',
    label: msg('drawing.datepricerange.label', 'Date & Price Range'),
    defaultStyle: { lineColor: DEFAULT_DRAWING_COLOR, lineWidth: 2, lineStyle: 'solid', fillColor: withAlpha(DEFAULT_DRAWING_COLOR, 0.15) },
    create: (init) => new DatePriceRange(init),
});

// ── positions ──

registerBuiltin({
    type: 'position',
    group: 'measure',
    label: msg('drawing.position.label', 'Long Position'),
    defaultStyle: { lineColor: NEUTRAL, lineWidth: 1, lineStyle: 'solid' },
    create: (init) => new PositionTool(init),
});

// ── magnifier (lower-timeframe inset) ──

registerBuiltin({
    type: 'magnifier',
    group: 'measure',
    label: msg('drawing.magnifier.label', 'Magnifier'),
    // An empty border color means the THEME's contrast ink (white on dark, black on
    // light), resolved at paint time so it follows theme switches; a user pick wins.
    defaultStyle: { lineColor: '', lineWidth: 1, lineStyle: 'solid' },
    coversSeries: true, // the inset's backdrop must sit over the base candles it replaces
    placementHint: msg('drawing.magnifier.placementHint', 'Drag an area on the chart to view it at a lower timeframe'),
    create: (init) => new Magnifier(init),
});

// ── anchored VWAP ──

registerBuiltin({
    type: 'anchoredvwap',
    group: 'measure',
    label: msg('drawing.anchoredvwap.label', 'Anchored VWAP'),
    defaultStyle: { lineColor: INFO, lineWidth: 2, lineStyle: 'solid' },
    create: (init) => new AnchoredVwap(init),
});

// ── fixed-range volume profile ──

registerBuiltin({
    type: 'fixedrangevp',
    group: 'measure',
    label: msg('drawing.fixedrangevp.label', 'Fixed Range Volume Profile'),
    defaultStyle: { lineColor: BULLISH, lineWidth: 1, lineStyle: 'solid' },
    create: (init) => new FixedRangeVolumeProfile(init),
});

// ── price action ──

registerBuiltin({
    type: 'fairvaluegap',
    group: 'priceaction',
    label: msg('drawing.fairvaluegap.label', 'Fair Value Gap'),
    defaultStyle: { lineColor: BULLISH, lineWidth: 1, lineStyle: 'solid' },
    placementHint: msg('drawing.fairvaluegap.placementHint', 'Click the middle candle of a gap'),
    create: (init) => new FairValueGap(init),
});

registerBuiltin({
    type: 'orderblock',
    group: 'priceaction',
    label: msg('drawing.orderblock.label', 'Order Block'),
    defaultStyle: { lineColor: BULLISH, lineWidth: 1, lineStyle: 'solid' },
    placementHint: msg('drawing.orderblock.placementHint', 'Click the candle that forms the block'),
    create: (init) => new OrderBlock(init),
});

registerBuiltin({
    type: 'liquidity',
    group: 'priceaction',
    label: msg('drawing.liquidity.label', 'Liquidity'),
    defaultStyle: { lineColor: WARNING, lineWidth: 1, lineStyle: 'solid' },
    placementHint: msg('drawing.liquidity.placementHint', "Click near a candle's high or low"),
    create: (init) => new Liquidity(init),
});

const line1 = { lineColor: DEFAULT_DRAWING_COLOR, lineWidth: 1, lineStyle: 'solid' } as const;
const line2 = { lineColor: DEFAULT_DRAWING_COLOR, lineWidth: 2, lineStyle: 'solid' } as const;

registerBuiltin({ type: 'arrowmarkleft', group: 'shapes', label: msg('drawing.arrowmarkleft.label', 'Arrow Mark Left'), defaultStyle: { lineColor: DEFAULT_DRAWING_COLOR, lineWidth: 1, lineStyle: 'solid' }, create: (init) => new ArrowMarkLeft(init) });
registerBuiltin({ type: 'arrowmarkright', group: 'shapes', label: msg('drawing.arrowmarkright.label', 'Arrow Mark Right'), defaultStyle: { lineColor: DEFAULT_DRAWING_COLOR, lineWidth: 1, lineStyle: 'solid' }, create: (init) => new ArrowMarkRight(init) });
registerBuiltin({ type: 'pricerange', group: 'measure', label: msg('drawing.pricerange.label', 'Price Range'), defaultStyle: { lineColor: DEFAULT_DRAWING_COLOR, lineWidth: 2, lineStyle: 'solid', fillColor: withAlpha(DEFAULT_DRAWING_COLOR, 0.15) }, create: (init) => new PriceRange(init) });
registerBuiltin({ type: 'daterange', group: 'measure', label: msg('drawing.daterange.label', 'Date Range'), defaultStyle: { lineColor: DEFAULT_DRAWING_COLOR, lineWidth: 2, lineStyle: 'solid', fillColor: withAlpha(DEFAULT_DRAWING_COLOR, 0.15) }, create: (init) => new DateRange(init) });
registerBuiltin({ type: 'positionshort', group: 'measure', label: msg('drawing.positionshort.label', 'Short Position'), defaultStyle: { lineColor: NEUTRAL, lineWidth: 1, lineStyle: 'solid' }, create: (init) => new PositionShort(init) });
registerBuiltin({ type: 'trianglepattern', group: 'patterns', label: msg('drawing.trianglepattern.label', 'Triangle Pattern'), defaultStyle: { lineColor: PATTERN_PURPLE, lineWidth: 2, lineStyle: 'solid', fillColor: `${PATTERN_PURPLE}26` }, create: (init) => new TrianglePattern(init) });
registerBuiltin({ type: 'threedrives', group: 'patterns', label: msg('drawing.threedrives.label', 'Three Drives Pattern'), defaultStyle: { lineColor: PATTERN_PURPLE, lineWidth: 2, lineStyle: 'solid' }, create: (init) => new ThreeDrives(init) });
registerBuiltin({ type: 'elliotttriangle', group: 'patterns', label: msg('drawing.elliotttriangle.label', 'Elliott Triangle Wave (ABCDE)'), defaultStyle: { lineColor: WARNING, lineWidth: 2, lineStyle: 'solid' }, create: (init) => new ElliottTriangle(init) });
registerBuiltin({ type: 'elliottdoublecombo', group: 'patterns', label: msg('drawing.elliottdoublecombo.label', 'Elliott Double Combo Wave (WXY)'), defaultStyle: { lineColor: WAVE_GREEN, lineWidth: 2, lineStyle: 'solid' }, create: (init) => new ElliottDoubleCombo(init) });
registerBuiltin({ type: 'elliotttriplecombo', group: 'patterns', label: msg('drawing.elliotttriplecombo.label', 'Elliott Triple Combo Wave (WXYXZ)'), defaultStyle: { lineColor: WAVE_GREEN, lineWidth: 2, lineStyle: 'solid' }, create: (init) => new ElliottTripleCombo(init) });
registerBuiltin({ type: 'gannfixed', group: 'fibonacci', label: msg('drawing.gannfixed.label', 'Gann Square Fixed'), defaultStyle: { lineColor: DEFAULT_DRAWING_COLOR, lineWidth: 2, lineStyle: 'solid' }, create: (init) => new GannFixed(init) });
registerBuiltin({ type: 'anchoredtext', group: 'annotations', label: msg('drawing.anchoredtext.label', 'Anchored Text'), defaultStyle: { ...line1 }, create: (init) => new AnchoredText(init) });
registerBuiltin({ type: 'anchorednote', group: 'annotations', label: msg('drawing.anchorednote.label', 'Anchored Note'), defaultStyle: { lineColor: DEFAULT_DRAWING_COLOR, lineWidth: 1, lineStyle: 'solid', fillColor: DEFAULT_DRAWING_COLOR }, create: (init) => new AnchoredNote(init) });
// Everything registered above ships with; whatever registers later is a host's.
for (const type of REGISTRY.keys()) BUILTIN.add(type);

function ensureExtraTools(): void {
    if (extraToolsRegistered) return;
    extraToolsRegistered = true;
    const before = new Set(REGISTRY.keys());
    registerExtraTools();
    for (const type of REGISTRY.keys()) if (!before.has(type)) BUILTIN.add(type);
}
