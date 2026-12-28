"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import type { Workspace } from "@luxalgo/vela/workspace";
import { resolvePineLibrary } from "@/vela/pine/pine-libs";
import { FONT_FAMILY } from "@/vela/chart/font";
import { PINE_JS_SVG, VIEW_CODE_PATH } from "../shared/icons";
import type { PineEditorHandle } from "../pine-editor/PineEditor";
import { COMPACT_QUERY, useMediaQuery } from "../shared/use-media-query";
import { createLocalStore, useLocalStore } from "../shared/local-store";
import { resolveActiveTab, Terminal, useTerminal, type TerminalTab } from "../terminal";

const PineEditor = dynamic(() => import("../pine-editor/PineEditor"), { ssr: false });

/** Các tab của Pine Editor trong Trading Terminal: khung soạn và báo cáo backtest (Console của script là bảng dưới khung soạn). */
const PINE_TAB = "pine-editor";
const BACKTEST_TAB = "pine-backtest";
/** Nhớ Pine Editor đang gắn đáy chart (nằm trong Trading Terminal) hay đang nổi. */
const pineDockStore = createLocalStore("pine-editor:docked", false, (raw) => raw === "true");

/** Nền sáng hay tối, đọc từ màu thật của chart (kể cả khi người dùng tự đổi màu nền). */
function isLightColor(color: string): boolean {
  const probe = document.createElement("canvas").getContext("2d");
  if (!probe) return false;
  probe.fillStyle = "#000"; // màu không hợp lệ thì giữ nguyên giá trị này, tức là tối
  probe.fillStyle = color.trim();
  const [r, g, b] = probe.fillStyle.startsWith("#")
    ? [1, 3, 5].map((i) => parseInt((probe.fillStyle as string).slice(i, i + 2), 16))
    : (probe.fillStyle.match(/\d+(\.\d+)?/g) ?? ["0", "0", "0"]).slice(0, 3).map(Number);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b >= 128;
}

export default function VelaChart() {
  const containerRef = useRef<HTMLDivElement>(null);
  const pineEditor = useRef<PineEditorHandle>(null);
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [theme, setTheme] = useState("dark");
  const [scheme, setScheme] = useState<"dark" | "light">("dark");
  /** Cửa sổ Pine nổi đang mở; khi gắn đáy thì Trading Terminal quyết định. */
  const [pineOpen, setPineOpen] = useState(false);
  const pineDocked = useLocalStore(pineDockStore, false);
  /** Ô trong tab Pine Editor của terminal mà Pine Editor gắn vào. */
  const [pineSlot, setPineSlot] = useState<HTMLDivElement | null>(null);
  /** Ô trong tab Backtest của Trading Terminal. */
  const [reportSlot, setReportSlot] = useState<HTMLDivElement | null>(null);
  const terminal = useTerminal();
  // Màn hình hẹp không gắn đáy được: cửa sổ Pine phủ kín khung chart.
  const compact = useMediaQuery(COMPACT_QUERY);
  const pineInTerminal = pineDocked && !compact;

  // Hiện chỉ có Pine Editor dùng terminal; tab giao dịch (lệnh, vị thế…) sẽ thêm vào danh sách này.
  // Backtest nằm cùng hàng với Pine Editor. Ô của nó tự cuộn và có lề `px-4 py-2`
  // như bảng dưới của cửa sổ nổi, vì `Report` tìm khung cuộn gần nhất và dính đầu báo cáo vào lề đó.
  const terminalTabs: TerminalTab[] = pineInTerminal
    ? [
        { id: PINE_TAB, label: "Pine Editor", content: <div ref={setPineSlot} className="h-full" /> },
        { id: BACKTEST_TAB, label: "Backtest", content: <div ref={setReportSlot} className="h-full overflow-auto px-4 py-2" /> },
      ]
    : [];
  const shownTab =
    pineInTerminal && terminal.state.mode !== "minimized"
      ? resolveActiveTab(
          terminal.state,
          terminalTabs.map((tab) => tab.id),
        )
      : null;
  const pineVisible = pineInTerminal ? shownTab === PINE_TAB : pineOpen;

  /** Mở Pine Editor (hoặc bật/tắt nếu `toggle`), dù nó đang nổi hay nằm trong terminal. */
  const showPine = useRef<(toggle: boolean) => void>(() => {});
  useEffect(() => {
    showPine.current = (toggle) => {
      if (pineInTerminal) terminal.toggleTab(PINE_TAB, !toggle);
      else setPineOpen((open) => (toggle ? !open : true));
    };
  });

  function changePineDock(next: boolean) {
    pineDockStore.set(next);
    // Gắn vào thì mở luôn tab Pine trong terminal; thả ra thì hiện cửa sổ nổi.
    if (next) terminal.toggleTab(PINE_TAB, true);
    else setPineOpen(true);
  }

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    let disposed = false;
    let created: Workspace | null = null;
    let themeObserver: MutationObserver | null = null;
    let unregisterLocale: (() => void) | null = null;
    let unregisterAction: (() => void) | null = null;
    let unregisterViewCode: (() => void) | null = null;
    let unregisterAiAgent: (() => void) | null = null;

    // Vela dùng WebGL2/DOM nên chỉ import ở client, bên trong effect.
    (async () => {
      const [{ Workspace }, { BinanceProvider }, { registerLegendAction, registerLocale, registerWidgetAction }, { registerIcon, svg16 }, { default: vi }, { PineWorkerEngine }, { registerAiAgent }] =
        await Promise.all([
          import("@luxalgo/vela/workspace"),
          import("@luxalgo/vela/providers/binance"),
          import("@luxalgo/vela/plugin"),
          import("@luxalgo/vela/ui"),
          import("@luxalgo/vela/locales/vi"),
          import("@luxalgo/vela-pinets"),
          import("../ai-agent/panel"),
          // Chờ font tải xong để canvas không vẽ bằng font dự phòng.
          document.fonts.load(`12px ${FONT_FAMILY}`),
          document.fonts.load(`600 12px ${FONT_FAMILY}`),
        ]);
      if (disposed) return;

      // Tiếng Anh có sẵn trong mã nguồn, chỉ tiếng Việt cần đăng ký gói dịch.
      unregisterLocale = registerLocale(vi);
      // Nút trên topbar để mở lại cửa sổ Pine sau khi đóng; phải đăng ký trước khi tạo Workspace.
      // Nút chỉ có icon; `label` vẫn là tooltip và aria-label của nó.
      registerIcon("pine-js", PINE_JS_SVG);
      unregisterAction = registerWidgetAction({
        id: "pine-editor",
        target: "topbar",
        label: "Pine Editor",
        icon: "pine-js",
        iconOnly: true,
        run: () => showPine.current(true),
      });
      unregisterAiAgent = registerAiAgent();
      // Nút trên hàng tên chỉ báo. Chỉ báo có sẵn của Vela không viết bằng Pine nên không có nút này.
      registerIcon("view-code", svg16(VIEW_CODE_PATH));
      unregisterViewCode = registerLegendAction({
        id: "view-code",
        icon: "view-code",
        tooltip: "View code",
        when: ({ source, language }) => source !== undefined && language === "pine",
        run: (_ctx, { source }) => {
          if (source === undefined) return;
          showPine.current(false);
          pineEditor.current?.viewSource(source);
        },
      });

      created = new Workspace(el, {
        // Bố cục lúc mở lần đầu; sau đó `persist` khôi phục bố cục người dùng đã chọn.
        layout: "1",
        symbol: "BTCUSDT",
        timeframe: "60",
        // Các khung có sẵn trong bảng chọn; khung khác thì người dùng tự nhập ở ô "Custom".
        timeframes: ["1", "5", "15", "30", "60", "120", "240", "D", "W", "M"],
        // Số nến nạp cho mỗi chart, cũng là số nến script Pine chạy qua. Đổi được trong Settings → Advanced.
        bars: 500,
        live: true,
        // locale: "vi",
        // theme: "dark",
        theme: "light",
        providers: { binance: () => new BinanceProvider() },
        // Chạy Pine Script trong Web Worker; mỗi chart có một engine riêng.
        // Backtest mặc định: vốn 1.000.000, phí 0.15% mỗi lần khớp; script tự khai giá trị khác thì theo script.
        engines: {
          pine: () =>
            new PineWorkerEngine({
              // Next.js thấy `new Worker(new URL(...))` thì tự đóng gói file worker, và chỉ tải khi chạy Pine lần đầu.
              createWorker: () => new Worker(new URL("../pine-editor/worker/worker.ts", import.meta.url), { type: "module" }),
              importResolver: resolvePineLibrary,
              defaultProps: { initial_capital: 1_000_000, commission_value: 0.15 },
            }),
        },
        persist: true,
        // Bỏ 'panels' → ẩn nút Data window. Ghi thẳng 'pine-editor' thay cho 'actions' vì nút AI Agent đã nằm ở thanh icon bên phải;
        // nút topbar mới của app cũng phải thêm id vào đây mới hiện.
        topbar: {
          right: ["pine-editor", "quick-search", "settings", "screenshot", "fullscreen"],
        },
        // Thanh icon dọc ở mép phải: `top` xếp từ trên xuống, `bottom` nằm sát đáy, '|' là vạch ngăn.
        // Nhận id của side panel, của action có `target: "sidebar"`, và 'alerts' (nút chuông). Trên mobile thanh này ẩn.
        sidebar: { top: ["ai-agent", "objects", "alerts"], bottom: [] },
      });
      setWorkspace(created);

      // Bộ màu của Vela gắn theo `data-theme`; chép ra ngoài để khung Pine đổi màu cùng chart.
      const root = el.querySelector("[data-theme]");
      if (root) {
        const syncTheme = () => {
          setTheme(root.getAttribute("data-theme") ?? "dark");
          setScheme(isLightColor(getComputedStyle(root).getPropertyValue("--bg")) ? "light" : "dark");
        };
        themeObserver = new MutationObserver(syncTheme);
        themeObserver.observe(root, { attributeFilter: ["data-theme"] });
        syncTheme();
      }
    })();

    return () => {
      disposed = true;
      themeObserver?.disconnect();
      setWorkspace(null);
      created?.destroy();
      unregisterLocale?.();
      unregisterAction?.();
      unregisterViewCode?.();
      unregisterAiAgent?.();
    };
  }, []);

  return (
    // Trading Terminal tự gắn vào dưới chart, bên trong khung của Vela, và đẩy chart lên khi mở ra.
    <div data-theme={theme} data-scheme={scheme} className="relative flex h-full w-full flex-col bg-(--bg) text-(--fg)">
      <div ref={containerRef} className="min-h-0 w-full flex-1" />
      {workspace && terminalTabs.length > 0 && <Terminal workspace={workspace} terminal={terminal} tabs={terminalTabs} />}
      <PineEditor
        ref={pineEditor}
        workspace={workspace}
        open={pineVisible && workspace !== null}
        onClose={() => (pineInTerminal ? terminal.close() : setPineOpen(false))}
        docked={pineInTerminal}
        dockTargets={{ editor: pineSlot, report: reportSlot }}
        reportOpen={shownTab === BACKTEST_TAB}
        onShowPanel={(panel) => terminal.toggleTab({ editor: PINE_TAB, backtest: BACKTEST_TAB }[panel], true)}
        onDockChange={changePineDock}
      />
    </div>
  );
}
