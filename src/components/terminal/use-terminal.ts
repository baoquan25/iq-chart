import { useMemo } from "react";
import { useLocalStore } from "../shared/local-store";
import { DEFAULT_STATE, terminalStore, type TerminalMode, type TerminalState } from "./state";

export interface TerminalController {
  state: TerminalState;
  /** Mở lại cỡ bình thường nếu đang thu nhỏ; đang phóng to thì giữ nguyên. */
  open(): void;
  /** Thu về chỉ còn hàng tab. */
  close(): void;
  toggleMinimize(): void;
  toggleMaximize(): void;
  toggleTab(id: string, forceOpen?: boolean): void;
  setMode(mode: TerminalMode): void;
  setHeight(height: number): void;
}

/** Đổi một phần trạng thái, tính từ trạng thái mới nhất (không phải bản của lần render trước). */
function update(patch: (prev: TerminalState) => Partial<TerminalState>) {
  const prev = terminalStore.get();
  const next = { ...prev, ...patch(prev) };
  if (next.activeTab !== prev.activeTab || next.height !== prev.height || next.mode !== prev.mode) terminalStore.set(next);
}

const actions: Omit<TerminalController, "state"> = {
  open: () => update((prev) => (prev.mode === "minimized" ? { mode: "normal" } : {})),
  close: () => update(() => ({ mode: "minimized" })),
  toggleMinimize: () => update((prev) => ({ mode: prev.mode === "minimized" ? "normal" : "minimized" })),
  toggleMaximize: () => update((prev) => ({ mode: prev.mode === "maximized" ? "normal" : "maximized" })),
  toggleTab: (id, forceOpen = false) =>
    update((prev) => {
      const closing = !forceOpen && prev.activeTab === id && prev.mode !== "minimized";
      return { activeTab: id, mode: closing ? "minimized" : prev.mode === "minimized" ? "normal" : prev.mode };
    }),
  setMode: (mode) => update(() => ({ mode })),
  setHeight: (height) => update(() => ({ height })),
};

/** Trạng thái của Trading Terminal (lưu trên trình duyệt) cùng các thao tác đổi nó. */
export function useTerminal(): TerminalController {
  const state = useLocalStore(terminalStore, DEFAULT_STATE);
  return useMemo(() => ({ state, ...actions }), [state]);
}
