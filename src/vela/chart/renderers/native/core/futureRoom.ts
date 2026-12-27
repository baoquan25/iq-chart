import type { IndicatorModel } from '../../../core/model/indicator';

/**
 * How far an indicator draws PAST the newest bar, so the view can rest with enough
 * whitespace on the right to show it (projected paths, targets, displaced clouds).
 */

/** An anchor further out than this is a stand-in for "extend right", not content to reveal. */
const MAX_FUTURE_BARS = 200;
/** Space past the furthest anchor for the half of a centered label that overhangs it. */
const LABEL_OVERHANG_PX = 32;
/** The whitespace never takes more than this share of the chart's width. */
const MAX_WIDTH_SHARE = 0.5;

export interface FutureExtentDeps {
    barCount: number;
    /** Chart bar index of the model's own bar 0. */
    indexOffset: number;
    timeToLogical: (ms: number) => number;
}

/** Bars between the newest bar and the furthest thing `model` draws after it; 0 when nothing is. */
export function futureExtent(model: IndicatorModel, deps: FutureExtentDeps): number {
    const last = deps.barCount - 1;
    let max = 0;
    const reach = (xloc: 'bar_index' | 'bar_time', x: number): void => {
        const ahead = (xloc === 'bar_time' ? deps.timeToLogical(x) : x + deps.indexOffset) - last;
        if (ahead > max && ahead <= MAX_FUTURE_BARS) max = ahead;
    };
    for (const ln of model.lines ?? []) {
        if (ln.invisible) continue;
        reach(ln.xloc, ln.x1);
        reach(ln.xloc, ln.x2);
    }
    for (const bx of model.boxes ?? []) {
        reach(bx.xloc, bx.left);
        reach(bx.xloc, bx.right);
    }
    for (const lb of model.labels ?? []) reach(lb.xloc, lb.x);
    for (const pl of model.polylines ?? []) for (const p of pl.points) reach(p.xloc, p.x);
    for (const lf of model.linefills ?? []) {
        if (!lf.color) continue;
        for (const ln of [lf.line1, lf.line2]) {
            reach(ln.xloc, ln.x1);
            reach(ln.xloc, ln.x2);
        }
    }
    // A plot displaced to the right (`offset`) carries index-aligned points past the newest bar.
    for (const s of model.series) {
        if (s.visible === false || !('points' in s)) continue;
        for (let i = s.points.length - 1; i + deps.indexOffset > last; i -= 1) {
            if (s.points[i]?.value == null) continue;
            reach('bar_index', i);
            break;
        }
    }
    return max;
}

/** The resting right offset, in bars: the configured margin, widened to show `future` bars of drawings. */
export function restRightOffset(margin: number, future: number, pxPerBar: number, width: number): number {
    if (future <= 0 || pxPerBar <= 0 || width <= 0) return margin;
    const wanted = Math.ceil(future + LABEL_OVERHANG_PX / pxPerBar);
    return Math.max(margin, Math.min(wanted, Math.floor((width / pxPerBar) * MAX_WIDTH_SHARE)));
}
