import { useState } from "react";
import { tone, tradeCount, type Fmt } from "./format";
import type { TradeRow } from "./metrics";

const PAGE = 200;

/** Cột đầu đứng yên khi cuộn ngang; cần nền đặc để các cột khác trượt bên dưới. */
const STICKY_LEFT = "sticky left-0 z-[1] bg-(--panel) text-left shadow-[4px_0_6px_-4px_rgba(0,0,0,0.15)]";
/** Nền hover phủ thêm lên nền đặc của cột đứng yên, vì --hover có thể trong suốt. */
const STICKY_HOVER = "group-hover:bg-[image:linear-gradient(var(--hover),var(--hover))]";

const STATUS = {
  open: ["OPEN", "bg-(--seg-track) text-(--fg-bright)"],
  win: ["WIN", "bg-(--profit)/15 text-(--profit)"],
  loss: ["LOSS", "bg-(--loss)/15 text-(--loss)"],
  even: ["EVEN", "bg-(--seg-track) text-(--fg-muted)"],
} as const;

/** Ô tiền kèm % ở dòng dưới. */
function Money({ value, pct, fmt, colored = true }: { value?: number; pct?: number; fmt: Fmt; colored?: boolean }) {
  if (value == null) return <span className="text-(--fg-muted)">—</span>;
  return (
    <>
      <div className={colored ? tone(value) : undefined}>{colored ? fmt.signed(value) : fmt.num(value)}</div>
      {pct != null && <div className={colored ? tone(value) : undefined}>{colored ? fmt.signedPct(pct) : fmt.pct(pct)}</div>}
    </>
  );
}

/** Danh sách lệnh: mỗi lệnh một dòng, ngày và giá vào/thoát tách thành cột riêng. */
export default function TradesTable({ rows, fmt, openPnl }: { rows: TradeRow[]; fmt: Fmt; openPnl: number }) {
  const [newestFirst, setNewestFirst] = useState(true);
  const [limit, setLimit] = useState(PAGE);
  const ordered = newestFirst ? [...rows].reverse() : rows;
  const shown = ordered.slice(0, limit);
  const openCount = rows.filter((r) => r.trade.open).length;

  return (
    <div>
      <table className="w-full min-w-[1040px] text-right text-[13px] text-(--fg-bright) tabular-nums">
        <thead className="text-(--fg-muted)">
          <tr className="border-b border-(--border-faint) *:px-3 *:py-2 *:text-[12px] *:font-normal *:whitespace-nowrap *:first:pl-5 *:last:pr-5">
            <th className={STICKY_LEFT}>
              <button
                type="button"
                className="-mx-2 cursor-pointer rounded-md px-2 py-1 hover:bg-(--seg-track) hover:text-(--fg-bright)"
                title={newestFirst ? "Sorted newest first" : "Sorted oldest first"}
                onClick={() => setNewestFirst((v) => !v)}
              >
                Trade
              </button>
            </th>
            <th className="text-left">Status</th>
            <th className="text-left">Entry date</th>
            <th className="text-left">Exit date</th>
            <th>Entry price</th>
            <th>Exit price</th>
            <th>Size</th>
            <th>Fee</th>
            <th>P&L</th>
            <th>Cumulative</th>
            <th>Run-up</th>
          </tr>
        </thead>
        <tbody>
          {shown.map(({ no, trade, pnlPct, cumulative, runupPct }) => {
            // Lệnh đang mở dùng P&L mở của tài khoản khi chỉ có đúng một lệnh mở.
            const pnl = trade.open ? (openCount === 1 ? openPnl : undefined) : trade.pnl;
            const [label, color] = STATUS[trade.open ? "open" : (pnl ?? 0) > 0 ? "win" : (pnl ?? 0) < 0 ? "loss" : "even"];
            return (
              <tr key={no} className="group border-b border-(--border-faint) leading-[22px] *:px-3 *:py-2.5 *:align-top *:whitespace-nowrap *:first:pl-5 *:last:pr-5 hover:bg-(--hover)">
                <td className={`${STICKY_LEFT} ${STICKY_HOVER}`}>
                  <span>{no}</span>
                </td>
                <td className="text-left">
                  <span className={`inline-block rounded px-2 text-[11px] leading-5 font-semibold ${color}`}>{label}</span>
                </td>
                <td className="text-left">{fmt.tradeDate(trade.entry.time)}</td>
                <td className="text-left">{trade.exit ? fmt.tradeDate(trade.exit.time) : <span className="text-(--fg-muted)">—</span>}</td>
                <td>{fmt.num(trade.entry.price)}</td>
                <td>{trade.exit ? fmt.num(trade.exit.price) : <span className="text-(--fg-muted)">—</span>}</td>
                <td>{fmt.num(trade.qty, trade.qty % 1 ? 4 : 0)}</td>
                <td>{fmt.num(trade.commission)}</td>
                <td>
                  <Money value={pnl} pct={trade.open ? undefined : pnlPct} fmt={fmt} />
                </td>
                <td>
                  <Money value={cumulative} fmt={fmt} />
                </td>
                <td>
                  <Money value={trade.maxRunup} pct={runupPct} fmt={fmt} colored={false} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {ordered.length > limit && (
        <button
          type="button"
          className="mx-auto my-2 block cursor-pointer rounded-md px-3 py-1 text-(--accent) hover:bg-(--hover)"
          onClick={() => setLimit((v) => v + PAGE)}
        >
          Show more ({tradeCount(ordered.length - limit)})
        </button>
      )}
    </div>
  );
}
