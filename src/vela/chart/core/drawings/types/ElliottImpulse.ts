import { ElliottWave } from './ElliottWave';

/** Elliott impulse wave — the start and waves 1–5. */
export class ElliottImpulse extends ElliottWave {
    readonly type = 'elliottimpulse' as const;

    protected waves(): readonly string[] {
        return ['1', '2', '3', '4', '5'];
    }
}
