import { createLocalStore } from "../shared/local-store";


export type TerminalMode = "minimized" | "normal" | "maximized";

export interface TerminalState {
  /** Tab đang chọn; `null` hoặc tab không còn tồn tại thì dùng tab đầu tiên. */
  activeTab: string | null;
  /** Chiều cao vùng nội dung ở chế độ `normal` (px), không tính hàng tab. */
  height: number;
  mode: TerminalMode;
}


export const MIN_HEIGHT = 35;
/** Chiều cao hàng tab (px). */
export const TAB_BAR_HEIGHT = 38;
/** Chart luôn giữ lại ít nhất chừng này (px); kéo cao hơn nữa thì terminal chuyển sang phóng to. */
export const MIN_CHART_HEIGHT = 120;

export const DEFAULT_STATE: TerminalState = { activeTab: null, height: 300, mode: "minimized" };

const MODES: readonly TerminalMode[] = ["minimized", "normal", "maximized"];

/** Trạng thái đã lưu trên trình duyệt; giá trị hỏng thì lấy mặc định cho từng phần. */
export const terminalStore = createLocalStore<TerminalState>("trading-terminal:state", DEFAULT_STATE, (text) => {
  const raw = JSON.parse(text) as Partial<TerminalState> | null;
  if (!raw || typeof raw !== "object") return DEFAULT_STATE;
  return {
    activeTab: typeof raw.activeTab === "string" ? raw.activeTab : null,
    height: typeof raw.height === "number" && Number.isFinite(raw.height) ? Math.max(raw.height, MIN_HEIGHT) : DEFAULT_STATE.height,
    mode: MODES.includes(raw.mode as TerminalMode) ? (raw.mode as TerminalMode) : DEFAULT_STATE.mode,
  };
});

/** Tab thật sự đang hiện: tab đã chọn nếu còn trong danh sách, không thì tab đầu tiên. */
export function resolveActiveTab(state: TerminalState, tabIds: readonly string[]): string | null {
  return state.activeTab !== null && tabIds.includes(state.activeTab) ? state.activeTab : (tabIds[0] ?? null);
}
