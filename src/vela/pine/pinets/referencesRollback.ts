/**
 * Rolling back the CONTENT of Pine's reference types — arrays, maps, matrices, objects of a
 * user-defined `type` and drawings — between two executions of the forming bar.
 *
 * PineTS restores each variable to the value it had before the bar. For these types the value
 * is a reference, so what the discarded execution did to the content stays: a `var` array the
 * script pushes to on every bar gains one element on every live tick. Here the content of
 * everything the script's variables reach is copied with the snapshot and written back in
 * place: other variables, slices and objects may refer to the same collection.
 *
 * Drawings go with them. PineTS drops the ones the discarded execution created, but an older
 * one it moved or deleted stays so: with `if lines.size() > 5 => line.delete(lines.shift())`
 * the array would get its first line back, and the chart would not.
 *
 * What a `varip` variable reaches, and `varip` fields, survive a rollback by design. Tables
 * are left alone: scripts write their cells afresh on every execution.
 *
 * pinets does not export these classes, so they are told apart by shape (pinets 0.13.1). A
 * reshaped class is simply not recognised, and behaves as without this file.
 */

const VARIABLE_BAGS = ['const', 'var', 'let', 'params'] as const;

type Bag = Record<string, unknown>;
/** Where PineTS keeps variables: the context itself, or one function call's local context. */
export type VariableContainer = Partial<Record<(typeof VARIABLE_BAGS)[number], Bag>>;

interface SeriesLike {
    data: unknown[];
    varip?: boolean;
}
interface PineArray {
    array: unknown[];
}
interface PineMap {
    map: Map<unknown, unknown>;
}
interface PineMatrix {
    matrix: unknown[][];
}
interface PineObject {
    [field: string]: unknown;
    _udt?: { _definitionKeys?: string[] };
    _fieldValues(): Bag;
}

/** A line, label, box, linefill or polyline. */
interface Drawing {
    _createdAtBar: number;
    _deleted: boolean;
}
/** Holds the drawings of one kind, in a private list named after it (`_lines`, `_labels`, …). */
export type DrawingHelper = object;

interface SavedReferences {
    arrays: Map<PineArray, unknown[]>;
    maps: Map<PineMap, [unknown, unknown][]>;
    matrices: Map<PineMatrix, unknown[][]>;
    objects: Map<PineObject, { values: Bag; varip: ReadonlySet<string> }>;
    drawings: { helper: DrawingHelper; list: string; items: Drawing[] }[];
    drawingStates: Map<Drawing, Drawing>;
    /** The series that existed, by container and bag: any other one is the discarded run's. */
    known: Map<VariableContainer, Set<unknown>>;
}

const isObject = (value: unknown): value is Bag => typeof value === 'object' && value !== null;
const isSeries = (value: unknown): value is Bag & SeriesLike => isObject(value) && Array.isArray(value.data) && typeof value.offset === 'number';
const isPineArray = (value: Bag): value is Bag & PineArray => Array.isArray(value.array);
const isPineMap = (value: Bag): value is Bag & PineMap => value.map instanceof Map;
const isPineMatrix = (value: Bag): value is Bag & PineMatrix => Array.isArray(value.matrix);
const isPineObject = (value: Bag): value is PineObject => typeof value._fieldValues === 'function';
const isDrawing = (value: unknown): value is Bag & Drawing => isObject(value) && typeof value._createdAtBar === 'number' && typeof value._deleted === 'boolean';

const NO_FIELDS: ReadonlySet<string> = new Set();

/**
 * The `varip` fields of the script's types, by the type's field list (`"a,b,c"`). PineTS parses
 * the keyword and drops it, so it is read back from the source.
 */
export function varipFieldsOf(source: unknown): ReadonlyMap<string, ReadonlySet<string>> {
    const types = new Map<string, ReadonlySet<string>>();
    if (typeof source !== 'string' || !/^\s+varip\s/m.test(source)) return types;
    let fields: string[] | null = null;
    let varip = new Set<string>();
    const close = (): void => {
        if (fields && varip.size > 0) types.set(fields.join(','), varip);
        fields = null;
        varip = new Set();
    };
    for (const raw of source.split(/\r?\n/)) {
        const line = raw.replace(/\/\/.*$/, '').trimEnd();
        if (!line) continue;
        if (!/^\s/.test(line)) {
            close();
            if (/^(export\s+)?type\s+[^\s=]+(\s*=>)?$/.test(line)) fields = [];
            continue;
        }
        const name = fields && /([^\s=<>,]+)\s*(=|$)/.exec(line)?.[1];
        if (!fields || !name) continue;
        fields.push(name);
        if (/^\s+varip\s/.test(line)) varip.add(name);
    }
    close();
    return types;
}

/** Copy the content of everything the variables reach, and the state of every drawing. */
export function saveReferences(
    containers: readonly VariableContainer[],
    varipFields: ReadonlyMap<string, ReadonlySet<string>>,
    drawingHelpers: readonly DrawingHelper[] = [],
): SavedReferences {
    const saved: SavedReferences = {
        arrays: new Map(),
        maps: new Map(),
        matrices: new Map(),
        objects: new Map(),
        drawings: [],
        drawingStates: new Map(),
        known: new Map(),
    };
    const seen = new Set<unknown>();

    /** Visit all that `root` reaches; with `keep`, only mark it as not to be rolled back. */
    const visit = (root: unknown, keep: boolean): void => {
        const queue: unknown[] = [root];
        const enqueue = (values: Iterable<unknown>): void => {
            for (const value of values) if (isObject(value) && !seen.has(value)) queue.push(value);
        };
        while (queue.length > 0) {
            const value = queue.pop();
            if (!isObject(value) || seen.has(value)) continue;
            seen.add(value);
            if (Array.isArray(value)) {
                enqueue(value); // a tuple: not a Pine value itself, but it may hold some
            } else if (isPineArray(value)) {
                if (!keep) saved.arrays.set(value, Array.from(value.array));
                enqueue(value.array);
            } else if (isPineMap(value)) {
                if (!keep) saved.maps.set(value, [...value.map]);
                enqueue(value.map.values());
            } else if (isPineMatrix(value)) {
                if (!keep) saved.matrices.set(value, value.matrix.map((row) => row.slice()));
                for (const row of value.matrix) enqueue(row);
            } else if (isPineObject(value)) {
                const varip = varipFields.get(value._udt?._definitionKeys?.join(',') ?? '') ?? NO_FIELDS;
                const values = value._fieldValues();
                for (const field of varip) delete values[field];
                if (!keep) saved.objects.set(value, { values, varip });
                enqueue(Object.values(values));
            }
        }
    };

    const last: { value: unknown; varip: boolean }[] = [];
    for (const container of containers) {
        const known = new Set<unknown>();
        saved.known.set(container, known);
        for (const bag of VARIABLE_BAGS) {
            for (const series of Object.values(container[bag] ?? {})) {
                if (!isSeries(series)) continue;
                known.add(series);
                last.push({ value: series.data[series.data.length - 1], varip: series.varip === true });
            }
        }
    }
    // `varip` first: another variable (a function's parameter, say) may name the same array.
    for (const { value, varip } of last) if (varip) visit(value, true);
    for (const helper of drawingHelpers) {
        for (const [list, items] of Object.entries(helper)) {
            if (!Array.isArray(items) || items.length === 0 || !items.every(isDrawing)) continue;
            saved.drawings.push({ helper, list, items: items.slice() });
            for (const item of items) if (!seen.has(item)) saved.drawingStates.set(item, { ...item });
        }
    }
    for (const { value, varip } of last) if (!varip) visit(value, false);
    return saved;
}

/** Write the saved content back. The copy stays intact: every tick of a bar restores the same one. */
export function restoreReferences(containers: readonly VariableContainer[], saved: SavedReferences): void {
    // A variable first met in the discarded execution (inside an `if`, or a function called for
    // the first time) starts over, or its `var` initialisation would not run again.
    for (const container of containers) {
        const known = saved.known.get(container);
        for (const bag of VARIABLE_BAGS) {
            const variables = container[bag];
            if (!variables) continue;
            for (const [name, series] of Object.entries(variables)) {
                if (isSeries(series) && !series.varip && !known?.has(series)) delete variables[name];
            }
        }
    }

    // `array.slice()` is a window onto its parent, and resizing one inserts into or removes from
    // the parent. So sizes go first: by the second pass a window has its size back, and only the
    // parent's own content is left to write.
    for (const [target, items] of saved.arrays) {
        if (target.array.length !== items.length) target.array.length = items.length;
    }
    for (const [target, items] of saved.arrays) {
        const array = target.array;
        if (array.length !== items.length) array.length = items.length;
        for (let i = 0; i < items.length; i++) {
            if (!Object.is(array[i], items[i]) || !(i in array)) array[i] = items[i];
        }
    }
    for (const [target, entries] of saved.maps) {
        target.map.clear();
        for (const [key, value] of entries) target.map.set(key, value);
    }
    for (const [target, rows] of saved.matrices) target.matrix = rows.map((row) => row.slice());
    for (const [target, { values, varip }] of saved.objects) {
        // A field that was na is absent from `values`.
        for (const field of Object.keys(target._fieldValues())) if (!(field in values) && !varip.has(field)) delete target[field];
        Object.assign(target, values);
    }
    // PineTS then drops the deleted drawings from these lists, along with the discarded ones.
    for (const [target, state] of saved.drawingStates) Object.assign(target, state);
    for (const { helper, list, items } of saved.drawings) (helper as Bag)[list] = items.slice();
}

export type { SavedReferences };
