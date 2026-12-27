import type { Drawing, Projector, DrawingStyle, DrawingShape, PositionTrade } from '../../../core/drawings';
import { isTransparentStrokeColor } from '../../../core/drawings/style';
import { stampIcon } from '../../../core/drawings/stamps/artwork';
import { paintShapes } from './ShapePainter';
import { createDrawing, shapeContext, reportDrawingError, usableShapes, MAX_EMBED_DEPTH, Box, Circle, SegmentDrawing, TrendLine, FibRatios, RadialFib, FibSpiral, GannSquare, DedekindTessellation, MachFigure, MeasureBox, PositionTool, PatternDrawing, CalloutBase, Callout, Comment, PriceNote, Signpost, Note, PriceLabel, ArrowMark, StatLine, PLATE_PAD_X, PLATE_PAD_Y, PIN_H, PIN_W, moveText, priceMove, spanParts, IconStamp, FlagMark, RegressionChannel, AnchoredVwap, FixedRangeVolumeProfile, Magnifier, PriceActionZone, Liquidity, magnifierTimeframeLabel, effectiveFillColor, VALID_FILL, INVALID_FILL, DEFAULT_DRAWING_COLOR } from '../../../core/drawings';
import type { Theme } from '../../../core/options';
import { INVITE, inviteAt, shapeLabelCenter } from '../../shared/shapeLabel';
import { contrastColor, dashPattern, extendEndpoints, namedFontSize, labelLineHeight, TEXT_FRAME_INSET, TEXT_FRAME_RISE, uprightLineAngle } from '../../shared/drawing-geometry';
import { BEARISH, BULLISH, NEUTRAL, SLATE, SLATE_DEEP } from '../../../core/palette';
import { toHex6, withAlpha } from '../../../core/color';
import { barTransformFor } from '../../../core/price-styles/BarTransform';
import type { OHLCV } from '../../../core/model/ohlcv';
import { valueDecimals } from '../chrome/ticks';
import { placeAxisTags } from '../chrome/axisTags';
import { cssRgba, rgbaCss } from '../chrome/tagColors';
import { msg } from '../../../core/i18n/message';
import { localizeNumberText, textOf } from '../../../core/i18n/text';
import { englishTranslator } from '../../../core/i18n/translator';
import type { MessageLike, Translator } from '../../../core/i18n/types';

const TEXT = {
    loading: msg('drawing.magnifier.loading', 'Loading…'),
    noData: msg('drawing.magnifier.noData', 'No lower-timeframe data'),
    tooWide: msg('drawing.magnifier.tooWide', 'Area too wide for this timeframe'),
    noneLower: msg('drawing.magnifier.noneLower', 'No lower timeframe available'),
    notLower: msg('drawing.magnifier.notLower', "Pick a timeframe lower than the chart's"),
    noSource: msg('drawing.magnifier.noSource', 'No data source'),
    distance: msg('drawing.stats.distanceValue', 'distance: {px} px'),
    invite: msg('drawing.inviteText', '+ Add text'),
};

const HANDLE_RADIUS = 5.5; // px radius of the round drag handles
/** Handle chrome is fixed (not the drawing's line color) so tools with atypical accents —
 *  e.g. regression gray / FRVP green — still match every other drawing's anchors. */
const HANDLE_BORDER = DEFAULT_DRAWING_COLOR;
/** The stretch of the price and time scales a selected drawing covers. */
const AXIS_BAND_FILL = withAlpha(HANDLE_BORDER, 0.25);
/** A selected drawing with more points than this (a brush stroke) tags its extremes alone. */
const MAX_TAGGED_POINTS = 8;
/** The plate a readout stands on. */
const READOUT_PLATE = '#363a45';
/** How faint the prompt on a blank annotation is, against its ink. */
const PROMPT_ALPHA = 0.55;
const GHOST_ALPHA = 0.7;
/** How strongly a pattern without a fill color of its own washes its area. */
const PATTERN_WASH = 0.15;
/** Info badges (regression R², measure deltas) float over CHART CONTENT of any color, so
 *  they keep a fixed dark plate instead of a themed surface. */
const BADGE_FILL = SLATE_DEEP;
const BADGE_STROKE = SLATE;
/** The frame a text label wears when it's the target: firm once clicked, a hint under the cursor.
 *  (Its box is the shared TEXT_FRAME inset/rise, so it coincides with the inline editor's border.) */
const TEXT_FRAME_ALPHA = { selected: 0.3, hovered: 0.12 };
/** How the magnifier inset paints each built-in price style (anything else: candles). */
const MAGNIFIER_MODES: ReadonlyMap<string, 'bars' | 'line' | 'area'> = new Map([
    ['bars', 'bars'],
    ['line', 'line'],
    ['linemarkers', 'line'],
    ['stepline', 'line'],
    ['baseline', 'line'],
    ['area', 'area'],
    ['columns', 'area'],
]);

/**
 * Paints user drawings onto the L1.5 canvas. The caller has already applied the DPR
 * transform + cleared, so everything here is in media px. Dispatches by `type`;
 * geometry comes from each drawing's pure `handlePoints`/anchors via the
 * {@link Projector}. Strokes/fonts reuse the shared Pine-drawing helpers so user
 * drawings match engine-drawn ones exactly.
 */
/** The frame's transient interaction state, as the painter needs it: handles show for the
 *  selected, dragged, and hovered drawings; a targeted text label wears its frame; a label owned
 *  by an open inline editor is left unpainted so the two don't draw on top of each other. */
export interface PaintTargets {
    selected?: ReadonlySet<string>;
    hovered?: string | null;
    /** The named part of the hovered drawing under the pointer. */
    hoverPart?: string | null;
    dragged?: string | null;
    mutedLabel?: string | null;
}

/** The ids whose handles show for `targets`: selected ∪ dragged ∪ hovered, minus the muted
 *  label — while an inline editor owns the label the user is typing, not dragging, so the
 *  anchor grip on the editor's corner would read as a resize handle on a floating window. */
export function handleIdsFor(targets: PaintTargets): ReadonlySet<string> {
    const ids = new Set(targets.selected);
    if (targets.dragged) ids.add(targets.dragged);
    if (targets.hovered) ids.add(targets.hovered);
    if (targets.mutedLabel) ids.delete(targets.mutedLabel);
    return ids;
}

/** The height of an axis tag, the same as the chart's own axis chips. */
const AXIS_CHIP_H = 16;

/** How the price scale a drawing's chips share reads: the chips already on it, which keep
 *  their places, and a price as the scale writes it ('' or null: the pane shows no values). */
export interface AxisScale {
    taken?(paneId: string): readonly { top: number; height: number }[];
    text?(price: number, paneId: string): string | null;
}

/** How far the selected drawing's band runs into a scale: past its edge, where the canvas ends. */
const AXIS_BAND_REACH = 400;

/** The prices and times a drawing's points stand at, each once: what its selection marks on the
 *  scales. Only the axes a point can move along count (a horizontal line has no time). */
function axisSpan(d: Drawing): { prices: number[]; times: number[] } {
    const slots = d.anchorSchema().slots;
    const free = (i: number): string => (slots[i] ?? slots[slots.length - 1])?.free ?? 'both';
    const ends = (values: number[]): number[] => {
        const all = [...new Set(values)];
        return all.length > MAX_TAGGED_POINTS ? [Math.min(...all), Math.max(...all)] : all;
    };
    return {
        prices: ends(d.anchors.filter((_, i) => free(i) === 'both' || free(i) === 'y').map((a) => a.price)),
        times: ends(d.anchors.filter((_, i) => free(i) === 'both' || free(i) === 'x').map((a) => a.time)),
    };
}

/** A drawing's price chip color: its line, or its fill when the line is not drawn. */
function priceLabelColor(d: Drawing, theme: Theme): string {
    const line = d.style.lineColor;
    if (line && !isTransparentStrokeColor(line)) return line;
    const fill = d.style.fillColor;
    if (fill && !isTransparentStrokeColor(fill)) return fill;
    return theme.textColor;
}

/** The icon stamps' outlines, parsed once. */
const ICON_PATHS = new Map<string, Path2D>();
function iconPath(code: string, data: string): Path2D {
    let path = ICON_PATHS.get(code);
    if (!path) ICON_PATHS.set(code, (path = new Path2D(data)));
    return path;
}

/** Images shapes paint, by source: loaded once per page, shared by every chart. */
const IMAGES = new Map<string, { img: HTMLImageElement; ready: boolean; waiting: Set<() => void> }>();
/** Sources kept at most: a tool that builds a new URL per frame must not grow this forever. */
const MAX_IMAGES = 256;

/** The image at `src` once loaded, else null. `onReady` is called when it lands; pass the
 *  SAME function on every paint, so a painter waits once however many frames it painted. */
function loadImage(src: string, onReady: () => void): CanvasImageSource | null {
    let entry = IMAGES.get(src);
    if (!entry) {
        if (typeof Image === 'undefined') return null;
        if (IMAGES.size >= MAX_IMAGES) IMAGES.delete(IMAGES.keys().next().value!);
        const img = new Image();
        const created = { img, ready: false, waiting: new Set<() => void>() };
        entry = created;
        IMAGES.set(src, created);
        img.onload = () => {
            created.ready = true;
            for (const cb of created.waiting) cb();
            created.waiting.clear();
        };
        // An image that cannot load is never painted, and nobody waits for it.
        img.onerror = () => {
            created.waiting.clear();
            const shown = src.length > 120 ? `${src.slice(0, 120)}…` : src;
            console.warn(`a drawing's image could not be loaded: ${shown} (an image from another origin must be served with CORS headers)`);
        };
        // Asked for with CORS, before the request goes out: an image from another origin
        // painted without it taints the canvas for good, and the layer upload of the WebGL
        // backend and the PNG export both throw from then on. One its server sends without
        // `Access-Control-Allow-Origin` fails to load here instead.
        img.crossOrigin = 'anonymous';
        img.src = src;
    }
    if (entry.ready) return entry.img;
    entry.waiting.add(onReady);
    return null;
}

export class DrawingPainter {
    /** The current `paintAll` call's interaction state, visible to the per-type painters. */
    private targets: PaintTargets = {};
    /** The drawing being painted is a placement ghost. */
    private placing = false;
    /** The shape lists of the frame being painted, by drawing instance, and the targets
     *  object that frame was painted with (see `shapesOf`). */
    private readonly frame = new Map<Drawing, DrawingShape[]>();
    private frameTargets: PaintTargets | null = null;
    /** The frame's interaction state as shape drawings read it (see `setTargets`). */
    private shapeTargets: PaintTargets = {};
    private embedDepth = 0;
    /** What shows inside the ring of a handle: the chart's own background, so it reads hollow. */
    handleFill = 'transparent';
    /** Paint only the body of shape drawings: the layer is one under the series, and their
     *  `front` shapes paint on the top layer instead. */
    bodyOnly = false;
    /** Called when an image a shape paints has loaded (the caller repaints). */
    onAsset: (() => void) | null = null;
    /** One function for this painter's whole life: what `loadImage` keeps while it waits. */
    private readonly assetReady = (): void => this.onAsset?.();

    /** The chart's translator, pushed by the controller: labels painted on drawings read in
     *  its language and their numbers in its digits. */
    i18n: Translator = englishTranslator();

    /** The chart's font, set from the theme on each paint. */
    private fontFamily = 'sans-serif';

    private t(m: MessageLike, values?: Record<string, string | number>): string {
        return textOf(this.i18n, m, values);
    }

    /** A price for a Price Label tag or a Price Note — decimals scaled to the magnitude,
     *  with the locale's grouping. */
    private priceTag(p: number): string {
        return this.i18n.format.price(p, { decimals: valueDecimals(p), grouping: true, surface: 'drawing' });
    }

    /** ASCII number text (`0.618 (123.45)`) in the chart's digits and separators. */
    private num(text: string): string {
        return localizeNumberText(text, this.i18n);
    }

    /** The chart's active series LOOK — style + resolved series colors — pushed by the
     *  controller before each paint. The magnifier's inset mirrors both: candles/bars/line/
     *  area restyle the paint (bar-transform styles like Heikin Ashi transform the fetched
     *  bars; unknown/custom styles fall back to candles), and the colors default to the main
     *  series' own so the inset reads as a finer copy of the chart. */
    seriesLook: { style: string; upColor: string; downColor: string; lineColor: string } = {
        style: 'candles',
        upColor: BULLISH,
        downColor: BEARISH,
        lineColor: BULLISH,
    };

    /** Paint every visible drawing, then selection handles for the targeted ones.
     *  Each drawing is clipped to its own pane's rect (and skipped entirely while that pane
     *  is hidden — collapsed, or zeroed by another pane's maximize) so panes stay separated. */
    paintAll(
        ctx: CanvasRenderingContext2D,
        drawings: readonly Drawing[],
        proj: Projector,
        theme: Theme,
        targets: PaintTargets = {},
        /** `false` paints the bodies alone (a layer under the series: handles go on top). */
        handles = true,
    ): void {
        this.setTargets(targets);
        for (const d of drawings) {
            if (!d.visible) continue;
            this.paintClipped(ctx, d, proj, () => this.paintOne(ctx, d, proj, theme));
        }
        this.targets = {};
        if (handles) this.paintHighlights(ctx, drawings, proj, handleIdsFor(targets));
    }

    /** Selection handles alone, for drawings whose body was painted elsewhere: the ones sent
     *  behind the series paint on the layer under the data, and handles left down there would be
     *  buried under the candles — you could not see what you had grabbed. */
    paintHighlights(ctx: CanvasRenderingContext2D, drawings: readonly Drawing[], proj: Projector, highlightIds: ReadonlySet<string>): void {
        if (highlightIds.size === 0) return;
        for (const d of drawings) {
            if (d.visible && highlightIds.has(d.id)) {
                this.paintClipped(ctx, d, proj, () => this.paintHandles(ctx, d.handlePoints(proj)));
            }
        }
    }

    /** Run `paint` clipped to the drawing's pane rect; a hidden pane (height 0) paints nothing. */
    private paintClipped(ctx: CanvasRenderingContext2D, d: Drawing, proj: Projector, paint: () => void): void {
        if (!proj.paneRect) { paint(); return; } // projector exposes no pane geometry → unclipped
        const rect = proj.paneRect(d.paneId);
        if (!rect || rect.height <= 0) return; // pane gone or hidden → nothing to paint
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, rect.top, proj.width, rect.height);
        ctx.clip();
        // The clip must not outlive a paint that throws: every drawing after it would be cut.
        try {
            paint();
        } finally {
            ctx.restore();
        }
    }

    /** Paint the in-progress drawing (during placing) at reduced opacity, except a tool that
     *  paints at full strength while placed (a freehand stroke: what you drag is what you get).
     *  `mirrored` is another chart's placement shown here (drawings sync); it always reads as a
     *  preview, since it is not this chart's own and is not finished until it is there. */
    paintGhost(ctx: CanvasRenderingContext2D, ghost: Drawing, proj: Projector, theme: Theme, mirrored = false): void {
        ctx.globalAlpha = !mirrored && ghost.placesAtFullStrength() ? 1 : GHOST_ALPHA;
        // Two-time-anchor tools (regression channel, fixed-range VP) preview their TIME SPAN while
        // placing (two vertical guides + a connecting line) rather than the finished shape.
        if (ghost instanceof RegressionChannel || ghost instanceof FixedRangeVolumeProfile) {
            this.paintTimeSpanGhost(ctx, ghost, proj);
        } else if (ghost instanceof Magnifier) {
            // Outline only while dragging — the finished shape fetches series data, and a
            // placement preview must never kick fetches on every cursor move.
            this.paintMagnifierGhost(ctx, ghost, proj, theme);
        } else {
            this.placing = true;
            this.paintOne(ctx, ghost, proj, theme);
            this.placing = false;
        }
        ctx.globalAlpha = 1;
    }

    /** Placement preview for two time-anchor tools: a full-height dashed vertical guide at each
     *  anchor (the left/right time bounds) + a line from the first anchor to the cursor. */
    private paintTimeSpanGhost(ctx: CanvasRenderingContext2D, d: RegressionChannel | FixedRangeVolumeProfile, proj: Projector): void {
        const a = d.anchors[0];
        const b = d.anchors[1];
        if (!a) return;
        // Neutral gray guides (same as the regression channel midline) — not the tool's accent color.
        const color = d instanceof RegressionChannel ? d.reg?.midColor || NEUTRAL : NEUTRAL;
        const guide = (time: number): void => {
            const x = proj.xOf(time);
            ctx.save();
            ctx.strokeStyle = color;
            ctx.globalAlpha = 0.6 * ctx.globalAlpha;
            ctx.lineWidth = 1;
            ctx.setLineDash([4, 4]);
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, proj.height);
            ctx.stroke();
            ctx.restore();
        };
        guide(a.time);
        if (b) guide(b.time);
        const ya = proj.yOf(a.price, d.paneId);
        const yb = b ? proj.yOf(b.price, d.paneId) : null;
        const pts: Array<[number, number]> = [];
        if (ya != null) pts.push([proj.xOf(a.time), ya]);
        if (b && yb != null) {
            // the connecting line (first anchor → cursor)
            ctx.save();
            ctx.strokeStyle = color;
            ctx.lineWidth = 1;
            ctx.setLineDash([]);
            ctx.beginPath();
            ctx.moveTo(proj.xOf(a.time), ya ?? yb);
            ctx.lineTo(proj.xOf(b.time), yb);
            ctx.stroke();
            ctx.restore();
            pts.push([proj.xOf(b.time), yb]);
        }
        this.paintHandles(ctx, pts);
    }

    /** The selection box a Ctrl/Cmd-drag on the empty plot sweeps: a faint fill in the handle
     *  accent under a thin dashed outline. */
    paintMarquee(ctx: CanvasRenderingContext2D, rect: { x: number; y: number; w: number; h: number }): void {
        ctx.save();
        ctx.fillStyle = withAlpha(HANDLE_BORDER, 0.08);
        ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
        ctx.strokeStyle = HANDLE_BORDER;
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 3]);
        ctx.strokeRect(rect.x + 0.5, rect.y + 0.5, rect.w, rect.h);
        ctx.restore();
    }

    /** A hollow ring marking the candle point the magnet (Ctrl) will snap the next anchor to. */
    paintSnapRing(ctx: CanvasRenderingContext2D, x: number, y: number, theme: Theme): void {
        ctx.setLineDash([]);
        ctx.globalAlpha = 0.9;
        ctx.beginPath();
        ctx.arc(x, y, 5.5, 0, Math.PI * 2);
        ctx.strokeStyle = theme.textColor;
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.globalAlpha = 1;
    }

    /**
     * The shapes a drawing paints this frame, with the frame's interaction state and theme.
     * One frame paints a drawing in up to three passes (its body, its front shapes, its axis
     * tags), all with the same targets object: the list is built once for them. A ghost is
     * never kept, since it is rebuilt on every pointer move.
     */
    private shapesOf(d: Drawing, proj: Projector, theme: Theme): DrawingShape[] {
        if (this.placing) return this.buildShapes(d, proj, theme);
        if (this.frameTargets !== this.shapeTargets) {
            this.frame.clear();
            this.frameTargets = this.shapeTargets;
        }
        const kept = this.frame.get(d);
        if (kept) return kept;
        const shapes = this.buildShapes(d, proj, theme);
        this.frame.set(d, shapes);
        return shapes;
    }

    /** A tool whose `shapes()` throws paints nothing this frame, and a shape it returns in a
     *  form the chart cannot draw is left out: the drawings after it, and the frames after
     *  this one, are not its to break. */
    private buildShapes(d: Drawing, proj: Projector, theme: Theme): DrawingShape[] {
        const t = this.shapeTargets;
        const hovered = t.hovered === d.id;
        try {
            return usableShapes(
                d.type,
                d.shapes!(
                    shapeContext(d.shapeData(proj), proj, {
                        view: { selected: t.selected?.has(d.id) ?? false, hovered, part: hovered ? (t.hoverPart ?? null) : null, placing: this.placing },
                        theme: { text: theme.textColor, background: theme.background, font: theme.fontFamily, up: theme.upColor, down: theme.downColor },
                        price: (p) => this.i18n.format.price(p, { decimals: proj.priceDecimals?.(d.paneId) ?? valueDecimals(p), grouping: true, surface: 'drawing' }),
                    }),
                ),
            );
        } catch (err) {
            reportDrawingError(d.type, 'shapes', err);
            return [];
        }
    }

    /** Set the frame's interaction state. The built-in painters read `targets`; on a layer
     *  under the series they get none (their frames and handles belong on top), while a shape
     *  drawing is still told whether it is selected or hovered, wherever its body paints. */
    private setTargets(targets: PaintTargets): void {
        this.shapeTargets = targets;
        this.targets = this.bodyOnly ? {} : targets;
    }

    /** Paint a drawing that describes itself as shapes: the one branch every such type shares. */
    private paintShapeList(ctx: CanvasRenderingContext2D, d: Drawing, proj: Projector, theme: Theme, pass: 'all' | 'body' | 'front'): void {
        paintShapes(ctx, this.shapesOf(d, proj, theme), {
            style: d.style,
            theme: { text: theme.textColor, background: theme.background, font: theme.fontFamily },
            width: proj.width,
            height: proj.height,
            pass,
            embedded: (s) => {
                // A part that is itself a registered drawing; a type that embeds itself stops here.
                if (this.embedDepth >= MAX_EMBED_DEPTH) return;
                const child = createDrawing(s.type, { paneId: d.paneId, anchors: [...s.anchors], style: s.style as DrawingStyle | undefined, text: s.text, props: s.props });
                if (!child) return;
                this.embedDepth += 1;
                try {
                    this.paintOne(ctx, child, proj, theme);
                } finally {
                    this.embedDepth -= 1;
                }
            },
            image: (src) => loadImage(src, this.assetReady),
            failed: (err) => reportDrawingError(d.type, 'paint', err),
        });
    }

    /** The `front` shapes of drawings whose body was painted under the series: they come
     *  back on the top layer, so a label on a zone behind the candles still reads over them. */
    paintFront(ctx: CanvasRenderingContext2D, drawings: readonly Drawing[], proj: Projector, theme: Theme, targets: PaintTargets = {}): void {
        this.setTargets(targets);
        for (const d of drawings) {
            if (!d.visible || typeof d.shapes !== 'function') continue;
            this.paintClipped(ctx, d, proj, () => this.paintShapeList(ctx, d, proj, theme, 'front'));
        }
        this.targets = {};
    }

    /**
     * The chips the visible drawings put on the axes. On the price scale: each drawing's own
     * prices while its Price labels setting is on (see `Drawing.showsPriceLabels`), and the
     * price tags a custom tool's shapes ask for. On the time strip: a custom tool's time tags.
     * They paint outside the plot, so they are drawn here and not with the shapes (which are
     * clipped to their pane).
     *
     * A pane's price chips make room for each other and for the chips its scale already shows
     * (`scale.taken`: the last price, indicator values), which keep their places. A chip with
     * no room left in its pane is left off. `scale.text` reads a price as the scale does (its
     * precision, a percent or indexed scale); without it a chip reads the drawing's own format.
     */
    paintAxisTags(
        ctx: CanvasRenderingContext2D,
        drawings: readonly Drawing[],
        proj: Projector,
        theme: Theme,
        timeText: (time: number) => string,
        targets: PaintTargets = {},
        scale: AxisScale = {},
    ): boolean {
        this.setTargets(targets);
        ctx.save();
        ctx.font = `11px ${theme.fontFamily}`;
        ctx.textBaseline = 'middle';
        ctx.setLineDash([]);
        const panes = new Map<string, { top: number; bottom: number; chips: Array<{ y: number; text: string; bg: string }> }>();
        const timeChips: Array<{ x: number; text: string; bg: string }> = [];
        for (const d of drawings) {
            if (!d.visible) continue;
            // A pane that is gone or hidden shows none of its drawings, tags included.
            const rect = proj.paneRect ? proj.paneRect(d.paneId) : undefined;
            if (rect === null || (rect && rect.height <= 0)) continue;
            const top = rect ? rect.top : 0;
            const bottom = rect ? rect.top + rect.height : proj.height;
            const priceChip = (price: number, text: string | undefined, bg: string): void => {
                const y = proj.yOf(price, d.paneId);
                if (y == null || y < top || y > bottom) return;
                const label = text ?? this.scaleText(price, d.paneId, proj, scale);
                if (!label) return;
                let pane = panes.get(d.paneId);
                if (!pane) panes.set(d.paneId, (pane = { top, bottom, chips: [] }));
                pane.chips.push({ y, text: label, bg });
            };
            const labelled = d.showsPriceLabels() ? d.priceLabelPrices() : [];
            for (const price of labelled) priceChip(price, undefined, priceLabelColor(d, theme));
            if (targets.selected?.has(d.id)) {
                const span = axisSpan(d);
                const ys = span.prices.map((p) => proj.yOf(p, d.paneId)).filter((y): y is number => y != null);
                if (ys.length > 1) {
                    const from = Math.max(top, Math.min(...ys));
                    const to = Math.min(bottom, Math.max(...ys));
                    ctx.fillStyle = AXIS_BAND_FILL;
                    if (to > from) ctx.fillRect(proj.width + 1, from, AXIS_BAND_REACH, to - from);
                }
                const xs = span.times.map((time) => proj.xOf(time));
                if (xs.length > 1) {
                    const from = Math.max(0, Math.min(...xs));
                    const to = Math.min(proj.width, Math.max(...xs));
                    ctx.fillStyle = AXIS_BAND_FILL;
                    if (to > from) ctx.fillRect(from, proj.height + 1, to - from, AXIS_BAND_REACH);
                }
                for (const price of span.prices) if (!labelled.includes(price)) priceChip(price, undefined, HANDLE_BORDER);
                span.times.forEach((time, i) => {
                    const x = xs[i]!;
                    if (x >= 0 && x <= proj.width) timeChips.push({ x, text: timeText(time), bg: HANDLE_BORDER });
                });
            }
            if (typeof d.shapes !== 'function') continue;
            for (const s of this.shapesOf(d, proj, theme)) {
                if (s.kind !== 'tag') continue;
                const bg = s.color ?? d.style.lineColor;
                if (s.axis === 'price') {
                    priceChip(s.value, s.text, bg);
                } else {
                    const x = proj.xOf(s.value);
                    if (x < 0 || x > proj.width) continue;
                    timeChips.push({ x, text: s.text ?? timeText(s.value), bg });
                }
            }
        }
        for (const [paneId, pane] of panes) {
            const tops = placeAxisTags(
                pane.chips.map((c) => ({ top: c.y - AXIS_CHIP_H / 2, height: AXIS_CHIP_H })),
                scale.taken?.(paneId) ?? [],
                pane.top,
                pane.bottom,
            );
            pane.chips.forEach((c, i) => {
                const chipTop = tops[i];
                if (chipTop != null) this.axisChip(ctx, proj.width + 1, chipTop, c.text, c.bg, 'left');
            });
        }
        for (const c of timeChips) this.axisChip(ctx, c.x, proj.height + 1, c.text, c.bg, 'center');
        ctx.restore();
        this.targets = {};
        return panes.size > 0;
    }

    /** A price as the scale reads it, or in the drawing's own format without one. */
    private scaleText(price: number, paneId: string, proj: Projector, scale: AxisScale): string {
        if (scale.text) return scale.text(price, paneId) ?? '';
        return this.i18n.format.price(price, { decimals: proj.priceDecimals?.(paneId) ?? valueDecimals(price), grouping: true, surface: 'drawing' });
    }

    /** One axis chip, solid like the scale's own chips, with its text dark or light enough to read. */
    private axisChip(ctx: CanvasRenderingContext2D, x: number, y: number, text: string, bg: string, align: 'left' | 'center'): void {
        const w = ctx.measureText(text).width + 8;
        const rx = align === 'left' ? x : x - w / 2;
        const fill = rgbaCss(cssRgba(bg), 1);
        ctx.fillStyle = fill;
        ctx.fillRect(rx, y, w, AXIS_CHIP_H);
        ctx.fillStyle = contrastColor(fill);
        ctx.textAlign = 'center';
        ctx.fillText(text, rx + w / 2, y + AXIS_CHIP_H / 2 + 1);
    }

    /** A hovered part's tip: a small plate beside the pointer, kept inside the plot. */
    paintTip(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, theme: Theme, width: number): void {
        ctx.save();
        ctx.font = `11px ${theme.fontFamily}`;
        ctx.textBaseline = 'middle';
        ctx.textAlign = 'left';
        ctx.setLineDash([]);
        const w = ctx.measureText(text).width + 12;
        const h = 20;
        const left = Math.max(2, Math.min(x + 12, width - w - 2));
        const top = Math.max(2, y - h - 8);
        ctx.fillStyle = BADGE_FILL;
        ctx.strokeStyle = BADGE_STROKE;
        ctx.lineWidth = 1;
        ctx.beginPath();
        roundRect(ctx, left, top, w, h, 4);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = contrastColor(BADGE_FILL);
        ctx.fillText(text, left + 6, top + h / 2 + 1);
        ctx.restore();
    }

    private paintOne(ctx: CanvasRenderingContext2D, d: Drawing, proj: Projector, theme: Theme): void {
        this.fontFamily = theme.fontFamily;
        if (typeof d.shapes === 'function') {
            this.paintShapeList(ctx, d, proj, theme, this.bodyOnly ? 'body' : 'all');
            return;
        }
        if (d.type === 'highlighter' && d instanceof SegmentDrawing) {
            this.paintHighlighter(ctx, d, proj);
            this.paintLabel(ctx, d, proj, theme);
            return;
        }
        if (d instanceof SegmentDrawing) {
            this.paintSegments(ctx, d, proj);
            if (d.type === 'path') {
                const pts = d.handlePoints(proj); // a path ends in an arrowhead along its last segment
                if (pts.length >= 2) this.paintArrowhead(ctx, pts[pts.length - 2]!, pts[pts.length - 1]!, d.style);
            }
            this.paintLabel(ctx, d, proj, theme);
            return;
        }
        if (d instanceof ArrowMark) {
            this.paintArrowMark(ctx, d, proj);
            this.paintLabel(ctx, d, proj, theme);
            return;
        }
        if (d instanceof IconStamp) {
            this.paintGlyphStamp(ctx, d, proj, theme);
            return;
        }
        if (d instanceof FlagMark) {
            this.paintFlag(ctx, d, proj);
            return;
        }
        if (d instanceof RadialFib) {
            this.paintRadialFib(ctx, d, proj, theme);
            this.paintLabel(ctx, d, proj, theme);
            return;
        }
        if (d instanceof FibSpiral) {
            this.paintFibSpiral(ctx, d, proj);
            this.paintLabel(ctx, d, proj, theme);
            return;
        }
        if (d instanceof DedekindTessellation) {
            this.paintDedekind(ctx, d, proj);
            this.paintLabel(ctx, d, proj, theme);
            return;
        }
        if (d instanceof MachFigure) {
            this.paintMachFigure(ctx, d, proj, theme);
            this.paintLabel(ctx, d, proj, theme);
            return;
        }
        if (d instanceof GannSquare) {
            this.paintGannArcs(ctx, d, proj); // the arcs around the origin corner, under the grid
            this.paintFibRatios(ctx, d, proj, theme); // grid + Gann angles (straight entry lines)
            this.paintLabel(ctx, d, proj, theme);
            return;
        }
        if (d instanceof FibRatios) {
            this.paintFibRatios(ctx, d, proj, theme);
            this.paintLabel(ctx, d, proj, theme);
            return;
        }
        if (d instanceof MeasureBox) {
            this.paintMeasureBox(ctx, d, proj, theme);
            return;
        }
        if (d instanceof PositionTool) {
            this.paintPosition(ctx, d, proj, theme);
            return;
        }
        if (d instanceof RegressionChannel) {
            this.paintRegressionChannel(ctx, d, proj, theme);
            this.paintLabel(ctx, d, proj, theme);
            return;
        }
        if (d instanceof AnchoredVwap) {
            this.paintAnchoredVwap(ctx, d, proj);
            this.paintLabel(ctx, d, proj, theme);
            return;
        }
        if (d instanceof FixedRangeVolumeProfile) {
            this.paintFixedRangeVp(ctx, d, proj, theme);
            this.paintLabel(ctx, d, proj, theme);
            return;
        }
        if (d instanceof Magnifier) {
            this.paintMagnifier(ctx, d, proj, theme);
            return;
        }
        if (d instanceof PriceActionZone) {
            this.paintPriceZone(ctx, d, proj, theme);
            this.paintLabel(ctx, d, proj, theme);
            return;
        }
        if (d instanceof Liquidity) {
            this.paintLiquidity(ctx, d, proj);
            this.paintLabel(ctx, d, proj, theme);
            return;
        }
        if (d instanceof PatternDrawing) {
            this.paintPattern(ctx, d, proj, theme);
            return;
        }
        if (d instanceof Comment) {
            this.paintComment(ctx, d, proj, theme);
            return;
        }
        if (d instanceof PriceNote) {
            this.paintPriceNote(ctx, d, proj, theme);
            return;
        }
        if (d instanceof Signpost) {
            this.paintSignpost(ctx, d, proj, theme);
            return;
        }
        if (d instanceof Callout) {
            this.paintCallout(ctx, d, proj, theme);
            return;
        }
        if (d instanceof Note) {
            this.paintNote(ctx, d, proj, theme);
            return;
        }
        if (d instanceof PriceLabel) {
            this.paintPriceLabel(ctx, d, proj, theme);
            return;
        }
        switch (d.type) {
            case 'hline': {
                const pts = d.handlePoints(proj);
                if (pts.length === 0) return;
                this.stroke(ctx, d.style, () => {
                    ctx.moveTo(0, pts[0]![1]);
                    ctx.lineTo(proj.width, pts[0]![1]);
                });
                break;
            }
            case 'infoline':
            case 'trendline':
            case 'arrow': {
                const pts = d.handlePoints(proj);
                if (pts.length < 2) return;
                const ext = d instanceof TrendLine ? d.extension() : 'none';
                const [ex1, ey1, ex2, ey2] = extendEndpoints(pts[0]![0], pts[0]![1], pts[1]![0], pts[1]![1], ext, proj.width, proj.height);
                this.stroke(ctx, d.style, () => {
                    ctx.moveTo(ex1, ey1);
                    ctx.lineTo(ex2, ey2);
                });
                if (d.style.arrowRight) this.paintArrowhead(ctx, pts[0]!, pts[1]!, d.style);
                if (d.style.arrowLeft) this.paintArrowhead(ctx, pts[1]!, pts[0]!, d.style);
                break;
            }
            case 'ray': {
                const pts = d.handlePoints(proj);
                if (pts.length < 2) return;
                const [ex1, ey1, ex2, ey2] = extendEndpoints(pts[0]![0], pts[0]![1], pts[1]![0], pts[1]![1], 'right', proj.width, proj.height);
                this.stroke(ctx, d.style, () => {
                    ctx.moveTo(ex1, ey1);
                    ctx.lineTo(ex2, ey2);
                });
                break;
            }
            case 'extendedline': {
                const pts = d.handlePoints(proj);
                if (pts.length < 2) return;
                const [ex1, ey1, ex2, ey2] = extendEndpoints(pts[0]![0], pts[0]![1], pts[1]![0], pts[1]![1], 'both', proj.width, proj.height);
                this.stroke(ctx, d.style, () => {
                    ctx.moveTo(ex1, ey1);
                    ctx.lineTo(ex2, ey2);
                });
                break;
            }
            case 'vline': {
                const pts = d.handlePoints(proj);
                if (pts.length === 0) return;
                this.stroke(ctx, d.style, () => {
                    ctx.moveTo(pts[0]![0], 0);
                    ctx.lineTo(pts[0]![0], proj.height);
                });
                break;
            }
            case 'hray': {
                const pts = d.handlePoints(proj);
                if (pts.length === 0) return;
                this.stroke(ctx, d.style, () => {
                    ctx.moveTo(pts[0]![0], pts[0]![1]);
                    ctx.lineTo(proj.width, pts[0]![1]);
                });
                break;
            }
            case 'crossline': {
                const pts = d.handlePoints(proj);
                if (pts.length === 0) return;
                this.stroke(ctx, d.style, () => {
                    ctx.moveTo(0, pts[0]![1]); // horizontal arm — full width
                    ctx.lineTo(proj.width, pts[0]![1]);
                    ctx.moveTo(pts[0]![0], 0); // vertical arm — full height
                    ctx.lineTo(pts[0]![0], proj.height);
                });
                break;
            }
            case 'trendangle':
                this.paintTrendAngle(ctx, d, proj, theme);
                break;
            case 'circle': {
                const g = d instanceof Circle ? d.geom(proj) : null;
                if (!g) return;
                const { cx, cy, r } = g;
                if (r < 1) return;
                if (d.style.fillColor) {
                    ctx.save();
                    ctx.fillStyle = d.style.fillColor; // alpha lives in the fill color itself
                    ctx.beginPath();
                    ctx.arc(cx, cy, r, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.restore();
                }
                this.applyStroke(ctx, d.style);
                ctx.beginPath();
                ctx.arc(cx, cy, r, 0, Math.PI * 2);
                ctx.stroke();
                ctx.setLineDash([]);
                break;
            }
            case 'box': {
                const pts = d.handlePoints(proj);
                if (pts.length < 2) return;
                const x = Math.min(pts[0]![0], pts[1]![0]);
                const y = Math.min(pts[0]![1], pts[1]![1]);
                const w = Math.abs(pts[1]![0] - pts[0]![0]);
                const h = Math.abs(pts[1]![1] - pts[0]![1]);
                if (d.style.fillColor) {
                    ctx.save();
                    ctx.fillStyle = d.style.fillColor; // alpha lives in the fill color itself

                    ctx.fillRect(x, y, w, h);
                    ctx.restore();
                }
                // The midline sits over the fill and under the label (painted after the shape).
                // It breaks where the box's centered label sits, so the text reads clear of it.
                const mid = d instanceof Box ? d.midline(proj) : null;
                if (mid) {
                    const gap = this.boxLabelGap(ctx, d, proj, theme, mid.y);
                    this.stroke(ctx, { lineColor: mid.color, lineWidth: d.style.lineWidth, lineStyle: mid.lineStyle }, () => {
                        for (const [from, to] of midlineSegments(mid.x1, mid.x2, gap)) {
                            ctx.moveTo(from, mid.y);
                            ctx.lineTo(to, mid.y);
                        }
                    });
                }
                this.applyStroke(ctx, d.style);
                ctx.strokeRect(x, y, w, h);
                ctx.setLineDash([]);
                break;
            }
            default:
                break; // text has no geometry — its label is drawn below
        }
        if (d instanceof StatLine) this.paintLineExtras(ctx, d, proj);
        this.paintLabel(ctx, d, proj, theme); // every drawing can carry an optional label
    }

    /** The span `[left, right]` a box's centered label covers on the row at `y`, padded so the
     *  line stops just short of the text — null when the box has no label or the label doesn't
     *  reach that row. Measured with the same font {@link paintLabel} draws it in. */
    private boxLabelGap(ctx: CanvasRenderingContext2D, d: Drawing, proj: Projector, theme: Theme, y: number): [number, number] | null {
        const text = d.text;
        if (!text || !text.value) return null;
        const layout = labelLayout(d, proj);
        if (!layout) return null;
        const fs = namedFontSize(text.size);
        const lines = text.value.split('\n');
        if (y < layout.top || y > layout.top + labelLineHeight(fs) * lines.length) return null;
        ctx.save();
        ctx.font = `${text.bold ? 'bold ' : ''}${text.italic ? 'italic ' : ''}${fs}px ${theme.fontFamily}`;
        const width = Math.max(...lines.map((line) => ctx.measureText(line).width));
        ctx.restore();
        const half = width / 2 + MIDLINE_LABEL_PAD;
        return [layout.x - half, layout.x + half];
    }

    /** Draw a drawing's optional text label at a type-appropriate anchor (multi-line aware).
     *  Two-point line tools rotate the glyphs to follow the segment, kept upright. */
    private paintLabel(ctx: CanvasRenderingContext2D, d: Drawing, proj: Projector, theme: Theme): void {
        const text = d.text;
        if (d.id === this.targets.mutedLabel) return;
        if (!text || !text.value) {
            this.paintInvite(ctx, d, proj, theme);
            return;
        }
        const layout = labelLayout(d, proj);
        if (!layout) return;
        const fs = namedFontSize(text.size);
        ctx.save();
        if (layout.rotate) {
            ctx.translate(layout.rotate.cx, layout.rotate.cy);
            ctx.rotate(layout.rotate.angle);
        }
        ctx.font = `${text.bold ? 'bold ' : ''}${text.italic ? 'italic ' : ''}${fs}px ${theme.fontFamily}`;
        ctx.textBaseline = 'top';
        ctx.textAlign = layout.align;
        const lh = labelLineHeight(fs);
        const lines = text.value.split('\n');
        // A horizontal line's or ray's label stays whole on the chart: one beside a handle that
        // scrolled off, or near an edge, slides back in rather than being cut off.
        if (d.type === 'hline' || d.type === 'hray') layout.x = keepLabelInside(layout.x, layout.align, Math.max(...lines.map((l) => ctx.measureText(l).width)), proj.width);
        // A halo in the chart background keeps the words readable where a line (its own, or
        // another drawing's) runs through them. Free text and a box's centered label sit clear
        // of any line and keep their plain look.
        if (d.type !== 'text' && d.type !== 'anchoredtext' && !shapeLabelCenter(d, proj)) {
            ctx.lineJoin = 'round';
            ctx.lineWidth = 3;
            ctx.strokeStyle = theme.background;
            lines.forEach((line, i) => ctx.strokeText(line, layout.x, layout.top + i * lh));
        }
        ctx.fillStyle = text.color ?? theme.textColor;
        lines.forEach((line, i) => ctx.fillText(line, layout.x, layout.top + i * lh));
        if (d.type === 'text' || d.type === 'anchoredtext') this.paintTextFrame(ctx, d.id, layout.x, layout.top, lines, fs, theme);
        ctx.restore();
    }

    /** "+ Add text" in the middle of a blank shape while it is selected. */
    private paintInvite(ctx: CanvasRenderingContext2D, d: Drawing, proj: Projector, theme: Theme): void {
        if (!this.targets.selected?.has(d.id)) return;
        const at = inviteAt(d, proj);
        if (!at) return;
        ctx.save();
        ctx.globalAlpha *= 0.7;
        ctx.font = `12px ${theme.fontFamily}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = d.style.lineColor;
        ctx.fillText(this.t(TEXT.invite), at[0], at[1] + 0.5, INVITE.hw * 2);
        ctx.restore();
    }

    /** Frame a plain text label while it is the target, so the text reads as a clickable object even
     *  though it has no shape of its own: a firm frame once selected, a fainter one under the cursor.
     *  Placed to coincide with the inline editor's frame — clicking into the text doesn't shift it. */
    private paintTextFrame(ctx: CanvasRenderingContext2D, id: string, x: number, top: number, lines: readonly string[], fs: number, theme: Theme): void {
        const t = this.targets;
        const alpha = t.selected?.has(id) ? TEXT_FRAME_ALPHA.selected : t.hovered === id ? TEXT_FRAME_ALPHA.hovered : 0;
        if (alpha === 0) return;
        const lh = labelLineHeight(fs);
        const w = Math.max(8, ...lines.map((l) => ctx.measureText(l).width));
        ctx.save();
        ctx.setLineDash([]);
        ctx.lineWidth = 1;
        ctx.strokeStyle = withAlpha(theme.textColor, alpha);
        roundRect(ctx, x - TEXT_FRAME_INSET, top - (lh - fs) / 2 - TEXT_FRAME_RISE, w + TEXT_FRAME_INSET * 2, lines.length * lh + TEXT_FRAME_RISE * 2, 4);
        ctx.stroke();
        ctx.restore();
    }

    /** Paint any Fibonacci tool from its resolved entry lines: optional fill bands, then each
     *  colored line with its auto-number + optional centered custom label (both per-tool sized). */
    private paintFibRatios(ctx: CanvasRenderingContext2D, d: FibRatios, proj: Projector, theme: Theme): void {
        if (d.background) {
            ctx.save();
            ctx.globalAlpha = d.backgroundOpacity * ctx.globalAlpha;
            for (const area of d.fillAreas(proj)) this.fillPolygon(ctx, area.points, area.color);
            ctx.restore();
        }
        this.paintGuides(ctx, d, proj);
        const lines = d.entryLines(proj);
        if (!lines || lines.length === 0) return;
        ctx.textBaseline = 'middle';
        const numFont = `${namedFontSize(d.numbersSize)}px ${theme.fontFamily}`;
        const lblFont = `${namedFontSize(d.labelsSize)}px ${theme.fontFamily}`;
        for (const l of lines) {
            if (l.x1 !== l.x2 || l.y1 !== l.y2) {
                this.stroke(ctx, { ...d.style, lineColor: l.color }, () => {
                    ctx.moveTo(l.x1, l.y1);
                    ctx.lineTo(l.x2, l.y2);
                });
            }
            ctx.fillStyle = l.color;
            ctx.font = numFont;
            ctx.textAlign = l.numberAlign;
            ctx.fillText(this.num(l.numberText), l.numberX, l.numberY);
            if (l.label) {
                ctx.font = lblFont;
                ctx.textAlign = 'center';
                ctx.fillText(l.label, l.labelX, l.labelY);
            }
        }
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
    }

    /** The construction lines of a levelled tool: its trend, a fan's grid, a pitchfork's median. */
    private paintGuides(ctx: CanvasRenderingContext2D, d: FibRatios, proj: Projector): void {
        for (const g of d.guides(proj)) {
            this.stroke(ctx, { lineColor: g.color, lineWidth: g.width ?? d.style.lineWidth, lineStyle: g.dashed ? 'dashed' : d.style.lineStyle }, () => {
                ctx.moveTo(g.x1, g.y1);
                ctx.lineTo(g.x2, g.y2);
            });
        }
    }

    /** Paint a price-action zone (fair value gap, order block): the box and its halfway line,
     *  quieter once it has run its course, a dot where it stopped, and — once price flips it —
     *  the dashed box it carries on as. With no zone under the anchor, a faint tick marks it. */
    private paintPriceZone(ctx: CanvasRenderingContext2D, d: PriceActionZone, proj: Projector, theme: Theme): void {
        const z = d.zone(proj);
        if (!z) {
            const a = d.anchors[0];
            if (!a) return;
            const x = Math.round(proj.xOf(a.time)) + 0.5;
            this.stroke(ctx, { lineColor: withAlpha(theme.textColor, 0.35), lineWidth: 1, lineStyle: 'dashed' }, () => {
                ctx.moveTo(x, 0);
                ctx.lineTo(x, proj.height);
            });
            return;
        }
        const h = z.yBottom - z.yTop;
        const stroke = toHex6(z.fill, z.fill); // the fill's hue, opaque
        ctx.save();
        ctx.globalAlpha *= z.faded ? 0.6 : 1;
        ctx.fillStyle = z.fill;
        ctx.fillRect(z.x1, z.yTop, z.x2 - z.x1, h);
        if (z.border) {
            ctx.lineWidth = 1;
            ctx.setLineDash([]);
            ctx.strokeStyle = stroke;
            ctx.strokeRect(Math.round(z.x1) + 0.5, Math.round(z.yTop) + 0.5, Math.round(z.x2 - z.x1), Math.round(h));
        }
        if (z.midY != null) {
            const y = Math.round(z.midY) + 0.5;
            this.stroke(ctx, { lineColor: stroke, lineWidth: 1, lineStyle: 'dashed' }, () => {
                ctx.moveTo(z.x1, y);
                ctx.lineTo(z.x2, y);
            });
        }
        ctx.restore();
        if (z.flip) {
            const f = z.flip;
            ctx.save();
            ctx.fillStyle = f.fill;
            ctx.fillRect(f.x1, z.yTop, f.x2 - f.x1, h);
            ctx.lineWidth = 1;
            ctx.strokeStyle = toHex6(f.fill, f.fill);
            ctx.setLineDash([5, 4]);
            ctx.strokeRect(Math.round(f.x1) + 0.5, Math.round(z.yTop) + 0.5, Math.round(f.x2 - f.x1), Math.round(h));
            ctx.restore();
        }
        if (z.marker) {
            ctx.beginPath();
            ctx.arc(z.marker.x, z.marker.y, 3.5, 0, Math.PI * 2);
            ctx.fillStyle = stroke;
            ctx.fill();
        }
    }

    /** Paint a liquidity level: the line to where it stopped, and a cross where it was swept. */
    private paintLiquidity(ctx: CanvasRenderingContext2D, d: Liquidity, proj: Projector): void {
        const l = d.line(proj);
        if (!l) return;
        const y = Math.round(l.y) + 0.5;
        this.stroke(ctx, d.style, () => {
            ctx.moveTo(l.x1, y);
            ctx.lineTo(l.x2, y);
        });
        if (l.sweep) {
            const { x, y: sy } = l.sweep;
            this.stroke(ctx, { lineColor: d.style.lineColor, lineWidth: 1.75, lineStyle: 'solid' }, () => {
                ctx.moveTo(x - 4, sy - 4);
                ctx.lineTo(x + 4, sy + 4);
                ctx.moveTo(x + 4, sy - 4);
                ctx.lineTo(x - 4, sy + 4);
            });
        }
    }

    /** Paint a concentric-ring fib tool (circles / arcs / wedge): the ring up to each enabled level
     *  tinted, the levels as arcs over the tool's angular sweep, and a ratio label per ring. */
    private paintRadialFib(ctx: CanvasRenderingContext2D, d: RadialFib, proj: Projector, theme: Theme): void {
        const g = d.radial(proj);
        const ry = g ? (g.Ry ?? g.R0) : 0;
        const rings = g && g.R0 >= 1 && ry >= 1 ? d.levels.filter((l) => l.enabled && l.ratio > 0).sort((a, b) => a.ratio - b.ratio) : [];
        if (g && d.background) {
            ctx.save();
            ctx.globalAlpha = d.backgroundOpacity * ctx.globalAlpha;
            rings.forEach((lv, i) => {
                const inner = rings[i - 1]?.ratio ?? 0;
                ctx.fillStyle = lv.color;
                ctx.beginPath();
                ctx.ellipse(g.cx, g.cy, g.R0 * lv.ratio, ry * lv.ratio, 0, g.a0, g.a1);
                ctx.ellipse(g.cx, g.cy, g.R0 * inner, ry * inner, 0, g.a1, g.a0, true);
                ctx.closePath();
                ctx.fill();
            });
            ctx.restore();
        }
        this.paintGuides(ctx, d, proj);
        if (!g) return;
        const at = g.labelAngle ?? (g.a0 + g.a1) / 2;
        ctx.textBaseline = 'middle';
        ctx.textAlign = 'center';
        ctx.font = `${namedFontSize(d.numbersSize)}px ${theme.fontFamily}`;
        for (const lv of rings) {
            this.applyStroke(ctx, { ...d.style, lineColor: lv.color });
            ctx.beginPath();
            ctx.ellipse(g.cx, g.cy, g.R0 * lv.ratio, ry * lv.ratio, 0, g.a0, g.a1);
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.fillStyle = lv.color;
            ctx.fillText(this.num(lv.label ?? String(lv.ratio)), g.cx + Math.cos(at) * g.R0 * lv.ratio, g.cy + Math.sin(at) * ry * lv.ratio);
        }
        ctx.textBaseline = 'alphabetic';
        ctx.textAlign = 'left';
    }

    /** Paint a Gann square's quarter-ellipse arcs around the origin corner, sized as fractions of
     *  the box (so they match its pixel aspect), the rings between them tinted. */
    private paintGannArcs(ctx: CanvasRenderingContext2D, d: GannSquare, proj: Projector): void {
        const g = d.arcGeom(proj);
        if (!g || Math.abs(g.bx) < 1 || Math.abs(g.py) < 1) return;
        const from = g.py < 0 ? (g.bx < 0 ? Math.PI : -Math.PI / 2) : g.bx < 0 ? Math.PI / 2 : 0; // the quarter the box is in
        const to = from + Math.PI / 2;
        const rx = Math.abs(g.bx);
        const ry = Math.abs(g.py);
        ctx.save();
        ctx.beginPath();
        ctx.rect(Math.min(g.ox, g.ox + g.bx), Math.min(g.oy, g.oy + g.py), rx, ry);
        ctx.clip(); // the outer arcs run past the box's far corner side
        const arcs = d.arcs();
        if (d.background) {
            ctx.save();
            ctx.globalAlpha = d.backgroundOpacity * ctx.globalAlpha;
            arcs.forEach((arc, i) => {
                const inner = arcs[i - 1]?.k ?? 0;
                ctx.fillStyle = arc.color;
                ctx.beginPath();
                ctx.ellipse(g.ox, g.oy, rx * arc.k, ry * arc.k, 0, from, to);
                ctx.ellipse(g.ox, g.oy, rx * inner, ry * inner, 0, to, from, true);
                ctx.closePath();
                ctx.fill();
            });
            ctx.restore();
        }
        for (const arc of arcs) {
            this.applyStroke(ctx, { ...d.style, lineColor: arc.color });
            ctx.beginPath();
            ctx.ellipse(g.ox, g.oy, rx * arc.k, ry * arc.k, 0, from, to);
            ctx.stroke();
        }
        ctx.setLineDash([]);
        ctx.restore();
    }

    /** Paint a Fibonacci spiral as a sampled polyline, with the line from its eye. */
    private paintFibSpiral(ctx: CanvasRenderingContext2D, d: FibSpiral, proj: Projector): void {
        const pts = d.spiralPoints(proj);
        if (!pts || pts.length < 2) return;
        this.strokePolyline(ctx, pts, d.style);
        const ray = d.ray(proj);
        if (!ray) return;
        this.stroke(ctx, d.style, () => {
            ctx.moveTo(ray[0], ray[1]);
            ctx.lineTo(ray[2], ray[3]);
        });
    }

    /** Paint a Mach wavefront figure (sonic wall or supersonic cone) + the Huygens circles. */
    private paintMachFigure(ctx: CanvasRenderingContext2D, d: MachFigure, proj: Projector, theme: Theme): void {
        const g = d.geom(proj);
        if (!g) return;
        for (const c of g.circles) {
            this.applyStroke(ctx, { ...d.style, lineColor: c.color });
            ctx.beginPath();
            ctx.arc(c.cx, c.cy, c.r, 0, Math.PI * 2);
            ctx.stroke();
        }
        // Envelope (shock wall or Mach-cone generators) slightly stronger, in the line color.
        this.applyStroke(ctx, d.style);
        ctx.lineWidth = d.style.lineWidth + 0.5;
        for (const r of g.rays) {
            ctx.beginPath();
            ctx.moveTo(r[0], r[1]);
            ctx.lineTo(r[2], r[3]);
            ctx.stroke();
        }
        // Nose marker
        ctx.beginPath();
        ctx.arc(g.noseX, g.noseY, Math.max(2.5, d.style.lineWidth + 1.5), 0, Math.PI * 2);
        ctx.fillStyle = d.style.lineColor;
        ctx.fill();
        ctx.setLineDash([]);
        // Ratio labels sit just outside each circle along the expansion direction.
        if (d.showRatios !== false) {
            const font = `${namedFontSize('small')}px ${theme.fontFamily}`;
            ctx.font = font;
            ctx.textBaseline = 'middle';
            ctx.textAlign = 'left';
            for (const c of g.circles) {
                const lx = c.cx + g.fx * c.r + 4;
                const ly = c.cy + g.fy * c.r;
                ctx.fillStyle = c.color;
                ctx.fillText(formatMachRatio(c.ratio), lx, ly);
            }
            ctx.textBaseline = 'alphabetic';
            ctx.textAlign = 'left';
        }
    }

    /** Paint a Dedekind tessellation: box border + clipped semicircles/verticals (modular tiling). */
    private paintDedekind(ctx: CanvasRenderingContext2D, d: DedekindTessellation, proj: Projector): void {
        const box = d.box(proj);
        const geoms = d.geodesics(proj);
        if (!box || !geoms) return;
        const { left, right, top, bot } = box;
        // Light border so the user-defined range stays visible.
        ctx.save();
        this.applyStroke(ctx, d.style);
        ctx.globalAlpha *= 0.45;
        ctx.strokeRect(left, top, right - left, bot - top);
        ctx.restore();
        ctx.save();
        ctx.beginPath();
        ctx.rect(left, top, right - left, bot - top);
        ctx.clip();
        this.applyStroke(ctx, d.style);
        for (const g of geoms) {
            ctx.beginPath();
            if (g.kind === 'vline') {
                ctx.moveTo(g.x, g.y0);
                ctx.lineTo(g.x, g.y1);
            } else {
                // Clockwise π→0 on a y-down canvas sweeps the upper semicircle (into the box).
                ctx.arc(g.cx, g.cy, g.r, Math.PI, 0, false);
            }
            ctx.stroke();
        }
        ctx.setLineDash([]);
        ctx.restore();
    }

    /** Paint a measured stretch: its area, the edges across each axis it measures with an arrow
     *  along it, and the readout past the end it points to. */
    private paintMeasureBox(ctx: CanvasRenderingContext2D, d: MeasureBox, proj: Projector, theme: Theme): void {
        const pts = d.handlePoints(proj);
        if (pts.length < 2) return;
        const [x1, y1] = pts[0]!;
        const [x2, y2] = pts[1]!;
        const x = Math.min(x1, x2);
        const y = Math.min(y1, y2);
        const w = Math.abs(x2 - x1);
        const h = Math.abs(y2 - y1);
        ctx.fillStyle = d.style.fillColor ?? withAlpha(d.style.lineColor, 0.15);
        ctx.fillRect(x, y, w, h);
        const axes = d.axes();
        const midX = (x1 + x2) / 2;
        const midY = (y1 + y2) / 2;
        this.stroke(ctx, d.style, () => {
            if (!axes.time) {
                ctx.moveTo(x, y1);
                ctx.lineTo(x + w, y1);
                ctx.moveTo(x, y2);
                ctx.lineTo(x + w, y2);
            }
            if (!axes.price) {
                ctx.moveTo(x1, y);
                ctx.lineTo(x1, y + h);
                ctx.moveTo(x2, y);
                ctx.lineTo(x2, y + h);
            }
        });
        if (axes.price) this.paintOpenArrow(ctx, [midX, y1], [midX, y2], d.style);
        if (axes.time) this.paintOpenArrow(ctx, [x1, midY], [x2, midY], d.style);
        this.paintReadout(ctx, d.measureLabel(proj, this.i18n), midX, y2 <= y1 ? y - 10 : y + h + 10, y2 <= y1, proj, theme, d.text);
    }

    /** A line with an open head at `to`; the head gives way when the line is shorter than it. */
    private paintOpenArrow(ctx: CanvasRenderingContext2D, from: readonly [number, number], to: readonly [number, number], style: DrawingStyle): void {
        const len = Math.hypot(to[0] - from[0], to[1] - from[1]);
        if (len < 1) return;
        const head = Math.min(9, len / 2);
        const ux = (to[0] - from[0]) / len;
        const uy = (to[1] - from[1]) / len;
        this.stroke(ctx, style, () => {
            ctx.moveTo(from[0], from[1]);
            ctx.lineTo(to[0], to[1]);
        });
        this.stroke(ctx, { ...style, lineStyle: 'solid' }, () => {
            ctx.moveTo(to[0] - (ux + uy) * head, to[1] - (uy - ux) * head);
            ctx.lineTo(to[0], to[1]);
            ctx.lineTo(to[0] - (ux - uy) * head, to[1] - (uy + ux) * head);
        });
    }

    /** Lines of text on a dark plate centered on `cx`, standing on `y` (`over`) or hanging from
     *  it, kept inside the plot. */
    private paintReadout(ctx: CanvasRenderingContext2D, lines: readonly string[], cx: number, y: number, over: boolean, proj: Projector, theme: Theme, text: Drawing['text'], fill = READOUT_PLATE): void {
        if (lines.length === 0) return;
        const fs = text && text.size !== 'normal' ? namedFontSize(text.size) : 12;
        ctx.save();
        ctx.font = `${fs}px ${theme.fontFamily}`;
        const lh = Math.round(fs * 1.6);
        const w = Math.max(...lines.map((l) => ctx.measureText(l).width)) + 18;
        const h = lines.length * lh + 8;
        const x = Math.max(2, Math.min(cx - w / 2, proj.width - w - 2));
        const top = Math.max(2, Math.min(over ? y - h : y, proj.height - h - 2));
        roundRect(ctx, x, top, w, h, 4);
        ctx.fillStyle = fill;
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        lines.forEach((l, i) => ctx.fillText(l, x + w / 2, top + 4 + lh * (i + 0.5)));
        ctx.restore();
    }

    /** Paint a position tool: a reward zone (entry↔target) + risk zone (entry↔stop) in the
     *  tool's own zone colors, the three level lines, and the direction / R:R / % / loss+size
     *  labels (styled by `text`, hidden wholesale by showText). */
    private paintPosition(ctx: CanvasRenderingContext2D, d: PositionTool, proj: Projector, theme: Theme): void {
        const L = d.layout(proj);
        if (!L) return;
        const { x1, x2, ey, sy, ty } = L;
        const w = x2 - x1;
        const zone = (yA: number, yB: number, color: string): void => {
            ctx.save();
            ctx.globalAlpha = 0.2 * ctx.globalAlpha;
            ctx.fillStyle = color;
            ctx.fillRect(x1, Math.min(yA, yB), w, Math.abs(yB - yA));
            ctx.restore();
        };
        zone(ey, ty, d.profitColor); // reward
        zone(ey, sy, d.lossColor); // risk
        const trade = d.trade(proj);
        const progress = this.positionProgress(d, trade, proj, x1, x2, ey, sy, ty);
        if (progress) {
            // The stretch price has traveled since the fill: entry → current (or exit) price,
            // fill bar → newest (or exit) bar, darker in the zone it sits in.
            ctx.save();
            ctx.globalAlpha = 0.32 * ctx.globalAlpha;
            ctx.fillStyle = progress.color;
            ctx.fillRect(progress.fx, Math.min(ey, progress.py), progress.px - progress.fx, Math.abs(progress.py - ey));
            ctx.restore();
        }
        this.stroke(ctx, d.style, () => {
            ctx.moveTo(x1, ey);
            ctx.lineTo(x2, ey);
        });
        if (progress) {
            ctx.save();
            ctx.strokeStyle = d.text?.color ?? theme.textColor;
            ctx.lineWidth = 1;
            ctx.setLineDash([4, 3]);
            ctx.beginPath();
            ctx.moveTo(progress.fx, ey);
            ctx.lineTo(progress.px, progress.py);
            ctx.stroke();
            if (trade.status === 'open' && progress.px < x2) {
                // where price sits now, carried on to the box's right edge
                ctx.globalAlpha = 0.5 * ctx.globalAlpha;
                ctx.setLineDash([2, 3]);
                ctx.beginPath();
                ctx.moveTo(progress.px, progress.py);
                ctx.lineTo(x2, progress.py);
                ctx.stroke();
            }
            ctx.restore();
            if (trade.status === 'closed') {
                ctx.save();
                ctx.fillStyle = progress.color;
                ctx.beginPath();
                ctx.arc(progress.px, progress.py, 3, 0, Math.PI * 2);
                ctx.fill();
                ctx.restore();
            }
        }
        if (!d.showText) return;
        const fs = d.text && d.text.size !== 'normal' ? namedFontSize(d.text.size) : 12;
        const cx = x1 + w / 2;
        const badge = (lines: readonly string[], y: number, over: boolean, fill: string, edge?: string): void => {
            if (lines.length === 0) return;
            ctx.save();
            ctx.font = `${fs}px ${theme.fontFamily}`;
            const lh = Math.round(fs * 1.15);
            const bw = Math.max(...lines.map((l) => ctx.measureText(l).width)) + 10;
            const bh = lines.length * lh + 6;
            const top = over ? y - bh : y;
            roundRect(ctx, cx - bw / 2, top, bw, bh, 3);
            ctx.fillStyle = fill;
            ctx.fill();
            if (edge) {
                ctx.strokeStyle = edge;
                ctx.lineWidth = 1;
                ctx.stroke();
            }
            ctx.fillStyle = d.text?.color ?? '#ffffff';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            lines.forEach((l, i) => ctx.fillText(l, cx, top + 3 + lh * (i + 0.5)));
            ctx.restore();
        };
        // The levels' badges stand outside the box; the trade's own sits in the risk zone.
        if (d.showTargetLabel) badge([d.targetLabel(this.i18n, proj)], ty <= ey ? ty - 14 : ty + 14, ty <= ey, withAlpha(d.profitColor, 1));
        if (d.showStopLabel) badge([d.stopLabel(this.i18n, proj)], sy < ey ? sy - 14 : sy + 14, sy < ey, withAlpha(d.lossColor, 1));
        const won = (d.result(trade) ?? 0) >= 0;
        badge(d.entryLines(this.i18n, proj, trade), sy >= ey ? ey + 12 : ey - 12, sy < ey, withAlpha(won ? d.profitColor : d.lossColor, 1), '#ffffff');
    }

    /** Pixel geometry of a filled position's progress: the fill bar's x (`fx`), the newest or
     *  exit bar's x + price y (`px`, `py`), all kept inside the box, and the color of the zone
     *  that price sits in. Null while the trade is pending or the span collapses. */
    private positionProgress(
        d: PositionTool,
        trade: PositionTrade,
        proj: Projector,
        x1: number,
        x2: number,
        ey: number,
        sy: number,
        ty: number,
    ): { fx: number; px: number; py: number; color: string } | null {
        if (trade.status === 'pending') return null;
        const endTime = trade.status === 'open' ? trade.lastTime : trade.exitTime;
        const price = trade.status === 'open' ? trade.lastPrice : trade.exitPrice;
        const y = proj.yOf(price, d.paneId);
        if (y == null) return null;
        const clampX = (x: number): number => Math.min(x2, Math.max(x1, x));
        const fx = clampX(proj.xOf(trade.fillTime));
        const px = clampX(proj.xOf(endTime));
        const py = Math.min(Math.max(sy, ty), Math.max(Math.min(sy, ty), y));
        if (px <= fx && Math.abs(py - ey) < 0.5) return null;
        // same side of the entry as the target → in profit
        const color = (py - ey) * (ty - ey) >= 0 ? d.profitColor : d.lossColor;
        return { fx, px, py, color };
    }

    /** Paint a linear-regression channel: the two shaded bands (mid→upper, mid→lower), the three
     *  lines (upper/mid/lower, each with its own color + dash), and the R² readout at the start. */
    private paintRegressionChannel(ctx: CanvasRenderingContext2D, d: RegressionChannel, proj: Projector, theme: Theme): void {
        const L = d.layout(proj);
        if (!L) return;
        const s = d.reg;
        const quad = (color: string, y0: number, y1: number, yy0: number, yy1: number): void => {
            ctx.save();
            ctx.fillStyle = color;
            ctx.beginPath();
            ctx.moveTo(L.x0, y0);
            ctx.lineTo(L.x1, y1);
            ctx.lineTo(L.x1, yy1);
            ctx.lineTo(L.x0, yy0);
            ctx.closePath();
            ctx.fill();
            ctx.restore();
        };
        quad(s.upperFill, L.midY0, L.midY1, L.upperY0, L.upperY1); // mid → upper (green by default)
        quad(s.lowerFill, L.midY0, L.midY1, L.lowerY0, L.lowerY1); // mid → lower (red by default)
        const line = (color: string, lineStyle: RegressionChannel['reg']['midStyle'], y0: number, y1: number): void =>
            this.stroke(ctx, { lineColor: color, lineWidth: d.style.lineWidth, lineStyle }, () => {
                ctx.moveTo(L.x0, y0);
                ctx.lineTo(L.x1, y1);
            });
        line(s.upperColor, s.upperStyle, L.upperY0, L.upperY1);
        line(s.lowerColor, s.lowerStyle, L.lowerY0, L.lowerY1);
        line(s.midColor, s.midStyle, L.midY0, L.midY1);
        if (L.showR2) {
            const txt = `R² ${Math.round(L.r2 * 100)}%`;
            ctx.font = `11px ${theme.fontFamily}`;
            const tw = ctx.measureText(txt).width;
            const pad = 5;
            const gap = 4;
            const boxW = tw + pad * 2;
            const bx = L.x0 - gap - boxW; // badge sits left of the channel start, not inside it
            const by = L.midY0 - 9;
            ctx.save();
            ctx.globalAlpha = 0.9 * ctx.globalAlpha;
            roundRect(ctx, bx, by - 8, boxW, 16, 3);
        ctx.fillStyle = BADGE_FILL;
        ctx.fill();
        ctx.restore();
        ctx.fillStyle = theme.textColor;
        ctx.textAlign = 'left';
            ctx.textBaseline = 'middle';
            ctx.fillText(txt, bx + pad, by);
            ctx.textBaseline = 'alphabetic';
        }
    }

    /** Placement preview for the magnifier: a dashed rectangle outline only — no backdrop and
     *  no series read, so dragging the area open never kicks a fetch per cursor move. */
    private paintMagnifierGhost(ctx: CanvasRenderingContext2D, d: Magnifier, proj: Projector, theme: Theme): void {
        const r = d.rect(proj);
        if (!r) return;
        ctx.save();
        ctx.strokeStyle = d.style.lineColor || contrastColor(theme.background);
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 4]);
        ctx.strokeRect(Math.min(r.x1, r.x2), Math.min(r.y1, r.y2), Math.abs(r.x2 - r.x1), Math.abs(r.y2 - r.y1));
        ctx.restore();
    }

    /** Paint a magnifier: an opaque theme-background inset whose interior shows the chart's
     *  market at a finer timeframe — candles at their true time/price positions, clipped to
     *  the rectangle. Bars come through `Projector.seriesInRange` (cache read; `loading` and
     *  `unavailable` states paint a short notice instead). The lower-timeframe candles shift
     *  half a chart bar LEFT of their raw time pixel so each chart candle's visual cell —
     *  centered on its open time — subdivides in place. */
    private paintMagnifier(ctx: CanvasRenderingContext2D, d: Magnifier, proj: Projector, theme: Theme): void {
        const r = d.rect(proj);
        const a = d.anchors[0];
        const b = d.anchors[1];
        if (!r || !a || !b) return;
        const x0 = Math.min(r.x1, r.x2);
        const x1 = Math.max(r.x1, r.x2);
        const y0 = Math.min(r.y1, r.y2);
        const y1 = Math.max(r.y1, r.y2);
        const w = x1 - x0;
        const h = y1 - y0;

        // Opaque backdrop: the finer candles must read on their own, not blend over the base ones.
        ctx.save();
        ctx.globalAlpha = 1;
        ctx.fillStyle = theme.background;
        ctx.fillRect(x0, y0, w, h);
        ctx.restore();

        const from = Math.min(a.time, b.time);
        const to = Math.max(a.time, b.time);
        // One chart bar in ms, recovered through the projector (drawings know no bar pitch).
        const chartBars = proj.barsBetween ? proj.barsBetween(from, to) : 0;
        const chartMs = chartBars > 0 ? (to - from) / chartBars : 0;
        // The request extends one chart bar right: the half-pitch left shift below pulls
        // bars from just past the right edge INTO the rectangle.
        const res =
            proj.seriesInRange && chartMs > 0 && w > 1 && h > 1
                ? proj.seriesInRange(d.magnifier.timeframe, from, to + chartMs)
                : undefined;

        // `loading` may carry best-effort partial bars (previously fetched overlapping
        // windows) — paint them so a resize keeps its content while the widened fetch runs.
        let seriesBars = res?.state === 'ready' || res?.state === 'loading' ? (res.bars ?? []) : [];
        if (res && (res.state === 'ready' || res.state === 'loading') && seriesBars.length > 0) {
            // The inset mirrors the CHART's series look: bar-transform styles (Heikin Ashi,
            // and any registered type that declares one) transform the raw fetched bars;
            // line/area/bars restyle the paint (the line family as a line, columns as the
            // filled area they read as); unknown/custom styles fall back to candles.
            // Colors default to the main series' own; a user-picked color wins.
            const look = this.seriesLook;
            const transform = look.style !== 'candles' ? barTransformFor(look.style) : null;
            if (transform) seriesBars = transform.full(seriesBars as readonly OHLCV[]);
            const mode: 'candles' | 'bars' | 'line' | 'area' = MAGNIFIER_MODES.get(look.style) ?? 'candles';
            const halfPitch = (proj.xOf(from + chartMs) - proj.xOf(from)) / 2;
            ctx.save();
            ctx.beginPath();
            ctx.rect(x0, y0, w, h);
            ctx.clip();
            if (mode === 'line' || mode === 'area') {
                this.paintMagnifierLine(ctx, d, proj, seriesBars, res.barMs, halfPitch, y1, mode === 'area', d.magnifier.upColor || look.lineColor);
            } else {
                this.paintMagnifierBars(ctx, d, proj, seriesBars, res.barMs, halfPitch, x0, x1, mode, d.magnifier.upColor || look.upColor, d.magnifier.downColor || look.downColor);
            }
            ctx.restore();
        } else if (res) {
            const notice =
                res.state === 'loading'
                    ? TEXT.loading
                    : res.state === 'ready'
                      ? TEXT.noData
                      : res.reason === 'too-wide'
                        ? TEXT.tooWide
                        : res.reason === 'none-lower'
                          ? TEXT.noneLower
                          : res.reason === 'not-lower'
                            ? TEXT.notLower
                            : TEXT.noSource;
            this.paintMagnifierNotice(ctx, this.t(notice), x0, y0, w, h, theme);
        }

        // Border on top of the inset content. An unset border color means the theme's
        // contrast ink (white on dark, black on light), resolved per paint so it follows
        // theme switches live — a user-picked color always wins.
        ctx.save();
        ctx.strokeStyle = d.style.lineColor || contrastColor(theme.background);
        ctx.lineWidth = d.style.lineWidth || 1;
        ctx.setLineDash(dashPattern(d.style.lineStyle, d.style.lineWidth || 1));
        ctx.strokeRect(x0, y0, w, h);
        ctx.restore();

        // Timeframe chip: OUTSIDE the inset, riding the bottom-left corner (inside the
        // bottom edge only when the rectangle touches the pane's bottom and there is no room
        // below). Chart-background fill so it reads as chrome, not as data. The chip is a
        // live dropdown trigger — a caret marks it clickable, and its painted rect is stored
        // on the drawing for the interaction layer to hit-test.
        if (w > 44) {
            const label = this.t(magnifierTimeframeLabel(res?.state === 'ready' || res?.state === 'loading' ? res.timeframe : d.magnifier.timeframe));
            const chipH = 17;
            const gap = 4;
            const pane = proj.paneRect?.(d.paneId);
            const paneBottom = pane ? pane.top + pane.height : proj.height;
            const below = y1 + gap + chipH <= paneBottom;
            const chipY = below ? y1 + gap : y1 - gap - chipH;
            ctx.save();
            ctx.font = `10px ${theme.fontFamily}`;
            const tw = ctx.measureText(label).width;
            const caretW = 11; // room for the dropdown caret after the label
            const chipW = tw + 12 + caretW;
            roundRect(ctx, x0, chipY, chipW, chipH, 3);
            ctx.fillStyle = theme.background;
            ctx.fill();
            ctx.strokeStyle = withAlpha(theme.textColor, 0.28);
            ctx.lineWidth = 1;
            ctx.setLineDash([]);
            ctx.stroke();
            ctx.fillStyle = theme.textColor;
            ctx.textAlign = 'left';
            ctx.textBaseline = 'middle';
            ctx.fillText(label, x0 + 6, chipY + chipH / 2 + 0.5);
            // Caret: a small ∨ chevron marking the chip as a dropdown.
            const cxr = x0 + 6 + tw + 5;
            const cyr = chipY + chipH / 2;
            ctx.strokeStyle = withAlpha(theme.textColor, 0.7);
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            ctx.moveTo(cxr, cyr - 1.5);
            ctx.lineTo(cxr + 2.5, cyr + 1.5);
            ctx.lineTo(cxr + 5, cyr - 1.5);
            ctx.stroke();
            ctx.restore();
            d.chipRect = { x: x0, y: chipY, w: chipW, h: chipH };
        } else {
            d.chipRect = null;
        }
    }

    /** The magnifier's candle/bar loop: each bar's cell spans its open→close time (shifted left
     *  by half a chart bar). Candles: wick always, body once the cell is wide enough to carry
     *  one. OHLC bars: the high–low spine with open/close ticks once the cell has the room. */
    private paintMagnifierBars(
        ctx: CanvasRenderingContext2D,
        d: Magnifier,
        proj: Projector,
        bars: ReadonlyArray<{ time: number; open: number; high: number; low: number; close: number }>,
        barMs: number,
        halfPitch: number,
        x0: number,
        x1: number,
        mode: 'candles' | 'bars',
        upColor: string,
        downColor: string,
    ): void {
        ctx.setLineDash([]);
        ctx.lineWidth = 1;
        for (const bar of bars) {
            const cx0 = proj.xOf(bar.time) - halfPitch;
            const cx1 = proj.xOf(bar.time + barMs) - halfPitch;
            if (cx1 < x0 || cx0 > x1) continue;
            const yHigh = proj.yOf(bar.high, d.paneId);
            const yLow = proj.yOf(bar.low, d.paneId);
            const yOpen = proj.yOf(bar.open, d.paneId);
            const yClose = proj.yOf(bar.close, d.paneId);
            if (yHigh == null || yLow == null || yOpen == null || yClose == null) continue;
            const color = bar.close >= bar.open ? upColor : downColor;
            const cellW = cx1 - cx0;
            const cx = (cx0 + cx1) / 2;
            ctx.strokeStyle = color;
            ctx.beginPath();
            ctx.moveTo(cx, yHigh);
            ctx.lineTo(cx, yLow);
            ctx.stroke();
            if (cellW < 3) continue; // too narrow for a body / ticks — the spine carries the bar
            if (mode === 'bars') {
                const tick = Math.max(1, cellW * 0.35);
                ctx.beginPath();
                ctx.moveTo(cx - tick, yOpen);
                ctx.lineTo(cx, yOpen);
                ctx.moveTo(cx, yClose);
                ctx.lineTo(cx + tick, yClose);
                ctx.stroke();
            } else {
                const bw = Math.max(1, cellW * 0.7);
                ctx.fillStyle = color;
                ctx.fillRect(cx - bw / 2, Math.min(yOpen, yClose), bw, Math.max(1, Math.abs(yClose - yOpen)));
            }
        }
    }

    /** The magnifier's line/area rendering: a close polyline through each cell's center (same
     *  half-chart-bar shift as the candles), with an optional translucent fill down to the
     *  rectangle's bottom edge for the area style. Colored like the chart's own line series. */
    private paintMagnifierLine(
        ctx: CanvasRenderingContext2D,
        d: Magnifier,
        proj: Projector,
        bars: ReadonlyArray<{ time: number; close: number }>,
        barMs: number,
        halfPitch: number,
        yBottom: number,
        area: boolean,
        color: string,
    ): void {
        const pts: Array<[number, number]> = [];
        for (const bar of bars) {
            const y = proj.yOf(bar.close, d.paneId);
            if (y == null) continue;
            pts.push([proj.xOf(bar.time + barMs / 2) - halfPitch, y]);
        }
        if (pts.length < 2) return;
        if (area) {
            ctx.beginPath();
            ctx.moveTo(pts[0]![0], yBottom);
            for (const [px, py] of pts) ctx.lineTo(px, py);
            ctx.lineTo(pts[pts.length - 1]![0], yBottom);
            ctx.closePath();
            ctx.fillStyle = withAlpha(color, 0.15);
            ctx.fill();
        }
        ctx.setLineDash([]);
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = color;
        ctx.beginPath();
        ctx.moveTo(pts[0]![0], pts[0]![1]);
        for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i]![0], pts[i]![1]);
        ctx.stroke();
    }

    /** Centered muted notice inside the magnifier rect (loading / unavailable states). */
    private paintMagnifierNotice(
        ctx: CanvasRenderingContext2D,
        text: string,
        x0: number,
        y0: number,
        w: number,
        h: number,
        theme: Theme,
    ): void {
        if (w < 60 || h < 20) return;
        ctx.save();
        ctx.beginPath();
        ctx.rect(x0, y0, w, h);
        ctx.clip();
        ctx.font = `11px ${theme.fontFamily}`;
        ctx.fillStyle = withAlpha(theme.textColor, 0.55);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, x0 + w / 2, y0 + h / 2);
        ctx.restore();
    }

    /** A bottom-center pill prompting the armed tool's placement gesture (e.g. the magnifier's
     *  "drag an area"). Painted by the drawings layer while the tool is armed and no placement
     *  is in progress; chart-background fill so it reads as chrome over any content. */
    paintPlacementHint(ctx: CanvasRenderingContext2D, text: string, theme: Theme, width: number, height: number): void {
        ctx.save();
        ctx.font = `11px ${theme.fontFamily}`;
        const tw = ctx.measureText(text).width;
        const pillW = tw + 24;
        const pillH = 24;
        const x = (width - pillW) / 2;
        const y = height - pillH - 14;
        roundRect(ctx, x, y, pillW, pillH, pillH / 2);
        ctx.fillStyle = theme.background;
        ctx.fill();
        ctx.strokeStyle = withAlpha(theme.textColor, 0.28);
        ctx.lineWidth = 1;
        ctx.setLineDash([]);
        ctx.stroke();
        ctx.fillStyle = theme.textColor;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, width / 2, y + pillH / 2 + 0.5);
        ctx.restore();
    }

    /** Paint a fixed-range volume profile: horizontal histogram rows (up/down split) anchored to
     *  the left or right of the time span, optional VAH / VAL / POC levels across the range, and
     *  optional developing POC / VA polylines. Recomputes from the two anchors on every paint. */
    private paintFixedRangeVp(ctx: CanvasRenderingContext2D, d: FixedRangeVolumeProfile, proj: Projector, theme: Theme): void {
        const L = d.layout(proj);
        if (!L) return;
        const s = d.frvp;
        const { profile, maxW, anchorX, grow, yEdges } = L;
        if (profile.maxTotal <= 0 || maxW <= 0) return;
        // The stretch the profile reads, faintly marked.
        const ys = [yEdges[0]!, yEdges[yEdges.length - 1]!];
        ctx.fillStyle = withAlpha(DEFAULT_DRAWING_COLOR, 0.06);
        ctx.fillRect(L.x0, Math.min(...ys), L.x1 - L.x0, Math.abs(ys[1]! - ys[0]!));

        for (let k = 0; k < profile.rows.length; k += 1) {
            const row = profile.rows[k]!;
            const total = row.up + row.down;
            if (total <= 0) continue;
            // yEdges[k] = lower price bound; canvas y grows downward so the top edge is the higher index.
            const yA = yEdges[k]!;
            const yB = yEdges[k + 1]!;
            const yTop = Math.min(yA, yB);
            const h = Math.max(1, Math.abs(yB - yA) - 1);
            const w = (total / profile.maxTotal) * maxW;
            const upW = (row.up / total) * w;
            const inVa = k >= profile.vaFrom && k <= profile.vaTo;
            const upColor = inVa ? s.vaUpColor : s.upColor;
            const downColor = inVa ? s.vaDownColor : s.downColor;
            const x0 = grow === 1 ? anchorX : anchorX - w;
            if (upW > 0) {
                ctx.fillStyle = upColor;
                ctx.fillRect(x0, yTop, upW, h);
            }
            if (w - upW > 0) {
                ctx.fillStyle = downColor;
                ctx.fillRect(x0 + upW, yTop, w - upW, h);
            }
        }

        const w = d.style.lineWidth;
        const hLine = (show: boolean, color: string, style: DrawingStyle['lineStyle'], y: number | null): void => {
            if (!show || y == null || isTransparentStrokeColor(color)) return;
            this.stroke(ctx, { lineColor: color, lineWidth: w, lineStyle: style }, () => {
                ctx.moveTo(L.x0, y);
                ctx.lineTo(L.x1, y);
            });
        };
        hLine(s.showVah, s.vahColor, s.vahStyle, L.vahY);
        hLine(s.showVal, s.valColor, s.valStyle, L.valY);
        // No explicit POC ink ⇒ the theme's contrast color, resolved per paint so the line
        // follows theme switches live (white on dark, black on light).
        hLine(s.showPoc, s.pocColor ?? contrastColor(theme.background), s.pocStyle, L.pocY);

        // Developing levels sit on top of the histogram so they stay readable.
        const devW = Math.max(1, w);
        if (s.showDevelopingPoc) {
            this.strokePolyline(ctx, L.developingPoc, {
                lineColor: s.developingPocColor,
                lineWidth: devW,
                lineStyle: s.developingPocStyle,
            });
        }
        if (s.showDevelopingVa) {
            const devStyle = { lineColor: s.developingVaColor, lineWidth: devW, lineStyle: s.developingVaStyle };
            this.strokePolyline(ctx, L.developingVaHigh, devStyle);
            this.strokePolyline(ctx, L.developingVaLow, devStyle);
        }
    }

    /** Paint an anchored VWAP: the shaded band between the upper/lower σ curves, the two band
     *  edges (transparent by default), then the VWAP midline on top. All three are polylines that
     *  recompute from the anchor time forward, so the shape follows the bars live. */
    private paintAnchoredVwap(ctx: CanvasRenderingContext2D, d: AnchoredVwap, proj: Projector): void {
        const L = d.layout(proj);
        if (!L) return;
        const s = d.vwap;
        const w = d.style.lineWidth;
        if (L.upper.length >= 2 && s.bandFill) {
            ctx.save();
            ctx.fillStyle = s.bandFill; // opacity lives in the fill color's own alpha
            ctx.beginPath();
            ctx.moveTo(L.upper[0]![0], L.upper[0]![1]);
            for (let i = 1; i < L.upper.length; i += 1) ctx.lineTo(L.upper[i]![0], L.upper[i]![1]);
            for (let i = L.lower.length - 1; i >= 0; i -= 1) ctx.lineTo(L.lower[i]![0], L.lower[i]![1]);
            ctx.closePath();
            ctx.fill();
            ctx.restore();
        }
        this.strokePolyline(ctx, L.upper, { lineColor: s.upperColor, lineWidth: w, lineStyle: s.upperStyle });
        this.strokePolyline(ctx, L.lower, { lineColor: s.lowerColor, lineWidth: w, lineStyle: s.lowerStyle });
        this.strokePolyline(ctx, L.mid, { lineColor: s.midColor, lineWidth: w, lineStyle: s.midStyle });
    }

    /** Stroke a connected polyline with a line style (dash + width + color). Skips fully-transparent
     *  colors so the default (hidden) band edges cost nothing. */
    private strokePolyline(ctx: CanvasRenderingContext2D, pts: ReadonlyArray<[number, number]>, style: DrawingStyle): void {
        if (pts.length < 2 || isTransparentStrokeColor(style.lineColor)) return;
        this.stroke(ctx, style, () => {
            ctx.moveTo(pts[0]![0], pts[0]![1]);
            for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i]![0], pts[i]![1]);
        });
    }

    /** Paint a callout as a speech bubble: a rounded text box with a tapered triangular tail
     *  flush on the box edge facing the target, its apex at the target point. */
    private paintCallout(ctx: CanvasRenderingContext2D, d: Callout, proj: Projector, theme: Theme): void {
        this.paintBubble(ctx, d, proj, theme, 5); // squared-off corners
    }

    /** A Comment: a balloon with one square corner at its point. One saved with a target and a box
     *  is a Callout with fully-rounded corners. */
    private paintComment(ctx: CanvasRenderingContext2D, d: Comment, proj: Projector, theme: Theme): void {
        const b = d.pinned() ? d.box(proj) : null;
        if (!b) {
            this.paintBubble(ctx, d, proj, theme, 999); // clamped to min(w,h)/2 → a rounded balloon
            return;
        }
        const r = Math.min(b.w, b.h, 48) / 2;
        ctx.beginPath();
        ctx.roundRect(b.x, b.y, b.w, b.h, [r, r, r, 0]);
        this.paintPlateBody(ctx, d, theme);
        this.paintPlateText(ctx, d, theme, b);
    }

    /** Fill and border the path of a text plate. */
    private paintPlateBody(ctx: CanvasRenderingContext2D, d: Drawing, theme: Theme): void {
        ctx.fillStyle = effectiveFillColor(d, theme) ?? theme.background; // alpha lives in the fill color itself
        ctx.fill();
        this.applyStroke(ctx, d.style);
        ctx.stroke();
        ctx.setLineDash([]);
    }

    /** The words of a text plate, centered in its box line by line from a shared left edge — or
     *  its prompt, faint, while there are none. */
    private paintPlateText(ctx: CanvasRenderingContext2D, d: Drawing, theme: Theme, box: { x: number; y: number; w: number; h: number }, fill = effectiveFillColor(d, theme) ?? theme.background): void {
        const text = d.text;
        const fs = namedFontSize(text?.size ?? 'normal');
        const lh = labelLineHeight(fs);
        const lines = text?.value ? text.value.split('\n') : [this.t(d.placeholderText() ?? '')];
        ctx.save();
        ctx.font = `${text?.bold ? 'bold ' : ''}${text?.italic ? 'italic ' : ''}${fs}px ${theme.fontFamily}`;
        if (!text?.value) ctx.globalAlpha *= PROMPT_ALPHA;
        // No explicit ink ⇒ auto-contrast against the plate the text actually sits on.
        ctx.fillStyle = text?.color ?? contrastColor(fill);
        ctx.textBaseline = 'middle';
        ctx.textAlign = 'left';
        const top = box.y + (box.h - lines.length * lh) / 2;
        const left = d instanceof Note && d.asPin ? box.x + PLATE_PAD_X : box.x + (box.w - Math.max(...lines.map((l) => ctx.measureText(l).width))) / 2;
        lines.forEach((line, i) => ctx.fillText(line, left, top + lh * (i + 0.5)));
        ctx.restore();
    }

    private paintBubble(ctx: CanvasRenderingContext2D, d: CalloutBase, proj: Projector, theme: Theme, maxRadius: number): void {
        const p = d.points(proj);
        if (!p) return;
        const tx = p[0][0];
        const ty = p[0][1];
        const cx = p[1][0];
        const cy = p[1][1];
        const box = d.box(proj);
        if (!box) return;
        const { x, y, w, h } = box;
        const hw = w / 2;
        const hh = h / 2;
        const dx = tx - cx;
        const dy = ty - cy;
        const r = Math.min(maxRadius, w / 2, h / 2);

        // The tail: which box edge it exits, where along that edge, and its apex at the target —
        // only when the target is outside the box.
        let tail: { edge: 'top' | 'right' | 'bottom' | 'left'; at: number; apex: [number, number]; half: number } | null = null;
        if (Math.abs(dx) > hw || Math.abs(dy) > hh) {
            const half = Math.max(6, Math.min(w, h) * 0.18);
            if (Math.abs(dx) / hw >= Math.abs(dy) / hh) {
                const ex = dx > 0 ? x + w : x;
                const at = Math.max(y + r + half, Math.min(y + h - r - half, cy + (dy * (ex - cx)) / (dx || 1)));
                tail = { edge: dx > 0 ? 'right' : 'left', at, apex: [tx, ty], half };
            } else {
                const ey = dy > 0 ? y + h : y;
                const at = Math.max(x + r + half, Math.min(x + w - r - half, cx + (dx * (ey - cy)) / (dy || 1)));
                tail = { edge: dy > 0 ? 'bottom' : 'top', at, apex: [tx, ty], half };
            }
        }

        // One continuous outline for the box + tail, so the border never crosses the tail base
        // (the pointer side is "open" — the path detours out to the apex and back).
        calloutBubblePath(ctx, x, y, w, h, r, tail);
        this.paintPlateBody(ctx, d, theme);
        this.paintPlateText(ctx, d, theme, box);
    }

    /** A Note: a map pin, and its text over it while it is pointed at, selected or kept open. A
     *  note saved before the pin is its text on a plate at the point. */
    private paintNote(ctx: CanvasRenderingContext2D, d: Note, proj: Projector, theme: Theme): void {
        const box = d.box(proj);
        const p = d.handlePoints(proj)[0];
        if (!box || !p) return;
        if (!d.asPin) {
            roundRect(ctx, box.x, box.y, box.w, box.h, 5);
            this.paintPlateBody(ctx, d, theme);
            this.paintPlateText(ctx, d, theme, box);
            return;
        }
        const [x, y] = p;
        const r = PIN_W / 2;
        const cy = y - PIN_H + r;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.bezierCurveTo(x - r * 0.35, y - r * 0.7, x - r, cy + r * 0.75, x - r, cy);
        ctx.arc(x, cy, r, Math.PI, 0);
        ctx.bezierCurveTo(x + r, cy + r * 0.75, x + r * 0.35, y - r * 0.7, x, y);
        ctx.closePath();
        ctx.fillStyle = d.style.lineColor;
        ctx.fill();
        ctx.beginPath();
        ctx.arc(x, cy, r * 0.38, 0, Math.PI * 2);
        ctx.fillStyle = theme.background;
        ctx.fill();
        if (!d.showText && this.targets.hovered !== d.id && !this.targets.selected?.has(d.id)) return;
        const plate = d.style.fillColor && d.style.fillColor !== d.style.lineColor ? d.style.fillColor : READOUT_PLATE;
        roundRect(ctx, box.x, box.y, box.w, box.h, 4);
        ctx.fillStyle = plate;
        ctx.fill();
        this.paintPlateText(ctx, d, theme, box, plate);
    }

    /** The font a drawing's own text is set in. */
    private setTextFont(ctx: CanvasRenderingContext2D, d: Drawing, theme: Theme): void {
        const text = d.text;
        ctx.font = `${text?.bold ? 'bold ' : ''}${text?.italic ? 'italic ' : ''}${namedFontSize(text?.size ?? 'normal')}px ${theme.fontFamily}`;
    }

    /** A Price Note: a box at the end of a leader from the pinned point, showing that point's
     *  auto-formatted price (not free text). */
    private paintPriceNote(ctx: CanvasRenderingContext2D, d: PriceNote, proj: Projector, theme: Theme): void {
        const p = d.points(proj);
        const a = d.anchors[0];
        if (!p || !a) return;
        const price = this.priceTag(a.price);
        this.setTextFont(ctx, d, theme);
        const box = d.box(proj, ctx.measureText(price).width + PLATE_PAD_X * 2);
        if (!box) return;
        this.stroke(ctx, d.style, () => {
            ctx.moveTo(p[0][0], p[0][1]);
            ctx.lineTo(p[1][0], p[1][1]);
        });
        roundRect(ctx, box.x, box.y, box.w, box.h, 3);
        this.paintPlateBody(ctx, d, theme);
        this.paintPriceOn(ctx, d, theme, price, box);
    }

    /** A price in the middle of its plate. */
    private paintPriceOn(ctx: CanvasRenderingContext2D, d: Drawing, theme: Theme, price: string, box: { x: number; y: number; w: number; h: number }): void {
        ctx.fillStyle = d.text?.color ?? contrastColor(effectiveFillColor(d, theme) ?? theme.background);
        ctx.textBaseline = 'middle';
        ctx.textAlign = 'center';
        ctx.fillText(price, box.x + box.w / 2, box.y + box.h / 2 + 0.5);
    }

    /** A Signpost: a sign plate on a pole that reaches its bar (or its base, on one saved with a
     *  base of its own). */
    private paintSignpost(ctx: CanvasRenderingContext2D, d: Signpost, proj: Projector, theme: Theme): void {
        const p = d.points(proj);
        const box = d.box(proj);
        if (!p || !box) return;
        this.stroke(ctx, d.style, () => {
            ctx.moveTo(p[0][0], p[0][1]);
            ctx.lineTo(p[1][0], p[1][1]);
        });
        if (!d.pinned()) {
            ctx.fillStyle = d.style.lineColor;
            ctx.beginPath();
            ctx.arc(p[0][0], p[0][1], 3.5, 0, Math.PI * 2);
            ctx.fill();
        }
        roundRect(ctx, box.x, box.y, box.w, box.h, 4);
        this.paintPlateBody(ctx, d, theme);
        this.paintPlateText(ctx, d, theme, box);
    }

    /** A Price Label: a tag up and to the right of its point, pointing at it, with the
     *  auto-formatted price. */
    private paintPriceLabel(ctx: CanvasRenderingContext2D, d: PriceLabel, proj: Projector, theme: Theme): void {
        const p = d.handlePoints(proj)[0];
        const a = d.anchors[0];
        if (!p || !a) return;
        const price = this.priceTag(a.price);
        this.setTextFont(ctx, d, theme);
        const box = d.box(proj, ctx.measureText(price).width + PLATE_PAD_X * 2);
        if (!box) return;
        calloutBubblePath(ctx, box.x, box.y, box.w, box.h, 3, { edge: 'bottom', at: box.x + 9, apex: [p[0], p[1]], half: 6 });
        this.paintPlateBody(ctx, d, theme);
        this.paintPriceOn(ctx, d, theme, price, box);
    }

    /** Paint a pattern: its tinted areas, the ratio lines and guides (dotted), the polyline, then
     *  the labels and the ratios on top. A named harmonic adds its name at the last point. */
    private paintPattern(ctx: CanvasRenderingContext2D, d: PatternDrawing, proj: Projector, theme: Theme): void {
        const pts = d.handlePoints(proj);
        if (pts.length < 2) return;
        const valid = d.valid(); // harmonic validity (null for plain patterns)
        // Shared resolution (so the settings swatch matches): an explicit fillColor wins, else the
        // validity tint / line-color wash. The user color carries its own alpha; the wash stays light.
        const fillColor = effectiveFillColor(d, theme);
        if (fillColor) {
            ctx.save();
            ctx.globalAlpha = (d.style.fillColor ? 1 : PATTERN_WASH) * ctx.globalAlpha;
            for (const area of d.fillAreas(pts, proj.width)) this.fillPolygon(ctx, area, fillColor);
            ctx.restore();
        }
        const links = d.ratioLinks().filter((l) => l.value !== null && pts[l.from] && pts[l.to]);
        const dotted: DrawingStyle = { ...d.style, lineWidth: Math.min(d.style.lineWidth, 1.5), lineStyle: 'dotted' };
        const guides = [...links.map((l) => [...pts[l.from]!, ...pts[l.to]!] as const), ...(d.guides(pts, proj.width)?.lines ?? [])];
        for (const [x1, y1, x2, y2] of guides) {
            this.stroke(ctx, dotted, () => {
                ctx.moveTo(x1!, y1!);
                ctx.lineTo(x2!, y2!);
            });
        }
        if (d.strokesBody()) this.strokePolyline(ctx, pts, d.style);

        const ink = withAlpha(d.style.lineColor, 1);
        const plates = d.labelPlates();
        const fs = plates ? (d.text ? namedFontSize(d.text.size) : 12) : namedFontSize(d.text?.size ?? 'normal') + (d.text ? 0 : 2);
        const font = (bold: boolean): string => `${bold ? 'bold ' : ''}${d.text?.italic ? 'italic ' : ''}${fs}px ${theme.fontFamily}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = font(d.text?.bold ?? false);
        for (const l of links) {
            const a = pts[l.from]!;
            const b = pts[l.to]!;
            // A ratio with a rule wears its verdict: green in the pattern's band, red out of it.
            const plate = l.ok === null ? ink : l.ok ? VALID_FILL : INVALID_FILL;
            this.paintPlate(ctx, this.num(String(Number(l.value!.toFixed(3)))), (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, fs, plate, d.text?.color);
        }
        ctx.font = font(d.text?.bold ?? plates);
        const labels = d.vertexLabels();
        const reach = plates ? fs / 2 + 10 : fs / 2 + 14;
        pts.forEach((p, i) => {
            const lbl = labels[i];
            if (!lbl) return;
            const ny = ((pts[i - 1]?.[1] ?? pts[i + 1]?.[1] ?? p[1]) + (pts[i + 1]?.[1] ?? pts[i - 1]?.[1] ?? p[1])) / 2;
            const y = p[1] <= ny ? p[1] - reach : p[1] + reach; // a peak is labelled over, a trough under
            if (plates) {
                this.paintPlate(ctx, this.t(lbl), p[0], y, fs, ink, d.text?.color);
            } else {
                ctx.fillStyle = d.text?.color ?? ink;
                ctx.fillText(this.t(lbl), p[0], y);
            }
        });
        const name = d.patternName(); // harmonic name + ✓/✗ badge at the completion point (D)
        if (name) {
            const dPt = pts[pts.length - 1]!;
            const above = dPt[1] <= pts[pts.length - 2]![1]; // D a peak → name above its label, else below
            ctx.font = `bold 12px ${theme.fontFamily}`;
            ctx.fillStyle = valid === false ? INVALID_FILL : VALID_FILL;
            ctx.fillText(`${this.t(name)}${valid === null ? '' : valid ? ' ✓' : ' ✗'}`, dPt[0], above ? dPt[1] - reach - fs - 8 : dPt[1] + reach + fs + 8);
        }
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
    }

    /** One line of text centered on a rounded plate, in the font set on `ctx` (`fs` px). */
    private paintPlate(ctx: CanvasRenderingContext2D, text: string, cx: number, cy: number, fs: number, fill: string, ink?: string): void {
        const w = Math.max(ctx.measureText(text).width + 8, fs + 4);
        const h = fs + 8;
        roundRect(ctx, cx - w / 2, cy - h / 2, w, h, 3);
        ctx.fillStyle = fill;
        ctx.fill();
        ctx.fillStyle = ink ?? contrastColor(fill);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, cx, cy + 0.5);
    }

    private fillPolygon(ctx: CanvasRenderingContext2D, pts: ReadonlyArray<readonly [number, number]>, fill: string): void {
        if (pts.length < 3) return;
        ctx.fillStyle = fill;
        ctx.beginPath();
        ctx.moveTo(pts[0]![0], pts[0]![1]);
        for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i]![0], pts[i]![1]);
        ctx.closePath();
        ctx.fill();
    }

    /** Paint a highlighter: the captured path as ONE wide, round-capped translucent swath. Drawing
     *  it as a single continuous stroke (not per-segment) keeps a stroke's overlaps from compounding
     *  alpha, so it reads as one even highlight — the see-through comes from the color's own alpha. */
    private paintHighlighter(ctx: CanvasRenderingContext2D, d: SegmentDrawing, proj: Projector): void {
        const g = d.geometry(proj);
        if (!g || g.segments.length === 0) return;
        ctx.save();
        ctx.strokeStyle = d.style.lineColor; // alpha lives in the color itself
        ctx.lineWidth = d.style.lineWidth;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.setLineDash([]);
        ctx.beginPath();
        smoothPath(ctx, g.segments);
        ctx.stroke();
        ctx.restore();
    }

    /** Paint a multi-line drawing (channel/pitchfork): optional fill polygon, then each line. */
    private paintSegments(ctx: CanvasRenderingContext2D, d: SegmentDrawing, proj: Projector): void {
        const g = d.geometry(proj);
        if (!g) return;
        if (g.fill && g.fill.length >= 3 && d.style.fillColor) {
            ctx.save();
            ctx.fillStyle = d.style.fillColor; // alpha lives in the fill color itself
            ctx.beginPath();
            ctx.moveTo(g.fill[0]![0], g.fill[0]![1]);
            for (let i = 1; i < g.fill.length; i += 1) ctx.lineTo(g.fill[i]![0], g.fill[i]![1]);
            ctx.closePath();
            ctx.fill();
            ctx.restore();
        }
        for (const s of g.dashed ?? []) {
            this.stroke(ctx, { ...d.style, lineWidth: 1, lineStyle: 'dashed' }, () => {
                ctx.moveTo(s[0], s[1]);
                ctx.lineTo(s[2], s[3]);
            });
        }
        // One path for the whole figure, so its corners join and a dash runs on round them.
        ctx.save();
        ctx.lineJoin = 'round';
        ctx.lineCap = d.type === 'freehand' ? 'round' : 'butt';
        this.stroke(ctx, d.style, () => {
            if (d.type === 'freehand') return smoothPath(ctx, g.segments);
            g.segments.forEach((s, i) => {
                const prev = g.segments[i - 1];
                if (!prev || prev[2] !== s[0] || prev[3] !== s[1]) ctx.moveTo(s[0], s[1]);
                ctx.lineTo(s[2], s[3]);
            });
        });
        ctx.restore();
    }

    /** What a straight line shows besides itself: its middle, the price at its ends, its readout. */
    private paintLineExtras(ctx: CanvasRenderingContext2D, d: StatLine, proj: Projector): void {
        const [p, q] = d.handlePoints(proj);
        const [a, b] = d.anchors;
        if (!p || !q || !a || !b) return;
        const font = this.fontFamily;
        if (d.midpoint) {
            ctx.beginPath();
            ctx.arc((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, 4, 0, Math.PI * 2);
            ctx.fillStyle = this.handleFill;
            ctx.fill();
            ctx.strokeStyle = d.style.lineColor;
            ctx.lineWidth = 1;
            ctx.stroke();
        }
        if (d.priceTags) {
            ctx.font = `12px ${font}`;
            for (const [at, other, price] of [[p, q, a.price], [q, p, b.price]] as const) {
                const text = this.priceTag(price);
                const half = ctx.measureText(text).width / 2 + 4;
                // Beyond the end it names, so the line does not run through it.
                this.paintPlate(ctx, text, at[0] + (at[0] >= other[0] ? half + 8 : -half - 8), at[1], 12, withAlpha(d.style.lineColor, 1));
            }
        }
        const s = d.stats;
        if (!s.always && this.targets.hovered !== d.id && !this.targets.selected?.has(d.id)) return;
        const rows: Array<['price' | 'bars' | 'angle', string]> = [];
        if (s.price) rows.push(['price', moveText(priceMove(a.price, b.price, proj, d.paneId), this.i18n, ', ')]);
        const along: string[] = [];
        if (s.bars) {
            const span = spanParts(a, b, proj, this.i18n);
            along.push(span.bars ? `${span.bars} (${span.duration})` : span.duration);
        }
        if (s.distance) along.push(this.t(TEXT.distance, { px: this.num(String(Math.round(Math.hypot(q[0] - p[0], q[1] - p[1])))) }));
        if (along.length) rows.push(['bars', along.join(', ')]);
        if (s.angle) rows.push(['angle', `${this.num(String(Math.round((Math.atan2(p[1] - q[1], q[0] - p[0]) * 180) / Math.PI)))}°`]);
        if (rows.length === 0) return;

        ctx.save();
        ctx.font = `12px ${font}`;
        const lh = 28;
        const w = Math.max(...rows.map((r) => ctx.measureText(r[1]).width)) + 38 + 10;
        const h = rows.length * lh + 8;
        const [l, r] = p[0] <= q[0] ? [p, q] : [q, p];
        const at = s.place === 'left' ? l : s.place === 'right' ? r : [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
        // On the side the line leaves free: under a rising line, over a falling one.
        const x = Math.max(2, Math.min(at[0] + 12, proj.width - w - 2));
        const y = Math.max(2, Math.min(r[1] <= l[1] ? at[1] + 12 : at[1] - 12 - h, proj.height - h - 2));
        roundRect(ctx, x, y, w, h, 4);
        ctx.fillStyle = withAlpha('#434651', 0.92);
        ctx.fill();
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        rows.forEach(([icon, text], i) => {
            const cy = y + 4 + lh * (i + 0.5);
            this.paintStatIcon(ctx, icon, x + 19, cy);
            ctx.fillStyle = '#ffffff';
            ctx.fillText(text, x + 38, cy + 0.5);
        });
        ctx.restore();
    }

    /** The small sign before a readout row, centered on (x, y). */
    private paintStatIcon(ctx: CanvasRenderingContext2D, icon: 'price' | 'bars' | 'angle', x: number, y: number): void {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1;
        ctx.beginPath();
        if (icon === 'angle') {
            ctx.moveTo(x + 3, y - 6);
            ctx.lineTo(x - 6, y + 5);
            ctx.lineTo(x + 7, y + 5);
            ctx.moveTo(x + 3, y + 5);
            ctx.arc(x - 6, y + 5, 9, 0, -0.85, true);
        } else {
            // A double arrow between two bars: upright for the price, lying for the time.
            const pt = (u: number, v: number): [number, number] => (icon === 'price' ? [x + v, y + u] : [x + u, y + v]);
            const line = (...ps: Array<[number, number]>): void => ps.forEach((q, i) => (i ? ctx.lineTo(...pt(...q)) : ctx.moveTo(...pt(...q))));
            line([-7, -5], [-7, 5]);
            line([7, -5], [7, 5]);
            line([-4, 0], [4, 0]);
            line([-2, -2], [-4, 0], [-2, 2]);
            line([2, -2], [4, 0], [2, 2]);
        }
        ctx.stroke();
    }

    /** Paint a trend angle: the segment, a dotted baseline and arc, and the degrees beside them at
     *  the start anchor. The angle is the on-screen (pixel) inclination, so it changes with zoom. */
    private paintTrendAngle(ctx: CanvasRenderingContext2D, d: Drawing, proj: Projector, theme: Theme): void {
        const pts = d.handlePoints(proj);
        if (pts.length < 2) return;
        const [x1, y1] = pts[0]!;
        const [x2, y2] = pts[1]!;
        this.stroke(ctx, d.style, () => {
            ctx.moveTo(x1, y1);
            ctx.lineTo(x2, y2);
        });
        const dx = x2 - x1;
        const dy = y2 - y1;
        const angleRad = Math.atan2(-dy, dx); // screen Y is inverted → negate for a natural angle
        const reach = 50;
        const color = d.style.lineColor;
        // the 0° reference and the arc from it to the line, both dotted
        this.stroke(ctx, { lineColor: color, lineWidth: 1, lineStyle: 'dotted' }, () => {
            ctx.moveTo(x1, y1);
            ctx.lineTo(x1 + reach, y1);
            ctx.moveTo(x1 + reach, y1);
            ctx.arc(x1, y1, reach, 0, -angleRad, angleRad > 0);
        });
        ctx.font = `12px ${theme.fontFamily}`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = color;
        ctx.fillText(`${this.num(String(Math.round((angleRad * 180) / Math.PI)))}°`, x1 + reach + 8, y1);
    }

    /** Paint a fixed-size arrow marker as a filled glyph at its anchor. */
    private paintArrowMark(ctx: CanvasRenderingContext2D, d: ArrowMark, proj: Projector): void {
        const g = d.glyphPoints(proj);
        if (!g || g.length < 3) return;
        ctx.save();
        ctx.setLineDash([]);
        ctx.fillStyle = d.style.lineColor;
        ctx.beginPath();
        ctx.moveTo(g[0]![0], g[0]![1]);
        for (let i = 1; i < g.length; i += 1) ctx.lineTo(g[i]![0], g[i]![1]);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
    }

    /** A stamp: its picture in a fixed-pixel square centered on the anchor, turned by its angle.
     *  Selected, it sits on a faint plate with a thin frame the handles belong to. */
    private paintGlyphStamp(ctx: CanvasRenderingContext2D, d: IconStamp, proj: Projector, theme: Theme): void {
        const c = d.center(proj);
        if (!c) return;
        const size = d.sizePx();
        ctx.save();
        ctx.setLineDash([]);
        ctx.translate(c[0], c[1]);
        ctx.rotate((d.angle * Math.PI) / 180);
        if (handleIdsFor(this.targets).has(d.id)) {
            ctx.fillStyle = withAlpha(theme.background, 0.4);
            ctx.strokeStyle = HANDLE_BORDER;
            ctx.lineWidth = 1;
            ctx.fillRect(-size / 2, -size / 2, size, size);
            ctx.strokeRect(-size / 2, -size / 2, size, size);
        }
        const art = stampIcon(d.glyph, this.assetReady);
        ctx.fillStyle = d.style.lineColor;
        if (art) {
            ctx.scale(size / art.box, size / art.box);
            ctx.translate(-art.box / 2, -art.box / 2);
            ctx.fill(iconPath(d.glyph, art.d), art.evenodd ? 'evenodd' : 'nonzero');
        } else if (art === null) {
            // The plain character of a drawing saved before the icon picker.
            ctx.font = `${size}px ${theme.fontFamily}`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'alphabetic';
            const m = ctx.measureText(d.glyph);
            ctx.fillText(d.glyph, 0, (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
        }
        ctx.restore();
    }

    /** A flag planted at its anchor: a thin pole and a swallow-tailed cloth. */
    private paintFlag(ctx: CanvasRenderingContext2D, d: FlagMark, proj: Projector): void {
        const b = d.bounds(proj);
        if (!b) return;
        ctx.save();
        ctx.setLineDash([]);
        ctx.translate(b.x, b.y);
        ctx.fillStyle = d.style.lineColor;
        ctx.fillRect(0, 0, 2, b.h);
        ctx.beginPath();
        ctx.moveTo(2, 1);
        ctx.lineTo(b.w, 1);
        ctx.lineTo(b.w - 4, 7.5);
        ctx.lineTo(b.w, 14);
        ctx.lineTo(2, 14);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
    }

    /** A filled triangular arrowhead at `to`, pointing along the `from`→`to` direction. */
    private paintArrowhead(ctx: CanvasRenderingContext2D, from: readonly [number, number], to: readonly [number, number], style: DrawingStyle): void {
        const ang = Math.atan2(to[1] - from[1], to[0] - from[0]);
        const len = Math.max(9, style.lineWidth * 3.5);
        const spread = Math.PI / 7;
        ctx.save();
        ctx.setLineDash([]);
        ctx.fillStyle = style.lineColor;
        ctx.beginPath();
        ctx.moveTo(to[0], to[1]);
        ctx.lineTo(to[0] - len * Math.cos(ang - spread), to[1] - len * Math.sin(ang - spread));
        ctx.lineTo(to[0] - len * Math.cos(ang + spread), to[1] - len * Math.sin(ang + spread));
        ctx.closePath();
        ctx.fill();
        ctx.restore();
    }

    /** Stroke a path with the drawing's line style (dash + width + color), then reset the dash. */
    private stroke(ctx: CanvasRenderingContext2D, style: DrawingStyle, path: () => void): void {
        this.applyStroke(ctx, style);
        ctx.beginPath();
        path();
        ctx.stroke();
        ctx.setLineDash([]);
    }

    private applyStroke(ctx: CanvasRenderingContext2D, style: DrawingStyle): void {
        ctx.strokeStyle = style.lineColor;
        ctx.lineWidth = style.lineWidth;
        ctx.setLineDash(dashPattern(style.lineStyle, style.lineWidth));
    }

    /** Round selection/placement handles — a hollow blue ring (shared chrome, not the drawing's
     *  line color). */
    paintHandles(ctx: CanvasRenderingContext2D, points: ReadonlyArray<readonly [number, number]>): void {
        ctx.setLineDash([]);
        ctx.lineWidth = 1.5;
        for (const [x, y] of points) {
            ctx.beginPath();
            ctx.arc(x, y, HANDLE_RADIUS, 0, Math.PI * 2);
            ctx.fillStyle = this.handleFill;
            ctx.fill();
            ctx.strokeStyle = HANDLE_BORDER;
            ctx.stroke();
        }
    }
}

/** Trace a captured stroke as a smooth line: each sample bends the curve toward it, and the curve
 *  passes through the middles between samples. */
function smoothPath(ctx: CanvasRenderingContext2D, segments: ReadonlyArray<readonly [number, number, number, number]>): void {
    const first = segments[0];
    const last = segments[segments.length - 1];
    if (!first || !last) return;
    ctx.moveTo(first[0], first[1]);
    for (const s of segments.slice(1)) ctx.quadraticCurveTo(s[0], s[1], (s[0] + s[2]) / 2, (s[1] + s[3]) / 2);
    ctx.lineTo(last[2], last[3]);
}

/** Begin a rounded-rectangle path (arcTo-based, no `ctx.roundRect` dependency). */
function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
}

/** Where a drawing's label sits: first-line top-left + horizontal alignment, per type. */
/**
 * Trace a callout's speech-bubble outline as ONE continuous path: the rounded rectangle, but on
 * the tail's edge the path detours out to the apex and back — so the border never crosses the
 * tail's base (the pointer side stays open). Used for both the fill and the stroke.
 */
function calloutBubblePath(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
    tail: { edge: 'top' | 'right' | 'bottom' | 'left'; at: number; apex: [number, number]; half: number } | null,
): void {
    const seg = (edge: 'top' | 'right' | 'bottom' | 'left', ex: number, ey: number): void => {
        if (tail && tail.edge === edge) {
            const [ax, ay] = tail.apex;
            if (edge === 'top') {
                ctx.lineTo(tail.at - tail.half, y);
                ctx.lineTo(ax, ay);
                ctx.lineTo(tail.at + tail.half, y);
            } else if (edge === 'bottom') {
                ctx.lineTo(tail.at + tail.half, y + h);
                ctx.lineTo(ax, ay);
                ctx.lineTo(tail.at - tail.half, y + h);
            } else if (edge === 'right') {
                ctx.lineTo(x + w, tail.at - tail.half);
                ctx.lineTo(ax, ay);
                ctx.lineTo(x + w, tail.at + tail.half);
            } else {
                ctx.lineTo(x, tail.at + tail.half);
                ctx.lineTo(ax, ay);
                ctx.lineTo(x, tail.at - tail.half);
            }
        }
        ctx.lineTo(ex, ey);
    };
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    seg('top', x + w - r, y);
    ctx.arcTo(x + w, y, x + w, y + r, r);
    seg('right', x + w, y + h - r);
    ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
    seg('bottom', x + r, y + h);
    ctx.arcTo(x, y + h, x, y + h - r, r);
    seg('left', x, y + r);
    ctx.arcTo(x, y, x + r, y, r);
    ctx.closePath();
}

/** Space kept clear on each side of a box's label where its midline breaks around it, in px. */
const MIDLINE_LABEL_PAD = 6;

/** The pieces of the midline from `x1` to `x2` left once the label's `gap` is cut out of it
 *  (the whole line without a gap; nothing of a side the gap swallows). */
export function midlineSegments(x1: number, x2: number, gap: readonly [number, number] | null): Array<[number, number]> {
    if (!gap || gap[1] <= x1 || gap[0] >= x2) return [[x1, x2]];
    const pieces: Array<[number, number]> = [];
    if (gap[0] > x1) pieces.push([x1, gap[0]]);
    if (gap[1] < x2) pieces.push([gap[1], x2]);
    return pieces;
}

/** Compact ratio text for Mach circle labels (trim trailing zeros). */
function formatMachRatio(ratio: number): string {
    if (!Number.isFinite(ratio)) return '';
    const rounded = Math.round(ratio * 1000) / 1000;
    return Number.isInteger(rounded) ? String(rounded) : String(rounded);
}

/** Space a horizontal line's or ray's label keeps from the chart's sides, in px. */
const LEVEL_LABEL_INSET = 8;

/** Move a label's `x` (read with `align`) so a block `width` wide sits inside `[inset, plotWidth
 *  − inset]`; when it is wider than that, it starts at the left inset. */
export function keepLabelInside(x: number, align: CanvasTextAlign, width: number, plotWidth: number): number {
    const start = align === 'center' ? x - width / 2 : align === 'right' || align === 'end' ? x - width : x;
    const lo = LEVEL_LABEL_INSET;
    const hi = Math.max(lo, plotWidth - LEVEL_LABEL_INSET - width);
    return x + (Math.min(Math.max(start, lo), hi) - start);
}

/** Where a drawing's label paints. With `rotate`, the canvas is rotated by `angle`
 *  around `(cx, cy)` first, and `x`/`top` are in that rotated frame. */
function labelLayout(d: Drawing, proj: Projector): {
    x: number;
    top: number;
    align: CanvasTextAlign;
    rotate?: { angle: number; cx: number; cy: number };
} | null {
    const text = d.text;
    if (!text) return null;
    const pts = d.handlePoints(proj);
    const lines = text.value.split('\n').length;
    const lh = labelLineHeight(namedFontSize(text.size));
    if (d instanceof ArrowMark) {
        const b = d.bounds(proj);
        if (!b) return null;
        const x = b.x + b.w / 2;
        const midTop = b.y + b.h / 2 - (lh * lines) / 2;
        if (d.type === 'arrowmarkleft') return { x: b.x + b.w + 4, top: midTop, align: 'left' };
        if (d.type === 'arrowmarkright') return { x: b.x - 4, top: midTop, align: 'right' };
        return d.type === 'arrowmarkdown'
            ? { x, top: b.y - 4 - lh * lines, align: 'center' }
            : { x, top: b.y + b.h + 4, align: 'center' };
    }
    const center = shapeLabelCenter(d, proj);
    if (center) return { x: center[0], top: center[1] - (lh * lines) / 2, align: 'center' };
    switch (d.type) {
        case 'text':
        case 'anchoredtext':
            return pts[0] ? { x: pts[0][0] + 2, top: pts[0][1] + 2, align: 'left' } : null;
        case 'hline':
        case 'hray': {
            if (!pts[0]) return null;
            const [ax, y] = pts[0];
            // A ray that starts past the right edge shows nothing yet, so neither does its label.
            if (d.type === 'hray' && ax >= proj.width) return null;
            // `side` puts the label under the line instead of over it. `place` pins it to the
            // left end, the middle or the right end of what shows of the line: a line spans the
            // whole chart, a ray runs from its anchor (or the chart's left edge) to the right
            // edge. A line's label without a `place` stays beside its handle, as it always has.
            // The label flips to the other side when its own would cut it off at the pane's top
            // or bottom and the other side has the room.
            const blockH = lh * lines;
            const above = y - 4 - blockH;
            const below = y + 4;
            const pane = proj.paneRect?.(d.paneId);
            const fitsAbove = !pane || above >= pane.top;
            const fitsBelow = !pane || below + blockH <= pane.top + pane.height;
            const top = text.side === 'below' ? (fitsBelow || !fitsAbove ? below : above) : fitsAbove || !fitsBelow ? above : below;
            const left = d.type === 'hline' ? 0 : Math.max(0, ax);
            const right = proj.width;
            switch (text.place ?? (d.type === 'hray' ? 'start' : undefined)) {
                case 'start':
                    return { x: left + LEVEL_LABEL_INSET, top, align: 'left' };
                case 'middle':
                    return { x: (left + right) / 2, top, align: 'center' };
                case 'end':
                    return { x: right - LEVEL_LABEL_INSET, top, align: 'right' };
                default:
                    return { x: ax + LEVEL_LABEL_INSET, top, align: 'left' };
            }
        }
        case 'trendline':
        case 'ray':
        case 'extendedline':
        case 'infoline':
        case 'trendangle': {
            if (pts.length < 2) return null;
            const [x1, y1] = pts[0]!;
            const [x2, y2] = pts[1]!;
            // `place` slides the label along the segment (from the first anchor's end), `side`
            // puts it under the line instead of over it; both default to the original middle-over.
            const t = text.place === 'start' ? 0.12 : text.place === 'end' ? 0.88 : 0.5;
            const below = text.side === 'below';
            return {
                x: 0,
                top: below ? 6 : -6 - lh * lines,
                align: 'center',
                rotate: { angle: uprightLineAngle(x1, y1, x2, y2), cx: x1 + (x2 - x1) * t, cy: y1 + (y2 - y1) * t },
            };
        }
        default:
            return pts[0] ? { x: pts[0][0], top: pts[0][1], align: 'left' } : null;
    }
}
