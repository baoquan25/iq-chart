import type { LineStats } from './StatLine';
import { TwoPointLine } from './TwoPointLine';

/** A trend-line segment whose readout (move, bars, distance, angle) is always on. */
export class InfoLine extends TwoPointLine {
    readonly type = 'infoline' as const;

    protected override defaultStats(): LineStats {
        return { price: true, bars: true, distance: true, angle: true, always: true, place: 'center' };
    }
}
