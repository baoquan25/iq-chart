"use client";

import { useLayoutEffect, useMemo, useRef, useState, type PointerEvent, type RefObject } from "react";
import ReactEChartsCore from "echarts-for-react/lib/core";
import type { EChartsOption } from "echarts";
import { BarChart, LineChart, PieChart, ScatterChart } from "echarts/charts";
import { AxisPointerComponent, GraphicComponent, GridComponent, MarkLineComponent, TooltipComponent } from "echarts/components";
import * as echarts from "echarts/core";
import { CanvasRenderer } from "echarts/renderers";
import { useWidth } from "./shared";

// Chỉ nạp những phần báo cáo dùng tới, để gói tải về nhỏ.
echarts.use([BarChart, LineChart, PieChart, ScatterChart, AxisPointerComponent, GraphicComponent, GridComponent, MarkLineComponent, TooltipComponent, CanvasRenderer]);

/** Màu dùng trong biểu đồ, theo token của chart. Chú giải HTML dùng thẳng các chuỗi này. */
export const CSS_COLORS = {
  profit: "var(--profit)",
  loss: "var(--loss)",
  accent: "var(--accent)",
  even: "var(--even)",
  runup: "color-mix(in srgb, var(--profit) 45%, transparent)",
  drawdown: "color-mix(in srgb, var(--loss) 45%, transparent)",
  fg: "var(--fg)",
  fgBright: "var(--fg-bright)",
  muted: "var(--fg-muted)",
  border: "var(--border)",
  borderFaint: "var(--border-faint)",
  borderStrong: "var(--border-strong)",
  panel: "var(--panel)",
  track: "var(--seg-track)",
  tipBg: "var(--tip-bg)",
  tipFg: "var(--tip-fg)",
  tipMuted: "var(--tip-muted)",
} as const;
export type ColorName = keyof typeof CSS_COLORS;
export type Palette = Record<ColorName, string> & { font: string };

/**
 * ECharts vẽ lên canvas nên không hiểu `var()` hay `color-mix()`: để trình duyệt tính màu,
 * rồi đọc lại đúng một điểm ảnh để có chuỗi rgba mà ECharts phân tích được.
 */
function readPalette(el: HTMLElement): Palette {
  const probe = el.appendChild(document.createElement("span"));
  const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
  const rgba = (css: string) => {
    probe.style.color = css;
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = getComputedStyle(probe).color;
    ctx.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
    return `rgba(${r},${g},${b},${+(a / 255).toFixed(3)})`;
  };
  const colors = Object.fromEntries(Object.entries(CSS_COLORS).map(([name, css]) => [name, rgba(css)])) as Record<ColorName, string>;
  const font = getComputedStyle(el).fontFamily;
  probe.remove();
  return { ...colors, font };
}

export type BuildOption = (palette: Palette, width: number) => EChartsOption;

interface Props {
  /** Phải được `useCallback`: tạo mới mỗi lần render thì ECharts vẽ lại từ đầu và mất con trỏ. */
  build: BuildOption;
  height: number;
  ariaLabel: string;
  /** Cũng phải giữ nguyên giữa các lần render. */
  onEvents?: Record<string, (event: never) => void>;
  chartRef?: RefObject<ReactEChartsCore | null>;
}

/** Biểu đồ ECharts tự theo bề rộng của khung và theme của chart. */
export default function EChart({ build, height, ariaLabel, onEvents, chartRef }: Props) {
  const [wrap, width] = useWidth<HTMLDivElement>();
  const [palette, setPalette] = useState<Palette | null>(null);
  const ownRef = useRef<ReactEChartsCore>(null);
  const chart = chartRef ?? ownRef;
  /** Vị trí con trỏ trên biểu đồ; `null` khi không ở trên đó. */
  const pointer = useRef<{ x: number; y: number } | null>(null);

  useLayoutEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const read = () => setPalette(readPalette(el));
    read();
    // VelaChart đổi hai thuộc tính này khi người dùng đổi theme.
    const host = el.closest("[data-scheme]");
    const observer = new MutationObserver(read);
    if (host) observer.observe(host, { attributeFilter: ["data-theme", "data-scheme"] });
    return () => observer.disconnect();
  }, [wrap]);

  const option = useMemo(
    () => (palette && width > 0 ? { animation: false, textStyle: { fontFamily: palette.font }, ...build(palette, width) } : null),
    [build, palette, width],
  );

  // Mỗi giá mới làm biểu đồ vẽ lại từ đầu và mất hộp chú giải đang xem: hiện lại đúng chỗ con trỏ.
  useLayoutEffect(() => {
    if (option && pointer.current) chart.current?.getEchartsInstance().dispatchAction({ type: "showTip", ...pointer.current });
  }, [option, chart]);

  function track(event: PointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    pointer.current = { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  return (
    // `contain: inline-size`: canvas có bề rộng cố định không được giữ khung cha rộng ra, nếu
    // không cửa sổ Pine thu hẹp lại mà biểu đồ vẫn giữ cỡ cũ.
    <div
      ref={wrap}
      className="w-full [contain:inline-size]"
      style={{ height }}
      role="img"
      aria-label={ariaLabel}
      onPointerDown={track}
      onPointerMove={track}
      // Nhấc ngón tay cũng là "rời đi", nhưng khi chạm thì hộp chú giải vẫn ở lại để đọc.
      onPointerLeave={(event) => event.pointerType !== "touch" && (pointer.current = null)}
    >
      {option && <ReactEChartsCore ref={chart} echarts={echarts} option={option} notMerge onEvents={onEvents} style={{ height, width: "100%" }} />}
    </div>
  );
}

export interface Tip {
  title?: string;
  rows: [label: string, value: string | number, color?: ColorName][];
}

/** Nội dung hộp chú giải tối: nhãn nhạt bên trái, giá trị đậm bên phải. */
export function tipHtml({ title, rows }: Tip, palette: Palette) {
  const head = title ? `<div style="font-weight:600;margin-bottom:4px">${title}</div>` : "";
  const lines = rows.map(([label, value, color]) => {
    const dot = color ? `<span style="display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:6px;background:${palette[color]}"></span>` : "";
    return `<div style="display:flex;justify-content:space-between;gap:16px;line-height:18px"><span style="color:${palette.tipMuted}">${dot}${label}</span><span style="font-weight:600">${value}</span></div>`;
  });
  return head + lines.join("");
}

/** Phần khung chung của hộp chú giải. */
export const tooltipStyle = (palette: Palette) => ({
  confine: true,
  backgroundColor: palette.tipBg,
  borderWidth: 0,
  padding: [6, 10],
  textStyle: { color: palette.tipFg, fontSize: 11, fontFamily: palette.font },
});
