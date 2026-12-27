import type { InputValue } from "@/vela/chart/core/model/inputs";
import { createLocalStore } from "../../shared/local-store";

/** Một script đang nằm trên chart, đủ thông tin để chạy lại y như cũ khi mở lại trang. */
export interface RunningScript {
  tabId: string;
  /** Tên của tab lúc đóng; rỗng nếu tab còn mở. */
  closedName: string;
  /** Số thứ tự lần chạy, cũng là phần đuôi id của chỉ báo. */
  seq: number;
  cellId: string;
  /** Code của lần chạy, có thể khác nội dung khung soạn. */
  source: string;
  /** Các tham số người dùng đã đổi khác mặc định. */
  inputs?: Record<string, InputValue>;
  props?: Record<string, InputValue>;
  hidden: boolean;
}

/** Danh sách script đang chạy, lưu trong localStorage. */
export const runningScripts = createLocalStore<RunningScript[]>("vela-chart:pine-running", [], (raw) => {
  const list: unknown = JSON.parse(raw);
  return Array.isArray(list) ? list : [];
});
