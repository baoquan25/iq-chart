import { msg } from '../../i18n/message';
import type { MessageLike, Translator } from '../../i18n/types';
import { localizeNumberText, textOf } from '../../i18n/text';
import { Drawing, type AnchorSlot, type SerializedDrawing } from '../Drawing';
import type { DrawingPoint, Projector } from '../geometry';
import { moveText, priceMove, type PriceFacts } from '../measureText';
import type { SettingsSchema } from '../schema';
import { LINE_FIELDS, TEXT_SIZE_OPTIONS } from '../schema';
import { priceFromUnit, priceInUnit } from '../units';
import { pointInBox, handleAt } from '../hittest';
import { BEARISH, BULLISH } from '../../palette';

/** The painted labels; `direction` is `long` or `short`, numbers come formatted. */
const POSITION_TEXT = {
    header: msg('drawing.position.header', '{direction, select, long {LONG} other {SHORT}}  ·  R:R {ratio}'),
    lossSize: msg('drawing.position.lossSize', 'Loss {loss}  ·  Size {size}'),
    target: msg('drawing.position.targetBadge', 'Target: {move}, Amount: {amount}'),
    targetAt: msg('drawing.position.targetBadgeAt', 'Target: {move} @ {price}, Amount: {amount}'),
    stop: msg('drawing.position.stopBadge', 'Stop: {move}, Amount: {amount}'),
    stopAt: msg('drawing.position.stopBadgeAt', 'Stop: {move} @ {price}, Amount: {amount}'),
    quantity: msg('drawing.position.quantityBadge', 'Qty: {quantity}'),
    openResult: msg('drawing.position.openResult', 'Open P&L: {result}, Qty: {quantity}'),
    closedResult: msg('drawing.position.closedResult', 'Closed P&L: {result}, Qty: {quantity}'),
    ratio: msg('drawing.position.ratio', 'Risk/Reward Ratio: {ratio}'),
    /** Appended to the header once price has filled the entry; `sign` is `+` or `−`. */
    open: msg('drawing.position.state.open', '{header}  ·  Open {sign}{percent}%'),
    targetHit: msg('drawing.position.state.targetHit', '{header}  ·  Target hit +{percent}%'),
    stopped: msg('drawing.position.state.stopped', '{header}  ·  Stopped −{percent}%'),
};

/** One OHLC bar the trade replay walks over. */
export interface PositionTradeBar {
    time: number;
    open: number;
    high: number;
    low: number;
    close: number;
}

/**
 * Where a planned position stands against the bars it spans:
 * - `pending` — price never reached the entry inside the box.
 * - `open` — the entry filled at `fillTime`; neither level has been hit by the newest bar
 *   inside the box (`lastTime`, closing at `lastPrice`).
 * - `closed` — the target or the stop was hit at `exitTime`, at that level's price.
 */
export type PositionTrade =
    | { status: 'pending' }
    | { status: 'open'; fillTime: number; lastTime: number; lastPrice: number }
    | { status: 'closed'; fillTime: number; exitTime: number; exitPrice: number; outcome: 'target' | 'stop' };

/**
 * Replay a planned position over ascending bars (only those inside the box's time span).
 * The entry fills on the first bar whose range reaches it, or that gapped across it from
 * the previous close. On later bars the first level reached closes the trade; a bar that
 * reaches both counts as stopped (intrabar order is unknown, so assume the worse case).
 * On the fill bar itself the stop counts when the range reaches it, the target only when
 * the bar closes at or beyond it — a candle that spans entry and target may well have
 * touched the target first.
 */
export function computePositionTrade(bars: ReadonlyArray<PositionTradeBar>, entry: number, stop: number, target: number): PositionTrade {
    if (!((target - entry) * (entry - stop) > 0)) return { status: 'pending' };
    const long = target > entry;
    const hitsTarget = (b: PositionTradeBar): boolean => (long ? b.high >= target : b.low <= target);
    const hitsStop = (b: PositionTradeBar): boolean => (long ? b.low <= stop : b.high >= stop);
    const closesPastTarget = (b: PositionTradeBar): boolean => (long ? b.close >= target : b.close <= target);
    let fill = -1;
    for (let i = 0; i < bars.length; i += 1) {
        const b = bars[i]!;
        const prev = i > 0 ? bars[i - 1]!.close : null;
        const touched = b.low <= entry && b.high >= entry;
        const gapped = prev !== null && (prev - entry) * (b.open - entry) < 0;
        if (touched || gapped) {
            fill = i;
            break;
        }
    }
    if (fill < 0) return { status: 'pending' };
    const fillTime = bars[fill]!.time;
    for (let i = fill; i < bars.length; i += 1) {
        const b = bars[i]!;
        const stopHit = hitsStop(b);
        const targetHit = i === fill ? closesPastTarget(b) : hitsTarget(b);
        if (stopHit) return { status: 'closed', fillTime, exitTime: b.time, exitPrice: stop, outcome: 'stop' };
        if (targetHit) return { status: 'closed', fillTime, exitTime: b.time, exitPrice: target, outcome: 'target' };
    }
    const last = bars[bars.length - 1]!;
    return { status: 'open', fillTime, lastTime: last.time, lastPrice: last.close };
}

/** How the gear panel's stop/target inputs interpret their value. */
export type PositionLevelMode = 'price' | 'points';

/** Choices for the direction select (long ↔ short mirrors the levels across the entry). */
export const DIRECTION_OPTIONS: ReadonlyArray<{ value: string; label: MessageLike }> = [
    { value: 'long', label: msg('drawing.position.option.long', 'Long') },
    { value: 'short', label: msg('drawing.position.option.short', 'Short') },
];

/**
 * A long/short position tool. One click places the entry (anchor[0]); onPlaced derives the stop
 * (anchor[1]) and the target (anchor[2]), each a fifth of the pane away. (A host may place the
 * entry and the target: the stop is then derived at the default reward:risk.) The shaded reward
 * (entry↔target) and risk (entry↔stop) zones carry a computed risk:reward, target/stop
 * percentages, and — from the account balance + risk % settings — the amount lost at the
 * stop and the position size. Zone colors, the label text (visibility, size, color, level
 * prices), and the three price levels are all editable through settings.
 */
export class PositionTool extends Drawing {
    readonly type: 'position' | 'positionshort' = 'position';

    /** Default reward:risk used to derive the stop from the placed (or default) target. */
    protected static readonly DEFAULT_RR = 2;
    /** Below this vertical drag (media px) a placement is treated as a bare click → default box. */
    private static readonly MIN_DRAG_PX = 6;
    /** How far a fresh stop and target stand from the entry, as a share of the pane. */
    private static readonly DEFAULT_REACH = 0.2;
    private static readonly DEFAULT_WIDTH_PX = 162;
    private static readonly MIN_WIDTH_PX = 48;
    private static readonly DEFAULT_RISK_PERCENT = 1;
    private static readonly DEFAULT_ACCOUNT_BALANCE = 10_000;
    private static readonly DEFAULT_PROFIT_COLOR = BULLISH;
    private static readonly DEFAULT_LOSS_COLOR = BEARISH;

    // Declared with `!` so a field default never clobbers readProps (base constructor runs first).
    /** Percent of account balance risked on the stop (drives the loss amount + position size). */
    declare riskPercent: number;
    /** Account balance, in no particular currency (drives the loss amount + position size).
     *  The loss label therefore shows a plain number. */
    declare accountBalance: number;
    /** Master toggle for every painted label. */
    declare showText: boolean;
    /** Show the risk/reward ratio in the badge at the entry. */
    declare showHeader: boolean;
    /** Add the level price to the target/stop badges. */
    declare showPrices: boolean;
    /** Show the P&L and the quantity in the badge at the entry. */
    declare showLossSize: boolean;
    /** Show the target's badge, past the reward zone. */
    declare showTargetLabel: boolean;
    /** Show the stop's badge, past the risk zone. */
    declare showStopLabel: boolean;
    /** Fill + line color of the reward zone. */
    declare profitColor: string;
    /** Fill + line color of the risk zone. */
    declare lossColor: string;
    /** Follow the trade on the chart's bars: shade the stretch price has traveled once the
     *  entry fills, and draw a dashed line from the fill to the current (or exit) price. The
     *  entry badge shows the running result only while this is on. */
    declare showProgress: boolean;

    /** Last replay, keyed by the bars fingerprint + the levels + the time span. */
    private tradeCache: { key: string; trade: PositionTrade } | null = null;

    constructor(init: Partial<SerializedDrawing> & { paneId: string }) {
        super(init);
        if (this.riskPercent === undefined) this.riskPercent = PositionTool.DEFAULT_RISK_PERCENT;
        if (this.accountBalance === undefined) this.accountBalance = PositionTool.DEFAULT_ACCOUNT_BALANCE;
        if (this.showText === undefined) this.showText = true;
        if (this.showHeader === undefined) this.showHeader = true;
        if (this.showPrices === undefined) this.showPrices = false;
        if (this.showLossSize === undefined) this.showLossSize = true;
        if (this.showTargetLabel === undefined) this.showTargetLabel = true;
        if (this.showStopLabel === undefined) this.showStopLabel = true;
        if (this.profitColor === undefined) this.profitColor = PositionTool.DEFAULT_PROFIT_COLOR;
        if (this.lossColor === undefined) this.lossColor = PositionTool.DEFAULT_LOSS_COLOR;
        if (this.showProgress === undefined) this.showProgress = true;
    }

    /**
     * The trade's state against the chart's bars inside the box (from the bar that holds
     * the entry anchor through the box's right edge). `pending` while placing, when the
     * renderer exposes no bars, or when progress is switched off. Cached on the bars
     * fingerprint so a paint with unchanged bars doesn't rescan the series.
     */
    trade(proj: Projector): PositionTrade {
        const pending: PositionTrade = { status: 'pending' };
        const entry = this.anchors[0];
        const stop = this.anchors[1];
        const target = this.anchors[2];
        if (!this.showProgress || !entry || !stop || !target || !proj.barsInRange) return pending;
        const end = Math.max(entry.time, stop.time, target.time);
        // The bar holding the entry anchor opened up to one bar before it.
        const from = proj.barMs ? entry.time - proj.barMs + 1 : entry.time;
        const key = proj.barsKey === undefined ? null : `${proj.barsKey}#${from}|${end}|${entry.price}|${stop.price}|${target.price}`;
        if (key !== null && this.tradeCache?.key === key) return this.tradeCache.trade;
        const raw = proj.barsInRange(from, end);
        // On variable-length bars (e.g. monthly, DST), stepping back by median `barMs` can pull in
        // a shorter bar before the one holding `entry.time` — advance to the bar that actually holds it.
        let start = 0;
        while (start + 1 < raw.length && raw[start + 1]!.time <= entry.time) start += 1;
        const bars = start > 0 ? raw.slice(start) : raw;
        const trade = computePositionTrade(bars, entry.price, stop.price, target.price);
        if (key !== null) this.tradeCache = { key, trade };
        return trade;
    }

    /** `'LONG'` or `'SHORT'`, computed from geometry so it flips live as the drag crosses the
     *  entry (target above entry → long; below → short). */
    directionLabel(): string {
        const p = this.prices();
        return p && p.target >= p.entry ? 'LONG' : 'SHORT';
    }

    /** Direction as a settings path: reading reflects the geometry; writing the opposite value
     *  mirrors the stop AND the target across the entry, turning the trade around in place
     *  while preserving each side's distance (and therefore the R:R). */
    get direction(): 'long' | 'short' {
        return this.directionLabel() === 'LONG' ? 'long' : 'short';
    }
    set direction(v: 'long' | 'short') {
        const entry = this.anchors[0];
        const stop = this.anchors[1];
        const target = this.anchors[2];
        if (!entry || !stop || !target) return;
        if ((v === 'long' || v === 'short') && v !== this.direction) {
            stop.price = 2 * entry.price - stop.price;
            target.price = 2 * entry.price - target.price;
        }
    }

    /** Position size as a settings path: reading returns the computed size; writing back-solves
     *  the risk % so that `size × stop distance = balance × risk%` holds for the typed size. */
    get quantity(): number {
        return this.positionSize();
    }
    set quantity(v: number) {
        const p = this.prices();
        if (!p || !Number.isFinite(v) || v < 0) return;
        const dist = Math.abs(p.entry - p.stop);
        if (dist < 1e-9 || this.accountBalance <= 0) return;
        this.riskPercent = ((v * dist) / this.accountBalance) * 100;
    }

    // ── price levels as settings paths (the gear panel patches these directly) ──

    get entryPrice(): number {
        return this.anchors[0]?.price ?? 0;
    }
    set entryPrice(v: number) {
        const a = this.anchors[0];
        if (a && Number.isFinite(v)) {
            a.price = v;
            this.constrainHandleDrag(0);
        }
    }

    get stopPrice(): number {
        return this.anchors[1]?.price ?? 0;
    }
    set stopPrice(v: number) {
        const a = this.anchors[1];
        if (a && Number.isFinite(v)) {
            a.price = v;
            this.constrainHandleDrag(1);
        }
    }

    get targetPrice(): number {
        return this.anchors[2]?.price ?? 0;
    }
    set targetPrice(v: number) {
        const a = this.anchors[2];
        if (a && Number.isFinite(v)) {
            a.price = v;
            this.constrainHandleDrag(2);
        }
    }

    anchorSchema(): { min: number; max: number; slots: AnchorSlot[] } {
        return {
            min: 1,
            max: 1,
            slots: [
                { role: 'entry', free: 'both' },
                { role: 'stop', free: 'both' },
                { role: 'target', free: 'both' },
            ],
        };
    }

    /**
     * Resolve the placed entry into the entry/stop/target box, sized in PIXEL space so the box has
     * a consistent visual size at any scale. With a target given too, the stop goes to the other
     * side of the entry, at the default reward:risk.
     */
    override onPlaced(proj: Projector): void {
        this.placeBox(proj);
        const forced = this.placedDirection();
        if (this.anchors.length >= 3 && this.direction !== forced) this.direction = forced;
    }

    /** The direction a freshly placed position faces. */
    protected placedDirection(): 'long' | 'short' {
        return 'long';
    }

    private placeBox(proj: Projector): void {
        const e = this.anchors[0];
        if (!e) return;
        const ex = proj.xOf(e.time);
        const ey = proj.yOf(e.price, this.paneId);
        if (ey == null) return;

        const t = this.anchors[1];
        const ty = t ? proj.yOf(t.price, this.paneId) : null;
        const reach = (proj.paneRect?.(this.paneId)?.height ?? 320) * PositionTool.DEFAULT_REACH;
        let targetPx = ey - reach;
        let stopPx = ey + reach;
        let endPx = ex + PositionTool.DEFAULT_WIDTH_PX;
        if (t && ty != null && Math.abs(ty - ey) >= PositionTool.MIN_DRAG_PX) {
            targetPx = ty;
            stopPx = ey - (targetPx - ey) / PositionTool.DEFAULT_RR;
            endPx = ex + Math.max(Math.abs(proj.xOf(t.time) - ex), PositionTool.MIN_WIDTH_PX);
        }
        const endTime = proj.pxToPoint(endPx, ey, this.paneId).time;
        this.anchors = [
            { time: e.time, price: e.price },
            { time: endTime, price: proj.pxToPoint(ex, stopPx, this.paneId).price },
            { time: endTime, price: proj.pxToPoint(ex, targetPx, this.paneId).price },
        ];
    }

    /**
     * Keep the stop (loss) and target (reward) on OPPOSITE sides of the entry. When a handle
     * drag would put them on the same side — e.g. dragging the stop of a long up past the entry
     * (flipping it to a short) — reflect the *other* side across the entry so the two never
     * collapse onto one direction. R:R (each side's distance from entry) is preserved.
     */
    override constrainHandleDrag(index: number): void {
        const entry = this.anchors[0];
        const stop = this.anchors[1];
        const target = this.anchors[2];
        if (!entry || !stop || !target) return;
        const stopSide = Math.sign(stop.price - entry.price);
        const targetSide = Math.sign(target.price - entry.price);
        if (stopSide === 0 || targetSide === 0 || stopSide !== targetSide) return; // already opposed (or on the line)
        // same side → flip whichever side was NOT the one being dragged across the entry
        if (index === 2) stop.price = 2 * entry.price - stop.price; // dragged target → flip the stop
        else target.price = 2 * entry.price - target.price; // dragged stop (or entry) → flip the target
    }

    /** The three levels — entry, stop, target — deriving the stop while only two anchors exist
     *  (the live drag preview, before onPlaced sets the precise box). During preview the second
     *  anchor is the target (profit); after placement anchors are [entry, stop, target]. */
    private resolved(): Array<{ time: number; price: number }> | null {
        const e = this.anchors[0];
        const a1 = this.anchors[1];
        if (!e || !a1) return null;
        if (this.anchors[2]) return [e, a1, this.anchors[2]];
        // live preview: a1 is the target; stop sits opposite at 1/R:R of the reward
        const stop = {
            time: a1.time,
            price: e.price - (a1.price - e.price) / PositionTool.DEFAULT_RR,
        };
        return [e, stop, a1];
    }

    private prices(): { entry: number; stop: number; target: number } | null {
        const r = this.resolved();
        return r ? { entry: r[0]!.price, stop: r[1]!.price, target: r[2]!.price } : null;
    }

    /** Risk:reward ratio = |target − entry| / |entry − stop| (0 when risk is degenerate). */
    rr(): number {
        const p = this.prices();
        if (!p) return 0;
        const risk = Math.abs(p.entry - p.stop);
        return risk < 1e-9 ? 0 : Math.abs(p.target - p.entry) / risk;
    }

    /** Reward % = |target − entry| / entry · 100. */
    rewardPct(): number {
        const p = this.prices();
        return p && p.entry !== 0 ? (Math.abs(p.target - p.entry) / p.entry) * 100 : 0;
    }

    /** Risk % of price = |entry − stop| / entry · 100 (distinct from the account riskPercent). */
    riskPct(): number {
        const p = this.prices();
        return p && p.entry !== 0 ? (Math.abs(p.entry - p.stop) / p.entry) * 100 : 0;
    }

    /** Amount risked at the stop, in the balance's units = accountBalance × riskPercent / 100. */
    dollarLoss(): number {
        return Math.max(0, this.accountBalance) * (Math.max(0, this.riskPercent) / 100);
    }

    /** Position size in units = dollarLoss / |entry − stop| (0 when risk is degenerate). */
    positionSize(): number {
        const p = this.prices();
        if (!p) return 0;
        const risk = Math.abs(p.entry - p.stop);
        return risk < 1e-9 ? 0 : this.dollarLoss() / risk;
    }

    // ── painted label lines (each respects its own toggle; the painter checks showText) ──

    /** `DIR · R:R x.xx` — the always-on header when text is shown, in `i18n`'s language
     *  (English without one). */
    headerLabel(i18n?: Translator, trade?: PositionTrade): string {
        const header = textOf(i18n, POSITION_TEXT.header, {
            direction: this.directionLabel() === 'LONG' ? 'long' : 'short',
            ratio: localizeNumberText(this.rr().toFixed(2), i18n),
        });
        const p = this.prices();
        if (!trade || trade.status === 'pending' || !p || p.entry === 0) return header;
        if (trade.status === 'closed') {
            const percent = localizeNumberText((trade.outcome === 'target' ? this.rewardPct() : this.riskPct()).toFixed(2), i18n);
            return textOf(i18n, trade.outcome === 'target' ? POSITION_TEXT.targetHit : POSITION_TEXT.stopped, { header, percent });
        }
        const side = p.target >= p.entry ? 1 : -1;
        const change = ((trade.lastPrice - p.entry) / p.entry) * 100 * side;
        const rounded = Math.round(change * 100) / 100;
        return textOf(i18n, POSITION_TEXT.open, {
            header,
            sign: rounded < 0 ? '−' : '+',
            percent: localizeNumberText(Math.abs(rounded).toFixed(2), i18n),
        });
    }

    /** `Loss … · Size …` — the painter hides it when showLossSize is off. */
    lossSizeLabel(i18n?: Translator): string {
        return textOf(i18n, POSITION_TEXT.lossSize, {
            loss: localizeNumberText(formatMoney(this.dollarLoss()), i18n),
            size: localizeNumberText(formatQty(this.positionSize()), i18n),
        });
    }

    /** What the account holds once the trade has moved by `move` (a price distance, in profit
     *  when positive). */
    private amountAfter(move: number): string {
        return formatMoney(this.accountBalance + this.positionSize() * move);
    }

    private levelBadge(level: 'target' | 'stop', i18n: Translator | undefined, proj: PriceFacts): string {
        const p = this.prices();
        if (!p) return '';
        const price = p[level];
        const dist = Math.abs(price - p.entry);
        const facts = priceMove(p.entry, p.entry + dist, proj, this.paneId);
        const args = { move: moveText(facts, i18n), amount: localizeNumberText(this.amountAfter(level === 'target' ? dist : -dist), i18n) };
        if (!this.showPrices) return textOf(i18n, POSITION_TEXT[level], args);
        return textOf(i18n, level === 'target' ? POSITION_TEXT.targetAt : POSITION_TEXT.stopAt, { ...args, price: localizeNumberText(price.toFixed(facts.decimals), i18n) });
    }

    /** `Target: 8.02 (5.73%) 802, Amount: 10100`, with the level price when showPrices is on. */
    targetLabel(i18n?: Translator, proj: PriceFacts = {}): string {
        return this.levelBadge('target', i18n, proj);
    }

    /** `Stop: 8.02 (5.73%) 802, Amount: 9900`, with the level price when showPrices is on. */
    stopLabel(i18n?: Translator, proj: PriceFacts = {}): string {
        return this.levelBadge('stop', i18n, proj);
    }

    /** The trade's result as a price distance, in profit when positive; null before the fill. */
    result(trade: PositionTrade): number | null {
        const p = this.prices();
        if (!p || trade.status === 'pending') return null;
        return ((trade.status === 'open' ? trade.lastPrice : trade.exitPrice) - p.entry) * (p.target >= p.entry ? 1 : -1);
    }

    /** The badge at the entry: the result and the size, then the reward:risk. */
    entryLines(i18n: Translator | undefined, proj: PriceFacts, trade: PositionTrade): string[] {
        const p = this.prices();
        if (!p) return [];
        const lines: string[] = [];
        if (this.showLossSize) {
            const quantity = localizeNumberText(formatQty(this.positionSize()), i18n);
            const r = this.result(trade);
            if (r == null) lines.push(textOf(i18n, POSITION_TEXT.quantity, { quantity }));
            else {
                const size = Math.abs(r).toFixed(priceMove(p.entry, p.entry + r, proj, this.paneId).decimals);
                const text = localizeNumberText(size, i18n);
                lines.push(textOf(i18n, trade.status === 'closed' ? POSITION_TEXT.closedResult : POSITION_TEXT.openResult, { result: r < 0 && Number(size) !== 0 ? `−${text}` : text, quantity }));
            }
        }
        if (this.showHeader) lines.push(textOf(i18n, POSITION_TEXT.ratio, { ratio: localizeNumberText(String(Number(this.rr().toFixed(2))), i18n) }));
        return lines;
    }

    // ── stop/target input units (the gear panel's Price / Points dropdowns) ──

    /** The stop or target expressed in the given unit: the absolute price, or the distance from
     *  the entry in price points. */
    levelDisplayValue(level: 'stop' | 'target', mode: PositionLevelMode): number {
        const p = this.prices();
        if (!p) return 0;
        const price = level === 'stop' ? p.stop : p.target;
        const shown = priceInUnit(price, p.entry, mode);
        return mode === 'price' ? shown : Math.abs(shown);
    }

    /** The absolute price a typed value in the given unit resolves to. Points measure the
     *  distance from the entry; the level keeps its current side (target defaults to the profit
     *  side, stop to the loss side, when it sits exactly on the entry). */
    levelPriceFromDisplay(level: 'stop' | 'target', mode: PositionLevelMode, value: number): number {
        const p = this.prices();
        if (!p || mode === 'price') return value;
        const current = level === 'stop' ? p.stop : p.target;
        let side = Math.sign(current - p.entry);
        if (side === 0) side = (level === 'target' ? 1 : -1) * (this.direction === 'long' ? 1 : -1);
        return priceFromUnit(side * Math.abs(value), p.entry, 'points');
    }

    private box(proj: Projector): { x1: number; x2: number; ey: number; sy: number; ty: number } | null {
        const r = this.resolved();
        if (!r) return null;
        const ys = r.map((a) => proj.yOf(a.price, this.paneId));
        if (ys.some((y) => y == null)) return null;
        const xs = r.map((a) => proj.xOf(a.time));
        return { x1: Math.min(...xs), x2: Math.max(...xs), ey: ys[0]!, sy: ys[1]!, ty: ys[2]! };
    }

    /** Pixel layout for the painter: the box x-range + each level's y. */
    layout(proj: Projector): { x1: number; x2: number; ey: number; sy: number; ty: number } | null {
        return this.box(proj);
    }

    hitTest(px: number, py: number, proj: Projector, tol: number): boolean {
        const b = this.box(proj);
        if (!b) return false;
        const top = Math.min(b.ey, b.sy, b.ty);
        const bot = Math.max(b.ey, b.sy, b.ty);
        return pointInBox(px, py, b.x1, top, b.x2, bot, tol);
    }

    /** The three levels on the left side — entry, stop, target — and the width on the right. */
    handlePoints(proj: Projector): Array<[number, number]> {
        const b = this.box(proj);
        if (!b) return [];
        return [[b.x1, b.ey], [b.x1, b.sy], [b.x1, b.ty], [b.x2, b.ey]];
    }

    /** A level handle moves its price, the entry's the box's start as well, the last one its end. */
    override dragHandle(index: number, pt: DrawingPoint): void {
        const [entry, stop, target] = this.anchors;
        if (!entry || !stop || !target) return;
        if (index === 0) {
            entry.price = pt.price;
            entry.time = Math.min(pt.time, stop.time);
        } else if (index === 3) {
            stop.time = target.time = Math.max(pt.time, entry.time);
        } else (index === 1 ? stop : target).price = pt.price;
    }

    hitHandle(px: number, py: number, proj: Projector, tol: number): number {
        return handleAt(px, py, this.handlePoints(proj), tol + 3);
    }

    bounds(proj: Projector): { x: number; y: number; w: number; h: number } | null {
        const b = this.box(proj);
        if (!b) return null;
        const y = Math.min(b.ey, b.sy, b.ty);
        return { x: b.x1, y, w: b.x2 - b.x1, h: Math.max(b.ey, b.sy, b.ty) - y };
    }

    priceRange(): { min: number; max: number } | null {
        const r = this.resolved();
        if (!r) return null;
        const ps = r.map((a) => a.price);
        return { min: Math.min(...ps), max: Math.max(...ps) };
    }

    schema(): SettingsSchema {
        return {
            fields: [
                { path: 'riskPercent', label: msg('drawing.position.riskPercent', 'Risk %'), kind: 'number', min: 0, max: 100, step: 0.1, group: 'behavior' },
                { path: 'accountBalance', label: msg('drawing.position.accountBalance', 'Account balance'), kind: 'number', min: 0, max: 1e12, step: 1, group: 'behavior' },
                { path: 'quantity', label: msg('drawing.position.quantity', 'Position size'), kind: 'number', group: 'behavior' },
                { path: 'direction', label: msg('drawing.position.direction', 'Direction'), kind: 'select', options: DIRECTION_OPTIONS, group: 'behavior' },
                { path: 'entryPrice', label: msg('drawing.position.entryPrice', 'Entry price'), kind: 'number', group: 'behavior' },
                { path: 'stopPrice', label: msg('drawing.position.stopPrice', 'Stop price'), kind: 'number', group: 'behavior' },
                { path: 'targetPrice', label: msg('drawing.position.targetPrice', 'Target price'), kind: 'number', group: 'behavior' },
                { path: 'showText', label: msg('drawing.position.showText', 'Show text'), kind: 'boolean', group: 'behavior' },
                { path: 'showHeader', label: msg('drawing.position.showRatio', 'Show risk/reward ratio'), kind: 'boolean', group: 'behavior' },
                { path: 'showLossSize', label: msg('drawing.position.showResult', 'Show P&L & quantity'), kind: 'boolean', group: 'behavior' },
                { path: 'showTargetLabel', label: msg('drawing.position.showTargetLabel', 'Show target label'), kind: 'boolean', group: 'behavior' },
                { path: 'showStopLabel', label: msg('drawing.position.showStopLabel', 'Show stop label'), kind: 'boolean', group: 'behavior' },
                { path: 'showPrices', label: msg('drawing.position.showPrices', 'Show level prices'), kind: 'boolean', group: 'behavior' },
                { path: 'showProgress', label: msg('drawing.position.showProgress', 'Show trade progress'), kind: 'boolean', group: 'behavior' },
                { path: 'profitColor', label: msg('drawing.position.profitColor', 'Profit zone'), kind: 'color', group: 'fill' },
                { path: 'lossColor', label: msg('drawing.position.lossColor', 'Loss zone'), kind: 'color', group: 'fill' },
                ...LINE_FIELDS.filter((f) => f.path !== 'style.lineColor'),
                { path: 'text.color', label: msg('drawing.position.textColor', 'Text color'), kind: 'color', group: 'text' },
                { path: 'text.size', label: msg('drawing.position.textSize', 'Text size'), kind: 'select', options: TEXT_SIZE_OPTIONS, group: 'text' },
            ],
        };
    }

    protected override writeProps(): Record<string, unknown> {
        return {
            riskPercent: this.riskPercent,
            accountBalance: this.accountBalance,
            showText: this.showText,
            showHeader: this.showHeader,
            showPrices: this.showPrices,
            showLossSize: this.showLossSize,
            showTargetLabel: this.showTargetLabel,
            showStopLabel: this.showStopLabel,
            profitColor: this.profitColor,
            lossColor: this.lossColor,
            showProgress: this.showProgress,
        };
    }

    protected override readProps(props: Record<string, unknown>): void {
        if (typeof props.riskPercent === 'number' && Number.isFinite(props.riskPercent)) {
            this.riskPercent = props.riskPercent;
        }
        if (typeof props.accountBalance === 'number' && Number.isFinite(props.accountBalance)) {
            this.accountBalance = props.accountBalance;
        }
        if (typeof props.showText === 'boolean') this.showText = props.showText;
        if (typeof props.showHeader === 'boolean') this.showHeader = props.showHeader;
        if (typeof props.showPrices === 'boolean') this.showPrices = props.showPrices;
        if (typeof props.showLossSize === 'boolean') this.showLossSize = props.showLossSize;
        if (typeof props.showTargetLabel === 'boolean') this.showTargetLabel = props.showTargetLabel;
        if (typeof props.showStopLabel === 'boolean') this.showStopLabel = props.showStopLabel;
        if (typeof props.profitColor === 'string') this.profitColor = props.profitColor;
        if (typeof props.lossColor === 'string') this.lossColor = props.lossColor;
        if (typeof props.showProgress === 'boolean') this.showProgress = props.showProgress;
    }
}

/** Compact money string (drops trailing .00; keeps two decimals otherwise). */
function formatMoney(n: number): string {
    if (!Number.isFinite(n)) return '0';
    const rounded = Math.round(n * 100) / 100;
    return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2);
}

/** Compact quantity string for the position size readout. */
function formatQty(n: number): string {
    if (!Number.isFinite(n) || n === 0) return '0';
    if (n >= 100) return n.toFixed(2);
    if (n >= 1) return n.toFixed(4).replace(/\.?0+$/, '');
    return n.toPrecision(4).replace(/\.?0+$/, '');
}

/** Compact price string for the level readouts (two decimals ≥1, four significant below). */
function formatPrice(n: number): string {
    if (!Number.isFinite(n)) return '0';
    if (Math.abs(n) >= 1) return n.toFixed(2);
    return n.toPrecision(4).replace(/\.?0+$/, '');
}


export class PositionShort extends PositionTool {
    override readonly type = 'positionshort' as const;
    protected override placedDirection(): 'long' | 'short' {
        return 'short';
    }
}
