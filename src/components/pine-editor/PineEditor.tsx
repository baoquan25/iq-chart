"use client";

/*
 * Pine Editor: soạn Pine Script và chạy lên chart. File này chỉ ghép các phần lại với nhau.
 *
 *   editor/    khung gõ code: tô màu, gợi ý lệnh, chỉ dòng lỗi
 *   scripts/   các tab đang mở và script đã lưu (Script list)
 *   run/       bấm Run thì chuyện gì xảy ra; mỗi tab giữ một chỉ báo trên chart
 *   console/   bảng Console: log và lỗi của từng tab, nút Save và Run
 *   backtest/  báo cáo của chiến lược
 *   ui/        nút, menu, popup, cửa sổ nổi dùng chung
 *   worker/    chạy Pine Script ở luồng nền (hiếm khi phải sửa)
 *
 * Mới đọc lần đầu: file này → console/ → scripts/use-scripts.ts → run/use-run-script.ts.
 */

import { Fragment, useCallback, useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { createPortal } from "react-dom";
import type { Workspace } from "@luxalgo/vela/workspace";
import FullReport from "./backtest/FullReport";
import Report from "./backtest/Report";
import ConsolePanel from "./console/ConsolePanel";
import { useConsole, type ConsoleEntry } from "./console/use-console";
import CodeEditor, { type CodeEditorHandle } from "./editor/CodeEditor";
import EditorHint from "./editor/EditorHint";
import { useRunScript } from "./run/use-run-script";
import ScriptListDialog from "./scripts/ScriptListDialog";
import ScriptTabs from "./scripts/ScriptTabs";
import { useScripts } from "./scripts/use-scripts";
import { HEADER_BUTTON, ICON_BUTTON } from "./ui/button-styles";
import ConfirmDialog from "./ui/ConfirmDialog";
import FloatingPanel from "./ui/FloatingPanel";
import { CloseIcon, ExpandIcon } from "../shared/icons";
import NameDialog from "./ui/NameDialog";
import { COMPACT_QUERY, useMediaQuery } from "../shared/use-media-query";

const NO_ENTRIES: ConsoleEntry[] = [];

export interface PineEditorHandle {
  /** Hiện code của một chỉ báo đang nằm trên chart. */
  viewSource(source: string): void;
}

/** Các ô trong tab của Trading Terminal mà Pine Editor gắn nội dung vào; `null` khi tab chưa có. */
export interface DockTargets {
  /** Khung soạn. */
  editor: HTMLElement | null;
  /** Báo cáo backtest. */
  report: HTMLElement | null;
}

interface Props {
  workspace: Workspace | null;
  /** Đóng chỉ ẩn cửa sổ: component vẫn sống để script tiếp tục nằm trên chart. */
  open: boolean;
  onClose(): void;
  /**
   * Gắn vào đáy chart: khung soạn và báo cáo backtest nằm trong hai tab cùng hàng của Trading Terminal
   * (`dockTargets`) thay vì cửa sổ nổi; Console của script vẫn là bảng dưới khung soạn, trong tab Pine Editor.
   * Khi đó đóng hay mở là việc của terminal; `open` chỉ phản ánh lại trạng thái của nó.
   */
  docked: boolean;
  dockTargets: DockTargets;
  /** Tab báo cáo backtest của terminal đang hiện (chỉ có nghĩa khi gắn đáy). */
  reportOpen: boolean;
  /** Chuyển Trading Terminal sang tab khung soạn hoặc backtest (chỉ dùng khi gắn đáy). */
  onShowPanel(panel: "editor" | "backtest"): void;
  onDockChange(docked: boolean): void;
  ref?: Ref<PineEditorHandle>;
}

/** Cửa sổ soạn Pine Script. Chỉ render ở client vì đọc localStorage ngay lúc khởi tạo. */
export default function PineEditor({ workspace, open, onClose, docked, dockTargets, reportOpen, onShowPanel, onDockChange, ref }: Props) {
  /** Cửa sổ nổi: đang xem khung soạn hay báo cáo Backtest (hai tab cùng cấp ở thanh tiêu đề). Gắn đáy thì Trading Terminal quyết định. */
  const [view, setView] = useState<"editor" | "backtest">("editor");
  // Nằm ở đây chứ không ở `ConsolePanel`, để gắn đáy hay thả nổi thì bảng vẫn giữ trạng thái.
  const [consoleOpen, setConsoleOpen] = useState(false);
  const [consoleHeight, setConsoleHeight] = useState<number | null>(null);
  /** Tab có báo cáo backtest đang phóng to phủ cả khung chart. */
  const [fullReportTab, setFullReportTab] = useState<string | null>(null);
  const compact = useMediaQuery(COMPACT_QUERY);
  /** Mỗi tab một khung soạn, giữ riêng con trỏ và lịch sử hoàn tác. */
  const editors = useRef(new Map<string, CodeEditorHandle>());
  /** Tab đang mở lúc này, cho các việc chạy xong sau khi người dùng có thể đã đổi tab. */
  const shownTab = useRef<string | null>(null);

  const scriptConsole = useConsole();
  const runner = useRunScript({
    workspace,
    editors,
    scriptConsole,
    onStrategyRun(tabId) {
      // Đã chuyển sang tab khác thì không kéo người dùng sang báo cáo.
      if (shownTab.current !== tabId) return;
      if (docked) onShowPanel("backtest");
      else setView("backtest");
    },
  });
  const scripts = useScripts({ compact, runner, onCloseWindow: onClose });

  const { tabs, tab, unsaved, naming, listing, confirming } = scripts;
  const { timeZone, settings } = runner;
  const locale = workspace?.i18n.locale ?? "en";
  /** Log và báo cáo của tab đang mở. */
  const consoleEntries = scriptConsole.entries[tab.id] ?? NO_ENTRIES;
  const backtest = runner.backtests[tab.id] ?? null;
  /** Các thông tin chung của báo cáo, dù hiện ở cửa sổ nổi, ở terminal hay phóng to. */
  const report = { backtest, locale, timeZone, settings, onSettingsChange: runner.changeSettings };

  const run = () => void runner.run(tab);
  const collapseReport = useCallback(() => setFullReportTab(null), []);

  useEffect(() => {
    shownTab.current = tab.id;
  }, [tab.id]);

  // Script đã bị xóa khỏi chart thì báo cáo phóng to của nó cũng đóng.
  if (fullReportTab !== null && !runner.backtests[fullReportTab]) setFullReportTab(null);

  // Tab đang mở có dòng lỗi chưa xem thì tự mở bảng Console để thấy ngay; đóng lại thì chỉ mở lại ở lỗi sau.
  const errorCount = consoleEntries.filter((entry) => entry.level === "error").length;
  const seenErrors = useRef(new Map<string, number>());
  useEffect(() => {
    if (errorCount > (seenErrors.current.get(tab.id) ?? 0)) setConsoleOpen(true);
    seenErrors.current.set(tab.id, errorCount);
  }, [tab.id, errorCount]);

  useImperativeHandle(ref, () => ({
    viewSource(source) {
      // Cửa sổ nổi có thể đang ở tab Backtest, che mất khung soạn.
      setView("editor");
      scripts.viewSource(source);
    },
  }));

  /**
   * Cửa sổ nổi: thanh tiêu đề (cũng là chỗ để kéo cửa sổ) có tên cửa sổ, menu và nút đóng; hàng tab
   * script nằm ngay dưới nó (`ScriptTabs`), rồi tới khung soạn và bảng Console/Backtest ở dưới.
   */
  const floatingHeader = (
    <div className="flex min-w-0 flex-1 justify-between gap-2 px-1.5">
      {/* Hai tab cùng cấp: khung soạn và báo cáo Backtest. Bấm vào tab không kéo cửa sổ. */}
      <div role="tablist" aria-label="Pine Editor" className="flex gap-0.5">
        {(["editor", "backtest"] as const).map((key, index) => (
          <Fragment key={key}>
            {/* Vạch ngăn `|` giữa hai tab, như ở Trading Terminal. */}
            {index > 0 && <span aria-hidden="true" className="h-4 w-px shrink-0 self-center bg-(--border-faint)" />}
            <button
              type="button"
              role="tab"
              aria-selected={view === key}
              // Tab đang chọn có gạch dưới chân, đè lên đường kẻ của header.
              className={`relative flex cursor-pointer items-center px-2.5 text-[13px] hover:text-(--fg-bright) ${
                view === key ? "text-(--fg-bright) after:absolute after:inset-x-2.5 after:-bottom-px after:h-0.5 after:bg-(--fg-bright)" : "text-(--fg-muted)"
              }`}
              onClick={() => setView(key)}
            >
              {key === "editor" ? "Pine Editor" : "Backtest"}
            </button>
          </Fragment>
        ))}
      </div>
      <div className="flex items-center gap-0.5">
        {/* Điện thoại: cửa sổ đã phủ kín khung chart nên không cần phóng to báo cáo. */}
        {view === "backtest" && backtest && !compact && (
          <button type="button" className={HEADER_BUTTON} aria-label="Expand report" title="Expand report" onClick={() => setFullReportTab(tab.id)}>
            <ExpandIcon />
          </button>
        )}
        {/* Ẩn cả cửa sổ; tab và script trên chart giữ nguyên. */}
        <button type="button" className={HEADER_BUTTON} aria-label="Close Pine Editor" title="Close window" onClick={onClose}>
          <CloseIcon />
        </button>
      </div>
    </div>
  );

  /** Phần thân dùng chung cho cửa sổ nổi và tab trong Trading Terminal. */
  const body = (
    <>
      {listing && (
        <ScriptListDialog
          scripts={scripts.saved}
          currentName={tab.name}
          locale={locale}
          timeZone={timeZone}
          onOpen={scripts.openScript}
          onDelete={scripts.deleteScript}
          onClose={() => scripts.setListing(false)}
        />
      )}
      {confirming && <ConfirmDialog {...confirming} onClose={() => scripts.setConfirming(null)} />}
      {naming && (
        <NameDialog
          title={naming === "save" ? "Save script" : "Rename script"}
          submitLabel={naming === "save" ? "Save" : "Rename"}
          initialName={naming === "save" ? "My script" : tab.name}
          validate={scripts.nameError}
          onSubmit={naming === "save" ? scripts.saveAs : scripts.renameTo}
          onClose={() => scripts.setNaming(null)}
        />
      )}
      {/* Cửa sổ nổi chuyển sang tab Backtest thì ẩn khung soạn nhưng không gỡ nó, để giữ nội dung và vị trí cuộn. */}
      {/* Gắn đáy, kéo terminal thấp dần: khung code thu hết trước, rồi hàng tab script trượt lên khuất (`justify-end`), thanh Console còn lại sau cùng. */}
      <div className={`flex min-h-0 flex-1 flex-col ${docked ? "justify-end" : view === "backtest" ? "hidden" : ""}`}>
        <ScriptTabs scripts={scripts} consoles={scriptConsole.entries} compact={compact} docked={docked} onDockChange={onDockChange} />
        <div className="relative flex min-h-0 flex-1 flex-col">
          {/* Các khung soạn xếp chồng; dùng `invisible` thay vì ẩn hẳn để giữ vị trí cuộn. */}
          {tabs.map((item) => (
            <div key={item.id} className={`absolute inset-0 flex flex-col ${item.id === tab.id ? "" : "invisible"}`}>
              <CodeEditor
                ref={(handle) => {
                  if (handle) editors.current.set(item.id, handle);
                  else editors.current.delete(item.id);
                }}
                initialValue={item.code}
                onChange={(next) => scripts.patchTab(item.id, { code: next })}
                onRun={run}
                // Minimap chỉ có ở khung soạn gắn đáy; cửa sổ nổi nhỏ nên bỏ.
                minimap={docked}
              />
            </div>
          ))}
          {tab.code === "" && <EditorHint />}
        </div>
        <ConsolePanel
          entries={consoleEntries}
          open={consoleOpen}
          onOpenChange={setConsoleOpen}
          height={consoleHeight}
          onHeightChange={setConsoleHeight}
          docked={docked}
          unsaved={unsaved}
          onSave={scripts.save}
          onRun={run}
          onGoToLine={(line) => editors.current.get(tab.id)?.goToLine(line)}
          locale={locale}
          timeZone={timeZone}
        />
      </div>
      {!docked && view === "backtest" && (
        <div className="min-h-0 flex-1 overflow-auto px-4 py-2">
          {workspace && <Report {...report} />}
        </div>
      )}
    </>
  );

  return (
    <>
      {(open || reportOpen) && fullReportTab === tab.id && backtest && (
        <FullReport onCollapse={collapseReport}>
          <Report {...report} expanded />
        </FullReport>
      )}
      {docked ? (
        <>
          {/* Gắn đáy: khung soạn nằm trong tab Pine Editor của Trading Terminal, lấp kín tab đó. */}
          {dockTargets.editor &&
            createPortal(
              <section aria-label="Pine Editor" hidden={!open} className="relative flex h-full bg-(--bg)">
                <div className="relative flex min-w-0 flex-1 flex-col">{body}</div>
              </section>,
              dockTargets.editor,
            )}
          {/* Backtest là tab riêng cạnh Pine Editor; component vẫn sống khi tab bị ẩn. */}
          {dockTargets.report &&
            createPortal(
              workspace && (
                <Report
                  {...report}
                  actions={
                    backtest && (
                      <button type="button" className={ICON_BUTTON} aria-label="Expand report" title="Expand report" onClick={() => setFullReportTab(tab.id)}>
                        <ExpandIcon />
                      </button>
                    )
                  }
                />
              ),
              dockTargets.report,
            )}
        </>
      ) : (
        <FloatingPanel label="Pine Editor" hidden={!open} header={floatingHeader}>
          {body}
        </FloatingPanel>
      )}
    </>
  );
}
