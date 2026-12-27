import { useCallback } from "react";
import { byMonth, streaksOf } from "../breakdown";
import { tradeCount, type Fmt } from "../format";
import { histogramOf, type SideStats, type TradeRow } from "../metrics";
import ColumnChart from "./ColumnChart";
import EChart, { CSS_COLORS, tipHtml, tooltipStyle, type BuildOption, type ColorName } from "./EChart";
import { LegendItem } from "./shared";

const { profit: PROFIT, loss: LOSS, even: EVEN, runup: RUNUP, drawdown: DRAWDOWN } = CSS_COLORS;

/** Hàng chú giải canh giữa dưới biểu đồ. */
function Legend({ children }: { children: React.ReactNode }) {
  return <div className="mt-1 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[11px] text-(--fg-muted)">{children}</div>;
}

/** Chỉ số phía trên biểu đồ, không khung, cùng kiểu với các chỉ số đầu báo cáo. */
function Stat({ label, value, className = "" }: { label: string; value: React.ReactNode; className?: string }) {
  return (
    <div className="min-w-0">
      <div className="truncate text-[11px] text-(--fg-muted)">{label}</div>
      <div className={`mt-0.5 truncate text-[14px] leading-5 font-semibold tabular-nums ${className || "text-(--fg-bright)"}`}>{value}</div>
    </div>
  );
}

/* ───────────── Phân bổ ───────────── */

/** Vòng tỷ lệ thắng: thắng / thua / hoà, tỷ lệ thắng ở giữa. */
function WinDonut({ stats, fmt }: { stats: SideStats; fmt: Fmt }) {
  const { wins, losses, even } = stats;
  const total = wins + losses + even;
  const parts: { label: string; count: number; color: ColorName }[] = [
    { label: "Wins", count: wins, color: "profit" },
    { label: "Losses", count: losses, color: "loss" },
    { label: "Break-even", count: even, color: "even" },
  ];
  const build = useCallback<BuildOption>(
    (p) => ({
      tooltip: {
        ...tooltipStyle(p),
        trigger: "item",
        formatter: (params: unknown) => {
          const { name, value } = params as { name: string; value: number };
          return tipHtml({ rows: [[name, tradeCount(value)]] }, p);
        },
      },
      series: [
        {
          type: "pie",
          radius: [55, 73],
          label: { show: false },
          stillShowZeroSum: false,
          emptyCircleStyle: { color: p.track },
          itemStyle: { borderColor: p.panel, borderWidth: [wins, losses, even].filter(Boolean).length > 1 ? 2 : 0 },
          data: [
            { name: "Wins", value: wins, itemStyle: { color: p.profit } },
            { name: "Losses", value: losses, itemStyle: { color: p.loss } },
            { name: "Break-even", value: even, itemStyle: { color: p.even } },
          ].filter((d) => d.value),
        },
      ],
    }),
    [wins, losses, even],
  );
  return (
    <div className="flex flex-col items-center gap-4">
      <div className="relative w-[168px]">
        <EChart build={build} height={168} ariaLabel={parts.map((p) => `${p.label} ${p.count}`).join(", ")} />
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-[11px] text-(--fg)">Win rate</span>
          <span className="text-[18px] font-semibold text-(--profit)">{fmt.pct(stats.winRate)}</span>
        </div>
      </div>
      <dl className="grid w-full max-w-72 grid-cols-[1fr_auto_auto] gap-x-5 gap-y-1.5 text-[12px]">
        {parts.map((p) => (
          <div key={p.label} className="contents">
            <dt className="flex items-center gap-2 text-(--fg)">
              <span aria-hidden="true" className="size-2 rounded-full" style={{ background: CSS_COLORS[p.color] }} />
              {p.label}
            </dt>
            <dd className="text-right text-(--fg-muted) tabular-nums">{tradeCount(p.count)}</dd>
            <dd className="text-right font-medium text-(--fg-bright) tabular-nums">{fmt.pct(total ? (p.count / total) * 100 : undefined)}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function Distribution({ rows, stats, fmt, height }: { rows: TradeRow[]; stats: SideStats; fmt: Fmt; height: number }) {
  const { bins, step } = histogramOf(rows.map((r) => r.pnlPct).filter((v): v is number => v != null && Number.isFinite(v)));
  const lo = bins[0]?.from ?? 0;
  const digits = step < 1 ? 1 : 0;
  const at = (v: number | undefined) => (v == null ? null : (v - lo) / step);
  const refLines = [
    { at: at(stats.avgLossPct), color: "loss" as const },
    { at: at(stats.avgWinPct), color: "profit" as const },
  ].filter((l): l is { at: number; color: "loss" | "profit" } => l.at != null && l.at >= 0 && l.at <= bins.length);

  return (
    <div className="grid items-center gap-6 @3xl:grid-cols-[1fr_17rem]">
      <div className="min-w-0">
        <h4 className="mb-2 text-[13px] font-semibold text-(--fg-bright)">Return distribution</h4>
        {bins.length ? (
          <>
            <ColumnChart
              ariaLabel="Return distribution by trade"
              height={height}
              integerY
              columns={bins.map((b) => ({ segments: [{ value: b.count, color: b.from >= 0 ? "profit" : "loss" }] }))}
              xTicks={[...bins.map((b, i) => ({ at: i, label: fmt.pct(b.from, digits) })), { at: bins.length, label: fmt.pct(bins[bins.length - 1].to, digits) }]}
              refLines={refLines}
              tooltip={(i) => ({
                rows: [
                  ["Range", `${fmt.pct(bins[i].from, digits)} – ${fmt.pct(bins[i].to, digits)}`],
                  ["Trades", bins[i].count],
                ],
              })}
            />
            <Legend>
              <LegendItem color={LOSS} label="Loss" />
              <LegendItem color={PROFIT} label="Profit" />
              <LegendItem color={LOSS} line="dashed" label="Average loss" value={<span className="text-(--fg-bright)">{fmt.signedPct(stats.avgLossPct)}</span>} />
              <LegendItem color={PROFIT} line="dashed" label="Average profit" value={<span className="text-(--fg-bright)">{fmt.signedPct(stats.avgWinPct)}</span>} />
            </Legend>
          </>
        ) : (
          <p className="py-10 text-center text-(--fg-muted)">No closed trades yet.</p>
        )}
      </div>
      <WinDonut stats={stats} fmt={fmt} />
    </div>
  );
}

/* ───────────── Chuỗi ───────────── */

function Streaks({ rows, stats, fmt, height }: { rows: TradeRow[]; stats: SideStats; fmt: Fmt; height: number }) {
  const streaks = streaksOf(rows);
  const avg = (outcome: "win" | "loss") => {
    const list = streaks.filter((s) => s.outcome === outcome);
    return list.length ? list.reduce((a, s) => a + s.length, 0) / list.length : undefined;
  };
  const name = { win: "winning", loss: "losing", even: "break-even" } as const;
  return (
    <div>
      <div className="mb-4 grid grid-cols-2 gap-x-6 gap-y-4 px-1 @3xl:grid-cols-4">
        <Stat label="Longest winning streak" value={tradeCount(stats.maxConsecWins)} className="text-(--profit)" />
        <Stat label="Longest losing streak" value={tradeCount(stats.maxConsecLosses)} className="text-(--loss)" />
        <Stat label="Average winning streak" value={fmt.num(avg("win"), 1)} />
        <Stat label="Average losing streak" value={fmt.num(avg("loss"), 1)} />
      </div>
      {streaks.length ? (
        <>
          <ColumnChart
            ariaLabel="Consecutive winning and losing streaks in order of trade close"
            height={height}
            integerY
            yFormat={(v) => String(Math.abs(v))}
            maxBar={28}
            columns={streaks.map((s) => ({
              segments: [{ value: s.outcome === "loss" ? -s.length : s.length, color: s.outcome === "win" ? "profit" : s.outcome === "loss" ? "loss" : "even" }],
            }))}
            xTicks={streaks.map((s, i) => ({ at: i + 0.5, label: `#${s.from}` }))}
            tooltip={(i) => {
              const s = streaks[i];
              return {
                title: `${s.length}-trade ${name[s.outcome]} streak`,
                rows: [
                  ["Trades", s.from === s.to ? `#${s.from}` : `#${s.from} → #${s.to}`],
                  ["P&L", fmt.signed(s.pnl)],
                ],
              };
            }}
          />
          <Legend>
            <LegendItem color={PROFIT} label="Winning streak (up)" />
            <LegendItem color={LOSS} label="Losing streak (down)" />
            <span>Height = consecutive trades, in order of close</span>
          </Legend>
        </>
      ) : (
        <p className="py-10 text-center text-(--fg-muted)">No closed trades yet.</p>
      )}
    </div>
  );
}

/* ───────────── Theo thời gian ───────────── */

function OverTime({ rows, fmt, timeZone, height }: { rows: TradeRow[]; fmt: Fmt; timeZone: string; height: number }) {
  const buckets = byMonth(rows, timeZone);
  return (
    <div>
      <h4 className="mb-3 text-[13px] font-semibold text-(--fg-bright)">Results by entry month</h4>
      <ColumnChart
        ariaLabel="Winning, losing and break-even trades by entry time"
        height={height}
        integerY
        maxBar={56}
        columns={buckets.map((b) => ({
          segments: [
            { value: b.win, color: "profit" },
            { value: b.loss, color: "loss" },
            { value: b.even, color: "even" },
          ],
        }))}
        xTicks={buckets.map((b, i) => ({ at: i + 0.5, label: b.label }))}
        tooltip={(i) => {
          const b = buckets[i];
          return {
            title: b.label,
            rows: [
              ["Wins", b.win, "profit"],
              ["Losses", b.loss, "loss"],
              ...(b.even > 0 ? [["Break-even", b.even, "even"] as [string, number, ColorName]] : []),
              ["P&L", fmt.signed(b.pnl)],
            ],
          };
        }}
      />
      <Legend>
        <LegendItem color={PROFIT} label="Winning trades" />
        <LegendItem color={LOSS} label="Losing trades" />
        <LegendItem color={EVEN} label="Break-even" />
      </Legend>
    </div>
  );
}

/* ───────────── Biến động trong lệnh ───────────── */

function Excursions({ rows, fmt, height }: { rows: TradeRow[]; fmt: Fmt; height: number }) {
  const ordered = [...rows].sort((a, b) => a.no - b.no);
  if (!ordered.length) return <p className="py-10 text-center text-(--fg-muted)">No closed trades yet.</p>;
  const amounts = (r: TradeRow) => ({ pnl: r.trade.pnl ?? 0, favorable: Math.abs(r.trade.maxRunup ?? 0), adverse: Math.abs(r.trade.maxDrawdown ?? 0) });
  return (
    <div>
      <h4 className="mb-2 text-[13px] font-semibold text-(--fg-bright)">Trade excursions</h4>
      <ColumnChart
        ariaLabel="Net profit/loss of each trade, with favorable and adverse excursions while it was open"
        height={height}
        maxBar={14}
        yFormat={(v) => fmt.compact(v)}
        columns={ordered.map((r) => {
          const { pnl, favorable, adverse } = amounts(r);
          // Phần đậm là kết quả ròng; phần nhạt nối tiếp cho tới đỉnh lãi hoặc đáy lỗ trong lệnh.
          return {
            segments: [
              { value: pnl, color: pnl >= 0 ? "profit" : "loss" },
              { value: Math.max(0, favorable - Math.max(0, pnl)), color: "runup" },
              { value: -Math.max(0, adverse - Math.max(0, -pnl)), color: "drawdown" },
            ],
          };
        })}
        xTicks={[]}
        tooltip={(i) => {
          const r = ordered[i];
          const { pnl, favorable, adverse } = amounts(r);
          return {
            title: `Trade #${r.no} · ${r.trade.side === "long" ? "Long" : "Short"}`,
            rows: [
              [pnl >= 0 ? "Net profit" : "Net loss", `${fmt.signed(pnl)} · ${fmt.signedPct(r.pnlPct)}`, pnl >= 0 ? "profit" : "loss"],
              ["Favorable excursion", `${fmt.num(favorable)} · ${fmt.pct(Math.abs(r.runupPct ?? 0))}`, "runup"],
              ["Adverse excursion", `${fmt.num(-adverse)} · ${fmt.pct(-Math.abs(r.drawdownPct ?? 0))}`, "drawdown"],
            ],
          };
        }}
      />
      <Legend>
        <LegendItem color={PROFIT} label="Net profit" />
        <LegendItem color={LOSS} label="Net loss" />
        <LegendItem color={RUNUP} label="Favorable excursion" />
        <LegendItem color={DRAWDOWN} label="Adverse excursion" />
      </Legend>
    </div>
  );
}

/* ───────────── Khung chính ───────────── */

export type AnalysisView = "distribution" | "streaks" | "time" | "excursions";

export const ANALYSIS_VIEWS = [
  ["distribution", "Distribution"],
  ["streaks", "Streaks"],
  ["time", "Over time"],
  ["excursions", "Excursions"],
] as const;

export default function TradeAnalysis({
  view,
  rows,
  stats,
  fmt,
  timeZone,
  expanded,
}: {
  view: AnalysisView;
  rows: TradeRow[];
  stats: SideStats;
  fmt: Fmt;
  timeZone: string;
  expanded: boolean;
}) {
  const height = expanded ? 230 : 160;
  if (view === "distribution") return <Distribution rows={rows} stats={stats} fmt={fmt} height={height} />;
  if (view === "streaks") return <Streaks rows={rows} stats={stats} fmt={fmt} height={height} />;
  if (view === "time") return <OverTime rows={rows} fmt={fmt} timeZone={timeZone} height={height} />;
  return <Excursions rows={rows} fmt={fmt} height={height} />;
}
