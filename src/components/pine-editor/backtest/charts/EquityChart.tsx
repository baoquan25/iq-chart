import { useCallback, useMemo, useRef, type KeyboardEvent } from "react";
import { graphic } from "echarts/core";
import type ReactEChartsCore from "echarts-for-react/lib/core";
import { isMarginCall } from "../breakdown";
import { tradeCount, type Fmt } from "../format";
import { niceTicks, type EquityPoint } from "../metrics";
import EChart, { type BuildOption, type Palette } from "./EChart";

interface Props {
  curve: EquityPoint[];
  initial: number;
  fmt: Fmt;
  /** Chiều cao vùng vẽ. */
  height?: number;
}

const AXIS_W = 56;
const PAD_L = 24;
const PAD_T = 8;
const X_AXIS = 26;
const LABEL_GAP = 80;

const fade = (color: string, alpha: number) => color.replace(/[\d.]+\)$/, `${alpha})`);

/** Thẻ chú giải của một lệnh: số lệnh và chiều, lãi/lỗ tích luỹ, thời điểm đóng. */
function tradeCard(point: EquityPoint, initial: number, fmt: Fmt, p: Palette) {
  const pnl = point.equity - initial;
  const color = pnl < 0 ? p.loss : p.profit;
  const side = point.trade?.side;
  const sideColor = side === "short" ? p.loss : p.profit;
  const badge = side
    ? `<span style="margin-left:8px;padding:1px 6px;border-radius:4px;font-size:12px;font-weight:600;color:${sideColor};background:${fade(sideColor, 0.16)}">${side === "short" ? "Short" : "Long"}</span>`
    : "";
  const marginCall = point.trade && isMarginCall(point.trade) ? `<div style="margin-top:4px;padding-left:20px;color:${p.loss}">Margin call</div>` : "";
  return [
    `<div style="font-size:14px;font-weight:600;margin-bottom:8px">${point.live ? "Now" : `Trade #${point.no}`}${badge}</div>`,
    `<div style="display:flex;align-items:center;gap:12px"><span style="width:8px;height:8px;border-radius:50%;background:${color}"></span>`,
    `<div style="line-height:18px"><div style="color:${p.fg}">Cumulative P&L</div><div style="font-weight:600">${fmt.signed(pnl)}</div></div></div>`,
    marginCall,
    `<div style="margin-top:10px;color:${p.fg}">${fmt.stamp(point.time)}</div>`,
  ].join("");
}


export default function EquityChart({ curve, initial, fmt, height = 230 }: Props) {
  const chartRef = useRef<ReactEChartsCore>(null);
  const hover = useRef<number | null>(null);
  // Bỏ điểm xuất phát: mỗi điểm trên biểu đồ là một lệnh.
  const points = useMemo(() => curve.slice(1), [curve]);
  const count = points.length;

  const totalH = PAD_T + height + X_AXIS;

  const build = useCallback<BuildOption>(
    (p, width) => {
      const plotW = Math.max(1, width - PAD_L - AXIS_W);
      const last = points[count - 1];
      const closed = last.live ? count - 1 : count;
      const pnls = points.map((point) => point.equity - initial);
      const yTicks = niceTicks(Math.min(0, ...pnls), Math.max(0, ...pnls), 4);
      const yMin = yTicks[0];
      const yMax = yTicks[yTicks.length - 1];
      const yOf = (value: number) => PAD_T + (1 - (value - yMin) / (yMax - yMin)) * height;
      const xOf = (i: number) => PAD_L + (count > 1 ? (i / (count - 1)) * plotW : plotW / 2);

      // Gradient theo toạ độ canvas, trải từ đỉnh đến đáy của đường: đậm ở xa mốc 0, nhạt dần
      // về mốc 0, và đổi từ xanh sang đỏ dứt khoát tại đó.
      const high = Math.max(0, ...pnls);
      const low = Math.min(0, ...pnls);
      const top = yOf(high);
      const bottom = Math.max(top + 1, yOf(low));
      const split = high === low ? 1 : high / (high - low);
      const vertical = (stops: [number, string][]) =>
        new graphic.LinearGradient(0, top, 0, bottom, stops.map(([offset, color]) => ({ offset, color })), true);
      const bySign = (above: [string, string], below: [string, string]) =>
        vertical(
          low >= 0
            ? [[0, above[0]], [1, above[1]]]
            : high <= 0
              ? [[0, below[0]], [1, below[1]]]
              : [[0, above[0]], [split, above[1]], [split, below[0]], [1, below[1]]],
        );
      const lineColor = bySign([p.profit, p.profit], [p.loss, p.loss]);
      const areaColor = bySign([fade(p.profit, 0.85), fade(p.profit, 0.05)], [fade(p.loss, 0.05), fade(p.loss, 0.85)]);
      const toneOf = (v: number) => (v < 0 ? p.loss : p.profit);

      const span = last.time - points[0].time;
      const labelStep = Math.max(1, Math.ceil(count / Math.max(1, Math.floor(plotW / LABEL_GAP))));
      const muted = { color: p.muted, fontSize: 11 };
      const grid = { left: PAD_L, right: AXIS_W, top: PAD_T, height, outerBoundsMode: "none" as const };
      const xAxis = {
        type: "category" as const,
        data: points.map((_, index) => String(index)),
        boundaryGap: count === 1,
        axisTick: { show: false },
        axisLine: { show: false },
        axisLabel: { ...muted, margin: 10, interval: (index: number) => index % labelStep === 0, formatter: (index: string) => fmt.axisDate(points[Number(index)].time, span < 2 * 86_400_000) },
      };
      const yAxis = {
        position: "right" as const,
        type: "value" as const,
        min: yMin,
        max: yMax,
        interval: yTicks[1] - yTicks[0],
        axisLine: { show: false },
        axisTick: { show: false },
        splitLine: { show: false },
        axisPointer: { show: false },
        axisLabel: { ...muted, formatter: (v: number) => String(v) },
      };

      const line = { type: "line" as const, silent: true, showSymbol: count === 1, symbol: "circle", symbolSize: 7 };
      const dot = (value: number | null) => (value == null ? { value: "-" } : { value, itemStyle: { color: toneOf(value) } });

      return {
        grid,
        xAxis,
        yAxis,
        tooltip: {
          trigger: "axis",
          axisPointer: { type: "none" },
          transitionDuration: 0,
          backgroundColor: p.panel,
          borderColor: p.border,
          borderWidth: 1,
          padding: [10, 12],
          textStyle: { color: p.fgBright, fontSize: 12, fontFamily: p.font },
          extraCssText: "border-radius:6px;box-shadow:0 2px 12px rgb(0 0 0 / 0.16);min-width:168px",
          formatter: (params: unknown) => {
            const index = (params as { dataIndex: number }[])[0]?.dataIndex;
            const point = index == null ? undefined : points[index];
            // Mũi nhọn chỉ xuống điểm đang xem; `position` đặt nó đúng chỗ.
            const arrow = `<i data-arrow style="position:absolute;width:8px;height:8px;background:${p.panel};border:solid ${p.border};transform:translateX(-50%) rotate(45deg)"></i>`;
            return point ? tradeCard(point, initial, fmt, p) + arrow : "";
          },
          // Đặt thẻ ngay trên điểm; thiếu chỗ thì lật xuống dưới.
          position: (_mouse: unknown, params: unknown, dom: unknown, _rect: unknown, size: { contentSize: number[] }) => {
            const index = (params as { dataIndex: number }[])[0].dataIndex;
            const [w, h] = size.contentSize;
            const px = xOf(index);
            const py = yOf(pnls[index]);
            const x = Math.max(0, Math.min(width - w, px - w / 2));
            const above = py - h - 12 >= -40;
            const arrow = (dom as HTMLElement).querySelector<HTMLElement>("[data-arrow]");
            if (arrow) {
              arrow.style.left = `${Math.max(10, Math.min(w - 10, px - x))}px`;
              arrow.style.top = above ? "" : "-5px";
              arrow.style.bottom = above ? "-5px" : "";
              arrow.style.borderWidth = above ? "0 1px 1px 0" : "1px 0 0 1px";
            }
            return [x, above ? py - h - 12 : py + 12];
          },
        },
        series: [
          {
            ...line,
            data: pnls.map((value, i) => dot(i < closed ? value : null)),
            lineStyle: { width: 2.5, color: lineColor },
            areaStyle: { origin: 0, color: areaColor, opacity: 1 },
            z: 3,
          },
          // Đoạn nét đứt tới giá trị hiện tại (còn lệnh đang mở).
          ...(last.live
            ? [{ ...line, data: pnls.map((value, i) => dot(i >= closed - 1 ? value : null)), lineStyle: { width: 2.5, type: "dashed" as const, color: toneOf(pnls[count - 1]) }, z: 2 }]
            : []),
        ],
      };
    },
    [points, count, initial, fmt, height],
  );

  const events = useMemo(
    () => ({
      updateAxisPointer: (event: { axesInfo?: { value: number }[] }) => {
        hover.current = event.axesInfo?.[0]?.value ?? null;
      },
      globalout: () => {
        hover.current = null;
      },
    }),
    [],
  );

  if (!count) {
    return (
      <div className="flex h-40 items-center justify-center rounded-md border border-dashed border-(--border) text-(--fg-muted)">
        No closed trades to plot the P&L curve yet.
      </div>
    );
  }

  const last = points[count - 1];

  // Phím mũi tên dời thẻ chú giải qua từng lệnh.
  function step(event: KeyboardEvent<HTMLDivElement>) {
    const delta = { ArrowLeft: -1, ArrowRight: 1, Home: -Infinity, End: Infinity }[event.key];
    const chart = chartRef.current?.getEchartsInstance();
    if (delta == null || !chart) return;
    event.preventDefault();
    const next = Math.max(0, Math.min(count - 1, (hover.current ?? count - 1) + delta));
    hover.current = next;
    chart.dispatchAction({ type: "showTip", x: chart.convertToPixel({ xAxisIndex: 0 }, next), y: PAD_T + height / 2 });
  }

  function blur() {
    hover.current = null;
    chartRef.current?.getEchartsInstance().dispatchAction({ type: "hideTip" });
  }

  return (
    <div className="relative w-full select-none">
      <div tabIndex={0} onKeyDown={step} onBlur={blur} className="outline-none focus-visible:ring-1 focus-visible:ring-(--accent)">
        <EChart
          build={build}
          height={totalH}
          chartRef={chartRef}
          onEvents={events}
          ariaLabel={`Cumulative P&L over ${tradeCount(last.live ? count - 1 : count)} closed, now ${fmt.signed(last.equity - initial)}. Use the arrow keys to step through trades.`}
        />
      </div>
    </div>
  );
}
