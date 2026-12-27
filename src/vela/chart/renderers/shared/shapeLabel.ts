import type { Drawing, Projector } from '../../core/drawings';

/** Shapes that offer to be written in: selected and still blank, they show "+ Add text". */
const INVITES: ReadonlySet<string> = new Set(['box', 'circle', 'ellipse']);
/** Shapes whose label sits in their middle, and the handles that middle is taken from. */
const CENTERED: ReadonlyMap<string, readonly number[]> = new Map([
    ['box', [0, 1]],
    ['ellipse', [0, 1]],
    ['rotatedrect', [0, 1]],
    ['triangle', [0, 1, 2]],
]);

/** Half the size of the "+ Add text" invitation, and the smallest shape that has room for it. */
export const INVITE = { hw: 38, hh: 10, minW: 84, minH: 26 };

/** The middle of a shape, where its label is centered; null for types labelled elsewhere. */
export function shapeLabelCenter(d: Drawing, proj: Projector): [number, number] | null {
    if (d.type === 'circle') {
        const b = d.bounds(proj);
        return b && [b.x + b.w / 2, b.y + b.h / 2];
    }
    const ids = CENTERED.get(d.type);
    if (!ids) return null;
    const pts = d.handlePoints(proj);
    const on = ids.map((i) => pts[i]);
    if (on.some((p) => !p)) return null;
    return [on.reduce((s, p) => s + p![0], 0) / on.length, on.reduce((s, p) => s + p![1], 0) / on.length];
}

/** Where a blank shape invites text, or null when it has some, is too small, or never does. */
export function inviteAt(d: Drawing, proj: Projector): [number, number] | null {
    if (!INVITES.has(d.type) || d.locked || d.text?.value) return null;
    const b = d.bounds(proj);
    if (!b || b.w < INVITE.minW || b.h < INVITE.minH) return null;
    return shapeLabelCenter(d, proj);
}
