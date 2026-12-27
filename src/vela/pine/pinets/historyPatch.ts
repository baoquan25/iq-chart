import { Indicator } from 'pinets';

/**
 * PineTS lowers a history read twice when it is a call argument inside a lazy branch
 * (`?:`, `and`, `or`) of a function's RETURN expression. For
 * `f(int off) => a > 0 ? nz(volume[off]) : na` it emits
 *
 *     $.param($.get(volume, 0), $.get($.get(off, 0), 0), $$.id + $.get('p9', 0))
 *
 * instead of `$.param(volume, $.get(off, 0), $$.id + 'p9')`: the series is collapsed to
 * the current bar's value, so `[off]` counts back through the function's previous CALLS
 * rather than through bars. The two agree only when the function runs on every bar; called
 * from an `if`, the read is `na` or a stale value.
 *
 * Until pinets fixes its return-statement walker, unwrap the series in the transpiled code
 * as each Indicator prepares it. The wrapped param name (`$.get('p9', 0)`) is the signature
 * of the double lowering and appears in no correct output, so nothing else is touched and
 * the patch steps aside the day pinets stops emitting it.
 */

const PARAM_OF_VALUE = /\.param\(\$\.get\(([\w$.]+), 0\), /g;
const WRAPPED_NAME = /\$\.get\('p\d+', 0\)$/;

/** The top-level arguments from `start` to the call's closing parenthesis, or null when unbalanced. */
function readArgs(code: string, start: number): string[] | null {
    const args: string[] = [];
    let depth = 0;
    let from = start;
    for (let i = start; i < code.length; i += 1) {
        const ch = code[i]!;
        if (ch === '"' || ch === "'" || ch === '`') {
            for (i += 1; i < code.length && code[i] !== ch; i += 1) if (code[i] === '\\') i += 1;
        } else if (ch === '(' || ch === '[' || ch === '{') {
            depth += 1;
        } else if (ch === ')' || ch === ']' || ch === '}') {
            if (depth === 0) {
                args.push(code.slice(from, i).trim());
                return args;
            }
            depth -= 1;
        } else if (ch === ',' && depth === 0) {
            args.push(code.slice(from, i).trim());
            from = i + 1;
        }
    }
    return null;
}

/** Transpiled code with every doubly lowered history read pointing at its series again. */
export function unwrapHistoryReads(code: string): string {
    return code.replace(PARAM_OF_VALUE, (match: string, series: string, at: number) => {
        const args = readArgs(code, at + match.length); // [offset, name]
        if (args?.length !== 2 || args[0] === 'undefined' || !WRAPPED_NAME.test(args[1]!)) return match;
        return `.param(${series}, `;
    });
}

/** What PineTS stashes on a transpiled function (verified against pinets 0.13.x). */
type TranspiledFn = ((...args: unknown[]) => unknown) & { _ltfSlices?: Record<string, TranspiledFn> };

function repaired(fn: TranspiledFn): TranspiledFn {
    const code = fn.toString();
    const fixed = unwrapHistoryReads(code);
    // Same construction as PineTS's own: the code is already verified, only unwrapped here.
    const out = fixed === code ? fn : Object.assign(new Function(`return (${fixed});`)() as TranspiledFn, fn);
    // In place: the prepared script holds this same slices object under its own key.
    const slices = fn._ltfSlices;
    if (slices) for (const [id, slice] of Object.entries(slices)) slices[id] = repaired(slice);
    return out;
}

let patched = false;

export function ensurePineHistoryPatch(): void {
    if (patched) return;
    patched = true;
    const proto = Indicator.prototype as unknown as { prepare?: (...args: unknown[]) => { fn: TranspiledFn } };
    // Deliberately unbound: re-invoked below with the preparing Indicator as `this`.
    const orig = proto.prepare;
    if (typeof orig !== 'function') return; // pinets reshaped — leave it alone
    const done = new WeakSet<object>(); // prepare() hands back one cached object per transpile
    proto.prepare = function (...args: unknown[]): { fn: TranspiledFn } {
        const prepared = orig.apply(this, args);
        if (typeof prepared?.fn === 'function' && !done.has(prepared)) {
            prepared.fn = repaired(prepared.fn);
            done.add(prepared);
        }
        return prepared;
    };
}
