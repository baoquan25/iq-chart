import { msg } from '../../i18n/message';
import type { MessageLike } from '../../i18n/types';
import { lineSegmentIntersection } from '../hittest';
import { PatternDrawing, type PatternGuides } from './PatternDrawing';

const LEFT_SHOULDER = msg('drawing.headshoulders.leftShoulderName', 'Left Shoulder');
const HEAD = msg('drawing.headshoulders.headName', 'Head');
const RIGHT_SHOULDER = msg('drawing.headshoulders.rightShoulderName', 'Right Shoulder');

type Px = readonly [number, number];

/**
 * Head & shoulders — 7 points (start, left shoulder, trough, head, trough, right shoulder, end).
 * The three peaks are named, the neckline runs through the two troughs, and what stands over the
 * neckline is tinted.
 */
export class HeadShoulders extends PatternDrawing {
    readonly type = 'headshoulders' as const;

    vertexLabels(): readonly MessageLike[] {
        return ['', LEFT_SHOULDER, '', HEAD, '', RIGHT_SHOULDER, ''];
    }

    override tinted(): boolean {
        return true;
    }

    override guides(pts: ReadonlyArray<Px>, width: number): PatternGuides | null {
        const a = pts[2];
        const b = pts[4];
        if (!a || !b || a[0] === b[0]) return null;
        const at = (x: number): number => a[1] + ((b[1] - a[1]) / (b[0] - a[0])) * (x - a[0]);
        const meets = (p: Px | undefined, q: Px | undefined): Px | null => (p && q ? lineSegmentIntersection(a[0], a[1], b[0], b[1], p[0], p[1], q[0], q[1]) : null);
        // The neckline ends where it meets the first and the last leg, or runs on to the edge.
        const left = meets(pts[0], pts[1]);
        const right = meets(pts[5], pts[6]);
        const from: Px = left ?? (a[0] < b[0] ? [0, at(0)] : [width, at(width)]);
        const to: Px = right ?? (a[0] < b[0] ? [width, at(width)] : [0, at(0)]);
        const fills: Px[][] = [[a, pts[3]!, b]];
        if (left) fills.push([left, pts[1]!, a]);
        if (right) fills.push([b, pts[5]!, right]);
        return { lines: [[from[0], from[1], to[0], to[1]]], fills };
    }
}
