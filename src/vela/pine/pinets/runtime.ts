import { PineTS, Indicator, MapImportResolver, resolveImports } from 'pinets';
import type {
    PreparedScript,
    ExecutionMarket,
    VisibleBarRange,
    FetchSeries,
    FetchSymbolInfo,
    EngineAlert,
    EngineWarning,
} from '@luxalgo/vela/plugin';
import type { OHLCV } from '@luxalgo/vela/plugin';
import type { InputValue, InputSchema } from '@luxalgo/vela/plugin';
import type { IndicatorModel } from '@luxalgo/vela/plugin';
import { futureBarsOf } from '../../chart/core/trading-calendar';
import { normalizeContext, declarationExecuted } from './normalizeContext';
import { toScene } from './toScene';
import { UNTITLED_TITLE } from './PineRun';
import { mapInputs, typedInputs } from './inputsMeta';
import { mapProps, applyProps } from './propsMeta';
import { ensurePineTablePatch } from './tablePatch';
import { ensurePineMarkerPatch } from './markerPatch';
import { ensurePineHistoryPatch } from './historyPatch';
import { ensurePineInfinityPatch } from './infinityPatch';
import { ensurePineParamsPatch } from './paramsPatch';
import { BAR_CLOSE_GRACE_MS, ensurePineStrategyPatch } from './strategyPatch';
import { placeByTime, requestedTimeframe, requestStart, sourceStart, spreadOverChart, type TimeframeView } from './timeframe';
import { ensurePineTimeLimitPatch, stopRunWhen } from './timeLimit';
import { footprintSurface, type FootprintSource, type FootprintSurface } from './footprints';

/**
 * The transport-agnostic PineTS runtime: parse a script, run it once over bars,
 * and map the PineTS context to the neutral model. Shared by the in-process
 * `PineEngine` and the worker-backed `PineWorkerEngine` — neither the bars source
 * nor `fetchSeries` care whether they're in-process or across a worker boundary,
 * so the same code runs in both. This (with the `pinets/` mapper) is the only PineTS
 * coupling; everything above it is neutral.
 */

/** One static run's neutral result. */
export interface PineRunResult {
    /**
     * The neutral model — or null when the run never executed the script body (zero
     * bars: empty initial load, unresolved symbol). Such a run carries no declaration,
     * so mapping it would fabricate default metadata (`title: "Indicator"`,
     * `overlay: false`) that contradicts the static scan and would strand the
     * indicator's pane routing in the host. Callers emit NOTHING for a null model and
     * let the session re-run when bars arrive.
     */
    model: IndicatorModel | null;
    alerts: EngineAlert[];
    warnings: EngineWarning[];
    reactsToViewport: boolean;
    /** The raw run context — engines derive read-only snapshots from it (never exposed live). */
    ctx: unknown;
}

/** A reusable PineTS Indicator instance, recreated only when the input-set changes. */
export interface IndicatorCache {
    lastKey?: string;
    lastInd?: InstanceType<typeof Indicator>;
}

/** The serializable identity of a prepared script (safe to cross a worker boundary). */
export interface PineToken {
    source: string;
    instanceId: string;
    /**
     * The declaration's `overlay` when the AST scan resolved it to a literal (named or
     * positional); absent for a computed/variable value. Carried on the token so
     * {@link pineCtxToModel} can pin every computed model's pane routing to the
     * DECLARATION — the runtime context is a lossy source for it (see there).
     */
    declaredOverlay?: boolean;
    /**
     * The sources of the libraries the script imports (and theirs), keyed by import path
     * (`user/library/version`), resolved once at prepare. Plain strings, so they cross the
     * worker boundary with the token; every run links them from here and never asks the
     * resolver again. Absent when the script imports nothing or the engine has no resolver.
     */
    libraries?: Record<string, string>;
}

/** A library import as the resolver receives it (the shape PineTS passes). */
export interface PineLibraryImport {
    /** `user/library/version`, as written in the import statement. */
    path: string;
    user: string;
    /** The library's name: the title of its `library()` declaration. */
    name: string;
    version: number;
    /** Path of the library holding the import; undefined for the script itself. */
    importer?: string;
}

/**
 * Where the libraries of `import <user>/<library>/<version>` statements come from: a
 * function returning a library's Pine source, or null for a library it does not know.
 * Any PineTS import resolver (an object with `resolve(path, info)`) works as well.
 */
export type PineLibraryResolver =
    | ((path: string, info: PineLibraryImport) => string | null | undefined | Promise<string | null | undefined>)
    | { resolve(path: string, info: PineLibraryImport): Promise<string | null> };

const IMPORT_STATEMENT = /^[ \t]*import[ \t]+[^\s/]+\/[^\s/]+\/\d+/m;

/**
 * Fetch the sources of the libraries `source` imports, and theirs, through `resolver`.
 * Undefined when there is nothing to link. Throws, naming the import, when the resolver
 * does not know a library the script itself imports.
 */
export async function resolveLibraries(source: string, resolver: PineLibraryResolver | undefined): Promise<Record<string, string> | undefined> {
    if (!resolver || !IMPORT_STATEMENT.test(source)) return undefined;
    const fn = typeof resolver === 'function' ? resolver : (path: string, info: PineLibraryImport) => resolver.resolve(path, info);
    const libraries = await resolveImports(source, fn);
    return Object.keys(libraries).length > 0 ? libraries : undefined;
}

const linkers = new WeakMap<Record<string, string>, InstanceType<typeof MapImportResolver>>();

/**
 * The PineTS resolver serving a token's libraries. One per libraries object: an Indicator
 * re-links (re-transpiles) when it runs with a resolver serving other sources, so every
 * run of a session must see the same one.
 */
function linkerFor(libraries: Record<string, string>): InstanceType<typeof MapImportResolver> {
    let linker = linkers.get(libraries);
    if (!linker) {
        linker = new MapImportResolver({ libraries });
        linkers.set(libraries, linker);
    }
    return linker;
}

/**
 * Which scripts publish a declaration-props schema (the settings dialog's
 * "Properties" tab): every script, only `strategy()` scripts, or none.
 * Presentation-only — hidden props keep their source/spec values at run time,
 * and programmatic `setProps` overrides still apply.
 */
export type PropsVisibility = 'all' | 'strategy' | 'none';

/**
 * What the engines' `props` option accepts: a visibility mode, or an explicit
 * WHITELIST of prop keys — only those entries are published, in the LIST's
 * order, so the host controls both the subset and the layout of the Properties
 * tab. A script owning none of the whitelisted keys (e.g. an `indicator()`
 * under a strategy-only list) publishes no schema and gets no tab at all.
 */
export type PropsFilter = PropsVisibility | readonly string[];

/** The props schema `prepare` publishes under a filter (see {@link PropsFilter}). */
function propsFor(scanned: InstanceType<typeof Indicator>, defaultProps: Record<string, InputValue> | undefined, filter: PropsFilter): InputSchema[] {
    if (filter === 'none') return [];
    if (filter === 'strategy' && scanned.getDeclarationType() !== 'strategy') return [];
    const all = mapProps(scanned, defaultProps);
    if (typeof filter === 'string') return all;
    const byKey = new Map(all.map((p) => [p.key, p]));
    return filter.map((key) => byKey.get(key)).filter((p): p is InputSchema => p !== undefined);
}

/** Parse a Pine source: inputs + declaration-props schemas + metadata + viewport-dependence.
 *  No market data. `defaultProps` = the engine's configured prop defaults, folded into the
 *  props schema's effective `defval`s (beneath source-declared values); `propsVisibility`
 *  gates which scripts publish the schema — and which entries (default: every script,
 *  every mutable prop). */
export function preparePine(source: string, instanceId: string, defaultProps?: Record<string, InputValue>, propsVisibility: PropsFilter = 'all'): PreparedScript {
    return prepareScanned(Indicator.from(source), source, instanceId, defaultProps, propsVisibility, undefined);
}

/**
 * {@link preparePine} for a script that may import libraries: they are fetched through
 * `resolver` first, so inputs declared with an imported enum scan with their options, and
 * carried on the token for the runs. Rejects when the script imports a library the
 * resolver does not know.
 */
export async function preparePineWithLibraries(
    source: string,
    instanceId: string,
    defaultProps: Record<string, InputValue> | undefined,
    propsVisibility: PropsFilter = 'all',
    resolver: PineLibraryResolver | undefined,
): Promise<PreparedScript> {
    const libraries = await resolveLibraries(source, resolver);
    if (!libraries) return preparePine(source, instanceId, defaultProps, propsVisibility);
    const scanned = Indicator.from(source);
    await scanned.resolveImports(linkerFor(libraries));
    return prepareScanned(scanned, source, instanceId, defaultProps, propsVisibility, libraries);
}

function prepareScanned(
    scanned: InstanceType<typeof Indicator>,
    source: string,
    instanceId: string,
    defaultProps: Record<string, InputValue> | undefined,
    propsVisibility: PropsFilter,
    libraries: Record<string, string> | undefined,
): PreparedScript {
    const inputs = mapInputs(scanned.getInputsMeta());
    const props = propsFor(scanned, defaultProps, propsVisibility);
    // The declared overlay comes from the same AST scan that feeds the props schema:
    // `scanned.prop` lays the declaration call's resolved args over the spec defaults,
    // handling named AND positional forms and never matching comments, string literals,
    // or a plot's `force_overlay` — the raw-source regex this replaces mis-routed all of
    // those (`indicator("I", "i", true)` mounted its placeholder in a sub pane, then
    // jumped to the price pane when the first computed model landed). A non-boolean scan
    // means the script passes a variable the scanner can't resolve — keep the literal
    // regex as the placeholder guess (word-bounded: a `my_overlay = true` assignment must
    // not match), and leave `declaredOverlay` unset so the computed model keeps the
    // runtime's own answer.
    const scannedOverlay = scanned.prop.overlay;
    const declaredOverlay = typeof scannedOverlay === 'boolean' ? scannedOverlay : undefined;
    const overlay = declaredOverlay ?? /(?<![\w.$])overlay\s*[:=]\s*true/.test(source);
    // strategy() declares exactly like indicator() — without the alternative, every
    // strategy script showed a placeholder "Indicator" legend title until its first run.
    // The title argument comes in two shapes — positional (`indicator("X")`) and named
    // (`indicator(title = "X")`) — and the string itself may hold the OTHER quote or
    // escapes; missing any of these left the generic "Indicator" on the loading legend
    // for the script's whole first compute. Anchored to a line start so a commented-out
    // declaration above the real one can never win.
    const declared = /^\s*(?:indicator|strategy)\s*\(\s*(?:title\s*=\s*)?(["'])((?:\\.|(?!\1).)*)\1/m.exec(source)?.[2];
    const title = declared === undefined ? 'Indicator' : declared.replace(/\\(.)/g, '$1').trim() || UNTITLED_TITLE;
    // Statically detect viewport dependence so the orchestrator can route:
    // viewport-dependent scripts keep the (debounced) full-run path; others stream.
    const reactsToViewport = /chart\.(left|right)_visible_bar(_time)?\b/.test(source);
    const token: PineToken = { source, instanceId, ...(declaredOverlay !== undefined ? { declaredOverlay } : {}), ...(libraries ? { libraries } : {}) };
    return { language: 'pine', inputs, ...(props.length > 0 ? { props } : {}), meta: { title, overlay }, reactsToViewport, token };
}

/**
 * A fresh Indicator per (input, prop)-set: PineTS bakes input overrides at construction
 * and prop overrides via `.prop` writes, so reuse the last instance when both bags are
 * unchanged (live ticks / re-runs) to avoid re-transpiling on every poke. `schema` is the
 * script's inputs: the values reach the script in their declared types (see {@link typedInputs}).
 */
export function indicatorFor(
    cache: IndicatorCache,
    source: string,
    schema: readonly InputSchema[],
    inputs: Record<string, InputValue>,
    props: Record<string, InputValue> = {},
): InstanceType<typeof Indicator> {
    const values = typedInputs(schema, inputs);
    const key = JSON.stringify([values, props]);
    if (cache.lastKey !== key || !cache.lastInd) {
        const ind = new Indicator(source, values);
        applyProps(ind, props);
        cache.lastInd = ind;
        cache.lastKey = key;
    }
    return cache.lastInd;
}

/**
 * The bars of the timeframe an indicator declares to run on (`indicator(timeframe=)`, or the
 * value set in its Properties), or null when it runs on the chart's own.
 */
async function loadTimeframe(
    ind: InstanceType<typeof Indicator>,
    chart: OHLCV[],
    market: ExecutionMarket,
    fetchSeries: FetchSeries | undefined,
): Promise<TimeframeView | null> {
    if (chart.length === 0 || ind.getDeclarationType() !== 'indicator') return null;
    const timeframe = requestedTimeframe(ind.prop.timeframe, market.timeframe);
    if (!timeframe) return null;
    const ticker = chartTickerOf(market);
    // Up to the chart's last bar and no further: a chart in replay ends in the past.
    const to = seriesEnd(toKlines(chart, market.timeframe, market.symbolInfo), market.timeframe);
    const source = fetchSeries ? await fetchSeries(ticker, timeframe, { from: sourceStart(chart, timeframe), to }) : [];
    if (source.length === 0) throw new Error(`No data for ${market.symbol} on the '${timeframe}' timeframe, which the indicator runs on.`);
    return {
        timeframe,
        source: source.slice(),
        chartTimeframe: market.timeframe,
        chart,
        gaps: ind.prop.timeframe_gaps !== false,
        sessionClose: (bars, tf) => sessionCloser(bars, tf, market.symbolInfo),
        futureBars: futureBarsOf(market.symbolInfo, timeframe, market.session),
    };
}

/** Run a prepared script once over `bars`, returning the neutral model + alerts/warnings. */
export async function runPineStatic(opts: {
    ind: InstanceType<typeof Indicator>;
    bars: OHLCV[];
    market: ExecutionMarket;
    visibleRange: VisibleBarRange | undefined;
    prepared: PreparedScript;
    instanceId: string;
    inputs: Record<string, InputValue>;
    props?: Record<string, InputValue>;
    fetchSeries: FetchSeries | undefined;
    fetchSymbolInfo?: FetchSymbolInfo;
    /** Host order-flow source behind `request.footprint()`; absent ≡ the call answers `na`. */
    footprints?: FootprintSource;
    /** Whether the run is no longer wanted: it then ends early, by rejecting. */
    stopped?: () => boolean;
}): Promise<PineRunResult> {
    const { ind, visibleRange, prepared, instanceId, inputs, props, fetchSeries, fetchSymbolInfo, footprints, stopped } = opts;
    // On its own timeframe (`indicator(timeframe=)`) the script's "chart" is that series.
    const view = await loadTimeframe(ind, opts.bars, opts.market, fetchSeries);
    const bars = view?.source ?? opts.bars;
    const market = view ? { ...opts.market, timeframe: view.timeframe } : opts.market;
    ensurePineTablePatch();
    ensurePineMarkerPatch();
    ensurePineHistoryPatch();
    ensurePineParamsPatch();
    ensurePineInfinityPatch();
    ensurePineStrategyPatch();
    ensurePineTimeLimitPatch();
    const klines = toKlines(bars, market.timeframe, market.symbolInfo, Date.now());
    // The virtual provider: serve the chart's own series in-memory (the bars Vela
    // owns), but route any OTHER (symbol, timeframe) — i.e. request.security HTF/LTF/
    // cross-symbol — back to Vela's cache-backed gateway. PineTS reuses this same
    // provider for its secondary contexts, so MTF data is real and timeframe-separated.
    // Footprints ride the same object as PineTS's optional `getFootprintData` surface,
    // present only when the host supplied a source.
    const source = {
        getMarketData: async (sym?: string, tf?: string, limit?: number, sDate?: number, eDate?: number) =>
            isChartSeries(sym, tf, market)
                ? klines
                : secondaryKlines(fetchSeries, sym, tf, limit, secondaryStart(bars, market, tf, sDate, eDate), eDate, await syminfoForSymbol(market, sym, fetchSymbolInfo)),
        getSymbolInfo: (sym?: string) => syminfoForSymbol(market, sym, fetchSymbolInfo),
        ...footprintSurface(footprints, () => market.symbol, () => market.timeframe, () => seriesEnd(klines, market.timeframe)),
    };
    stopRunWhen(source, () => stopped?.() ?? false);
    const pine = new PineTS(source as never, chartTickerOf(market), market.timeframe, klines.length);
    const libraries = (prepared.token as PineToken).libraries;
    if (libraries) pine.setImportResolver(linkerFor(libraries));
    await pine.ready();
    // Feed the chart viewport so `chart.left/right_visible_bar_time` resolve to the
    // visible window; a no-op for scripts that don't reference those built-ins.
    if (visibleRange) pine.setVisibleRange(visibleRange.left, visibleRange.right);
    const ctx = (await pine.run(ind)) as PineCtx;
    const reactsToViewport = typeof pine.usesVisibleRange === 'function' ? pine.usesVisibleRange() : false;

    return {
        model: declarationExecuted(ctx) ? pineCtxToModel(ctx, instanceId, prepared, inputs, props ?? {}, opts.market, opts.bars[0]?.time, view) : null,
        alerts: (ctx.alerts ?? []).map((a) => mapAlert(a, opts.market, ctx.marketData)),
        warnings: (ctx.warnings ?? []).map(mapWarning),
        reactsToViewport,
        ctx, // raw run context — engines derive read-only snapshots from it (never exposed live)
    };
}

/**
 * Map a PineTS run/stream context to the neutral indicator model. `anchorTime` is the
 * time of the FIRST bar this run executed over — index-aligned renderers align the
 * model's dense arrays and `bar_index` drawings to the chart through it (offset 0 when
 * the run spanned the whole chart, the norm). `view`: the run was on another timeframe,
 * and its output goes over the chart's bars. `market` is the chart's.
 */
export function pineCtxToModel(
    ctx: unknown,
    instanceId: string,
    prepared: PreparedScript,
    inputs: Record<string, InputValue>,
    props: Record<string, InputValue>,
    market: ExecutionMarket,
    anchorTime?: number,
    view?: TimeframeView | null,
): IndicatorModel {
    const run = normalizeContext(ctx);
    const { model } = toScene(view ? spreadOverChart(run, view) : run, instanceId, futureBarsOf(market.symbolInfo, market.timeframe, market.session));
    if (view) placeByTime(model, view);
    // Pane routing must follow the DECLARATION. Vela re-routes an indicator's pane when
    // the first computed model's `overlay` disagrees with the prepared meta, and the
    // runtime context is a lossy source for that flag — the strategy runtime drops
    // positional declaration args, so `strategy("S", "s", true)` executes with
    // `config.overlay: false` and would tear the placeholder off the price pane. The
    // statically scanned declaration is the truth; a host's prop override
    // (`setProps({ overlay })`, mutable per the Pine spec) is the one legitimate
    // runtime divergence and stays on top of it.
    const overlay = typeof props.overlay === 'boolean' ? props.overlay : (prepared.token as PineToken).declaredOverlay;
    if (overlay !== undefined) {
        model.overlay = overlay;
        model.paneHint = overlay ? 'price' : 'new';
    }
    model.inputs = prepared.inputs;
    model.inputValues = { ...defaultsOf(prepared.inputs), ...inputs };
    if (prepared.props) {
        model.props = prepared.props;
        model.propValues = { ...defaultsOf(prepared.props), ...props };
    }
    if (anchorTime != null) model.anchorTime = anchorTime;
    return model;
}

/** `HHMM-HHMM` → minutes-of-day span (wraps midnight when start > end, e.g. the
 *  futures trading day `1700-1600`); null for anything else (`24x7`, the synthesized
 *  `regular`, absent) — callers treat null as "no session vocabulary". */
function sessionSpan(s: unknown): { start: number; end: number } | null {
    if (typeof s !== 'string') return null;
    const m = /^(\d{2})(\d{2})-(\d{2})(\d{2})$/.exec(s);
    if (!m) return null;
    return { start: Number(m[1]) * 60 + Number(m[2]), end: Number(m[3]) * 60 + Number(m[4]) };
}

const inSpan = (m: number, s: { start: number; end: number }): boolean => (s.start <= s.end ? m >= s.start && m < s.end : m >= s.start || m < s.end);

/** Timezone offset per (tz, hour) via Intl, cached — one Intl call per distinct hour of
 *  data keeps a 10k-bar series in the sub-millisecond range. */
const tzOffsetCache = new Map<string, number>();
function wallMinuteOfDay(ts: number, tz: string): number | null {
    const key = `${tz}:${Math.floor(ts / 3_600_000)}`;
    let off = tzOffsetCache.get(key);
    if (off == null) {
        try {
            const parts = new Intl.DateTimeFormat('en-US', { timeZone: tz, hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(ts);
            const g = (t: string): number => Number(parts.find((p) => p.type === t)?.value ?? NaN);
            off = Math.round((Date.UTC(g('year'), g('month') - 1, g('day'), g('hour') % 24, g('minute')) - ts) / 60_000);
        } catch {
            off = NaN;
        }
        if (tzOffsetCache.size > 100_000) tzOffsetCache.clear();
        tzOffsetCache.set(key, off);
    }
    if (Number.isNaN(off)) return null;
    return ((Math.floor(ts / 60_000) + off) % 1440 + 1440) % 1440;
}

/** Chart timeframe → minutes, for the closeTime cap. Intraday and daily only — W/M
 *  session closes need trading-day grouping this template-local pass cannot do, so
 *  they (like unknown spellings) keep the engine's own `open + tf` net. */
function tfMinutesFor(tf: string | undefined): number | null {
    if (tf == null) return null;
    if (/^\d+$/.test(tf)) return Number(tf);
    if (/^1?D$/i.test(tf)) return 1440;
    return null;
}

/**
 * The per-bar SESSION close for a series on a session market — Pine convention, and what
 * the engine's kline contract asks providers for: `min(open + tf, the declared session
 * window's end)`. A daily bar labeled at the session open closes at the session end
 * (08:30 → 15:15), the last intraday bucket runs short (15:00 + 1h → 15:15), and a
 * trading-day roll span (`1700-1600`) closes next-day. Which window rules — regular or
 * extended — is read off the BARS themselves: any bar outside the regular span means
 * the series is the extended tape. Template-local like the widget's session shading:
 * holidays/early closes are deliberately NOT recomputed here (the resolved calendar
 * stays the truth for consumers that need them), and a bar outside every declared
 * window falls back to the engine's `open + tf` net. DST transitions inside one bar's
 * open→close span keep the offset of the open (off by the jump on those bars, twice a
 * year).
 */
function sessionCloser(bars: OHLCV[], tf: string | undefined, syminfo: unknown): ((openMs: number) => number | null) | null {
    // `unknown` on purpose: callers hand over whatever symbol-info shape their feed
    // declares (the port type varies across host versions) — one narrowing here keeps
    // every call site assertion-free under either set of typings.
    const si = typeof syminfo === 'object' && syminfo != null ? (syminfo as Record<string, unknown>) : null;
    const tfMin = tfMinutesFor(tf);
    const regular = sessionSpan(si?.session);
    const tz = typeof si?.timezone === 'string' ? si.timezone : null;
    if (tfMin == null || regular == null || tz == null || bars.length === 0) return null;
    const extended = sessionSpan(si?.session_extended);
    let active = regular;
    if (extended) {
        for (const b of bars) {
            const m = wallMinuteOfDay(b.time, tz);
            if (m != null && !inSpan(m, regular) && inSpan(m, extended)) {
                active = extended;
                break;
            }
        }
    }
    return (openMs: number): number | null => {
        const m = wallMinuteOfDay(openMs, tz);
        if (m == null || !inSpan(m, active)) return null;
        const untilEnd = (active.end - m + 1440) % 1440 || 1440;
        return openMs + Math.min(tfMin, untilEnd) * 60_000;
    };
}

/** Tick-count timeframe (`1T`, `100T`, bare `T`): no fixed duration, so closed bars end
 *  at the next bar's open rather than `open + tf` (which PineTS would default to 1 day,
 *  leaving every bar unconfirmed). Matches Vela's grammar locally so this addon keeps its
 *  wide `@luxalgo/vela` peer range. */
function isTickTimeframe(tf: string | undefined): boolean {
    if (tf == null) return false;
    const m = /^(\d*)\s*[tT]$/.exec(tf.trim());
    if (!m) return false;
    return m[1] === '' || parseInt(m[1]!, 10) >= 1;
}

/** OHLCV → PineTS kline shape (openTime-keyed).
 *  - On a tick timeframe (`1T`, `10T`, …), every bar before the newest is already closed
 *    and closes at the next bar's open (capped at `now` when supplied so clock skew or a
 *    same-millisecond burst never misses `barstate.isconfirmed`). The newest bar emits no
 *    `closeTime` (it is still forming until another bar opens).
 *  - On a fixed timeframe with a session-market syminfo, each kline carries its session
 *    {@link sessionCloser | closeTime}; continuous markets (and W/M) emit none and the
 *    engine's `open + tf` net applies. */
export function toKlines(bars: OHLCV[], tf?: string, syminfo?: unknown, now?: number): Array<Record<string, number>> {
    const tick = isTickTimeframe(tf);
    const closer = tick ? null : sessionCloser(bars, tf, syminfo);
    return bars.map((b, i) => {
        const k: Record<string, number> = { openTime: b.time, open: b.open, high: b.high, low: b.low, close: b.close, volume: b.volume ?? 0 };
        let ct: number | null | undefined;
        if (tick) {
            const next = bars[i + 1];
            if (next) ct = now != null ? Math.min(next.time, now) : next.time;
        } else {
            ct = closer?.(b.time);
        }
        if (ct != null) k.closeTime = ct;
        return k;
    });
}

/**
 * The ticker the CHART SERIES is addressed by — THE CHART TYPE IS THE TICKER, the single
 * channel through which PineTS learns it. On a bar-transforming style the chart's data
 * is its derived view, so the chart ticker is the EXTENDED ticker (`"SYM;heikinashi"`):
 * PineTS derives `chart.is_heikinashi` + the `syminfo.tickerid` suffix from it, and a
 * PLAIN same-symbol request becomes unambiguous — it can only mean STANDARD data
 * (routed through the gateway), never the in-memory view. Without this,
 * `security(ticker.standard(...), <chart tf>, …)` would collide with the chart series
 * and silently receive derived bars. Only the bar-transforming style matters — every
 * other Vela price style draws standard data.
 */
export function chartTickerOf(market: ExecutionMarket): string {
    return market.chartStyle === 'heikinashi' ? `${market.symbol};heikinashi` : market.symbol;
}

/**
 * Where a series of klines ends: its last bar's close time, else that bar's open plus
 * the timeframe — the net PineTS itself applies to bars without a close time. Undefined
 * where neither is known (no bars, a weekly or monthly bar without a close time).
 */
export function seriesEnd(klines: ReadonlyArray<Record<string, number>>, tf: string | undefined): number | undefined {
    const last = klines[klines.length - 1];
    if (!last) return undefined;
    if (last.closeTime != null) return last.closeTime;
    const tfMin = tfMinutesFor(tf);
    return tfMin == null || last.openTime == null ? undefined : last.openTime + tfMin * 60_000;
}

/** True when PineTS is asking for the chart's own series (served in-memory) — addressed by {@link chartTickerOf}. */
export function isChartSeries(sym: string | undefined, tf: string | undefined, market: ExecutionMarket): boolean {
    return (sym == null || sym === chartTickerOf(market)) && (tf == null || tf === market.timeframe);
}

/**
 * {@link requestStart} for a secondary's first load. PineTS gives that one both ends of the
 * range; a refresh has no end and must start at the last bar it holds, so it stays as asked.
 */
function secondaryStart(
    chart: readonly OHLCV[],
    market: ExecutionMarket,
    tf: string | undefined,
    from: number | undefined,
    to: number | undefined,
): number | undefined {
    if (!tf || from == null || to == null) return from;
    return requestStart(chart, market.timeframe, tf, from, to);
}

/** Klines for a secondary (non-chart) series via Vela's cache-backed gateway. */
export async function secondaryKlines(
    fetchSeries: FetchSeries | undefined,
    sym: string | undefined,
    tf: string | undefined,
    limit?: number,
    sDate?: number,
    eDate?: number,
    syminfo?: Record<string, unknown>,
): Promise<Array<Record<string, number>>> {
    if (!fetchSeries || !sym || !tf) return [];
    const bars = await fetchSeries(sym, tf, { from: sDate, to: eDate, limit });
    return toKlines(bars, tf, syminfo, Date.now());
}

/** The streaming provider a live PineTS session polls (see {@link makeLiveProvider}). */
export interface LiveProvider extends FootprintSurface {
    markDirty(): void;
    getMarketData(ticker: string, tf: string, limit?: number, sDate?: number, eDate?: number): Promise<unknown[]>;
    getSymbolInfo(ticker?: string): Promise<Record<string, unknown>>;
}

/**
 * A provider adapter that serves the chart's OWN live bars to a streaming PineTS
 * instance (no extra network). Dedupes so the stream only re-executes when the
 * bars actually change (or when `markDirty()` forces it, e.g. on a visible-range
 * change). Mirrors `IProvider.getMarketData(ticker, tf, limit, sDate, eDate)`:
 * `sDate == null` = the stream's initial full-history load; non-null = a live
 * poll for the tail, where an EMPTY result means "no change — skip execution".
 * Shared by the in-process live engine and the worker's streaming session (the
 * only difference is how `getBars` is backed: a closure vs a message-fed array).
 * `footprints` (optional) becomes the provider's `getFootprintData` surface — the
 * stream re-reads the forming bar's footprint whenever its OHLCV signature moves.
 * `runAtClose`: also re-execute once when the last bar has closed and no other followed: what
 * waits for the close, a strategy or an alert, is due then (see strategyPatch.ts).
 */
export function makeLiveProvider(
    getBars: () => OHLCV[],
    getMarket: () => ExecutionMarket,
    fetchSeries: FetchSeries | undefined,
    footprints?: FootprintSource,
    runAtClose = false,
    fetchSymbolInfo?: FetchSymbolInfo,
): LiveProvider {
    let lastKey = '';
    let dirty = false;
    return {
        ...footprintSurface(footprints, () => getMarket().symbol, () => getMarket().timeframe, () => {
            const market = getMarket();
            return seriesEnd(toKlines(getBars(), market.timeframe, market.symbolInfo), market.timeframe);
        }),
        markDirty: () => {
            dirty = true;
        },
        getMarketData: async (ticker, tf, limit, sDate, eDate) => {
            // Secondary series (request.security HTF/LTF/cross-symbol) → cache-backed gateway.
            const market = getMarket();
            if (!isChartSeries(ticker, tf, market)) {
                const from = secondaryStart(getBars(), market, tf, sDate, eDate);
                return secondaryKlines(fetchSeries, ticker, tf, limit, from, eDate, await syminfoForSymbol(market, ticker, fetchSymbolInfo));
            }
            const klines = toKlines(getBars(), market.timeframe, market.symbolInfo, Date.now());
            // Initial load (no sDate): full history.
            if (sDate == null) return klines;
            // Streaming update: only the forming candle + any newer bars.
            const tail = klines.filter((k) => (k.openTime ?? 0) >= sDate);
            const last = tail[tail.length - 1];
            const end = runAtClose ? seriesEnd(tail, market.timeframe) : undefined;
            const closed = end != null && end + BAR_CLOSE_GRACE_MS <= Date.now();
            const sig = last ? `${tail.length}|${last.openTime}|${last.close}|${last.high}|${last.low}|${last.volume}|${closed}` : '';
            if (!dirty && sig === lastKey) return []; // unchanged → no re-execution
            dirty = false;
            lastKey = sig;
            return tail;
        },
        getSymbolInfo: (ticker) => syminfoForSymbol(getMarket(), ticker, fetchSymbolInfo),
    };
}

/**
 * {@link makeLiveProvider} for an indicator that runs on its own timeframe: the main series is
 * `view.source`, whose tail is fetched again whenever the CHART's bars change. The chart's
 * bars decide it, not the fetched ones: a new chart bar needs its values all the same.
 */
function makeTimeframeProvider(
    view: TimeframeView,
    getBars: () => OHLCV[],
    getMarket: () => ExecutionMarket,
    fetchSeries: FetchSeries | undefined,
    footprints: FootprintSource | undefined,
    fetchSymbolInfo: FetchSymbolInfo | undefined,
): LiveProvider {
    const market = (): ExecutionMarket => ({ ...getMarket(), timeframe: view.timeframe });
    const chart = makeLiveProvider(getBars, getMarket, undefined);
    const own = makeLiveProvider(() => view.source, market, fetchSeries, footprints, false, fetchSymbolInfo);
    return {
        ...own,
        markDirty: () => chart.markDirty(),
        getMarketData: async (ticker, tf, limit, sDate, eDate) => {
            if (sDate == null || !isChartSeries(ticker, tf, market())) return own.getMarketData(ticker, tf, limit, sDate, eDate);
            const { symbolInfo } = market();
            const tip = getBars().at(-1)?.time ?? 0;
            const changed = await chart.getMarketData(chartTickerOf(getMarket()), getMarket().timeframe, undefined, tip);
            if (changed.length === 0 || !fetchSeries) return [];
            const tail = (await fetchSeries(ticker, view.timeframe, { from: sDate })).filter((bar) => bar.time >= sDate);
            if (tail.length === 0) return [];
            while (view.source.length > 0 && view.source[view.source.length - 1]!.time >= tail[0]!.time) view.source.pop();
            view.source.push(...tail);
            return toKlines(tail, view.timeframe, symbolInfo, Date.now());
        },
    };
}

/** A running live stream (see {@link openLiveStream}). */
export interface LiveStreamHandle {
    stop(): void;
    setVisibleRange(left: number, right: number): void;
    /** Force the next poll through the provider's dedupe (e.g. after a viewport change). */
    markDirty(): void;
    /** The most recent raw run context (null before the first streamed evaluation). */
    lastCtx(): unknown;
}

/**
 * Open ONE persistent streaming PineTS session over the caller's bars: PineTS polls the
 * {@link makeLiveProvider} adapter (its dedupe makes quiet polls free) and re-executes only
 * the forming/new bars per tick; each emission maps to a neutral model stamped with the
 * stream's anchor (its first bar — the history is frozen at open, so a deepened chart needs
 * a REOPEN, not a poke). Shared by the in-process live engine and the worker's live
 * sessions — the transport differs, the session logic doesn't.
 */
export function openLiveStream(opts: {
    token: PineToken;
    cache: IndicatorCache;
    prepared: PreparedScript;
    inputs: Record<string, InputValue>;
    props?: Record<string, InputValue>;
    bars: () => OHLCV[];
    market: () => ExecutionMarket;
    fetchSeries?: FetchSeries;
    fetchSymbolInfo?: FetchSymbolInfo;
    /** Host order-flow source behind `request.footprint()`; absent ≡ the call answers `na`. */
    footprints?: FootprintSource;
    visibleRange?: VisibleBarRange;
    onModel(model: IndicatorModel): void;
    onAlert?(alert: EngineAlert): void;
    onWarning?(warning: EngineWarning): void;
    onError?(error: Error): void;
}): LiveStreamHandle {
    const bars = opts.bars();
    ensurePineTablePatch();
    ensurePineMarkerPatch();    
    ensurePineHistoryPatch();
    ensurePineParamsPatch();
    ensurePineInfinityPatch();
    ensurePineStrategyPatch();
    ensurePineTimeLimitPatch();
    const ind = indicatorFor(opts.cache, opts.token.source, opts.prepared.inputs, opts.inputs, opts.props ?? {});
    const anchorTime = bars[0]?.time;
    let stopped = false;
    let lastCtx: unknown = null;
    let visibleRange = opts.visibleRange;
    let session: { pine: InstanceType<typeof PineTS>; provider: LiveProvider; stop(): void } | null = null;
    const fail = (e: unknown): void => {
        if (!stopped) opts.onError?.(e instanceof Error ? e : new Error(String(e)));
    };

    const open = (view: TimeframeView | null): void => {
        // pageSize = full length: the initial drain must emit ONE complete model (a smaller
        // page would mount a partial one); ≥1 so an empty array can't zero the page size.
        const initialLen = Math.max(1, view ? view.source.length : bars.length);
        const provider = view
            ? makeTimeframeProvider(view, opts.bars, opts.market, opts.fetchSeries, opts.footprints, opts.fetchSymbolInfo)
            : makeLiveProvider(opts.bars, opts.market, opts.fetchSeries, opts.footprints, true, opts.fetchSymbolInfo);
        stopRunWhen(provider, () => stopped);
        const pine = new PineTS(provider as never, chartTickerOf(opts.market()), view?.timeframe ?? opts.market().timeframe, initialLen);
        if (opts.token.libraries) pine.setImportResolver(linkerFor(opts.token.libraries));
        if (visibleRange) pine.setVisibleRange(visibleRange.left, visibleRange.right);
        const evt = pine.stream(ind, { live: true, interval: 1000, pageSize: initialLen }) as {
            on(e: string, cb: (arg: unknown) => void): void;
            stop(): void;
        };
        session = { pine, provider, stop: () => evt.stop() };
        evt.on('data', (ctx) => {
            if (stopped) return;
            lastCtx = ctx;
            // A tick that never executed the script body (a stream opened over zero bars)
            // carries no declaration — emit nothing rather than a fabricated default model
            // (same rule as runPineStatic's null model).
            if (!declarationExecuted(ctx)) return;
            try {
                const onChart = view && { ...view, chart: opts.bars() };
                opts.onModel(pineCtxToModel(ctx, opts.token.instanceId, opts.prepared, opts.inputs, opts.props ?? {}, opts.market(), anchorTime, onChart));
            } catch (err) {
                fail(err);
            }
        });
        evt.on('alert', (a) => opts.onAlert?.(mapAlert(a as never, opts.market(), (lastCtx as PineCtx | null)?.marketData)));
        evt.on('warning', (w) => opts.onWarning?.(mapWarning(w as never)));
        evt.on('error', fail);
    };
    // Only another timeframe has bars to wait for: any other script starts right here.
    if (ind.getDeclarationType() === 'indicator' && ind.prop.timeframe) {
        loadTimeframe(ind, bars, opts.market(), opts.fetchSeries).then((view) => {
            if (!stopped) open(view);
        }).catch(fail);
    } else open(null);

    return {
        stop: () => {
            stopped = true;
            session?.stop();
        },
        setVisibleRange: (left, right) => {
            visibleRange = { left, right };
            session?.pine.setVisibleRange(left, right);
            session?.provider.markDirty();
        },
        markDirty: () => session?.provider.markDirty(),
        lastCtx: () => lastCtx,
    };
}

/** syminfo for a (possibly secondary) symbol: the source's, synthesized per symbol when it has none. */
export async function syminfoForSymbol(market: ExecutionMarket, sym: string | undefined, fetchSymbolInfo?: FetchSymbolInfo): Promise<Record<string, unknown>> {
    // A secondary symbol may arrive as an extended ticker ("SYM;heikinashi"); synthesize
    // the display fields from the PLAIN symbol (the modifier is a data-routing marker,
    // not part of the instrument's identity).
    const plain = sym ? sym.split(';')[0]! : sym;
    const target: ExecutionMarket = plain && plain !== market.symbol ? { symbol: plain, timeframe: market.timeframe } : market;
    // The chart's own facts may still be on their way on the first run: ask for those too.
    // A source that cannot answer leaves the synthesized ones, as when it has none.
    const symbolInfo = target.symbolInfo ?? (await fetchSymbolInfo?.(target.symbol).catch(() => undefined));
    return syminfoFor({ ...target, symbolInfo });
}

/** Symbol info for execution: prefer the feed's, else synthesize from the ticker. */
function syminfoFor(market: ExecutionMarket): Record<string, unknown> {
    if (market.symbolInfo) return pineSyminfo(market.symbolInfo);
    const symbol = market.symbol;
    const base = symbol.replace(/(USDT|USDC|USD|PERP|BUSD)$/i, '') || symbol;
    return {
        ticker: symbol,
        tickerid: symbol,
        main_tickerid: symbol,
        description: symbol,
        prefix: '',
        root: symbol,
        type: 'crypto',
        basecurrency: base,
        currency: 'USD',
        timezone: 'UTC',
        session: 'regular',
        mintick: 0.01,
        minmove: 1,
        pointvalue: 1,
        pricescale: 100,
    };
}

/**
 * The feed's symbol facts in Pine's `syminfo` vocabulary. Vela states a market without
 * volume data as the neutral fact `volume: false`; Pine names it `syminfo.volumetype ==
 * "n/a"`. A volumetype the feed sets itself wins. The host's object is never mutated:
 * a copy carries the mapped field.
 */
function pineSyminfo(info: Record<string, unknown>): Record<string, unknown> {
    const declared = typeof info.volumetype === 'string' && info.volumetype !== '';
    return info.volume === false && !declared ? { ...info, volumetype: 'n/a' } : info;
}

interface PineCtx {
    alerts?: RawAlert[];
    warnings?: RawWarning[];
    /** The klines the script ran on (see {@link toKlines}). */
    marketData?: RawKline[];
}
type RawKline = Partial<Record<string, number>>;
interface RawAlert {
    /** `alert` or `alertcondition`: the call it comes from. */
    type?: string;
    id?: unknown;
    message?: unknown;
    title?: string;
    time?: unknown;
    bar_index?: unknown;
    freq?: string;
}
interface RawWarning {
    message?: unknown;
    method?: string;
    bar?: unknown;
}

function defaultsOf(inputs: PreparedScript['inputs']): Record<string, InputValue> {
    const out: Record<string, InputValue> = {};
    for (const input of inputs) out[input.key] = input.defval;
    return out;
}

/** A number in plain digits: a very low price must not read `5e-7`. */
const plainNumber = (n: number | undefined): string | undefined => n?.toLocaleString('en-US', { useGrouping: false, maximumFractionDigits: 20 });

/**
 * Fill in the `{{ticker}}`, `{{close}}`, … of an `alertcondition()` message. PineTS hands the
 * message over as written: on TradingView it is the alert, not the script, that knows them.
 * `bar` is the one the alert went off on. A placeholder without a value here stays as it is.
 */
function fillPlaceholders(message: string, market: ExecutionMarket, bar: RawKline | undefined): string {
    const ticker = market.symbolInfo?.ticker;
    const values: Partial<Record<string, string>> = {
        ticker: typeof ticker === 'string' && ticker ? ticker : market.symbol.replace(/^[\w.]+:/, ''),
        interval: market.timeframe,
        open: plainNumber(bar?.open),
        high: plainNumber(bar?.high),
        low: plainNumber(bar?.low),
        close: plainNumber(bar?.close),
        volume: plainNumber(bar?.volume),
        time: bar?.openTime === undefined ? undefined : new Date(bar.openTime).toISOString().replace('.000Z', 'Z'),
    };
    return message.replace(/\{\{(\w+)\}\}/g, (placeholder, name: string) => (Object.hasOwn(values, name) ? values[name] : undefined) ?? placeholder);
}

/** `market` is the chart's, `klines` the bars the script ran on. */
export function mapAlert(a: RawAlert, market: ExecutionMarket, klines: readonly RawKline[] = []): EngineAlert {
    const message = String(a.message ?? '');
    return {
        id: String(a.id ?? ''),
        // Only `alertcondition()` has placeholders: the text of `alert()` is sent as the script built it.
        message: a.type === 'alertcondition' ? fillPlaceholders(message, market, klines.find((k) => k.openTime === a.time)) : message,
        title: a.title,
        time: Number(a.time ?? 0),
        barIndex: Number(a.bar_index ?? 0),
        freq: a.freq,
    };
}

export function mapWarning(w: RawWarning): EngineWarning {
    return { message: String(w.message ?? ''), method: w.method, bar: Number(w.bar ?? 0) };
}
