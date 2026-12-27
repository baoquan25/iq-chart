import { PineTS } from 'pinets';
import { restoreReferences, saveReferences, varipFieldsOf, type DrawingHelper, type SavedReferences, type VariableContainer } from './referencesRollback';

/**
 * PineTS re-executes the forming bar on every live tick, after rolling its variables back to
 * a snapshot taken before that bar (`_snapshotVarState` / `_restoreVarState`). The rollback
 * covers `Series` values only, while call arguments (`request.param`, `ta.param`, …) are kept
 * in PLAIN arrays under `context.params`: one entry per bar, plus one more on every tick.
 *
 * The first consequence is a frozen `request.security`: it reads its expression by BAR index
 * (`secContext.params[name][barIdx]`), but the fresh values land past that index, so a live
 * chart keeps the value of the first run until the script restarts. Arguments read with a
 * history offset are off the same way, counting back through ticks instead of bars.
 *
 * Until pinets rolls these arrays back itself, record their length and last value with each
 * snapshot and restore both. An array the snapshot does not know was created by the discarded
 * execution, so it goes away. Idempotent, applies to main and secondary contexts alike, and
 * does nothing the day pinets keeps these values in a `Series`.
 *
 * The same two hooks roll back the content of arrays, maps, matrices, objects and drawings,
 * which a `Series` only refers to — see `referencesRollback.ts`.
 */

type ParamBag = Record<string, unknown>;
interface ParamContainer extends VariableContainer {
    params?: ParamBag;
}
interface RollbackContext extends ParamContainer {
    lctx?: Map<unknown, ParamContainer>;
    /** The script's Pine source. */
    pineTSCode?: unknown;
    _drawingHelpers?: DrawingHelper[];
}
type SavedArrays = Map<string, { len: number; last: unknown }>;
type SavedContainers = Map<ParamContainer, SavedArrays>;
interface SavedState {
    params: SavedContainers;
    references: SavedReferences;
}

/** The private surfaces the patch relies on (verified against pinets 0.13.1). */
interface PatchablePineTS {
    _snapshotVarState?: (context: RollbackContext) => object;
    _restoreVarState?: (context: RollbackContext, snapshot: object | null | undefined) => void;
}

function containersOf(context: RollbackContext): ParamContainer[] {
    const out: ParamContainer[] = [context];
    context.lctx?.forEach((local) => out.push(local));
    return out;
}

function saveArrays(context: RollbackContext): SavedContainers {
    const saved: SavedContainers = new Map();
    for (const container of containersOf(context)) {
        const arrays: SavedArrays = new Map();
        for (const [name, value] of Object.entries(container.params ?? {})) {
            if (Array.isArray(value)) arrays.set(name, { len: value.length, last: value[value.length - 1] });
        }
        saved.set(container, arrays);
    }
    return saved;
}

function restoreArrays(context: RollbackContext, saved: SavedContainers): void {
    for (const container of containersOf(context)) {
        const arrays = saved.get(container);
        const params = container.params;
        if (!arrays || !params) continue;
        for (const [name, value] of Object.entries(params)) {
            if (!Array.isArray(value)) continue;
            const before = arrays.get(name);
            if (!before) {
                delete params[name];
                continue;
            }
            if (value.length > before.len) value.length = before.len;
            if (before.len > 0) value[before.len - 1] = before.last;
        }
    }
}

let patched = false;

export function ensurePineParamsPatch(): void {
    if (patched) return;
    patched = true;
    const proto = PineTS.prototype as unknown as PatchablePineTS;
    // Deliberately unbound: the wrappers re-invoke them with the running instance as `this`.
    const snapshotVars = proto._snapshotVarState;
    const restoreVars = proto._restoreVarState;
    if (typeof snapshotVars !== 'function' || typeof restoreVars !== 'function') return; // pinets reshaped — leave it alone

    const savedBySnapshot = new WeakMap<object, SavedState>();
    const varipFields = new WeakMap<RollbackContext, ReturnType<typeof varipFieldsOf>>();
    proto._snapshotVarState = function (this: PatchablePineTS, context) {
        const snapshot = snapshotVars.call(this, context);
        let fields = varipFields.get(context);
        if (!fields) varipFields.set(context, (fields = varipFieldsOf(context.pineTSCode)));
        savedBySnapshot.set(snapshot, {
            params: saveArrays(context),
            references: saveReferences(containersOf(context), fields, context._drawingHelpers),
        });
        return snapshot;
    };
    proto._restoreVarState = function (this: PatchablePineTS, context, snapshot) {
        restoreVars.call(this, context, snapshot);
        const saved = snapshot ? savedBySnapshot.get(snapshot) : undefined;
        if (!saved) return;
        restoreArrays(context, saved.params);
        restoreReferences(containersOf(context), saved.references);
    };
}
