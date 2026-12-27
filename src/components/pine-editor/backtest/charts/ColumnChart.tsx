import { useCallback } from "react";
import EChart, { tipHtml, tooltipStyle, type BuildOption, type ColorName, type Tip } from "./EChart";

export interface Segment {
  value: number;
  color: ColorName;
}

export interface Column {
  /** Các phần xếp chồng: giá trị dương chồng lên trên đường 0, âm chồng xuống dưới. */
  segments: Segment[];
}

interface Props {
  columns: Column[];
  height?: number;
  /** Nhãn trục X tại vị trí cột (0 là mép trái cột đầu, 0.5 là giữa cột đầu). */
  xTicks: { at: number; label: string; strong?: boolean }[];
  yFormat?: (v: number) => string;
  integerY?: boolean;
  tooltip(index: number): Tip;
  /** Đường tham chiếu dọc, nét đứt, tại vị trí cột. */
  refLines?: { at: number; color: ColorName }[];
  /** Bề rộng tối đa của một cột (px). */
  maxBar?: number;
  ariaLabel: string;
}

const PAD_T = 10;
const X_AXIS = 24;


export default function ColumnChart({ columns, height = 200, xTicks, yFormat = String, integerY, tooltip, refLines = [], maxBar = 64, ariaLabel }: Props) {
  // Nơi gọi truyền mảng mới mỗi lần render; chỉ vẽ lại khi nội dung thật sự đổi.
  const key = JSON.stringify([columns, xTicks, refLines, columns.map((_, i) => tooltip(i))]);

  const build = useCallback<BuildOption>(
    (p) => {
      const n = columns.length;
      const slots = Math.max(0, ...columns.map((c) => c.segments.length));
      const labels = new Map(xTicks.map((t) => [t.at, t]));
      const muted = { color: p.muted, fontSize: 10 };

      // Chỉ phần ngoài cùng của chồng cột (theo mỗi chiều) được bo góc.
      const radius = (column: Column, slot: number) => {
        const value = column.segments[slot].value;
        const outer = !column.segments.slice(slot + 1).some((s) => s.value * value > 0);
        return !outer ? 0 : value > 0 ? [3, 3, 0, 0] : [0, 0, 3, 3];
      };

      return {
        grid: { left: 2, right: 48, top: PAD_T, height, outerBoundsMode: "none" },
        tooltip: {
          ...tooltipStyle(p),
          trigger: "axis",
          axisPointer: { type: "shadow", shadowStyle: { color: p.fg, opacity: 0.06 } },
          formatter: (params: unknown) => tipHtml(tooltip((params as { dataIndex: number }[])[0].dataIndex), p),
        },
        xAxis: [
          // Trục cột: chỉ vẽ đường số 0. Nhãn nằm ở trục thứ hai để đặt được vào mép cột.
          { type: "category", data: columns.map((_, i) => i), axisLabel: { show: false }, axisTick: { show: false }, axisLine: { lineStyle: { color: p.borderStrong } } },
          {
            type: "value",
            position: "bottom",
            min: 0,
            max: n,
            axisLine: { show: false, onZero: false },
            axisTick: { show: false },
            splitLine: { show: false },
            axisPointer: { show: false },
            axisLabel: {
              ...muted,
              hideOverlap: true,
              // Nhãn sát mép canh vào trong để không bị cắt.
              alignMinLabel: xTicks[0]?.at === 0 ? ("left" as const) : undefined,
              alignMaxLabel: xTicks[xTicks.length - 1]?.at === n ? ("right" as const) : undefined,
              customValues: xTicks.map((t) => t.at),
              formatter: (at: number) => labels.get(at)?.label ?? "",
            },
          },
        ],
        yAxis: {
          type: "value",
          position: "right",
          minInterval: integerY ? 1 : undefined,
          axisLine: { show: false },
          axisTick: { show: false },
          splitLine: { lineStyle: { color: p.borderFaint } },
          axisLabel: { ...muted, formatter: (v: number) => yFormat(v) },
        },
        series: [
          ...Array.from({ length: slots }, (_, slot) => ({
            type: "bar" as const,
            stack: "total",
            barCategoryGap: "14%",
            barMaxWidth: maxBar,
            data: columns.map((c) => {
              const seg = c.segments[slot];
              return seg?.value ? { value: seg.value, itemStyle: { color: p[seg.color], borderRadius: radius(c, slot) } } : 0;
            }),
          })),
          {
            type: "line",
            xAxisIndex: 1,
            data: [],
            markLine: {
              silent: true,
              z: 4,
              symbol: "none",
              label: { show: false },
              data: refLines.map((l) => ({ xAxis: l.at, lineStyle: { color: p[l.color], width: 1.5, type: "dashed" } })),
            },
          },
        ],
      };
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` gói toàn bộ dữ liệu vẽ.
    [key, height, integerY, maxBar],
  );

  return columns.length ? <EChart build={build} height={PAD_T + height + X_AXIS} ariaLabel={ariaLabel} /> : null;
}
