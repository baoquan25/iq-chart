/**
 * How a line crosses the bars that have no value: it breaks there, or — with the style's
 * `connectGaps` — runs straight on to the next value. Shared by both geometry backends so
 * canvas2d and WebGL2 join the same points. Bar indexes are chart indexes; `off` is the
 * chart index of the series' first point.
 */
import type { LineLikeSeries, SeriesPoint } from '../../../core/model/series';

const hasValue = (p: SeriesPoint | undefined): boolean => p !== undefined && p.value !== null;

/** The nearest bar with a value, from bar `i` on in direction `dir`; null when there is none. */
function valuedBar(points: readonly SeriesPoint[], i: number, dir: 1 | -1, off: number): number | null {
    let k = i - off;
    if (dir === -1) k = Math.min(k, points.length - 1);
    else k = Math.max(k, 0);
    for (; k >= 0 && k < points.length; k += dir) if (hasValue(points[k])) return k + off;
    return null;
}

/**
 * Visit the segments of a line that touch bars `i0..i1`, left to right, as the pair of bars
 * each one joins. A joined gap yields one segment however wide it is, so either end may lie
 * outside the range.
 */
export function forEachSegment(s: LineLikeSeries, i0: number, i1: number, off: number, visit: (from: number, to: number) => void): void {
    const first = Math.max(1, i0 - 1);
    if (s.style.connectGaps !== true) {
        for (let i = first; i <= i1; i += 1) if (hasValue(s.points[i - off]) && hasValue(s.points[i - 1 - off])) visit(i - 1, i);
        return;
    }
    let from = valuedBar(s.points, first - 1, -1, off);
    let to = valuedBar(s.points, first, 1, off);
    while (to !== null && (from === null || from < i1)) {
        if (from !== null) visit(from, to);
        from = to;
        to = valuedBar(s.points, to + 1, 1, off);
    }
}

/** Where a line with `connectGaps` crosses the empty bar `i` (in `yOf` units); null outside its values. */
export function bridgedY(s: LineLikeSeries, i: number, off: number, yOf: (value: number) => number): number | null {
    if (s.style.connectGaps !== true) return null;
    const from = valuedBar(s.points, i, -1, off);
    const to = valuedBar(s.points, i, 1, off);
    if (from === null || to === null) return null;
    const a = yOf(s.points[from - off]!.value!);
    if (from === to) return a;
    const b = yOf(s.points[to - off]!.value!);
    return a + ((b - a) * (i - from)) / (to - from);
}
