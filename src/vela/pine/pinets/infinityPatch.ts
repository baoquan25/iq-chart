import { Context } from 'pinets';

/**
 * In Pine a non-zero number divided by zero is infinite, and the built-ins treat an infinite
 * input exactly like `na`: the bar has no value and the next ones are computed without it.
 * PineTS only skips `NaN`. An infinity enters the running sums of `ta.sma`, `ta.ema`, `ta.rsi`,
 * `math.sum`, … and never leaves them, so every later bar is `NaN` and the plot is empty. A
 * script dividing by a deviation that is 0 on its first bars loses its whole history that way.
 *
 * Until pinets does the same, hand these functions a view of their source series that reads
 * ±Infinity as `NaN`. The series itself is untouched: the script still sees its infinities.
 * Idempotent, applies to main and secondary contexts alike, and changes nothing for a series
 * without infinities.
 */

/**
 * Functions of `ta` left alone: they compare or look up values without accumulating them, so an
 * infinity does not outlive its bar. `param` is no built-in: PineTS wraps call arguments with it.
 */
const UNTOUCHED = new Set(['param', 'cross', 'crossover', 'crossunder', 'rising', 'falling', 'barssince', 'valuewhen', 'pivothigh', 'pivotlow']);

interface SeriesLike {
    data: unknown[];
    offset: number;
    beforeStart: unknown;
    get(index: number): unknown;
}
type SeriesClass = new (data: unknown[], offset?: number) => SeriesLike;
type Namespace = Record<string, unknown>;

/** The private surfaces the patch relies on (verified against pinets 0.13.1). */
interface PatchableContext {
    pine: { ta?: Namespace; math?: Namespace };
    data?: { close?: unknown };
    bindContextObject(target: unknown, names: string[], ns?: string): void;
}

const finite = (value: unknown): unknown => (value === Infinity || value === -Infinity ? NaN : value);

/** Wraps a built-in so that it reads the infinities of its arguments as `na`. */
function finiteArgs(Series: SeriesClass): (fn: (...args: unknown[]) => unknown) => (...args: unknown[]) => unknown {
    class FiniteSeries extends Series {
        override get(index: number): unknown {
            return finite(super.get(index));
        }
    }
    const view = (arg: unknown): unknown => {
        if (!(arg instanceof Series)) return finite(arg);
        if (arg instanceof FiniteSeries) return arg; // one built-in calling another
        const out = new FiniteSeries(arg.data, arg.offset);
        out.beforeStart = arg.beforeStart;
        return out;
    };
    return (fn) =>
        (...args) =>
            fn(...args.map(view));
}

let patched = false;

export function ensurePineInfinityPatch(): void {
    if (patched) return;
    patched = true;
    const proto = Context.prototype as unknown as PatchableContext;
    // Deliberately unbound: the wrapper re-invokes it with the constructing context as `this`.
    const orig = proto.bindContextObject;
    if (typeof orig !== 'function') return; // pinets reshaped — leave it alone

    // Called several times while a context is constructed, always after `ta` and `math` exist.
    const done = new WeakSet<object>();
    proto.bindContextObject = function (this: PatchableContext, target, names, ns) {
        orig.call(this, target, names, ns);
        if (done.has(this)) return;
        done.add(this);
        const { ta, math } = this.pine;
        const close = this.data?.close;
        if (!ta || !math || typeof close !== 'object' || close === null) return; // pinets reshaped — leave it alone
        const wrap = finiteArgs(close.constructor as SeriesClass);
        const patch = (namespace: Namespace, name: string): void => {
            const fn = namespace[name];
            if (typeof fn === 'function') namespace[name] = wrap(fn as (...args: unknown[]) => unknown);
        };
        for (const name of Object.keys(ta)) if (!UNTOUCHED.has(name)) patch(ta, name);
        patch(math, 'sum');
    };
}
