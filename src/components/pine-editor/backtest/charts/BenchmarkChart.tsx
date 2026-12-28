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
const PAD_L = 6;
const PAD_T = 10;
const X_AXIS = 26;
const LABEL_GAP = 80;
const DAY = 86_400_000;
/** Khoảng cách trung bình tối thiểu (px) giữa hai điểm để hiện chấm; dày hơn thì chỉ vẽ đường. */
const MIN_DOT_GAP = 24;

/**
 * Lợi nhuận % theo thời gian: chiến lược (màu nhấn) và Mua & giữ (xám), mỗi lần khớp lệnh một điểm.
 * Nối thẳng, không bo cong: giữa hai lần khớp không có dữ liệu nên không vẽ thêm đỉnh, đáy nào.
 */
export default function BenchmarkChart({ points, fmt, height }: Props) {
  const last = points[points.length - 1];

  const build = useCallback<BuildOption>(
    (p, width) => {
      const plotW = Math.max(1, width - PAD_L - AXIS_W);
      const from = points[0].time;
      const span = points[points.length - 1].time - from;
      const timeOnly = span < 2 * DAY;
      // Nhãn đặt giữa các khoảng đều nhau để không bị cắt ở hai mép; nhãn ngày cách nhau ít nhất một ngày.
      const labels = Math.max(1, Math.min(Math.floor(plotW / LABEL_GAP), timeOnly ? Infinity : Math.floor(span / DAY)));
      const xTicks = span ? Array.from({ length: labels }, (_, i) => from + ((i + 0.5) / labels) * span) : [from];

      const values = points.flatMap((point) => [point.strategy, point.hold]);
      const yTicks = niceTicks(Math.min(0, ...values), Math.max(0, ...values), 4);
      const step = yTicks[1] - yTicks[0];
      const digits = step >= 1 && Number.isInteger(step) ? 0 : step >= 0.1 ? 1 : 2;
      const muted = { color: p.muted, fontSize: 11 };

      const line = (key: "strategy" | "hold", color: string, lineWidth: number, z: number) => ({
        type: "line" as const,
        data: points.map((point) => [point.time, point[key]]),
        showSymbol: points.length * MIN_DOT_GAP <= plotW,
        symbol: "circle",
        symbolSize: 5,
        itemStyle: { color },
        lineStyle: { width: lineWidth, color, join: "round" as const },
        z,
      });

      return {
        grid: { left: PAD_L, right: AXIS_W, top: PAD_T, height, outerBoundsMode: "none" },
        tooltip: {
          ...tooltipStyle(p),
          trigger: "axis",
          transitionDuration: 0,
          axisPointer: { type: "line", lineStyle: { color: p.borderStrong, type: "solid", width: 1 } },
          formatter: (params: unknown) => {
            const index = (params as { dataIndex: number }[])[0]?.dataIndex;
            const point = points[index];
            if (!point) return "";
            const event = point.no != null ? `Exit of trade #${point.no}` : index === points.length - 1 ? "Now" : "Trade entry";
            return tipHtml(
              {
                title: `${event} · ${fmt.stamp(point.time)}`,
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
          type: "value",
          // Chỉ có một điểm thì nới hai bên để điểm nằm giữa.
          min: span ? from : from - 1,
          max: span ? from + span : from + 1,
          axisTick: { show: false },
          axisLine: { show: false },
          splitLine: { show: false },
          axisLabel: { ...muted, margin: 10, customValues: xTicks, formatter: (time: number) => fmt.axisDate(time, timeOnly) },
        },
        yAxis: {
          type: "value",
          position: "right",
          min: yTicks[0],
          max: yTicks[yTicks.length - 1],
          interval: step,
          axisLine: { show: false },
          axisTick: { show: false },
          // Vạch 0% đậm hơn các vạch lưới: ranh giới giữa lãi và lỗ.
          splitLine: { lineStyle: { width: 1, color: yTicks.map((tick) => (tick === 0 ? p.borderStrong : p.borderFaint)) } },
          axisLabel: { ...muted, formatter: (value: number) => fmt.pct(value, digits) },
        },
        series: [line("strategy", p.accent, 2, 3), line("hold", p.muted, 1.5, 2)],
      };
    },
    [points, fmt, height],
  );

  return (
    <EChart
      build={build}
      height={PAD_T + height + X_AXIS}
      ariaLabel={`Return over time: strategy now ${fmt.signedPct(last.strategy)}, buy and hold ${fmt.signedPct(last.hold)}.`}
    />
  );
}
