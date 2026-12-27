import type { SerializedDrawing } from '../Drawing';
import { ElliottWave } from './ElliottWave';
import { PatternDrawing, type PatternGuides, type RatioLink } from './PatternDrawing';

/** Elliott triangle wave — the start and waves A–E. */
export class ElliottTriangle extends ElliottWave {
    readonly type = 'elliotttriangle' as const;
    protected waves(): readonly string[] {
        return ['A', 'B', 'C', 'D', 'E'];
    }
}

/** Elliott double combination — the start and waves W, X, Y. */
export class ElliottDoubleCombo extends ElliottWave {
    readonly type = 'elliottdoublecombo' as const;
    protected waves(): readonly string[] {
        return ['W', 'X', 'Y'];
    }
}

/** Elliott triple combination — the start and waves W, X, Y, X, Z. */
export class ElliottTripleCombo extends ElliottWave {
    readonly type = 'elliotttriplecombo' as const;
    protected waves(): readonly string[] {
        return ['W', 'X', 'Y', 'X', 'Z'];
    }
}

/** The point count of a three-drives drawing saved before the pattern closed with a last leg. */
const OPEN_DRIVES = 6;

/** Three drives — seven points; the line through the drives carries how each one answers the last. */
export class ThreeDrives extends PatternDrawing {
    readonly type = 'threedrives' as const;
    private readonly count: number;

    constructor(init: Partial<SerializedDrawing> & { paneId: string }) {
        super(init);
        this.count = init.props?.count === OPEN_DRIVES || (init.props?.count === undefined && this.anchors.length === OPEN_DRIVES) ? OPEN_DRIVES : OPEN_DRIVES + 1;
    }

    vertexLabels(): readonly string[] {
        return Array.from({ length: this.count }, () => '');
    }

    override ratioLinks(): readonly RatioLink[] {
        return [
            { from: 1, to: 3, value: this.ratioAt(3), ok: null },
            { from: 3, to: 5, value: this.ratioAt(5), ok: null },
        ];
    }

    protected override writeProps(): Record<string, unknown> {
        return { count: this.count };
    }
}

/**
 * Triangle pattern — four points A–D. The line through A and C and the one through B and D are the
 * triangle's sides: they run to where they meet, and the area between them is tinted.
 */
export class TrianglePattern extends PatternDrawing {
    readonly type = 'trianglepattern' as const;

    vertexLabels(): readonly string[] {
        return ['A', 'B', 'C', 'D'];
    }

    override tinted(): boolean {
        return true;
    }

    override guides(pts: ReadonlyArray<readonly [number, number]>): PatternGuides | null {
        const [a, b, c, d] = pts;
        if (!a || !b || !c || !d || a[0] === c[0] || b[0] === d[0]) return null;
        const lower = (x: number): number => a[1] + ((c[1] - a[1]) / (c[0] - a[0])) * (x - a[0]);
        const upper = (x: number): number => b[1] + ((d[1] - b[1]) / (d[0] - b[0])) * (x - b[0]);
        const xs = pts.map((p) => p[0]);
        let from = Math.min(...xs);
        let to = Math.max(...xs);
        // The sides meet where the gap between them closes; it changes evenly along x.
        const gap = lower(from) - upper(from);
        const change = (lower(to) - upper(to) - gap) / (to - from);
        const meet = Math.abs(change) < 1e-9 ? null : from - gap / change;
        if (meet !== null && meet < from) from = meet;
        else if (meet !== null && meet > to) to = meet;
        return {
            lines: [
                [from, lower(from), to, lower(to)],
                [from, upper(from), to, upper(to)],
            ],
            fills: [[[from, lower(from)], [to, lower(to)], [to, upper(to)], [from, upper(from)]]],
        };
    }
}
