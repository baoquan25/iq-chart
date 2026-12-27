/** Một tab trong cửa sổ soạn. `name` rỗng là script chưa lưu. */
export interface Tab {
  id: string;
  name: string;
  code: string;
}

export interface Session {
  tabs: Tab[];
  activeId: string;
}

const SESSION_KEY = "vela-chart:pine-tabs";
/** Khóa của bản chỉ có một khung soạn. */
const OLD_CODE_KEY = "vela-chart:pine-code";
const OLD_NAME_KEY = "vela-chart:pine-name";

// Không dùng `crypto.randomUUID`: nó không có khi mở trang qua http trong mạng nội bộ.
export const newTab = (name = "", code = ""): Tab => ({
  id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
  name,
  code,
});

export function loadSession(): Session {
  let tabs: Tab[] = [];
  let activeId = "";
  try {
    const saved: Session | null = JSON.parse(localStorage.getItem(SESSION_KEY) ?? "null");
    if (saved) ({ tabs, activeId } = saved);
  } catch {
    // Dữ liệu hỏng thì coi như chưa có.
  }
  // Mang nội dung của khung soạn cũ sang một tab, trừ khi đã có tab giống hệt.
  const code = localStorage.getItem(OLD_CODE_KEY);
  if (code && !tabs.some((tab) => tab.code === code)) {
    const name = localStorage.getItem(OLD_NAME_KEY) ?? "";
    const tab = newTab(tabs.some((other) => other.name === name) ? "" : name, code);
    tabs = [...tabs, tab];
    activeId = tab.id;
  }
  if (!tabs.length) tabs = [newTab()];
  return { tabs, activeId: activeId || tabs[0].id };
}

export function storeSession(session: Session) {
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  // Xóa sau khi đã ghi phiên mới, để nội dung cũ không bị chép lại lần nữa.
  localStorage.removeItem(OLD_CODE_KEY);
  localStorage.removeItem(OLD_NAME_KEY);
}
