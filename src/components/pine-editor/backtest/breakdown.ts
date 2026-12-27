import type { StrategyTrade } from "@luxalgo/vela";
import type { TradeRow } from "./metrics";

/**
 * Các cách gom lệnh chỉ phục vụ hiển thị (chuỗi, theo thời gian). Không tính lại chỉ số nào
 * của `metrics.ts`: chỉ đếm và cộng P&L của các lệnh đã đóng.
 */

export type Side = "all" | "long" | "short";

export const closedRows = (rows: TradeRow[], side: Side) =>
  rows
    .filter((r) => r.trade.exit && r.trade.pnl != null && (side === "all" || r.trade.side === side))
    .sort((a, b) => a.trade.exit!.time - b.trade.exit!.time);

/** Lệnh bị đóng do thiếu ký quỹ: engine đặt id/ghi chú lệnh thoát là "Margin call". */
export const isMarginCall = (trade: StrategyTrade) => /margin call/i.test(`${trade.exit?.id ?? ""} ${trade.exit?.comment ?? ""}`);

export type Outcome = "win" | "loss" | "even";
export const outcomeOf = (pnl: number): Outcome => (pnl > 0 ? "win" : pnl < 0 ? "loss" : "even");

export interface Streak {
  outcome: Outcome;
  length: number;
  /** Số thứ tự lệnh đầu và cuối của chuỗi. */
  from: number;
  to: number;
  pnl: number;
}

/** Các chuỗi lệnh cùng kết quả liên tiếp, theo thứ tự đóng lệnh. */
export function streaksOf(rows: TradeRow[]): Streak[] {
  const out: Streak[] = [];
  for (const { no, trade } of rows) {
    const outcome = outcomeOf(trade.pnl!);
    const last = out[out.length - 1];
    if (last && last.outcome === outcome) {
      last.length++;
      last.to = no;
      last.pnl += trade.pnl!;
    } else out.push({ outcome, length: 1, from: no, to: no, pnl: trade.pnl! });
  }
  return out;
}

export interface MonthBucket {
  label: string;
  win: number;
  loss: number;
  even: number;
  pnl: number;
}

/** Kết quả lệnh gom theo tháng trong năm lúc VÀO lệnh. */
export function byMonth(rows: TradeRow[], timeZone: string): MonthBucket[] {
  const buckets = Array.from({ length: 12 }, (_, i) => ({ label: new Date(2000, i).toLocaleString("en-US", { month: "short" }), win: 0, loss: 0, even: 0, pnl: 0 }));
  const format = new Intl.DateTimeFormat("en-US", { timeZone, month: "numeric" });
  for (const { trade } of rows) {
    const bucket = buckets[Number(format.format(trade.entry.time)) - 1];
    if (!bucket) continue;
    bucket[outcomeOf(trade.pnl!)]++;
    bucket.pnl += trade.pnl!;
  }
  return buckets;
}
