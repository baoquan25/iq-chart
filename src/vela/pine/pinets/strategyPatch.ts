import { PineTS } from 'pinets';

/**
 * A strategy computes when a bar CLOSES, unless it declares `calc_on_every_tick = true`. PineTS
 * accepts that parameter but runs every script on every tick, so a strategy acted on the forming
 * bar: with `process_orders_on_close` an order appeared, moved with the price and vanished again
 * whenever its condition stopped holding before the close.
 *
 * Pine's broker does work on the forming bar: an order placed at a close fills on the next
 * bar's first tick, and a stop or a limit fills as soon as the price gets there. So the bar still
 * goes through PineTS's bar loop, orders included, and only the script itself is skipped. With
 * `calc_on_order_fills` the script also runs at each fill, as Pine specifies.
 *
 * To the script the chart then ends at the last closed bar: `barstate.islast`, `last_bar_index`
 * and `last_bar_time` point there, or a table drawn on the last bar would never show.
 *
 * Indicators keep running on every tick, but share the notion of a close: when a new bar arrives,
 * the one it follows is run a last time on its final prices, and that run is realtime and confirmed.
 * PineTS called it history, and dropped its alerts — every `alert.freq_once_per_bar_close` whose
 * bar had no tick between its close time and the next bar.
 *
 * The contexts PineTS opens for `request.security` run as before. Idempotent.
 */

/**
 * How long past its close time a bar with no successor is still taken as forming. The next bar
 * normally arrives within this time, bringing the final price of the one it follows; past it the
 * market has paused (end of a session, thin trading) and the bar is computed as it stands.
 */
export const BAR_CLOSE_GRACE_MS = 3000;

interface BarstateLike {
    setLive?(): void;
}
interface StrategyContext {
    idx: number;
    length: number;
    result: unknown;
    strategy?: { config?: { calc_on_every_tick?: unknown } };
    marketData?: { openTime?: number }[];
    /** Set by PineTS while it runs the script at an order fill (`calc_on_order_fills`). */
    _fillPointPrice?: number;
    pine: { barstate?: BarstateLike };
}
type Script = (context: StrategyContext) => unknown;

/** The private surfaces the patch relies on (verified against pinets 0.13.1). */
interface PatchablePineTS {
    _isSecondaryContext?: boolean;
    closeTime?: number[];
    _executeIterations?: (context: StrategyContext, script: Script, from: number, to: number) => Promise<void>;
}

interface Progress {
    /** Index of the forming bar; -1 when the last bar has closed. */
    forming: number;
    /** The first bar that was not closed when the run began: from there on bars are realtime. */
    realtimeFrom: number;
}

const waitsForClose = (context: StrategyContext): boolean => context.strategy != null && context.strategy.config?.calc_on_every_tick !== true;

/**
 * Tell realtime and confirmed bars by the run's progress, and make a strategy that waits for the
 * close see the last closed bar as the last one (getters: the script declares itself on bar 0).
 */
function redirectBarStates(context: StrategyContext, progress: Progress): void {
    const redirect = (target: object, name: string, applies: () => boolean, read: () => unknown): void => {
        const original = Object.getOwnPropertyDescriptor(target, name) ?? Object.getOwnPropertyDescriptor(Object.getPrototypeOf(target), name);
        if (!original?.get) return; // pinets reshaped — leave it alone
        Object.defineProperty(target, name, {
            configurable: true,
            enumerable: original.enumerable,
            get: () => (applies() ? read() : original.get!.call(target)),
        });
    };
    const beforeForming = (): boolean => waitsForClose(context) && progress.forming > 0 && context.idx < progress.forming;
    const hasSuccessor = (): boolean => context.idx < context.length - 1;
    const lastClosed = (): number => progress.forming - 1;
    const { barstate } = context.pine;
    if (barstate) {
        redirect(barstate, 'islast', beforeForming, () => context.idx === lastClosed());
        // Not by this machine's clock: past the close time, the final price may still be on its way.
        redirect(barstate, 'isconfirmed', () => true, () => context.idx !== progress.forming);
        redirect(barstate, 'isrealtime', hasSuccessor, () => context.idx >= progress.realtimeFrom);
        redirect(barstate, 'ishistory', hasSuccessor, () => context.idx < progress.realtimeFrom);
    }
    redirect(context.pine, 'last_bar_index', beforeForming, lastClosed);
    redirect(context.pine, 'last_bar_time', beforeForming, () => context.marketData?.[lastClosed()]?.openTime);
}

/** What a skipped execution returns: one empty value per result, as PineTS drops one per result on the next tick. */
function emptyResult(context: StrategyContext): unknown {
    const { result } = context;
    if (typeof result !== 'object' || result === null || Array.isArray(result)) return undefined;
    return Object.fromEntries(Object.keys(result).map((key) => [key, undefined]));
}

let patched = false;

export function ensurePineStrategyPatch(): void {
    if (patched) return;
    patched = true;
    const proto = PineTS.prototype as unknown as PatchablePineTS;
    // Deliberately unbound: the wrapper re-invokes it with the running instance as `this`.
    const execute = proto._executeIterations;
    if (typeof execute !== 'function') return; // pinets reshaped — leave it alone

    const runs = new WeakMap<StrategyContext, Progress>();
    proto._executeIterations = function (this: PatchablePineTS, context, script, from, to) {
        const last = context.length - 1;
        const closesAt = this.closeTime?.[last];
        if (this._isSecondaryContext || closesAt == null) return execute.call(this, context, script, from, to);

        const forming = closesAt + BAR_CLOSE_GRACE_MS > Date.now() ? last : -1;
        let progress = runs.get(context);
        if (progress) progress.forming = forming;
        else {
            progress = { forming, realtimeFrom: forming === -1 ? last + 1 : last };
            runs.set(context, progress);
            redirectBarStates(context, progress);
        }
        const atClose: Script = (ctx) => {
            const skip = ctx.idx === forming && waitsForClose(ctx) && ctx._fillPointPrice === undefined;
            return skip ? emptyResult(ctx) : script(ctx);
        };
        return execute.call(this, context, atClose, from, to);
    };
}
