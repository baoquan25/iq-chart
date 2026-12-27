import { PineTS } from 'pinets';

/**
 * Keeps one heavy script from stopping every other: all of a chart's scripts share a thread, and
 * PineTS runs a script over the whole history without ever letting go of it.
 *
 * As in Pine's own runtime, a script ends with an error when a loop takes too long on one bar, or when the
 * run as a whole does. In between it gives way after every {@link SLICE_MS} of work, so the other
 * scripts keep up with the market while it computes, and one that was stopped ends right there.
 *
 * PineTS counts iterations and gives up at 500,000 per loop. That missed nested loops, whose counts
 * stay low however long they take, and refused long loops that are fast. Its guard now reads a clock.
 */

/**
 * How long the loops of a script may take on one bar. Pine's own runtime allows 500 ms on its servers;
 * a browser is slower, and shares its machine with everything else.
 */
export const LOOP_LIMIT_MS = 2_000;
/** How long one run may compute, over all its bars. The time spent waiting for data is not counted. */
export const RUN_LIMIT_MS = 20_000;
/** The longest a run computes before it lets the thread do anything else. */
const SLICE_MS = 50;
/** Loop iterations between two looks at the clock. */
const CLOCK_EVERY = 64;
/** The most one step counts for: a longer one waited for data, or the machine slept through it. */
const LONGEST_STEP_MS = 250;

const NAME = 'TimeLimitError';

function timeLimitError(message: string): Error {
    return Object.assign(new Error(message), { name: NAME });
}

/** Whether a script was ended for taking too long: run again as it is, it would only do the same. */
export function isTimeLimit(e: unknown): boolean {
    return e instanceof Error && e.name === NAME;
}

/** What a run has used so far. The contexts of its `request.security` calls count towards it. */
interface Usage {
    run: number;
    bar: number;
    stopped: () => boolean;
}

/** By the provider a run reads from, which it shares with the contexts it opens. */
const usages = new WeakMap<object, Usage>();

/** End the run that reads from `provider` as soon as `stopped` says so. */
export function stopRunWhen(provider: object, stopped: () => boolean): void {
    usages.set(provider, { run: 0, bar: 0, stopped });
}

// Runs interleave bar by bar, so the time since the last step of ANY run belongs to the current one.
let lastStep = 0;
let sliceStart = 0;

function count(usage: Usage): void {
    const now = performance.now();
    const spent = Math.min(now - lastStep, LONGEST_STEP_MS);
    lastStep = now;
    usage.run += spent;
    usage.bar += spent;
    if (usage.run > RUN_LIMIT_MS) throw timeLimitError(`Script takes too long to execute (> ${RUN_LIMIT_MS / 1000} s)`);
}

let turns: MessageChannel | undefined;
const waiting: (() => void)[] = [];

/** Let the thread handle its messages and timers. Not a timer: those are held back in a hidden tab. */
function nextTurn(): Promise<void> {
    if (!turns) {
        turns = new MessageChannel();
        turns.port1.onmessage = () => waiting.shift()?.();
    }
    const { port2 } = turns;
    return new Promise((resolve) => {
        waiting.push(resolve);
        port2.postMessage(null);
    });
}

interface ScriptContext {
    __maxLoops: number;
    loopError: (message: string) => void;
}
type Script = (context: ScriptContext) => unknown;

/** The private surfaces the patch relies on (verified against pinets 0.13.1). */
interface PatchablePineTS {
    source?: unknown;
    _isSecondaryContext?: boolean;
    _executeIterations?: (context: ScriptContext, script: Script, from: number, to: number) => Promise<void>;
}

let patched = false;

/** Idempotent. */
export function ensurePineTimeLimitPatch(): void {
    if (patched) return;
    patched = true;
    const proto = PineTS.prototype as unknown as PatchablePineTS;
    // Deliberately unbound: the wrapper re-invokes it with the running instance as `this`.
    const execute = proto._executeIterations;
    if (typeof execute !== 'function') return; // pinets reshaped — leave it alone

    proto._executeIterations = function (this: PatchablePineTS, context, script, from, to) {
        const usage = usages.get(this.source as object);
        if (!usage) return execute.call(this, context, script, from, to);
        if (!this._isSecondaryContext) {
            usage.run = 0;
            sliceStart = performance.now();
        }

        // A loop calls `loopError` on every iteration past `__maxLoops`: with none allowed, on each one.
        let iterations = 0;
        context.__maxLoops = 0.5; // 0 would read as unset
        context.loopError = () => {
            iterations += 1;
            if (iterations % CLOCK_EVERY !== 0) return;
            count(usage);
            if (usage.bar > LOOP_LIMIT_MS) throw timeLimitError(`Loop is too long (> ${LOOP_LIMIT_MS} ms)`);
        };

        const timed: Script = async (ctx) => {
            usage.bar = 0;
            lastStep = performance.now();
            const result = await script(ctx);
            count(usage);
            if (lastStep - sliceStart > SLICE_MS) {
                await nextTurn();
                sliceStart = performance.now();
            }
            if (usage.stopped()) throw new Error('Stopped');
            return result;
        };
        return execute.call(this, context, timed, from, to);
    };
}
