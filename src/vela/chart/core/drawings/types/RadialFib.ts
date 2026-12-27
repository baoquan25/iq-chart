import type { Projector } from '../geometry';
import { FibRatios, type FibEntryLine } from './FibRatios';
import { distToSegment } from '../hittest';

/** Center + base pixel radius + the arc sweep [a0, a1] shared by every concentric-ring fib tool. */
export interface RadialGeom {
    cx: number;
    cy: number;
    R0: number;
    a0: number;
    a1: number;
    /** The vertical base radius where the rings are ellipses; absent = `R0`, round ones. */
    Ry?: number;
    /** The angle the ratio labels stand at; absent = the middle of the sweep. */
    labelAngle?: number;
}

/** True if a cursor angle falls within the arc sweep [a0, a1] (a0 ≤ a1, going clockwise on canvas). */
export function angleInSweep(ang: number, a0: number, a1: number): boolean {
    if (a1 - a0 >= Math.PI * 2 - 1e-3) return true; // full circle
    let d = ang - a0;
    const TWO_PI = Math.PI * 2;
    while (d < 0) d += TWO_PI;
    while (d >= TWO_PI) d -= TWO_PI;
    return d <= a1 - a0 + 1e-6;
}

/**
 * Shared base for the concentric-ring Fibonacci tools (circles, arcs, wedge). Each is the
 * Circle-style hybrid: a data-anchored center with PIXEL-space radii (`R0 · ratio`). Subclasses
 * supply {@link radial} (center + base radius + angular sweep); the painter draws each enabled
 * level as an arc of radius `R0·ratio` from `a0` to `a1`, and tints the ring between it and the
 * next smaller one.
 */
export abstract class RadialFib extends FibRatios {
    /** Center, base pixel radius, and the arc sweep — null until enough anchors are placed. */
    abstract radial(proj: Projector): RadialGeom | null;

    // Ring tools hit-test by radius, not line segments → entryLines is unused (the painter dispatches
    // them to the arc branch). Satisfy the abstract with an empty set.
    entryLines(_proj: Projector): FibEntryLine[] | null {
        return [];
    }

    override hitTest(px: number, py: number, proj: Projector, tol: number): boolean {
        const g = this.radial(proj);
        if (g) {
            const ry = g.Ry ?? g.R0;
            if (g.R0 < 1 || ry < 1) return false;
            // Distance in units of the base radius, so a ring of ratio r sits at r.
            const k = Math.hypot((px - g.cx) / g.R0, (py - g.cy) / ry);
            const ang = Math.atan2((py - g.cy) / ry, (px - g.cx) / g.R0);
            if (angleInSweep(ang, g.a0, g.a1)) {
                for (const lv of this.levels) {
                    if (lv.enabled && Math.abs(k - lv.ratio) * Math.min(g.R0, ry) <= tol) return true;
                }
            }
        }
        return this.guides(proj).some((b) => distToSegment(px, py, b.x1, b.y1, b.x2, b.y2) <= tol);
    }

    priceRange(): { min: number; max: number } | null {
        if (this.anchors.length === 0) return null;
        const ps = this.anchors.map((a) => a.price);
        return { min: Math.min(...ps), max: Math.max(...ps) };
    }
}
