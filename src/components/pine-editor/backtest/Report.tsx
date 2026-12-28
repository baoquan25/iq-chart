import { useMemo, useRef, useState, type ReactNode } from "react";
import type { ScriptRun, StrategyTrade } from "@luxalgo/vela";
import { closedRows, type Side } from "./breakdown";
import BenchmarkChart from "./charts/BenchmarkChart";
import { CSS_COLORS } from "./charts/EChart";
import EquityChart from "./charts/EquityChart";
import { Segmented } from "./charts/shared";
import TradeAnalysis, { ANALYSIS_VIEWS, type AnalysisView } from "./charts/TradeAnalysis";
import { makeFormat, tone, tradeCount, type Fmt } from "./format";
import { buildReport, tradesSheet, type ReportData, type SideStats } from "./metrics";
import NumberSetting from "./NumberSetting";
import TradesTable from "./TradesTable";
import { buildXlsx } from "./xlsx";
import { ExcelIcon, LedgerIcon, OverviewIcon } from "../../shared/icons";

/** Thiết lập cho backtest trên thanh công cụ của báo cáo. */
export interface BacktestSettings {
  /** Phí mỗi lần khớp, tính theo %. */
  fee: number;
  /** Vốn ban đầu; `null` là theo script hoặc mặc định. */
  capital: number | null;
}

export interface Backtest {
  run: ScriptRun;
  trades: readonly StrategyTrade[];
}

interface Props {
  backtest: Backtest | null;
  /** Ngôn ngữ của chart, để định dạng số và ngày. */
  locale: string;
  /** Múi giờ đang hiển thị trên chart, để giờ vào/ra lệnh khớp với trục thời gian. */
  timeZone: string;
  settings: BacktestSettings;
  /** `fee: null` là trả phí về mặc định. */
  onSettingsChange(patch: { fee?: number | null; capital?: number | null }): void;
  /** Đang xem toàn khung: biểu đồ cao hơn. */
  expanded?: boolean;
  /** Nút phụ đặt sau nút xuất Excel trên đầu báo cáo. */
  actions?: ReactNode;
}

const PAGES = [
  ["overview", "Overview", <OverviewIcon key="overview" />],
  ["trades", "Trades", <LedgerIcon key="trades" />],
] as const;
type Page = (typeof PAGES)[number][0];

const PERFORMANCE_VIEWS = [
  ["detail", "Detailed analysis"],
  ["benchmark", "Benchmark"],
  ["growth", "Run-up and drawdown"],
] as const;
type PerformanceView = (typeof PERFORMANCE_VIEWS)[number][0];

const SIDES = [
  ["all", "All"],
  ["long", "Long"],
  ["short", "Short"],
] as const;

const CARD = "rounded-md border border-(--border) bg-(--panel) p-4";

/** Chỉ số đầu báo cáo, ba tầng: tên, số lớn dễ đọc, và một dòng giải thích số đó. */
function Kpi({ label, value, sub, className = "", hint }: { label: string; value: string; sub: ReactNode; className?: string; hint?: string }) {
  return (
    <div className="min-w-0" title={hint}>
      <div className="truncate text-[12px] text-(--fg-muted)">{label}</div>
      <div className={`mt-1 truncate text-[15px] leading-6 font-semibold tabular-nums ${className || "text-(--fg-bright)"}`}>{value}</div>
      <div className="mt-0.5 truncate text-[12px] text-(--fg-muted) tabular-nums">{sub}</div>
    </div>
  );
}

/** Tiêu đề một mục lớn của báo cáo, kèm một câu mô tả. */
function SectionHead({ title, sub }: { title: string; sub: string }) {
  return (
    <div className="mt-2 mb-2.5">
      <h3 className="text-[15px] font-semibold text-(--fg-bright)">{title}</h3>
      <p className="mt-0.5 text-[12px] text-(--fg-muted)">{sub}</p>
    </div>
  );
}

type Row = [label: string, get: (s: SideStats) => ReactNode, hint?: string] | string;

/** Cột tên chỉ số đứng yên khi cuộn ngang; cần nền đặc để các cột số trượt bên dưới. */
const STICKY_LABEL = "sticky left-0 z-[1] bg-(--panel) pr-2 text-left";

/** Cột số trên khung hẹp là một điểm dừng khi vuốt ngang; `snap-always` để một lần vuốt không nhảy quá một cột. */
const SNAP_COLUMN = "@max-lg:snap-start @max-lg:snap-always";

/** Nút `‹ ›` cạnh tên cột; đệm rộng (bù bằng lề âm) để ngón tay bấm trúng mà dòng không cao thêm. */
const COLUMN_ARROW = "-my-2 cursor-pointer px-2 py-2 text-[14px] leading-4 text-(--fg-muted) active:text-(--fg-bright) @lg:hidden";

/**
 * Bảng ba cột Tất cả / Long / Short; một chuỗi trong `rows` là dòng tiêu đề nhóm. Khung hẹp (điện thoại)
 * chỉ hiện cột tên (rộng 9rem) và một cột số, vuốt ngang hoặc bấm mũi tên để sang cột kế.
 */
function SideTable({ rows, sides }: { rows: Row[]; sides: SideStats[] }) {
  /** Bấm mũi tên trên khung hẹp: cuộn ngang đúng bề rộng một cột số. */
  const step = (button: HTMLElement, direction: -1 | 1) => {
    const width = button.closest("th")!.offsetWidth;
    button.closest(".overflow-x-auto")?.scrollBy({ left: direction * width, behavior: "smooth" });
  };

  return (
    // Bề ngang hẹp: 9rem cột tên + ba cột, mỗi cột bằng phần khung còn lại (100% − 9rem).
    <table className="w-full text-right text-[12px] whitespace-nowrap tabular-nums @max-lg:w-[calc(300%-18rem)] @max-lg:table-fixed">
      <colgroup>
        <col className="@max-lg:w-36" />
        <col span={3} />
      </colgroup>
      <thead className="text-(--fg-muted)">
        <tr className="*:py-2 *:pl-3 *:text-[11px] *:font-medium">
          <th className={`${STICKY_LABEL} pl-0!`}>Metric</th>
          {SIDES.map(([key, text], i) => (
            <th key={key} className={SNAP_COLUMN}>
              {/* Mũi tên báo còn cột ở bên đó, bấm để sang cột ấy. */}
              {i > 0 && (
                <button type="button" aria-label="Previous column" onClick={(e) => step(e.currentTarget, -1)} className={COLUMN_ARROW}>
                  ‹
                </button>
              )}
              {text}
              {i < SIDES.length - 1 && (
                <button type="button" aria-label="Next column" onClick={(e) => step(e.currentTarget, 1)} className={`-mr-2 ${COLUMN_ARROW}`}>
                  ›
                </button>
              )}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) =>
          typeof row === "string" ? (
            <tr key={row}>
              <th colSpan={4} className="pt-4 pb-1.5 text-left text-[11px] font-semibold tracking-wide text-(--fg-muted) uppercase">
                {/* Tên nhóm đứng yên khi cuộn ngang. */}
                <span className="sticky left-0">{row}</span>
              </th>
            </tr>
          ) : (
            <tr key={row[0]} className="group border-t border-(--border-faint) *:py-2 *:pl-3 hover:bg-(--seg-track)">
              <th className={`${STICKY_LABEL} pl-0! font-normal text-(--fg) group-hover:bg-[image:linear-gradient(var(--seg-track),var(--seg-track))]`} title={row[2]}>
                {row[0]}
              </th>
              {sides.map((s, i) => (
                <td key={i} className={`text-(--fg-bright) ${SNAP_COLUMN}`}>
                  {row[1](s)}
                </td>
              ))}
            </tr>
          ),
        )}
      </tbody>
    </table>
  );
}

/** Chỉ số trong lưới, không nền (mục So với tham chiếu). */
function Tile({ label, value, sub, hint }: { label: string; value: ReactNode; sub?: ReactNode; hint?: string }) {
  return (
    <div className="min-w-0" title={hint}>
      <div className="truncate text-[11px] text-(--fg-muted)">{label}</div>
      <div className="mt-0.5 truncate text-[15px] font-semibold text-(--fg-bright)">{value}</div>
      {sub && <div className="truncate text-[11px] text-(--fg-muted) tabular-nums">{sub}</div>}
    </div>
  );
}

/** Tiền có dấu, màu theo lãi/lỗ, kèm % nhỏ phía sau. */
const money = (fmt: Fmt, value: number | undefined, pct?: number) => (
  <span className={tone(value)}>
    {fmt.signed(value)}
    {pct != null && Number.isFinite(pct) && <span className="ml-1.5 text-[11px] text-(--fg-muted)">{fmt.signedPct(pct)}</span>}
  </span>
);

/** Một bên trong phần so sánh; ô màu trước tên cũng là chú giải của biểu đồ bên dưới. */
function Side({ label, color, value, unit, sub, className = "text-(--fg-bright)" }: { label: string; color?: string; value: string; unit?: string; sub: string; className?: string }) {
  return (
    <div className="min-w-0">
      <div className="flex items-center gap-1.5 text-[12px] text-(--fg-muted)">
        {color && <span aria-hidden="true" className="size-2 shrink-0 rounded-[2px]" style={{ background: color }} />}
        <span className="truncate">{label}</span>
      </div>
      <div className={`mt-1 flex flex-wrap items-baseline gap-x-1 text-[18px] leading-6 font-semibold ${className}`}>
        {value}
        {unit && <span className="text-[11px] leading-none font-normal text-(--fg-muted)">{unit}</span>}
      </div>
      <div className="mt-0.5 truncate text-[12px] text-(--fg-muted) tabular-nums">{sub}</div>
    </div>
  );
}

/** So sánh chiến lược với Mua & giữ: kết quả hai bên, đường lợi nhuận theo thời gian, rồi các chỉ số. */
function Benchmark({ data, fmt, expanded }: { data: ReportData; fmt: Fmt; expanded: boolean }) {
  const { state, benchmark } = data;
  const last = benchmark[benchmark.length - 1];
  if (!last) return <p className="py-10 text-center text-(--fg-muted)">No trades to compare with Buy &amp; hold yet.</p>;

  const holdPnl = (last.hold / 100) * state.initialCapital;
  const pnl = state.equity - state.initialCapital;
  const gap = last.strategy - last.hold;
  return (
    <div className="grid grid-cols-1 gap-4">
      <div className="grid max-w-2xl grid-cols-3 gap-x-4">
        <Side label="Strategy" color={CSS_COLORS.accent} value={fmt.signedPct(last.strategy)} sub={fmt.signed(pnl)} />
        <Side label="Buy & hold" color={CSS_COLORS.muted} value={fmt.signedPct(last.hold)} sub={fmt.signed(holdPnl)} />
        <Side label="Difference" value={fmt.signed(gap)} unit="% pts" sub={fmt.signed(pnl - holdPnl)} className={tone(gap) || undefined} />
      </div>
      <BenchmarkChart points={benchmark} fmt={fmt} height={expanded ? 260 : 200} />
      <div className="grid grid-cols-2 gap-x-4 gap-y-3 @3xl:grid-cols-4">
        <Tile label="Final equity" value={fmt.num(state.equity)} />
        <Tile label="Buy & hold equity" value={fmt.num(state.initialCapital + holdPnl)} />
        <Tile label="CAGR" value={fmt.pct(state.cagr)} hint="Compound annual growth rate" />
        <Tile label="Sharpe / Sortino" value={`${fmt.num(state.sharpe)} / ${fmt.num(state.sortino)}`} />
      </div>
      <p className="text-[11px] text-(--fg-muted)">
        Buy &amp; hold: all initial capital buys at the first entry price and is held until the last bar. Returns are measured at each trade entry and exit
        {data.all.open > 0 && ", including open trades"}, and at the last bar; the straight lines between them are not actual price movement.
      </p>
    </div>
  );
}

/** Số tiền gõ theo ngôn ngữ của chart ("100,000" hoặc "100.000"); phải lớn hơn 0. */
function parseAmount(input: string, fmt: Fmt) {
  const decimal = fmt.num(1.5, 1).charAt(1);
  const group = decimal === "." ? "," : ".";
  const value = Number(input.split(group).join("").replace(decimal, ".").replace(/\s/g, ""));
  return Number.isFinite(value) && value > 0 ? value : undefined;
}

/** Phí %, nhận cả dấu phẩy lẫn dấu chấm thập phân; không âm. */
function parseRate(input: string) {
  const value = Number(input.replace("%", "").replace(",", "."));
  return Number.isFinite(value) && value >= 0 ? value : undefined;
}

export default function Report({ backtest, locale, timeZone, settings, onSettingsChange, expanded = false, actions }: Props) {
  const [page, setPage] = useState<Page>("overview");
  const root = useRef<HTMLDivElement>(null);
  const [perf, setPerf] = useState<PerformanceView>("detail");
  const [analysis, setAnalysis] = useState<AnalysisView>("distribution");
  const [side, setSide] = useState<Side>("all");
  const fmt = useMemo(() => makeFormat(locale, timeZone), [locale, timeZone]);
  const strategy = backtest?.run.strategy;
  const data = useMemo(
    () => (backtest && strategy ? buildReport(strategy, backtest.trades, backtest.run.time) : null),
    [backtest, strategy],
  );

  if (!backtest || !strategy || !data) {
    return (
      <div className="flex h-full min-h-24 items-center justify-center text-(--fg-muted)">
        Run a script with <code className="mx-1 rounded bg-(--surface) px-1">strategy()</code> to see the backtest report.
      </div>
    );
  }

  const { all, long, short, state, curve } = data;
  const initial = state.initialCapital;
  const sides = [all, long, short];
  const capital = settings.capital ?? initial;
  const sideStats = side === "all" ? all : side === "long" ? long : short;

  function exportExcel() {
    // Excel không lưu múi giờ, nên đổi mốc giờ sang giờ đang hiển thị trên chart.
    const parts = new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" });
    const local = (ms: number) => {
      const get = Object.fromEntries(parts.formatToParts(ms).map((part) => [part.type, Number(part.value)]));
      return new Date(Date.UTC(get.year, get.month - 1, get.day, get.hour, get.minute, get.second));
    };
    const url = URL.createObjectURL(buildXlsx("Trades", tradesSheet(data!.rows, local)));
    const link = document.createElement("a");
    link.href = url;
    link.download = `${backtest!.run.title || "strategy"}-trades.xlsx`.replace(/[\\/:*?"<>|]+/g, "_");
    link.click();
    URL.revokeObjectURL(url);
  }

  const kpis = (
    <div className="grid grid-cols-2 gap-x-6 gap-y-4 px-1 pt-1 pb-1 @xl:grid-cols-3 @3xl:grid-cols-5">
      <Kpi
        label="Net profit"
        value={fmt.signed(all.netProfit)}
        sub={<><span className={tone(all.netProfit)}>{fmt.signedPct(data.netPct)}</span> of initial capital</>}
        className={tone(all.netProfit)}
        hint={`Profit/loss of closed trades, after commission${state.openPnl ? `. Open: ${fmt.signed(state.openPnl)}` : ""}`}
      />
      <Kpi label="Closed trades" value={String(all.closed)} sub={all.open ? `${tradeCount(all.open)} open` : "No open trades"} />
      <Kpi
        label="Win rate"
        value={fmt.pct(all.winRate)}
        sub={<><span className="text-(--profit)">{all.wins} won</span> · <span className="text-(--loss)">{all.losses} lost</span></>}
      />
      <Kpi label="Max drawdown" value={fmt.num(state.maxDrawdown)} sub={`${fmt.pct(data.maxDrawdownPct)} of peak equity`} hint="Largest drop from peak equity, including unrealized losses within trades" />
      <Kpi label="Profit factor" value={fmt.num(all.profitFactor, 3)} sub="Gross profit ÷ gross loss" className={tone((all.profitFactor ?? 1) - 1)} hint="Above 1 means profitable" />
    </div>
  );

  const detailRows: Row[] = [
    "Returns",
    ["Net profit", (s) => money(fmt, s.netProfit, initial ? (s.netProfit / initial) * 100 : undefined)],
    ["Gross profit", (s) => fmt.num(s.grossProfit)],
    ["Gross loss", (s) => fmt.num(s.grossLoss)],
    ["Fee rate", (s) => fmt.pct(s.feePct), "Charged on the value of each fill: once on entry, once on exit"],
    ["Commission", (s) => fmt.num(s.commission), "Already included in each trade's profit/loss"],
    ["Profit factor", (s) => fmt.num(s.profitFactor), "Gross profit / gross loss"],
    ["Expectancy per trade", (s) => money(fmt, s.avgPnl, s.avgPnlPct), "Average profit/loss of a closed trade"],
    "Trades",
    ["Closed trades", (s) => s.closed],
    ["Open trades", (s) => s.open],
    ["Won / lost / even", (s) => `${s.wins} / ${s.losses} / ${s.even}`],
    ["Win rate", (s) => fmt.pct(s.winRate)],
    ["Average winning trade", (s) => money(fmt, s.avgWin, s.avgWinPct)],
    ["Average losing trade", (s) => money(fmt, s.avgLoss, s.avgLossPct)],
    ["Average win / average loss", (s) => fmt.num(s.payoff)],
    ["Largest winning trade", (s) => money(fmt, s.largestWin, s.largestWinPct)],
    ["Largest losing trade", (s) => money(fmt, s.largestLoss, s.largestLossPct)],
    ["Max position size", (s) => fmt.num(s.maxQty, s.maxQty % 1 ? 4 : 0)],
    "Holding time",
    ["Average", (s) => fmt.duration(s.avgDuration)],
    ["Winning trades", (s) => fmt.duration(s.avgWinDuration)],
    ["Losing trades", (s) => fmt.duration(s.avgLossDuration)],
  ];

  const withPct = (value: ReactNode, pct: string) => (
    <>
      {value}
      <span className="ml-1.5 text-[11px] text-(--fg-muted)">{pct}</span>
    </>
  );

  /** Mục Tăng trưởng và suy giảm: ba nhóm, mỗi dòng gồm tên, câu giải thích và giá trị. */
  const growthGroups: [title: string, rows: [label: string, value: ReactNode][]][] = [
    [
      "Capital",
      [
        ["Initial capital", fmt.num(initial)],
        ["Current equity", withPct(fmt.num(state.equity), fmt.signedPct(initial ? ((state.equity - initial) / initial) * 100 : undefined))],
        ["Open profit/loss", money(fmt, state.openPnl)],
        ["Commission", fmt.num(all.commission)],
        ["CAGR", fmt.pct(state.cagr)],
      ],
    ],
    [
      "Run-up and drawdown",
      [
        ["Max run-up", fmt.num(state.maxRunup)],
        ["Max drawdown", withPct(<span className="text-(--loss)">{fmt.num(state.maxDrawdown)}</span>, fmt.pct(data.maxDrawdownPct))],
        ["Longest losing streak", tradeCount(all.maxConsecLosses)],
      ],
    ],
    [
      "Return vs. risk",
      [
        ["Recovery factor", fmt.num(data.recoveryFactor)],
        ["Calmar", fmt.num(data.calmar)],
        ["Sharpe", fmt.num(state.sharpe)],
        ["Sortino", fmt.num(state.sortino)],
      ],
    ],
  ];

  const growth = (
    <div className="grid grid-cols-1 gap-x-8 gap-y-5 @3xl:grid-cols-3">
      {growthGroups.map(([title, rows]) => (
        <section key={title} className="min-w-0">
          <h4 className="pb-1.5 text-[11px] font-semibold tracking-wide text-(--fg-muted) uppercase">{title}</h4>
          <dl>
            {rows.map(([label, value]) => (
              <div key={label} className="flex items-center justify-between gap-3 border-t border-(--border-faint) py-2">
                <dt className="min-w-0 text-[12px] text-(--fg)">{label}</dt>
                <dd className="shrink-0 text-right text-[12px] text-(--fg-bright) tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </div>
  );

  const overview = (
    // `grid-cols-1` để cột co được theo khung; không có thì nội dung rộng nhất kéo cả báo cáo tràn ngang.
    <div className="grid grid-cols-1 gap-3">
      {kpis}

      <EquityChart
        curve={curve}
        initial={initial}
        fmt={fmt}
        height={expanded ? 300 : 220}
      />

      <SectionHead title="Performance analysis" sub="Returns, risk and comparison with buy & hold." />
      <section className={CARD}>
        <div className="mb-4">
          <Segmented label="Performance section" options={PERFORMANCE_VIEWS} value={perf} onChange={setPerf} />
        </div>
        {perf === "detail" && (
          <div className="overflow-x-auto @max-lg:snap-x @max-lg:snap-mandatory @max-lg:scroll-pl-36">
            <SideTable rows={detailRows} sides={sides} />
          </div>
        )}
        {perf === "benchmark" && <Benchmark data={data} fmt={fmt} expanded={expanded} />}
        {perf === "growth" && growth}
      </section>

      <SectionHead title="Trade analysis" sub="Which trades won, which lost, and when." />
      <section className={CARD}>
        {/* Hai nhóm nút luôn cùng một hàng; khung quá hẹp thì cuộn ngang. */}
        <div className="mb-4 flex items-center justify-between gap-2 overflow-x-auto [scrollbar-width:none]">
          <Segmented label="Analysis section" options={ANALYSIS_VIEWS} value={analysis} onChange={setAnalysis} />
          <Segmented label="Trade side" options={SIDES} value={side} onChange={setSide} />
        </div>
        <TradeAnalysis view={analysis} rows={closedRows(data.rows, side)} stats={sideStats} fmt={fmt} timeZone={timeZone} expanded={expanded} />
      </section>
    </div>
  );

  return (
    <div ref={root} className="@container">
      {/* Đầu báo cáo: trang, tên chiến lược, khoảng thời gian, nút xuất. */}
      <div className="sticky -top-2 z-[2] -mx-4 -mt-2 mb-3 flex items-start justify-between gap-x-4 bg-(--panel) @max-lg:flex-col-reverse @max-lg:items-stretch @max-lg:gap-y-1.5 px-4 pt-3 pb-2">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-[12px]">
          <Segmented
            label="Report page"
            options={PAGES}
            value={page}
            onChange={(next) => {
              setPage(next);
              // Trang mới bắt đầu từ đầu, không giữ vị trí cuộn của trang trước.
              root.current?.closest(".overflow-auto")?.scrollTo({ top: 0 });
            }}
          />
          {/* Điện thoại: hai thiết lập luôn chung một hàng. Desktop: `contents` để giữ cách tự xuống hàng như cũ. */}
          <div className="contents compact:flex compact:items-center compact:gap-x-1.5">
            <NumberSetting
              title="Initial capital"
              label="Initial capital"
              text={fmt.num(capital, capital % 1 ? 2 : 0)}
              value={fmt.num(capital, capital % 1 ? 2 : 0)}
              parse={(input) => parseAmount(input, fmt)}
              onChange={(next) => onSettingsChange({ capital: next })}
            />
            <span aria-hidden="true" className="h-4 w-px bg-(--border)" />
            <NumberSetting
              align="right"
              title="Fee per fill (%)"
              label="Fee rate"
              text={`${settings.fee}%`}
              value={String(settings.fee)}
              parse={parseRate}
              onChange={(next) => onSettingsChange({ fee: next })}
            />
          </div>
        </div>
        {/* Tên chiến lược và nút xuất luôn ở hàng đầu; khi hẹp thì thanh công cụ bên trái tự xuống hàng (khung điện thoại: xếp hẳn bên dưới). */}
        <div className="flex h-[30px] shrink-0 items-center gap-3 text-[11px] text-(--fg-muted) @max-lg:justify-between">
          <span className="flex min-w-0 items-center gap-1 whitespace-nowrap">
            <span className="max-w-48 truncate font-semibold text-(--fg-bright)" title={backtest.run.title}>
              {backtest.run.title}
            </span>
            {data.span && `· ${fmt.tradeDate(data.span.from)} – ${fmt.tradeDate(data.span.to)}`}
          </span>
          {/* Xuất Excel chỉ có trên desktop. */}
          <button
            type="button"
            disabled={!data.rows.length}
            onClick={exportExcel}
            className="flex compact:hidden cursor-pointer items-center rounded-md p-1 text-(--fg) hover:bg-(--hover) disabled:cursor-default disabled:opacity-40"
            title="Export to Excel"
            aria-label="Export to Excel"
          >
            <ExcelIcon />
          </button>
          {actions}
        </div>
      </div>

      <div className="pb-3">
        {page === "overview" && overview}
        {page === "trades" &&
          (data.rows.length ? (
            <div className="overflow-x-auto">
              <TradesTable rows={data.rows} fmt={fmt} openPnl={state.openPnl} />
            </div>
          ) : (
            <p className="py-8 text-center text-(--fg-muted)">The strategy has no trades in the loaded data.</p>
          ))}
      </div>
    </div>
  );
}
