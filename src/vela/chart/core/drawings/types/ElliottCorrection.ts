import { ElliottWave } from './ElliottWave';

/** Elliott corrective wave — the start and waves A–C. */
export class ElliottCorrection extends ElliottWave {
    readonly type = 'elliottcorrection' as const;

    protected waves(): readonly string[] {
        return ['A', 'B', 'C'];
    }
}
