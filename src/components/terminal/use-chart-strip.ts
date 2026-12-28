import { useEffect, useState } from "react";
import type { Workspace } from "@luxalgo/vela/workspace";

export interface ChartStrip {
  /** Khối đã gắn dưới thanh đáy của chart; terminal render vào đây bằng portal. */
  element: HTMLElement;
  /** Vùng của chart, từ ngay dưới topbar tới góc dưới phải của khối: cỡ khi phóng to (px). Không gồm panel và sidebar bên phải. */
  width: number;
  height: number;
}

/**
 * Gắn một khối rỗng vào cột chart của Vela, để panel và sidebar bên phải chạy thẳng xuống đáy cạnh nó.
 * `null` cho tới khi gắn và đo xong.
 */
export function useChartStrip(workspace: Workspace): ChartStrip | null {
  const [strip, setStrip] = useState<ChartStrip | null>(null);

  useEffect(() => {
    const ctx = workspace.context();
    const element = document.createElement("div");
    const undock = ctx.dockStrip(element, { position: "below-bottombar" });
    // Khối nằm trong khung chart: chặn phím ở đây để gõ trong terminal không kích hoạt phím tắt của chart.
    // Riêng Esc cho đi tiếp, vì menu và báo cáo phóng to của Pine nghe Esc ở document để đóng.
    element.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") event.stopPropagation();
    });

    /** Hàng chứa chart; mép trên của nó là mép dưới topbar, hoặc đỉnh khung khi topbar bị ẩn. */
    const chartRow = ctx.host.querySelector(".ws-main") ?? ctx.host;
    const observer = new ResizeObserver(() => {
      const own = element.getBoundingClientRect();
      const width = own.right - ctx.host.getBoundingClientRect().left;
      const height = own.bottom - chartRow.getBoundingClientRect().top;
      setStrip((prev) => (prev?.element === element && prev.width === width && prev.height === height ? prev : { element, width, height }));
    });
    observer.observe(ctx.host);
    observer.observe(chartRow);
    observer.observe(element);

    return () => {
      observer.disconnect();
      undock();
      setStrip(null);
    };
  }, [workspace]);

  return strip;
}
