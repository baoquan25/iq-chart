/** The kinds of entry the palette lists, in its default section order. */
export type QuickSearchSection = 'drawing' | 'indicator' | 'style' | 'timeframe' | 'command' | 'setting' | 'symbol';

export const QUICK_SEARCH_SECTIONS: readonly QuickSearchSection[] = ['drawing', 'indicator', 'style', 'timeframe', 'command', 'setting', 'symbol'];

/** One thing the palette can run. */
export interface QuickSearchItem {
    /** Stable across sessions (it is what "recent" remembers): `drawing:trendline`, `tf:60`. */
    id: string;
    /** The shown name, in the shell's language. */
    label: string;
    section: QuickSearchSection | (string & {});
    /** Other names that find the entry: the English name of a translated label, a short
     *  title (`RSI`), the raw id. Never shown, always searched. */
    aliases?: readonly string[];
    /** A second line of context, shown dimmed after the label ("Trend lines"). */
    detail?: string;
    /** The entry's shortcut as it displays (`Alt+T`, `⌥T`). */
    hint?: string;
    /** Inline SVG markup (a drawing tool's icon). */
    iconSvg?: string;
    /** An id from the icon registry (a price style, a command). */
    iconId?: string;
    /** Makes the entry a switch: whether it is on right now. Running it flips the setting, the row
     *  redraws its switch, and the palette closes a moment later instead of at once — so the change
     *  is seen, and a second switch picked inside that moment keeps the palette open.
     *  Read live, never cached. */
    checked?: () => boolean;
    run(): void;
}

/** A `[start, end)` span of the ORIGINAL label, in UTF-16 units. */
export type QuickSearchRange = readonly [start: number, end: number];

export interface QuickSearchHit {
    item: QuickSearchItem;
    score: number;
    /** Where the label matched, for the highlight (empty when only an alias or the section matched). */
    ranges: readonly QuickSearchRange[];
}

// ── folding ─────────────────────────────────────────────────────────────────────────────

interface Folded {
    text: string;
    /** `start[i]` / `end[i]`: the span of the original string that produced folded char `i`. */
    start: number[];
    end: number[];
}

const MARKS = /[\u0300-\u036f]/g;

/** One code point folded: lower-cased, accents removed (`Đ` → `d`, `ế` → `e`). May be empty (a bare accent). */
function foldChar(ch: string, locale?: string): string {
    let lower: string;
    try {
        lower = ch.toLocaleLowerCase(locale);
    } catch {
        lower = ch.toLowerCase();
    }
    return lower.normalize('NFD').replace(MARKS, '').replace(/đ/g, 'd');
}

/** `s` folded for comparison, remembering which original span each folded char came from. */
export function fold(s: string, locale?: string): Folded {
    const out: Folded = { text: '', start: [], end: [] };
    let at = 0;
    for (const ch of s) {
        const folded = foldChar(ch, locale);
        for (let i = 0; i < folded.length; i += 1) {
            out.text += folded[i];
            out.start.push(at);
            out.end.push(at + ch.length);
        }
        at += ch.length;
    }
    return out;
}

/** The query as searchable words: folded, split on spaces and the separators labels use. */
export function queryTokens(query: string, locale?: string): string[] {
    return fold(query, locale)
        .text.split(/[\s/\\_·,;:]+/)
        .filter(Boolean);
}

// ── scoring ─────────────────────────────────────────────────────────────────────────────

/** Why a token matched a text — higher is a better match. */
const S = { exact: 100, prefix: 80, wordStart: 65, initials: 55, substring: 45, subsequence: 18 } as const;

interface TokenMatch {
    score: number;
    /** Folded `[start, end)` spans, for the highlight. */
    spans: Array<[number, number]>;
}

const isBoundary = (text: string, i: number): boolean => i === 0 || /[\s\-_/.()·:]/.test(text[i - 1] ?? '');

/** The first folded index where `token` starts a word of `text`, or -1. */
function wordStartIndex(text: string, token: string): number {
    for (let i = text.indexOf(token); i >= 0; i = text.indexOf(token, i + 1)) {
        if (isBoundary(text, i)) return i;
    }
    return -1;
}

/** `token` as the leading letters of consecutive words ("fr" → **F**ib **R**etracement). */
function initialsSpans(text: string, token: string): Array<[number, number]> | null {
    const spans: Array<[number, number]> = [];
    let t = 0;
    for (let i = 0; i < text.length && t < token.length; i += 1) {
        if (isBoundary(text, i) && text[i] === token[t]) {
            spans.push([i, i + 1]);
            t += 1;
        }
    }
    return t === token.length && token.length >= 2 ? spans : null;
}

/** `token` as scattered letters of `text` in order — the first at the start of a word — scored down by how spread out they are. */
function subsequenceSpans(text: string, token: string): { spans: Array<[number, number]>; gaps: number } | null {
    if (token.length < 4) return null; // short scattered letters match nearly everything
    let first = -1;
    for (let i = text.indexOf(token[0]!); i >= 0; i = text.indexOf(token[0]!, i + 1)) {
        if (isBoundary(text, i)) {
            first = i;
            break;
        }
    }
    if (first < 0) return null;
    const spans: Array<[number, number]> = [[first, first + 1]];
    let gaps = 0;
    let from = first + 1;
    for (let k = 1; k < token.length; k += 1) {
        const i = text.indexOf(token[k]!, from);
        if (i < 0) return null;
        if (i !== from) gaps += 1;
        spans.push([i, i + 1]);
        from = i + 1;
    }
    return { spans, gaps };
}

/** How one token matches one text (both folded), or null. */
function matchToken(text: string, token: string, allowFuzzy: boolean): TokenMatch | null {
    if (!text) return null;
    if (text === token) return { score: S.exact, spans: [[0, text.length]] };
    if (text.startsWith(token)) return { score: S.prefix, spans: [[0, token.length]] };
    const ws = wordStartIndex(text, token);
    if (ws >= 0) return { score: S.wordStart, spans: [[ws, ws + token.length]] };
    const ini = initialsSpans(text, token);
    if (ini) return { score: S.initials, spans: ini };
    const sub = text.indexOf(token);
    if (sub >= 0) return { score: S.substring, spans: [[sub, sub + token.length]] };
    if (!allowFuzzy) return null;
    const seq = subsequenceSpans(text, token);
    if (seq && seq.gaps <= (token.length >= 6 ? 2 : 1)) return { score: Math.max(4, S.subsequence - seq.gaps * 3), spans: seq.spans };
    return null;
}

/** Overlapping / touching folded spans merged and mapped back onto the original label. */
function toRanges(label: Folded, spans: ReadonlyArray<readonly [number, number]>): QuickSearchRange[] {
    const sorted = spans
        .filter(([a, b]) => b > a)
        .map(([a, b]): [number, number] => [label.start[a] ?? 0, label.end[b - 1] ?? label.end[label.end.length - 1] ?? 0])
        .sort((x, y) => x[0] - y[0]);
    const merged: Array<[number, number]> = [];
    for (const r of sorted) {
        const last = merged[merged.length - 1];
        if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
        else merged.push([r[0], r[1]]);
    }
    return merged;
}

export interface QuickSearchContext {
    /** The shell's locale: it decides how `I` lower-cases (Turkish) before folding. */
    locale?: string;
    /** Item ids, most recent FIRST — a remembered entry ranks above an equal match. */
    recent?: readonly string[];
    /** Section id → the name the section shows; a query word that names a section ("indicator",
     *  "chỉ báo") then also matches every entry in it, a little weaker than a label match. */
    sectionNames?: ReadonlyMap<string, string>;
}

/** Folding is the hot path (hundreds of entries per keystroke) — reuse it between searches. */
const foldCache = new Map<string, Folded>();
function cachedFold(s: string, locale?: string): Folded {
    const key = `${locale ?? ''}\u0000${s}`;
    let hit = foldCache.get(key);
    if (!hit) {
        if (foldCache.size > 4000) foldCache.clear();
        hit = fold(s, locale);
        foldCache.set(key, hit);
    }
    return hit;
}

function scoreItem(item: QuickSearchItem, tokens: readonly string[], ctx: QuickSearchContext): QuickSearchHit | null {
    const label = cachedFold(item.label, ctx.locale);
    const aliases = (item.aliases ?? []).map((a) => cachedFold(a, ctx.locale));
    const detail = item.detail ? cachedFold(item.detail, ctx.locale) : null;
    const sectionName = ctx.sectionNames?.get(item.section);
    const section = sectionName ? cachedFold(sectionName, ctx.locale) : null;
    let total = 0;
    const labelSpans: Array<[number, number]> = [];
    for (const token of tokens) {
        // Every word has to land somewhere; the best place it lands is what it is worth.
        let best = 0;
        let spans: Array<[number, number]> | null = null;
        const inLabel = matchToken(label.text, token, true);
        if (inLabel) {
            best = inLabel.score;
            spans = inLabel.spans;
        }
        for (const a of aliases) {
            const m = matchToken(a.text, token, true);
            // An alias is a name too, but the label is what the reader sees: a hair less.
            if (m && m.score - 3 > best) {
                best = m.score - 3;
                spans = null;
            }
        }
        if (detail) {
            const m = matchToken(detail.text, token, false);
            if (m && m.score * 0.5 > best) {
                best = m.score * 0.5;
                spans = null;
            }
        }
        if (section) {
            const m = matchToken(section.text, token, false);
            if (m && m.score * 0.4 > best) {
                best = m.score * 0.4;
                spans = null;
            }
        }
        if (best <= 0) return null;
        total += best;
        if (spans) labelSpans.push(...spans);
    }
    // The average word keeps a long query from outscoring a short, exact one.
    let score = total / tokens.length;
    // A label that IS the whole query, or is short, beats a long one that merely contains it.
    score += Math.max(0, 12 - label.text.length * 0.15);
    const recentAt = ctx.recent ? ctx.recent.indexOf(item.id) : -1;
    if (recentAt >= 0) score += 10 - recentAt * 0.5;
    return { item, score, ranges: toRanges(label, labelSpans) };
}

/**
 * The items matching `query`, best first. An empty query matches nothing: the palette shows
 * the recent entries for it instead ({@link recentHits}). A stable sort, so equal scores keep
 * the order the items were listed in.
 */
export function searchQuickItems(items: readonly QuickSearchItem[], query: string, ctx: QuickSearchContext = {}): QuickSearchHit[] {
    const tokens = queryTokens(query, ctx.locale);
    if (!tokens.length) return [];
    const hits: QuickSearchHit[] = [];
    for (const item of items) {
        const hit = scoreItem(item, tokens, ctx);
        if (hit) hits.push(hit);
    }
    return hits.map((hit, i) => ({ hit, i })).sort((a, b) => b.hit.score - a.hit.score || a.i - b.i).map((x) => x.hit);
}

/** The remembered entries that still exist, most recent first, as unhighlighted hits. */
export function recentHits(items: readonly QuickSearchItem[], recent: readonly string[]): QuickSearchHit[] {
    const byId = new Map(items.map((item) => [item.id, item]));
    const out: QuickSearchHit[] = [];
    for (const id of recent) {
        const item = byId.get(id);
        if (item) out.push({ item, score: 0, ranges: [] });
    }
    return out;
}

export interface QuickSearchGroup {
    section: string;
    hits: QuickSearchHit[];
    /** Hits beyond the cap, so the list can say "+12 more — keep typing". */
    hidden: number;
}

/**
 * Hits grouped by section. Sections are ordered by their best hit (the section a query is
 * really about comes first), ties by `order`; each keeps at most `perSection` rows. The
 * flat keyboard order is the groups' rows top to bottom.
 */
export function groupHits(hits: readonly QuickSearchHit[], order: readonly string[], perSection: number): QuickSearchGroup[] {
    const bySection = new Map<string, QuickSearchHit[]>();
    for (const hit of hits) {
        const bucket = bySection.get(hit.item.section) ?? [];
        bucket.push(hit);
        bySection.set(hit.item.section, bucket);
    }
    const rank = (section: string): number => {
        const i = order.indexOf(section);
        return i < 0 ? order.length : i;
    };
    // Rows inside a section keep their ranked order. The cap applies after, so it drops the weakest.
    return [...bySection.entries()]
        .sort(([a, ha], [b, hb]) => (hb[0]?.score ?? 0) - (ha[0]?.score ?? 0) || rank(a) - rank(b))
        .map(([section, list]) => ({ section, hits: list.slice(0, perSection), hidden: Math.max(0, list.length - perSection) }));
}

// ── recent entries ──────────────────────────────────────────────────────────────────────

export const RECENT_LIMIT = 10;

/** `id` moved to the front of `recent`, the list capped. */
export function withRecent(recent: readonly string[], id: string, limit = RECENT_LIMIT): string[] {
    return [id, ...recent.filter((r) => r !== id)].slice(0, limit);
}

/** The ids stored under `key`; anything unreadable is an empty list (private mode, bad JSON). */
export function loadRecent(storage: Pick<Storage, 'getItem'> | null | undefined, key: string): string[] {
    try {
        const raw = storage?.getItem(key);
        const parsed: unknown = raw ? JSON.parse(raw) : [];
        return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string').slice(0, RECENT_LIMIT) : [];
    } catch {
        return [];
    }
}

export function saveRecent(storage: Pick<Storage, 'setItem'> | null | undefined, key: string, recent: readonly string[]): void {
    try {
        storage?.setItem(key, JSON.stringify(recent));
    } catch {
        // Storage full or blocked: recent entries are a convenience, not state.
    }
}
