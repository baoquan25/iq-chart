import type { StampIcon } from './icon-atlas';

// The artwork of the icon stamps. It is large and most charts never show a stamp, so it loads on the
// first read; `onReady` runs once it is there.

const waiting = new Set<() => void>();
let loaded: Readonly<Record<string, StampIcon>> | null = null;
let asked = false;

function load(onReady?: () => void): void {
    if (onReady) waiting.add(onReady);
    if (asked) return;
    asked = true;
    import('./icon-atlas').then(
        (m) => {
            loaded = m.STAMP_ICONS;
            const calls = [...waiting];
            waiting.clear();
            for (const call of calls) call();
        },
        (err: unknown) => {
            asked = false; // the next paint asks again
            console.warn('the icon stamps could not be loaded', err);
        },
    );
}

/** The artwork of icon `code`; undefined while it loads, null when there is no such icon. */
export function stampIcon(code: string, onReady?: () => void): StampIcon | null | undefined {
    if (loaded) return loaded[code] ?? null;
    load(onReady);
    return undefined;
}
