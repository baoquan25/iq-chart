import { PatternDrawing, type RatioLink } from './PatternDrawing';

/** Harmonic XABCD pattern — 5 points, leg ratios + a tinted body (Gartley / Bat / Crab / …). */
export class XABCD extends PatternDrawing {
    readonly type = 'xabcd' as const;

    vertexLabels(): readonly string[] {
        return ['X', 'A', 'B', 'C', 'D'];
    }

    override legRatios(): boolean {
        return true;
    }

    override ratioLinks(): readonly RatioLink[] {
        const [x, a, , , d] = this.anchors;
        if (!x || !a || !d) return super.ratioLinks();
        const xa = Math.abs(a.price - x.price);
        return [...super.ratioLinks(), { from: 0, to: 4, value: xa < 1e-9 ? null : Math.abs(d.price - a.price) / xa, ok: null }];
    }

    override fillTriangles(): ReadonlyArray<readonly [number, number, number]> {
        return [
            [0, 1, 2],
            [2, 3, 4],
        ];
    }
}
