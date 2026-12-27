/** The pixel frame of a chord: its middle, its length, and the unit normal to it. */
export interface Chord {
    mx: number;
    my: number;
    nx: number;
    ny: number;
    len: number;
}

type Px = readonly [number, number];

/** The frame of the chord `a`→`b`, or null when the two points are the same pixel. */
export function chordOf(a: Px, b: Px): Chord | null {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy);
    if (len < 1e-6) return null;
    return { mx: (a[0] + b[0]) / 2, my: (a[1] + b[1]) / 2, nx: -dy / len, ny: dx / len, len };
}

/** How far `p` stands from the chord, signed along its normal. */
export function heightOver(c: Chord, p: Px): number {
    return (p[0] - c.mx) * c.nx + (p[1] - c.my) * c.ny;
}

/** The point on the chord's perpendicular bisector at that height. */
export function aboveMiddle(c: Chord, height: number): [number, number] {
    return [c.mx + c.nx * height, c.my + c.ny * height];
}
