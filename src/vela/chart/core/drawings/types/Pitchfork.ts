import type { DrawingPoint } from '../geometry';
import { PitchforkVariant } from './PitchforkVariant';

/** An Andrews' pitchfork: the median leaves from the pivot (p1) itself. */
export class Pitchfork extends PitchforkVariant {
    readonly type = 'pitchfork' as const;

    protected medianStart(p0: DrawingPoint): DrawingPoint {
        return p0;
    }

    protected override construction(): [] {
        return [];
    }
}
