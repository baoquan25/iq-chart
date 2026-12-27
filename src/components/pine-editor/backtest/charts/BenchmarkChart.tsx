import { useCallback } from "react";
import type { Fmt } from "../format";
import { niceTicks, type BenchmarkPoint } from "../metrics";
import EChart, { tipHtml, tooltipStyle, type BuildOption } from "./EChart";

interface Props {
  points: BenchmarkPoint[];
  fmt: Fmt;
  /** Chiều cao vùng vẽ. */
  height: number;
}

const AXIS_W = 52;
const PAD_L = 4;
const PAD_T = 10;
const X_AXIS = 26;
/** Bề rộng tối thiểu (px) cho một cặp cột; hẹp hơn thì bớt mốc. */
const MIN_GROUP = 26;

/** Mốc để vẽ cột: mỗi lần thoát lệnh, và nến cuối. Nhiều quá thì lấy cách đều, luôn giữ mốc cuối. */
function columnsOf(points: BenchmarkPoint[], max: number) {
  const all = points.filter((point, i) => point.no != null || i === points.length - 1);
  if (all.length <= max) return all;
  return Array.from({ length: max }, (_, i) => all[Math.round(((i + 1) * all.length) / max) - 1]);
}

/**
 * Lợi nhuận % tính đến từng lần thoát lệnh, mỗi mốc một cặp cột: chiến lược (màu nhấn) cạnh
 * Mua & giữ (xám). Cột hướng lên là lãi, hướng xuống là lỗ.
 */
export default function BenchmarkChart({ points, fmt, height }: Props) {
  const last = points[points.length - 1];

  const build = useCallback<BuildOption>(
    (p, width) => {
      const plotW = Math.max(1, width - PAD_L - AXIS_W);
      const columns = columnsOf(points, Math.max(1, Math.floor(plotW / MIN_GROUP)));
      const barWidth = Math.max(4, Math.min(20, Math.floor(((plotW / columns.length) * 0.7 - 2) / 2)));

      const values = columns.flatMap((point) => [point.strategy, point.hold]);
      const yTicks = niceTicks(Math.min(0, ...values), Math.max(0, ...values), 4);
      const step = yTicks[1] - yTicks[0];
      const digits = step >= 1 && Number.isInteger(step) ? 0 : step >= 0.1 ? 1 : 2;
      const muted = { color: p.muted, fontSize: 11 };

      const bars = (key: "strategy" | "hold", color: string) => ({
        type: "bar" as const,
        barWidth,
        // Khe 2px giữa hai cột của một cặp.
        barGap: `${(2 / barWidth) * 100}%`,
        itemStyle: { color },
        // Chỉ bo đầu cột, chân cột nằm trên vạch 0%.
        data: columns.map((point) => ({
          value: point[key],
          itemStyle: { borderRadius: point[key] >= 0 ? [3, 3, 0, 0] : [0, 0, 3, 3] },
        })),
      });

      return {
        grid: { left: PAD_L, right: AXIS_W, top: PAD_T, height, outerBoundsMode: "none" },
        tooltip: {
          ...tooltipStyle(p),
          trigger: "axis",
          transitionDuration: 0,
          axisPointer: { type: "shadow", shadowStyle: { color: p.fg, opacity: 0.06 } },
          formatter: (params: unknown) => {
            const point = columns[(params as { dataIndex: number }[])[0]?.dataIndex];
            if (!point) return "";
            return tipHtml(
              {
                title: `${point.no != null ? `Exit of trade #${point.no}` : "Now"} · ${fmt.stamp(point.time)}`,
                rows: [
                  ["Strategy", fmt.signedPct(point.strategy), "accent"],
                  ["Buy & hold", fmt.signedPct(point.hold), "tipMuted"],
                  ["Difference", `${fmt.signed(point.strategy - point.hold)} % pts`],
                ],
              },
              p,
            );
          },
        },
        xAxis: {
          type: "category",
          data: columns.map((point) => (point.no != null ? `#${point.no}` : "Now")),
          axisTick: { show: false },
          axisLine: { onZero: false, show: false },
          axisLabel: { ...muted, margin: 10, hideOverlap: true },
        },
        yAxis: {
          type: "value",
          position: "right",
          min: yTicks[0],
          max: yTicks[yTicks.length - 1],
          interval: step,
          axisLine: { show: false },
          axisTick: { show: false },
          // Vạch 0% đậm hơn các vạch lưới: chân của mọi cột.
          splitLine: { lineStyle: { width: 1, color: yTicks.map((tick) => (tick === 0 ? p.borderStrong : p.borderFaint)) } },
          axisLabel: { ...muted, formatter: (value: number) => fmt.pct(value, digits) },
        },
        series: [bars("strategy", p.accent), bars("hold", p.muted)],
      };
    },
    [points, fmt, height],
  );

  return (
    <EChart
      build={build}
      height={PAD_T + height + X_AXIS}
      ariaLabel={`Return up to each trade exit: strategy now ${fmt.signedPct(last.strategy)}, buy and hold ${fmt.signedPct(last.hold)}.`}
    />
  );
}
