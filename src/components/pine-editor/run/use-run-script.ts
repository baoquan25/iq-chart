import { useCallback, useEffect, useEffectEvent, useRef, useState, type RefObject } from "react";
import type { ScriptRun, ScriptRunResult } from "@luxalgo/vela";
import type { Workspace } from "@luxalgo/vela/workspace";
import { inputDeltas } from "@/vela/chart/core/model/inputs";
import type { Backtest, BacktestSettings } from "../backtest/Report";
import { DEFAULT_FEE, loadSettings, overrideProps, storeCapital } from "../backtest/settings";
import type { ConsoleInput, ScriptConsole } from "../console/use-console";
import type { CodeEditorHandle } from "../editor/CodeEditor";
import type { Tab } from "../scripts/open-tabs";
import { checkSource, emptyPlots, errorLine, fromEngineWarning } from "./diagnostics";
import { runningScripts, type RunningScript } from "./running-scripts";

type Cell = Workspace["active"];
type Chart = Cell["chart"];

/** Script đang nằm trên chart. */
interface Loaded {
  /** Chart đang chứa script. */
  chart: Chart;
  id: string;
  seq: number;
  cellId: string;
  /** Code của lần chạy, có thể khác nội dung khung soạn. */
  source: string;
  result: ScriptRunResult;
}

/** Tình trạng chạy của một tab: mỗi tab giữ một chỉ báo riêng trên chart. */
interface TabRun {
  loaded: Loaded | null;
  /** Script của lần mở trang trước, chưa chạy lại xong (hoặc chạy lại bị lỗi). */
  waiting: RunningScript | null;
  /** Số thứ tự lần chạy mới nhất của tab; lần chạy mới nhất luôn thắng. */
  seq: number;
  reportSeq: number;
  /** Script đang được ghi ra console: lần chạy mới nhất, hoặc bản cũ nếu lần đó lỗi. */
  consoleOwner: string | null;
  /** Tên của tab lúc đóng, để mở lại thì nối vào đúng script còn trên chart. */
  closedName: string;
}

/** Vela nhận ra chỉ báo của Pine Editor qua tiền tố này (`VelaWorkspace.ts`). */
const indicatorId = (seq: number) => `pine-editor-${seq}`;

const handleOf = ({ chart, id }: Pick<Loaded, "chart" | "id">) => chart.indicators().find((item) => item.id === id);

const zoneOf = (workspace: Workspace) => {
  const zone = workspace.getState().timezone;
  return !zone || zone === "exchange" ? "UTC" : zone;
};

interface Options {
  workspace: Workspace | null;
  /** Khung soạn của từng tab đang mở, theo id của tab. */
  editors: RefObject<Map<string, CodeEditorHandle>>;
  scriptConsole: ScriptConsole;
  /** Một chiến lược vừa chạy xong từ tab `tabId`. */
  onStrategyRun(tabId: string): void;
}

export type ScriptRunner = ReturnType<typeof useRunScript>;

/**
 * Chạy script lên chart. Mỗi tab giữ một chỉ báo riêng: chạy lại tab nào thì chỉ thay chỉ báo của tab đó.
 * Bấm Run thì đi qua `run()` rồi `launch()` ở cuối file, đọc từ đó là dễ hiểu nhất.
 * Script đang chạy được ghi vào localStorage (`save`) và chạy lại khi mở lại trang (`restore`).
 */
export function useRunScript({ workspace, editors, scriptConsole, onStrategyRun }: Options) {
  const { add: addConsole, clear: clearConsole } = scriptConsole;
  /** Báo cáo backtest theo tab. */
  const [backtests, setBacktests] = useState<Readonly<Record<string, Backtest>>>({});
  const [settings, setSettings] = useState(loadSettings);
  const [timeZone, setTimeZone] = useState("UTC");

  /** Tình trạng chạy theo tab, kể cả tab đã đóng mà script còn trên chart. */
  const runs = useRef(new Map<string, TabRun>());
  /** Bộ đếm chung cho mọi tab, để id chỉ báo không trùng nhau. */
  const runSeq = useRef(0);

  const runOf = useCallback((tabId: string): TabRun => {
    let state = runs.current.get(tabId);
    if (!state) runs.current.set(tabId, (state = { loaded: null, waiting: null, seq: 0, reportSeq: 0, consoleOwner: null, closedName: "" }));
    return state;
  }, []);

  /** Ghi các script đang chạy vào localStorage, theo thứ tự đã chạy. */
  const save = useCallback(() => {
    const list: RunningScript[] = [];
    for (const [tabId, { loaded, waiting, closedName }] of runs.current) {
      const handle = loaded && handleOf(loaded);
      if (loaded && handle)
        list.push({
          tabId,
          closedName,
          seq: loaded.seq,
          cellId: loaded.cellId,
          source: loaded.source,
          inputs: inputDeltas(handle.inputs, handle.inputValues()),
          props: inputDeltas(handle.props, handle.propValues()),
          hidden: !handle.visible,
        });
      else if (waiting) list.push({ ...waiting, closedName });
    }
    runningScripts.set(list.sort((a, b) => a.seq - b.seq));
  }, []);

  /** Script của tab không còn trên chart. */
  const forget = useCallback((tabId: string) => {
    const state = runOf(tabId);
    state.loaded = null;
    state.waiting = null;
    state.consoleOwner = null;
    state.reportSeq++;
    save();
    setBacktests((prev) => {
      const next = { ...prev };
      delete next[tabId];
      return next;
    });
    // Tab đã đóng từ trước thì không còn chỗ nào xem log của nó nữa.
    if (!editors.current.has(tabId)) clearConsole(tabId);
  }, [runOf, editors, clearConsole, save]);

  useEffect(() => {
    if (!workspace) return;
    const all = runs.current;
    const offs = [
      // Cũng phát khi đổi tham số hoặc ẩn/hiện chỉ báo, và ngay trước khi rời trang nếu còn thay đổi chưa lưu.
      workspace.on("state:changed", () => {
        setTimeZone(zoneOf(workspace));
        save();
      }),
      // Đổi bố cục làm mất ô chart đang chứa script.
      workspace.on("cell:destroyed", ({ id }) => {
        for (const [tabId, { loaded, waiting }] of all) if ((loaded ?? waiting)?.cellId === id) forget(tabId);
      }),
    ];
    return () => {
      offs.forEach((off) => off());
      for (const state of all.values()) {
        const { loaded } = state;
        state.seq = 0; // lần chạy còn dang dở sẽ tự gỡ khi xong
        // Bỏ trước khi gỡ, để việc gỡ này không bị hiểu là người dùng xóa script và mất bản đã lưu.
        state.loaded = null;
        state.waiting = null;
        loaded?.result.remove();
      }
      setBacktests({});
    };
  }, [workspace, forget, save]);

  /** Gọi trước khi bỏ một tab: chỉ báo của nó vẫn ở trên chart, còn không có thì xóa luôn log. */
  function leaveTab(tab: Tab) {
    const state = runOf(tab.id);
    state.closedName = tab.name;
    if (!state.loaded) {
      state.waiting = null;
      clearConsole(tab.id);
    }
    save();
  }

  /** Id của tab đã đóng mà script này còn trên chart; không có thì `undefined`. */
  function findClosedTab(name: string, source: string, openTabs: Tab[]): string | undefined {
    for (const [id, { loaded, closedName }] of runs.current) {
      if (!loaded || openTabs.some((item) => item.id === id)) continue;
      if (loaded.source === source || (name && closedName === name)) return id;
    }
  }

  /** Đổi vốn hoặc phí và tính lại mọi chiến lược đang chạy. */
  function changeSettings(patch: { fee?: number | null; capital?: number | null }) {
    const next: BacktestSettings = {
      fee: patch.fee === undefined ? settings.fee : (patch.fee ?? DEFAULT_FEE),
      capital: patch.capital === undefined ? settings.capital : patch.capital,
    };
    setSettings(next);
    storeCapital(next.capital);

    for (const { loaded } of runs.current.values()) {
      if (loaded?.result.run?.kind !== "strategy") continue;
      const handle = handleOf(loaded);
      if (!handle) continue;
      // Vốn không đặt riêng thì trả về giá trị khai trong script, hoặc mặc định của engine.
      const capital = handle.props.find((prop) => prop.key === "initial_capital");
      handle.setProps({ ...(capital ? { initial_capital: capital.defval } : {}), ...overrideProps(next) });
    }
  }

  async function showReport(tabId: string, run: ScriptRun) {
    const state = runOf(tabId);
    const seq = ++state.reportSeq;
    const trades = run.kind === "strategy" ? await run.trades() : [];
    if (seq === state.reportSeq) setBacktests((prev) => ({ ...prev, [tabId]: { run, trades } }));
  }

  /** Script không chạy được: ghi lỗi ra console và chỉ vào dòng lỗi. Bản cũ (nếu có) vẫn ở trên chart. */
  function fail(tab: Tab, message: string) {
    const line = errorLine(message, tab.code);
    const state = runOf(tab.id);
    state.consoleOwner = state.loaded?.id ?? null;
    addConsole(tab.id, { level: "error", text: message, line });
    if (line) editors.current.get(tab.id)?.showError(line, message);
  }

  /** Theo dõi chỉ báo `id` trên chart: log, lỗi lúc có giá mới, và việc nó bị xóa. */
  function watch(chart: Chart, id: string, { id: tabId, code }: Tab) {
    const state = runOf(tabId);
    let lastConsoleBar = 0;
    /**
     * Lỗi realtime đầu tiên của lần chạy này. Engine báo lỗi lại ở mỗi giá mới, có khi với
     * nội dung khác (ví dụ index khác), nhưng lỗi đầu thường là gốc: các lần sau chỉ tăng
     * bộ đếm của dòng này, không ghi thêm dòng và không kéo khung soạn về dòng lỗi nữa.
     */
    let liveError: ConsoleInput | null = null;
    const offs = [
      // Script bị xóa ngay trên chart (thanh tên chỉ báo, menu…), kể cả khi còn đang chạy.
      chart.on("indicator:removed", (event) => {
        if (event.id !== id) return;
        offs.forEach((off) => off());
        if (state.loaded?.id === id || (state.waiting && indicatorId(state.waiting.seq) === id)) forget(tabId);
      }),
      chart.on("warning", (warning) => {
        if (warning.indicatorId !== id || state.consoleOwner !== id) return;
        // Quay lại nến cũ nghĩa là script tính lại từ đầu (đổi mã, khung giờ, tham số…).
        if (warning.bar < lastConsoleBar) clearConsole(tabId);
        lastConsoleBar = warning.bar;
        addConsole(tabId, fromEngineWarning(warning));
      }),
      // Lỗi phát sinh sau khi script đã chạy được, thường là lúc có giá mới.
      chart.on("indicator:error", ({ id: failed, error }) => {
        if (failed !== id || state.loaded?.id !== id) return;
        if (liveError) return addConsole(tabId, liveError);

        const editor = editors.current.get(tabId);
        // Code đã sửa sau lần chạy thì số dòng lỗi không còn khớp với khung soạn.
        const edited = editor ? editor.getValue() !== code : true;
        const line = edited ? undefined : errorLine(error.message, code);
        liveError = {
          level: "error",
          text: edited ? `${error.message}\n(The code has changed since the last run. Run it again to see the correct error line.)` : error.message,
          line,
          group: `live-error-${id}`,
        };
        addConsole(tabId, liveError);
        if (line) editor?.showError(line, error.message);
      }),
    ];
  }

  /** Nhắc khi script chạy được nhưng có đường vẽ không ra giá trị nào. */
  async function warnEmptyPlots(tabId: string, id: string, run: ScriptRun) {
    const empty = await emptyPlots(run);
    if (!empty.length || runOf(tabId).loaded?.id !== id) return;
    const names = empty.map((name) => `"${name}"`).join(", ");
    addConsole(tabId, {
      level: "warning",
      text: `${empty.length > 1 ? "Plots" : "Plot"} ${names} ${empty.length > 1 ? "have" : "has"} no values. Check the parameters and data types.`,
    });
  }

  /** Bấm Run: chạy script của `tab` lên ô chart đang chọn. */
  async function run(tab: Tab) {
    if (!workspace) return;
    const seq = ++runSeq.current;
    runOf(tab.id).seq = seq;

    // 1. Dọn log và lỗi của lần chạy trước, rồi kiểm tra nhanh code.
    clearConsole(tab.id);
    editors.current.get(tab.id)?.clearError();
    const problem = checkSource(tab.code);
    if (problem) return fail(tab, problem);

    const result = await launch(tab, workspace.active, seq);
    if (result?.run?.kind === "strategy") onStrategyRun(tab.id);
  }

  /** Chạy một script lên ô chart `cell`. `saved` có khi chạy lại script của lần mở trang trước. */
  async function launch(tab: Tab, cell: Cell, seq: number, saved?: RunningScript): Promise<ScriptRunResult | undefined> {
    const { id: tabId, code } = tab;
    const { id: cellId, chart } = cell;
    const state = runOf(tabId);
    const id = indicatorId(seq);
    state.seq = seq;

    // 2. Chạy lên chart. Theo dõi từ trước khi chạy để không lỡ dòng log nào.
    state.consoleOwner = id;
    watch(chart, id, tab);
    const result = await chart.runScript(code, { id, inputs: saved?.inputs, props: { ...saved?.props, ...overrideProps(settings) } });
    if (seq !== state.seq) {
      result.remove(); // tab này đã được chạy lại trong lúc chờ
      return;
    }
    if (!result.ok) {
      // Có thể chỉ do mất mạng: giữ lại để lần mở trang sau thử tiếp.
      if (saved) {
        state.waiting = saved;
        save();
      }
      fail(tab, result.error?.message ?? "Unknown error");
      return;
    }

    // 3. Chỉ gỡ bản cũ khi bản mới đã chạy được, rồi lưu lại để mở lại trang thì vẫn còn.
    const previous = state.loaded;
    state.loaded = { id, seq, cellId, chart, source: code, result };
    state.waiting = null;
    previous?.result.remove();
    if (saved?.hidden) handleOf({ chart, id })?.setVisible(false);
    save();

    // 4. Hiện kết quả: console, báo cáo backtest, và cập nhật báo cáo ở các lần tính sau.
    addConsole(tabId, { level: "success", text: "Script ran successfully" });
    if (workspace) setTimeZone(zoneOf(workspace));
    result.onUpdate((next) => void showReport(tabId, next));
    if (result.run) {
      void showReport(tabId, result.run);
      void warnEmptyPlots(tabId, id, result.run);
    }
    return result;
  }

  /** Mở lại trang: chạy lại các script của lần trước, đúng ô chart và tham số cũ. */
  const restore = useEffectEvent((workspace: Workspace) => {
    const list = runningScripts.get().flatMap((saved) => {
      const cell = workspace.cell(saved.cellId);
      if (!cell) return [];
      // Giữ số cũ, trừ khi đã dùng trong lần mở trang này (React có thể gọi hàm này hai lần liên tiếp).
      runSeq.current = Math.max(runSeq.current + 1, saved.seq);
      return [{ saved: { ...saved, seq: runSeq.current }, cell }];
    });
    // Ghi nhận hết trước khi chạy, để lần lưu xảy ra giữa chừng không làm mất script chưa chạy xong.
    for (const { saved } of list) {
      const state = runOf(saved.tabId);
      state.waiting = saved;
      state.closedName = saved.closedName;
    }
    for (const { saved, cell } of list) void launch({ id: saved.tabId, name: saved.closedName, code: saved.source }, cell, saved.seq, saved);
  });

  useEffect(() => {
    if (workspace) restore(workspace);
  }, [workspace]);

  return { run, backtests, settings, changeSettings, timeZone, leaveTab, findClosedTab };
}
