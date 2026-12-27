import type { StrategyState, StrategyTrade } from "@luxalgo/vela";
import type { Cell } from "./xlsx";

/** Một điểm trên đường vốn: trạng thái tài khoản ngay sau khi lệnh thứ `index` đóng. */
export interface EquityPoint {
  /** 0 là điểm xuất phát (chưa có lệnh nào đóng). */
  index: number;
  time: number;
  equity: number;
  /** Mức sụt từ đỉnh vốn trước đó, tính cả đáy lỗ tạm thời trong lệnh (≤ 0). */
  drawdown: number;
  drawdownPct: number;
  trade?: StrategyTrade;
  /** Số thứ tự của lệnh, khớp với danh sách lệnh. */
  no?: number;
  /** Điểm cuối ở nến cuối cùng: vốn tính cả lệnh đang mở, không gắn với lệnh đóng nào. */
  live?: boolean;
}

/** Thống kê của một nhóm lệnh đã đóng (tất cả, chỉ long, hoặc chỉ short). */
export interface SideStats {
  closed: number;
  open: number;
  wins: number;
  losses: number;
  even: number;
  winRate?: number;
  netProfit: number;
  grossProfit: number;
  grossLoss: number;
  commission: number;
  /** Phí thực tính trên giá trị mỗi lần khớp (%), suy ra từ các lệnh đã đóng. */
  feePct?: number;
  profitFactor?: number;
  avgPnl?: number;
  avgPnlPct?: number;
  avgWin?: number;
  avgWinPct?: number;
  avgLoss?: number;
  avgLossPct?: number;
  payoff?: number;
  largestWin?: number;
  largestWinPct?: number;
  largestLoss?: number;
  largestLossPct?: number;
  maxConsecWins: number;
  maxConsecLosses: number;
  avgDuration?: number;
  avgWinDuration?: number;
  avgLossDuration?: number;
  maxQty: number;
}

export interface TradeRow {
  /** Số thứ tự theo thời điểm vào lệnh, bắt đầu từ 1. */
  no: number;
  trade: StrategyTrade;
  pnlPct?: number;
  cumulative?: number;
  runupPct?: number;
  drawdownPct?: number;
}

export interface HistogramBin {
  from: number;
  to: number;
  count: number;
}

export interface ReportData {
  state: StrategyState;
  rows: TradeRow[];
  curve: EquityPoint[];
  benchmark: BenchmarkPoint[];
  all: SideStats;
  long: SideStats;
  short: SideStats;
  netPct?: number;
  maxDrawdownPct?: number;
  recoveryFactor?: number;
  calmar?: number;
  histogram: { bins: HistogramBin[]; step: number };
  /** Từ lúc vào lệnh đầu tiên đến nến cuối cùng đã tính. */
  span?: { from: number; to: number };
}

const mean = (values: number[]) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : undefined);
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

/** Lợi nhuận một lệnh tính theo % giá trị vị thế lúc vào lệnh. */
const pctOf = (value: number | undefined, trade: StrategyTrade) => {
  const notional = trade.entry.price * trade.qty;
  return value == null || !notional ? undefined : (value / notional) * 100;
};

function longestStreak(pnls: number[], win: boolean) {
  let best = 0;
  let run = 0;
  for (const pnl of pnls) {
    run = (win ? pnl > 0 : pnl < 0) ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return best;
}

function sideStats(trades: StrategyTrade[]): SideStats {
  const closed = trades.filter((t) => !t.open && t.pnl != null);
  const pnls = closed.map((t) => t.pnl!);
  const winners = closed.filter((t) => t.pnl! > 0);
  const losers = closed.filter((t) => t.pnl! < 0);
  const grossProfit = sum(winners.map((t) => t.pnl!));
  const grossLoss = sum(losers.map((t) => t.pnl!));
  const pcts = (list: StrategyTrade[]) => list.map((t) => pctOf(t.pnl, t)).filter((v): v is number => v != null);
  const durations = (list: StrategyTrade[]) => list.filter((t) => t.exit).map((t) => t.exit!.time - t.entry.time);
  const best = winners.reduce<StrategyTrade | undefined>((a, t) => (!a || t.pnl! > a.pnl! ? t : a), undefined);
  const worst = losers.reduce<StrategyTrade | undefined>((a, t) => (!a || t.pnl! < a.pnl! ? t : a), undefined);
  const avgWin = mean(winners.map((t) => t.pnl!));
  const avgLoss = mean(losers.map((t) => t.pnl!));
  // Giá trị đã khớp của lệnh đóng: lần vào cộng lần thoát.
  const turnover = sum(closed.map((t) => (t.entry.price + (t.exit?.price ?? 0)) * t.qty));

  return {
    closed: closed.length,
    open: trades.filter((t) => t.open).length,
    wins: winners.length,
    losses: losers.length,
    even: closed.length - winners.length - losers.length,
    winRate: closed.length ? (winners.length / closed.length) * 100 : undefined,
    netProfit: sum(pnls),
    grossProfit,
    grossLoss,
    commission: sum(trades.map((t) => t.commission ?? 0)),
    feePct: turnover ? (sum(closed.map((t) => t.commission ?? 0)) / turnover) * 100 : undefined,
    profitFactor: grossLoss ? grossProfit / Math.abs(grossLoss) : undefined,
    avgPnl: mean(pnls),
    avgPnlPct: mean(pcts(closed)),
    avgWin,
    avgWinPct: mean(pcts(winners)),
    avgLoss,
    avgLossPct: mean(pcts(losers)),
    payoff: avgWin != null && avgLoss ? avgWin / Math.abs(avgLoss) : undefined,
    largestWin: best?.pnl,
    largestWinPct: best && pctOf(best.pnl, best),
    largestLoss: worst?.pnl,
    largestLossPct: worst && pctOf(worst.pnl, worst),
    maxConsecWins: longestStreak(pnls, true),
    maxConsecLosses: longestStreak(pnls, false),
    avgDuration: mean(durations(closed)),
    avgWinDuration: mean(durations(winners)),
    avgLossDuration: mean(durations(losers)),
    maxQty: Math.max(0, ...trades.map((t) => t.qty)),
  };
}

/** Bước "đẹp" (1, 2, 2.5, 5 × 10ⁿ) gần nhất với `raw`. */
export function niceStep(raw: number) {
  if (!(raw > 0) || !Number.isFinite(raw)) return 1;
  const power = 10 ** Math.floor(Math.log10(raw));
  const unit = raw / power;
  return (unit <= 1 ? 1 : unit <= 2 ? 2 : unit <= 2.5 ? 2.5 : unit <= 5 ? 5 : 10) * power;
}

/** Các mốc chia đều, tròn số, phủ trọn [min, max]. */
export function niceTicks(min: number, max: number, count = 5) {
  if (min === max) {
    const pad = Math.abs(min) * 0.05 || 1;
    min -= pad;
    max += pad;
  }
  const step = niceStep((max - min) / count);
  const start = Math.floor(min / step) * step;
  const end = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let v = start; v <= end + step / 2; v += step) ticks.push(Number(v.toPrecision(12)));
  return ticks;
}

/** Phân phối lợi nhuận % theo lệnh; các ô chia thẳng hàng với 0 để không ô nào vừa lãi vừa lỗ. */
export function histogramOf(values: number[]) {
  if (!values.length) return { bins: [], step: 1 };
  const min = Math.min(...values);
  const max = Math.max(...values);
  const step = niceStep((max - min || Math.abs(max) || 1) / 14);
  const first = Math.floor(min / step);
  const last = Math.max(first + 1, Math.floor(max / step) + 1);
  const bins: HistogramBin[] = [];
  for (let i = first; i < last; i++) bins.push({ from: i * step, to: (i + 1) * step, count: 0 });
  for (const v of values) bins[Math.min(bins.length - 1, Math.floor(v / step) - first)].count++;
  return { bins, step };
}

export function buildReport(state: StrategyState, trades: readonly StrategyTrade[], lastTime: number): ReportData {
  const initial = state.initialCapital;
  const ordered = [...trades].sort((a, b) => a.entry.time - b.entry.time);
  const rows: TradeRow[] = ordered.map((trade, i) => ({
    no: i + 1,
    trade,
    pnlPct: pctOf(trade.pnl, trade),
    runupPct: pctOf(trade.maxRunup, trade),
    drawdownPct: pctOf(trade.maxDrawdown, trade),
  }));

  // Đường vốn đi theo thứ tự ĐÓNG lệnh: đó là lúc lãi/lỗ thành hiện thực.
  const closedRows = rows.filter((r) => r.trade.exit && r.trade.pnl != null).sort((a, b) => a.trade.exit!.time - b.trade.exit!.time);
  const first = ordered[0]?.entry.time ?? lastTime;
  const curve: EquityPoint[] = [{ index: 0, time: first, equity: initial, drawdown: 0, drawdownPct: 0 }];
  let equity = initial;
  let peak = initial;
  let cumulative = 0;
  closedRows.forEach((row, i) => {
    const { trade } = row;
    const before = equity;
    equity += trade.pnl!;
    cumulative += trade.pnl!;
    row.cumulative = cumulative;
    const low = Math.min(before - (trade.maxDrawdown ?? 0), equity);
    const drawdown = Math.min(0, low - peak);
    curve.push({
      index: i + 1,
      time: trade.exit!.time,
      equity,
      drawdown,
      drawdownPct: peak > 0 ? (drawdown / peak) * 100 : 0,
      trade,
      no: row.no,
    });
    peak = Math.max(peak, equity);
  });

  // Điểm "hiện tại" ở nến cuối, chỉ khi lệnh đang mở làm vốn khác với lúc đóng lệnh gần nhất.
  const lastPoint = curve[curve.length - 1];
  if (closedRows.length && lastTime > lastPoint.time && state.openPnl) {
    const drawdown = Math.min(0, state.equity - peak);
    curve.push({
      index: curve.length,
      time: lastTime,
      equity: state.equity,
      drawdown,
      drawdownPct: peak > 0 ? (drawdown / peak) * 100 : 0,
      live: true,
    });
  }

  const all = sideStats(ordered);
  const maxDrawdownPct = curve.length > 1 ? Math.min(...curve.map((p) => p.drawdownPct)) : undefined;
  // Lợi nhuận ròng tính trên lệnh đã đóng, để KPI, bảng và danh sách lệnh cộng khớp nhau.
  const netPct = initial ? (all.netProfit / initial) * 100 : undefined;

  return {
    state,
    rows,
    curve,
    benchmark: benchmarkCurve(state, rows, lastTime),
    all,
    long: sideStats(ordered.filter((t) => t.side === "long")),
    short: sideStats(ordered.filter((t) => t.side === "short")),
    netPct,
    maxDrawdownPct: maxDrawdownPct ? Math.abs(maxDrawdownPct) : undefined,
    recoveryFactor: state.maxDrawdown ? all.netProfit / Math.abs(state.maxDrawdown) : undefined,
    calmar: state.cagr != null && maxDrawdownPct ? state.cagr / Math.abs(maxDrawdownPct) : undefined,
    histogram: histogramOf(rows.map((r) => r.pnlPct).filter((v): v is number => v != null && Number.isFinite(v))),
    span: ordered.length ? { from: first, to: lastTime } : undefined,
  };
}

/** Lợi nhuận % so với vốn ban đầu tại một thời điểm, của chiến lược và của Mua & giữ. */
export interface BenchmarkPoint {
  time: number;
  strategy: number;
  hold: number;
  /** Số thứ tự lệnh được đóng tại mốc này, khớp với danh sách lệnh; không có nếu chỉ là lúc vào lệnh. */
  no?: number;
}

/**
 * Đường so sánh chiến lược với Mua & giữ. Báo cáo không có giá từng nến, nhưng mỗi lần khớp lệnh đều
 * có giá thật: tại đó tính được cả hai bên (lệnh còn mở định giá theo giá khớp). Điểm cuối lấy thẳng
 * số của engine ở nến cuối. Trả về mảng rỗng khi chưa có lệnh hoặc engine không tính Mua & giữ.
 */
export function benchmarkCurve(state: StrategyState, rows: TradeRow[], lastTime: number): BenchmarkPoint[] {
  const initial = state.initialCapital;
  const base = rows[0]?.trade.entry.price;
  if (!initial || !base || state.buyHoldPct == null) return [];

  const fills = rows
    .flatMap(({ no, trade }) => [
      { time: trade.entry.time, price: trade.entry.price, no, trade, exit: false },
      ...(trade.exit ? [{ time: trade.exit.time, price: trade.exit.price, no, trade, exit: true }] : []),
    ])
    // Cùng một nến thì vào trước, thoát sau, để lệnh vào và thoát ngay trong nến vẫn đúng.
    .sort((a, b) => a.time - b.time || Number(a.exit) - Number(b.exit));

  const points: BenchmarkPoint[] = [];
  const open = new Set<StrategyTrade>();
  let realized = 0;
  let closed: number | undefined;
  fills.forEach(({ time, price, no, trade, exit }, i) => {
    if (exit) {
      closed = no;
      open.delete(trade);
      realized += trade.pnl ?? 0;
    } else open.add(trade);
    if (fills[i + 1]?.time === time) return;
    let floating = 0;
    for (const t of open) floating += (price - t.entry.price) * t.qty * (t.side === "short" ? -1 : 1);
    points.push({ time, strategy: ((realized + floating) / initial) * 100, hold: (price / base - 1) * 100, no: closed });
    closed = undefined;
  });

  if (points[points.length - 1].time >= lastTime) points.pop();
  points.push({ time: lastTime, strategy: (state.equity / initial - 1) * 100, hold: state.buyHoldPct });
  return points;
}

/** Danh sách lệnh dạng bảng để xuất Excel: dòng đầu là tiêu đề, số giữ nguyên không định dạng. */
export function tradesSheet(rows: TradeRow[], date: (ms: number) => Date): Cell[][] {
  const head = ["Trade #", "Side", "Qty", "Entry signal", "Entry time", "Entry price", "Exit signal", "Exit time", "Exit price", "P&L", "P&L %", "Cumulative P&L", "Run-up", "Drawdown", "Commission"];
  const lines = rows.map(({ no, trade: t, pnlPct, cumulative }): Cell[] => [
    no,
    t.side,
    t.qty,
    t.entry.comment ?? t.entry.id,
    date(t.entry.time),
    t.entry.price,
    t.exit && (t.exit.comment ?? t.exit.id),
    t.exit && date(t.exit.time),
    t.exit?.price,
    t.pnl,
    pnlPct && Number(pnlPct.toFixed(4)),
    cumulative,
    t.maxRunup,
    t.maxDrawdown,
    t.commission,
  ]);
  return [head, ...lines];
}
