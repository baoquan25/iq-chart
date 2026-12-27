import { msg } from '../../i18n/message';
import type { MessageLike } from '../../i18n/types';
import type { SerializedDrawing } from '../Drawing';
import type { SettingsSchema } from '../schema';
import { LINE_FIELDS, TEXT_FIELDS } from '../schema';
import { PatternDrawing } from './PatternDrawing';

/** The wave degrees, largest first. Each writes the same wave its own way. */
export type WaveDegree = 'grandSupercycle' | 'supercycle' | 'cycle' | 'primary' | 'intermediate' | 'minor' | 'minute' | 'minuette' | 'subminuette';

const DEGREE_OPTIONS: ReadonlyArray<{ value: WaveDegree; label: MessageLike }> = [
    { value: 'grandSupercycle', label: msg('drawing.elliott.grandSupercycle', 'Grand Supercycle') },
    { value: 'supercycle', label: msg('drawing.elliott.supercycle', 'Supercycle') },
    { value: 'cycle', label: msg('drawing.elliott.cycle', 'Cycle') },
    { value: 'primary', label: msg('drawing.elliott.primary', 'Primary') },
    { value: 'intermediate', label: msg('drawing.elliott.intermediate', 'Intermediate') },
    { value: 'minor', label: msg('drawing.elliott.minor', 'Minor') },
    { value: 'minute', label: msg('drawing.elliott.minute', 'Minute') },
    { value: 'minuette', label: msg('drawing.elliott.minuette', 'Minuette') },
    { value: 'subminuette', label: msg('drawing.elliott.subminuette', 'Subminuette') },
];

const ROMAN: Record<string, string> = { '1': 'I', '2': 'II', '3': 'III', '4': 'IV', '5': 'V' };

/** The notation of a degree: what surrounds the mark, and how the mark itself is written. */
const NOTATION: Record<WaveDegree, { wrap: readonly [string, string]; roman: boolean; lower: boolean }> = {
    grandSupercycle: { wrap: ['[', ']'], roman: true, lower: false },
    supercycle: { wrap: ['(', ')'], roman: true, lower: false },
    cycle: { wrap: ['', ''], roman: true, lower: false },
    primary: { wrap: ['((', '))'], roman: false, lower: false },
    intermediate: { wrap: ['(', ')'], roman: false, lower: false },
    minor: { wrap: ['', ''], roman: false, lower: false },
    minute: { wrap: ['((', '))'], roman: true, lower: true },
    minuette: { wrap: ['(', ')'], roman: true, lower: true },
    subminuette: { wrap: ['', ''], roman: true, lower: true },
};

/** A wave mark (`'3'`, `'B'`) written at a degree: `(3)`, `III`, `((iii))`. */
export function waveLabel(mark: string, degree: WaveDegree): string {
    const n = NOTATION[degree];
    const body = n.roman ? (ROMAN[mark] ?? mark) : mark;
    return `${n.wrap[0]}${n.lower ? body.toLowerCase() : body}${n.wrap[1]}`;
}

/**
 * An Elliott wave: a starting point (wave 0) and one point per wave, each marked in the notation
 * of the wave's degree. Drawings saved before the starting point existed have one point less, and
 * keep marking their first point as the first wave.
 */
export abstract class ElliottWave extends PatternDrawing {
    declare degree: WaveDegree;
    /** Draw the polyline (off: the marks alone). */
    declare showWave: boolean;
    /** Whether the first point is wave 0, not the first wave's end. */
    private readonly fromZero: boolean;

    constructor(init: Partial<SerializedDrawing> & { paneId: string }) {
        super(init);
        if (this.degree === undefined) this.degree = 'intermediate';
        if (this.showWave === undefined) this.showWave = true;
        const n = this.waves().length;
        this.fromZero = init.props?.fromZero === undefined ? this.anchors.length !== n : init.props.fromZero !== false;
    }

    /** The waves' marks, in order (`'1'`…`'5'`, `'A'`…`'C'`). */
    protected abstract waves(): readonly string[];

    vertexLabels(): readonly string[] {
        const marks = this.fromZero ? ['0', ...this.waves()] : this.waves();
        return marks.map((m) => waveLabel(m, this.degree));
    }

    override labelPlates(): boolean {
        return false;
    }

    override strokesBody(): boolean {
        return this.showWave;
    }

    override schema(): SettingsSchema {
        return {
            fields: [
                { path: 'degree', label: msg('drawing.elliott.degree', 'Degree'), kind: 'select', options: DEGREE_OPTIONS, group: 'behavior' },
                { path: 'showWave', label: msg('drawing.elliott.showWave', 'Show wave'), kind: 'boolean', group: 'line' },
                ...LINE_FIELDS,
                ...TEXT_FIELDS.filter((f) => f.path !== 'text.value'),
            ],
        };
    }

    protected override writeProps(): Record<string, unknown> {
        return { degree: this.degree, showWave: this.showWave, fromZero: this.fromZero };
    }

    protected override readProps(props: Record<string, unknown>): void {
        if (typeof props.degree === 'string' && props.degree in NOTATION) this.degree = props.degree as WaveDegree;
        if (typeof props.showWave === 'boolean') this.showWave = props.showWave;
    }
}
