"use client";

import { Fragment, useRef, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { Workspace } from "@luxalgo/vela/workspace";
import { MaximizeIcon, MinimizeIcon, RestoreUpIcon, UnmaximizeIcon } from "../shared/icons";
import { MIN_CHART_HEIGHT, MIN_HEIGHT, TAB_BAR_HEIGHT, resolveActiveTab } from "./state";
import { useChartStrip } from "./use-chart-strip";
import type { TerminalController } from "./use-terminal";

export interface TerminalTab {
  id: string;
  /** Chữ trên tab. */
  label: string;
  /** Gợi ý khi rê chuột; mặc định là `label`. */
  tooltip?: string;
  /** Số đếm nhỏ cạnh chữ; `error` thì đổi sang màu lỗi. Không đặt (hoặc `count` = 0) thì không hiện. */
  badge?: { count: number; error?: boolean };
  content: ReactNode;
}

interface Props {
  /** Chart mà terminal gắn vào bên dưới. */
  workspace: Workspace;
  terminal: TerminalController;
  tabs: readonly TerminalTab[];
}

const TAB =
  "relative flex h-full max-w-60 cursor-pointer items-center gap-1.5 rounded-md px-3 text-[13px] whitespace-nowrap text-(--fg-muted) hover:bg-(--hover) hover:text-(--fg-bright) aria-selected:text-(--fg-bright) aria-selected:after:absolute aria-selected:after:inset-x-3 aria-selected:after:-bottom-1 aria-selected:after:h-0.5 aria-selected:after:bg-(--fg-bright)";
const CONTROL =
  "flex h-full w-[38px] cursor-pointer items-center justify-center text-(--fg-muted) hover:bg-(--hover) hover:text-(--fg-bright)";

/**
 * Bảng dưới chart, theo trading terminal (bottom widget bar): hàng tab ở trên,
 * nội dung mở ra bên dưới; terminal mở ra thì đẩy chart lên chứ không phủ lên chart.
 *
 * - Bấm một tab để mở; bấm lại tab đang mở để thu về chỉ còn hàng tab.
 * - Kéo mép trên để đổi chiều cao; kéo xuống hết thì thu nhỏ, kéo lên gần đỉnh thì phóng to.
 * - Phóng to: phủ cả khung chart, trừ topbar (chart giữ nguyên bên dưới), nút bên phải trả về cỡ cũ.
 *
 * Terminal nằm trong cột chart của Vela (`useChartStrip`), nên panel và sidebar bên phải không bị nó cắt ngang.
 */
export default function Terminal({ workspace, terminal, tabs }: Props) {
  const strip = useChartStrip(workspace);
  const content = useRef<HTMLDivElement>(null);
  const { mode, height } = terminal.state;
  const minimized = mode === "minimized";
  const maximized = mode === "maximized";
  const activeId = resolveActiveTab(
    terminal.state,
    tabs.map((tab) => tab.id),
  );

  if (!strip) return null;
  /** Chiều cao khung chart tính từ dưới topbar, gồm terminal. */
  const shellHeight = strip.height;

  function resize(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    event.preventDefault();
    const handle = event.currentTarget;
    const { clientY, pointerId } = event;
    const start = minimized ? 0 : (content.current?.clientHeight ?? 0);
    const startNormal = height;
    /** Cao hơn mức này thì chart còn quá thấp: chuyển sang phóng to. */
    const maxNormal = shellHeight - TAB_BAR_HEIGHT - MIN_CHART_HEIGHT;
    const move = (e: PointerEvent) => {
      const next = start + clientY - e.clientY;
      if (next <= 0 || next > maxNormal) {
        terminal.setMode(next <= 0 ? "minimized" : "maximized");
        terminal.setHeight(startNormal);
      } else {
        terminal.setMode("normal");
        terminal.setHeight(Math.max(next, MIN_HEIGHT));
      }
    };
    const stop = () => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("lostpointercapture", stop);
    };
    handle.setPointerCapture(pointerId);
    handle.addEventListener("pointermove", move);
    handle.addEventListener("lostpointercapture", stop);
  }

  return createPortal(
    <section
      aria-label="Trading Terminal"
      // `pine-panel` mang theo các token màu và kiểu thanh cuộn chung (globals.css).
      className={`pine-panel flex flex-col select-text bg-(--bg) text-[12px] text-(--fg) ${
        // Phóng to: z-35 như cửa sổ Pine, trên các lớp của chart, dưới hộp thoại (40) và menu (50) của Vela.
        maximized ? "absolute right-0 bottom-0 z-35" : "relative shrink-0 border-t border-(--border)"
      }`}
      style={
        maximized
          ? { width: strip.width, height: shellHeight }
          : mode === "normal"
            ? { height: TAB_BAR_HEIGHT + height, maxHeight: shellHeight - MIN_CHART_HEIGHT }
            : undefined
      }
    >
      <div
        role="separator"
        aria-orientation="horizontal"
        aria-label="Drag to resize"
        // Vùng bắt chuột cao 8px cho dễ kéo, vạch nhìn thấy 1px khi rê chuột.
        className="absolute inset-x-0 -top-1 z-10 h-2 cursor-ns-resize touch-none after:absolute after:inset-x-0 after:top-1 after:h-px hover:after:bg-(--accent) active:after:bg-(--accent)"
        onPointerDown={resize}
        onContextMenu={(event) => event.preventDefault()}
      />
      <div
        className={`flex shrink-0 items-stretch bg-(--bg) select-none ${minimized ? "" : "border-b border-(--border)"}`}
        style={{ height: TAB_BAR_HEIGHT }}
        onContextMenu={(event) => event.preventDefault()}
      >
        <div role="tablist" aria-label="Trading Terminal" className="flex min-w-0 flex-1 items-stretch gap-0.5 overflow-x-auto px-1 py-1 [scrollbar-width:none]! [&::-webkit-scrollbar]:hidden">
          {tabs.map((tab, index) => {
            const open = !minimized && tab.id === activeId;
            return (
              <Fragment key={tab.id}>
                {/* Vạch ngăn `|` giữa hai tab. */}
                {index > 0 && <span aria-hidden="true" className="h-4 w-px shrink-0 self-center bg-(--border-faint)" />}
                <button
                  type="button"
                  role="tab"
                  aria-selected={open}
                  aria-controls={`terminal-panel-${tab.id}`}
                  title={open ? `Minimize ${tab.tooltip ?? tab.label}` : `Open ${tab.tooltip ?? tab.label}`}
                  className={TAB}
                  onClick={() => terminal.toggleTab(tab.id)}
                >
                  <span className="truncate">{tab.label}</span>
                  {tab.badge && tab.badge.count > 0 && (
                    <span
                      // Cao 16px; một chữ số thì tròn đều, nhiều chữ số thì giãn ngang.
                      className={`inline-flex h-4 min-w-4 shrink-0 items-center justify-center rounded-full px-1 text-[11px] leading-none font-semibold tabular-nums ${
                        tab.badge.error ? "bg-(--loss) text-white" : "bg-(--hover)"
                      }`}
                    >
                      {tab.badge.count}
                    </span>
                  )}
                </button>
              </Fragment>
            );
          })}
        </div>
        <div className="flex shrink-0 items-stretch">
          <button
            type="button"
            className={CONTROL}
            aria-label={minimized ? "Open panel" : "Minimize panel"}
            title={minimized ? "Open panel" : "Minimize panel"}
            onClick={terminal.toggleMinimize}
          >
            {minimized ? <RestoreUpIcon /> : <MinimizeIcon />}
          </button>
          <button
            type="button"
            className={CONTROL}
            aria-label={maximized ? "Restore panel" : "Maximize panel"}
            title={maximized ? "Restore panel" : "Maximize panel"}
            onClick={terminal.toggleMaximize}
          >
            {maximized ? <UnmaximizeIcon /> : <MaximizeIcon />}
          </button>
        </div>
      </div>
      <div ref={content} className={`relative min-h-0 flex-1 ${minimized ? "hidden" : ""}`}>
        {tabs.map((tab) => (
          <div key={tab.id} id={`terminal-panel-${tab.id}`} role="tabpanel" aria-label={tab.label} hidden={tab.id !== activeId} className="absolute inset-0 overflow-auto">
            {tab.content}
          </div>
        ))}
      </div>
    </section>,
    strip.element,
  );
}
