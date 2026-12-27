import { timeframeToMs } from '../data/timeframe';
import { zoneOffsetMs } from './format/dates';

/**
 * When a market trades, read from the hours and holidays a symbol declares
 * (`SymbolInfo.session`, `session_holidays`, …), and where the bars after the newest one open.
 * Pure and DOM-free: the time axis and the script engine's worker both read it, so they agree on
 * every slot past the last bar; the session shading and the market badge read it too.
 */

/** The open times of the `count` bars that follow a bar opened at `last`, ascending. Shorter
 *  past {@link MAX_COUNT}, or when the declared calendar stops trading. */
export type FutureBars = (last: number, count: number) => number[];

const MINUTE = 60_000;
const DAY = 86_400_000;
const WEEK = 7 * DAY;
const MONTH = 30 * DAY;
const YEAR = 365 * DAY;

/** The most bars one call lays out. */
const MAX_COUNT = 5_000;
/** Closed days in a row before a calendar is taken to have ended. */
const MAX_CLOSED_DAYS = 400;

const MONDAY_TO_FRIDAY: ReadonlySet<number> = new Set([1, 2, 3, 4, 5]);

/** Trading hours in minutes from the trading date's midnight; `start` is negative for hours
 *  that open the evening before. */
export interface TradingWindow {
    start: number;
    end: number;
}

interface TradingHours {
    windows: TradingWindow[];
    /** Weekdays that trade (0 = Sunday), when the text names them. */
    days?: ReadonlySet<number>;
}

export interface TradingCalendar {
    /** The hours of a date no correction names. */
    usual: readonly TradingWindow[];
    /** The hours of a civil date that trades, in days since 1970-01-01. */
    windowsOf(date: number): readonly TradingWindow[];
    timezone: string;
    /** Whether a civil date trades. */
    trades(date: number): boolean;
    /** Whether a civil date that would trade by its weekday is closed. */
    isHoliday(date: number): boolean;
    /** The weekday a trading week begins on (0 = Sunday). */
    weekStart: number;
}

type BarStep = { unit: 'time'; ms: number } | { unit: 'day' | 'week' | 'month'; count: number };

/** `HHMM-HHMM[,HHMM-HHMM…]` in opening order; null for anything else. */
function parseWindows(text: string): TradingWindow[] | null {
    const windows: TradingWindow[] = [];
    for (const part of text.split(',')) {
        if (!/^\d{4}-\d{4}$/.test(part)) return null;
        const start = Number(part.slice(0, 2)) * 60 + Number(part.slice(2, 4));
        const end = Number(part.slice(5, 7)) * 60 + Number(part.slice(7, 9)) || 1440;
        if (start >= 1440 || end > 1440) return null;
        windows.push({ start: start >= end ? start - 1440 : start, end });
    }
    return windows.sort((a, b) => a.start - b.start);
}

/** `HHMM-HHMM[,HHMM-HHMM…][:days]`, days as digits from 1 = Sunday; null for anything else. */
function parseHours(text: unknown): TradingHours | null {
    if (typeof text !== 'string') return null;
    const m = /^([^:]+)(?::([1-7]+))?$/.exec(text.replace(/\s/g, ''));
    const windows = m && parseWindows(m[1]!);
    if (!windows) return null;
    return { windows, ...(m[2] ? { days: new Set([...m[2]].map((d) => Number(d) - 1)) } : {}) };
}

/** The hours of the tape a chart shows, and the text that corrects them. */
function shownTape(info: Readonly<Record<string, unknown>>, regular: TradingHours, session: string | undefined): { hours: TradingHours; corrections?: unknown } {
    if (session === 'extended' || session === 'all') {
        const all = session === 'all' ? parseHours(info.session_all) : null;
        if (all) return { hours: all, corrections: info.session_all_corrections };
        const extended = parseHours(info.session_extended);
        if (extended) return { hours: extended, corrections: info.session_extended_corrections };
        // Undeclared extended hours are the whole civil day, unless the regular ones already run overnight.
        if (regular.windows[0]!.start >= 0) return { hours: { windows: [{ start: 0, end: 1440 }] } };
    }
    return { hours: regular, corrections: info.session_corrections };
}

/** `YYYYMMDD,YYYYMMDD…` as civil dates. */
function parseDates(text: unknown): Set<number> {
    const out = new Set<number>();
    if (typeof text !== 'string') return out;
    for (const part of text.split(',')) {
        const m = /^(\d{4})(\d{2})(\d{2})$/.exec(part.trim());
        if (m) out.add(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / DAY);
    }
    return out;
}

/** `hours:dates;hours:dates…`, the hours each date trades instead of the usual ones; `dayoff` closes it (no hours). */
function parseCorrections(text: unknown): Map<number, TradingWindow[]> {
    const out = new Map<number, TradingWindow[]>();
    if (typeof text !== 'string') return out;
    for (const section of text.replace(/\s/g, '').split(';')) {
        const [hours = '', dates] = section.split(':');
        const windows = hours === 'dayoff' ? [] : parseWindows(hours);
        if (windows) for (const date of parseDates(dates)) out.set(date, windows);
    }
    return out;
}

const weekdayOf = (date: number): number => (((date + 4) % 7) + 7) % 7; // 1970-01-01 was a Thursday

/** Whether `text` spells out trading hours this module reads. */
export const spellsHours = (text: unknown): boolean => parseHours(text) !== null;

/** The calendar of the tape `session` names (regular by default); null for a market without declared hours. */
export function tradingCalendarOf(info: Readonly<Record<string, unknown>> | undefined, session?: string): TradingCalendar | null {
    const regular = parseHours(info?.session);
    if (!info || !regular) return null; // a continuous market, or hours it does not spell out
    const { hours, corrections: text } = shownTape(info, regular, session);
    const days = hours.days ?? regular.days ?? MONDAY_TO_FRIDAY;
    const holidays = parseDates(info.session_holidays);
    const corrections = parseCorrections(text);
    // Where a wider tape has no word of its own, it trades on the dates the regular one does, at its usual hours.
    const regularCorrections = parseCorrections(info.session_corrections);
    const { timezone } = info;
    const trades = (date: number): boolean => {
        const corrected = corrections.get(date) ?? regularCorrections.get(date);
        return corrected ? corrected.length > 0 : days.has(weekdayOf(date)) && !holidays.has(date);
    };
    return {
        usual: hours.windows,
        windowsOf: (date) => corrections.get(date) ?? hours.windows,
        timezone: typeof timezone === 'string' && timezone !== '' && timezone !== 'Etc/UTC' ? timezone : 'UTC',
        trades,
        isHoliday: (date) => days.has(weekdayOf(date)) && !trades(date),
        weekStart: days.has(0) && !days.has(6) ? 0 : 1,
    };
}

/** What separates two bars of `timeframe`; null where bars have no fixed period. */
function stepOf(timeframe: string): BarStep | null {
    if (!/^(\d+\s*[smhdwSHDWM]?|[DWM])$/.test(timeframe.trim())) return null;
    const ms = timeframeToMs(timeframe);
    if (!(ms > 0)) return null;
    if (ms < DAY) return { unit: 'time', ms };
    if (ms % YEAR === 0) return { unit: 'month', count: (ms / YEAR) * 12 };
    if (ms % MONTH === 0) return { unit: 'month', count: ms / MONTH };
    if (ms % WEEK === 0) return { unit: 'week', count: ms / WEEK };
    return { unit: 'day', count: Math.max(1, Math.round(ms / DAY)) };
}

const toLocal = (ms: number, zone: string): number => ms + zoneOffsetMs(Math.floor(ms / 1000) * 1000, zone);

/** The instant a wall clock reads `local`. The second pass settles a guess taken across a clock change. */
function toInstant(local: number, zone: string): number {
    const second = Math.floor(local / 1000) * 1000;
    const guess = second - zoneOffsetMs(second, zone);
    return local - zoneOffsetMs(guess, zone);
}

/** The civil date `ms` falls on in the market's zone, in days since 1970-01-01. */
export const civilDateOf = (calendar: TradingCalendar, ms: number): number => Math.floor(toLocal(ms, calendar.timezone) / DAY);

/** The `[open, close)` times of the trading windows that touch `[from, to]`, ascending. */
export function openWindowsOf(calendar: TradingCalendar, from: number, to: number): Array<[number, number]> {
    const out: Array<[number, number]> = [];
    const last = civilDateOf(calendar, to) + 1; // whose hours may open the evening before
    for (let date = civilDateOf(calendar, from); date <= last; date += 1) {
        if (!calendar.trades(date)) continue;
        for (const { start, end } of calendar.windowsOf(date)) {
            const open = toInstant(date * DAY + start * MINUTE, calendar.timezone);
            const close = toInstant(date * DAY + end * MINUTE, calendar.timezone);
            if (close > from && open <= to) out.push([open, close]);
        }
    }
    return out;
}

function nextTradingDate(calendar: TradingCalendar, after: number): number | null {
    for (let date = after + 1; date <= after + MAX_CLOSED_DAYS; date += 1) if (calendar.trades(date)) return date;
    return null;
}

/** Bars shorter than a day fill each trading window from its opening. */
function intradayBars(calendar: TradingCalendar, step: number, last: number, count: number): number[] {
    const out: number[] = [];
    let previous = last;
    // The date before this one's next trading date: a window that opened yesterday evening belongs to it.
    let date: number | null = civilDateOf(calendar, last) - 1;
    while (out.length < count && (date = nextTradingDate(calendar, date)) !== null) {
        for (const { start, end } of calendar.windowsOf(date)) {
            const close = toInstant(date * DAY + end * MINUTE, calendar.timezone);
            if (close <= previous) continue;
            const open = toInstant(date * DAY + start * MINUTE, calendar.timezone);
            for (let t = open > previous ? open : previous + step; t < close && out.length < count; t += step) {
                out.push(t);
                previous = t;
            }
        }
    }
    return out;
}

/** First day of a month counted from year 0 (`year * 12 + month`), as a civil date. */
const monthDate = (month: number): number => Date.UTC(Math.floor(month / 12), month % 12, 1) / DAY;

/** Bars of a day or longer are stamped as the newest one is: at their session's opening, or at a fixed clock time. */
function dailyBars(calendar: TradingCalendar, step: { unit: 'day' | 'week' | 'month'; count: number }, last: number, count: number): number[] {
    // 00:00 UTC names the trading date itself; any other stamp is the session's opening, on the market's clock.
    const zone = last % DAY === 0 ? 'UTC' : calendar.timezone;
    const local = toLocal(last, zone);
    let date = Math.floor(local / DAY);
    let clock = local - date * DAY;
    const openingOf = (day: number): number => (calendar.windowsOf(day)[0]?.start ?? 0) * MINUTE;
    const evening = openingOf(date + 1);
    if (zone === calendar.timezone && evening < 0 && clock >= DAY + evening) {
        date += 1; // opened the evening before its trading date
        clock -= DAY;
    }
    const atOpening = last % DAY !== 0 && clock === openingOf(date);
    const out: number[] = [];
    const push = (day: number): void => void out.push(toInstant(day * DAY + (atOpening ? openingOf(day) : clock), zone));

    if (step.unit === 'day') {
        let next: number | null = date;
        while (out.length < count) {
            for (let i = 0; i < step.count && next !== null; i += 1) next = nextTradingDate(calendar, next);
            if (next === null) break;
            push(next);
        }
        return out;
    }

    const day = new Date(date * DAY);
    const month = day.getUTCFullYear() * 12 + day.getUTCMonth();
    const week = date - ((weekdayOf(date) - calendar.weekStart + 7) % 7);
    const periodStart = (n: number): number => (step.unit === 'week' ? week + n * step.count * 7 : monthDate(month + n * step.count));
    // A period is stamped with its first trading date, or with a fixed date that need not trade.
    const fixed = calendar.trades(date) ? null : date - periodStart(0);
    for (let n = 1, closed = 0; out.length < count && closed < MAX_CLOSED_DAYS; n += 1) {
        const from = periodStart(n);
        const until = periodStart(n + 1);
        const first = nextTradingDate(calendar, from - 1);
        if (first === null) break;
        if (first >= until) {
            closed += until - from;
            continue; // closed throughout: no bar
        }
        closed = 0;
        push(fixed === null ? first : from + fixed);
    }
    return out;
}

/**
 * The bars that follow a symbol's newest one on `timeframe`, counted over its trading sessions
 * alone: nights, days off and holidays take no slot. Null for a market that never closes
 * (`24x7`), one that does not spell its hours out, and a timeframe without a fixed period —
 * there the bars simply follow each other at an even pace.
 */
export function futureBarsOf(info: Readonly<Record<string, unknown>> | undefined, timeframe: string, session?: string): FutureBars | null {
    const calendar = tradingCalendarOf(info, session);
    const step = calendar && stepOf(timeframe);
    if (!calendar || !step) return null;
    return step.unit === 'time'
        ? (last, count) => intradayBars(calendar, step.ms, last, Math.min(count, MAX_COUNT))
        : (last, count) => dailyBars(calendar, step, last, Math.min(count, MAX_COUNT));
}
