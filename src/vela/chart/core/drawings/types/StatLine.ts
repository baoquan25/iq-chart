import { msg } from '../../i18n/message';
import { Drawing, type SerializedDrawing } from '../Drawing';
import type { SettingsField } from '../schema';

/** What a line's readout box says, and where it stands. */
export interface LineStats {
    /** The move: price, percent, ticks (or pips). */
    price: boolean;
    /** The bars and the time it spans. */
    bars: boolean;
    /** Its length on screen. */
    distance: boolean;
    /** Its inclination on screen. */
    angle: boolean;
    /** Shown all the time; off, only while the line is pointed at or selected. */
    always: boolean;
    place: 'left' | 'center' | 'right';
}

/**
 * Shared base of the straight two-point lines (trend line, ray, arrow, …): the readout box beside
 * the line, the mark at its middle, and the price tags at its ends — all optional.
 */
export abstract class StatLine extends Drawing {
    declare stats: LineStats;
    /** Mark the middle of the line. */
    declare midpoint: boolean;
    /** Tag both ends with their price. */
    declare priceTags: boolean;

    constructor(init: Partial<SerializedDrawing> & { paneId: string }) {
        super(init);
        this.stats = { ...this.defaultStats(), ...this.stats };
        this.midpoint ??= false;
        this.priceTags ??= false;
    }

    protected defaultStats(): LineStats {
        return { price: false, bars: false, distance: false, angle: false, always: false, place: 'right' };
    }

    protected override writeProps(): Record<string, unknown> | undefined {
        return { stats: { ...this.stats }, midpoint: this.midpoint, priceTags: this.priceTags };
    }

    protected override readProps(props: Record<string, unknown>): void {
        const s = props.stats as Partial<LineStats> | undefined;
        if (s && typeof s === 'object') {
            const next = { ...this.defaultStats(), ...this.stats };
            for (const key of ['price', 'bars', 'distance', 'angle', 'always'] as const) if (typeof s[key] === 'boolean') next[key] = s[key];
            if (s.place === 'left' || s.place === 'center' || s.place === 'right') next.place = s.place;
            this.stats = next;
        }
        if (typeof props.midpoint === 'boolean') this.midpoint = props.midpoint;
        if (typeof props.priceTags === 'boolean') this.priceTags = props.priceTags;
    }
}

/** The settings of {@link StatLine}'s extras. */
export const STAT_FIELDS: SettingsField[] = [
    { path: 'midpoint', label: msg('drawing.stats.midpoint', 'Middle point'), kind: 'boolean', group: 'behavior' },
    { path: 'priceTags', label: msg('drawing.stats.priceTags', 'Prices at the ends'), kind: 'boolean', group: 'behavior' },
    { path: 'stats.price', label: msg('drawing.stats.price', 'Price range'), kind: 'boolean', group: 'behavior' },
    { path: 'stats.bars', label: msg('drawing.stats.bars', 'Bars range'), kind: 'boolean', group: 'behavior' },
    { path: 'stats.distance', label: msg('drawing.stats.distance', 'Distance'), kind: 'boolean', group: 'behavior' },
    { path: 'stats.angle', label: msg('drawing.stats.angle', 'Angle'), kind: 'boolean', group: 'behavior' },
    {
        path: 'stats.place',
        label: msg('drawing.stats.place', 'Stats position'),
        kind: 'select',
        options: [
            { value: 'left', label: msg('drawing.stats.place.left', 'Left') },
            { value: 'center', label: msg('drawing.stats.place.center', 'Center') },
            { value: 'right', label: msg('drawing.stats.place.right', 'Right') },
        ],
        group: 'behavior',
    },
    { path: 'stats.always', label: msg('drawing.stats.always', 'Always show stats'), kind: 'boolean', group: 'behavior' },
];
