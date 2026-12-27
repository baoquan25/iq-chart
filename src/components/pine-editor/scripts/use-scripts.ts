import { useEffect, useState } from "react";
import type { ScriptRunner } from "../run/use-run-script";
import { loadSession, newTab, storeSession, type Tab } from "./open-tabs";
import { loadScripts, storeScripts, withVersion, type SavedScript } from "./saved-scripts";

const UNTITLED = "Untitled";

interface Options {
  /** Điện thoại: chỉ hiện một script. */
  compact: boolean;
  runner: Pick<ScriptRunner, "leaveTab" | "findClosedTab">;
  onCloseWindow(): void;
}

export type Scripts = ReturnType<typeof useScripts>;

/** Các tab đang mở và các script đã lưu: mở, đóng, lưu, đổi tên, xóa. Cả hai đều nằm trong localStorage. */
export function useScripts({ compact, runner, onCloseWindow }: Options) {
  const [session, setSession] = useState(loadSession);
  const [saved, setSaved] = useState(loadScripts);
  /** Popup đặt tên đang mở: cho lần lưu đầu, hay để đổi tên script đã lưu. */
  const [naming, setNaming] = useState<"save" | "rename" | null>(null);
  /** Popup danh sách các script đã lưu đang mở. */
  const [listing, setListing] = useState(false);
  /** Popup hỏi xác nhận đang mở (đóng tab chưa lưu, xóa script); `onConfirm` chạy khi bấm nút xác nhận. */
  const [confirming, setConfirming] = useState<{ title: string; message: string; confirmLabel: string; onConfirm(): void } | null>(null);

  const { tabs, activeId } = session;
  /** Tab đang mở. */
  const tab = tabs.find((item) => item.id === activeId) ?? tabs[0];
  const isSaved = saved.some((script) => script.name === tab.name);

  useEffect(() => storeSession(session), [session]);

  // ── Tab ──

  const savedCode = (item: Tab) => saved.find((script) => script.name === item.name)?.versions[0].code;
  const isUnsaved = (item: Tab) => item.code.trim() !== "" && item.code !== savedCode(item);

  /** Các tab chưa đặt tên được đánh số để phân biệt. */
  const untitled = tabs.filter((item) => !item.name);
  const titleOf = (item: Tab) => {
    if (item.name) return item.name;
    const index = untitled.indexOf(item);
    return index ? `${UNTITLED} ${index + 1}` : UNTITLED;
  };

  function patchTab(id: string, patch: Partial<Tab>) {
    setSession((prev) => ({ ...prev, tabs: prev.tabs.map((item) => (item.id === id ? { ...item, ...patch } : item)) }));
  }

  function activate(id: string) {
    setSession((prev) => ({ ...prev, activeId: id }));
  }

  function addTab(next = newTab()) {
    setSession((prev) => ({ tabs: [...prev.tabs, next], activeId: next.id }));
  }

  /** Tab đang mở còn trống thì thay luôn, còn lại mở thêm tab. Điện thoại chỉ có một script nên luôn thay. */
  function openTab(next = newTab()) {
    const replace = () => {
      runner.leaveTab(tab);
      setSession((prev) => ({ tabs: prev.tabs.map((item) => (item.id === tab.id ? next : item)), activeId: next.id }));
    };
    if (!tab.name && !tab.code) return replace();
    if (!compact) return addTab(next);
    if (!isUnsaved(tab)) return replace();
    setConfirming({
      title: "Unsaved changes",
      message: `Open "${next.name || UNTITLED}" and discard unsaved changes to "${titleOf(tab)}"?`,
      confirmLabel: "Discard",
      onConfirm: replace,
    });
  }

  /** Bỏ tab khỏi danh sách; luôn còn lại ít nhất một tab. */
  function closeTab(item: Tab) {
    runner.leaveTab(item);
    setSession((prev) => {
      const index = prev.tabs.findIndex((other) => other.id === item.id);
      const rest = prev.tabs.filter((other) => other.id !== item.id);
      if (!rest.length) rest.push(newTab());
      const nextActive = item.id === prev.activeId ? rest[Math.min(index, rest.length - 1)].id : prev.activeId;
      return { tabs: rest, activeId: nextActive };
    });
  }

  /** Bấm nút đóng của tab: chưa lưu thì hỏi trước. */
  function requestClose(item: Tab) {
    // Tab cuối cùng: nút đóng chỉ ẩn cửa sổ, nội dung giữ nguyên cho lần mở sau.
    if (tabs.length === 1) return onCloseWindow();
    if (!isUnsaved(item)) return closeTab(item);
    setConfirming({
      title: "Close tab",
      message: `Close "${titleOf(item)}" and discard unsaved changes?`,
      confirmLabel: "Close",
      onConfirm: () => closeTab(item),
    });
  }

  /**
   * Tab mới cho một script. Nếu script đó chạy từ một tab đã đóng và còn trên chart thì dùng lại id của tab ấy,
   * để Run thay đúng chỉ báo cũ chứ không thêm bản thứ hai.
   */
  function reopenedTab(name: string, source: string): Tab {
    const next = newTab(name, source);
    return { ...next, id: runner.findClosedTab(name, source, tabs) ?? next.id };
  }

  /** Mở code của một chỉ báo đang nằm trên chart. */
  function viewSource(source: string) {
    // Popup đặt tên đang hỏi cho tab hiện tại, đổi tab thì không còn đúng nữa.
    setNaming(null);
    const opened = tab.code === source ? tab : tabs.find((item) => item.code === source);
    if (opened) return activate(opened.id);
    // Tab của script này đã sửa khác bản đang chạy: để nguyên, mở bản đang chạy ở tab chưa đặt tên.
    const script = saved.find((item) => item.versions[0].code === source);
    if (script && !tabs.some((item) => item.name === script.name)) openTab(reopenedTab(script.name, source));
    else openTab(reopenedTab("", source));
  }

  // ── Script đã lưu ──

  function updateSaved(next: SavedScript[]) {
    storeScripts(next);
    setSaved(next);
  }

  const nameError = (next: string) =>
    next !== tab.name && saved.some((script) => script.name === next) ? `A script named "${next}" already exists.` : null;

  function saveAs(target: string) {
    updateSaved(withVersion(saved, target, tab.code));
    patchTab(tab.id, { name: target });
  }

  /** Script chưa lưu lần nào thì hỏi tên trước. */
  function save() {
    if (isSaved) saveAs(tab.name);
    else setNaming("save");
  }

  function renameTo(next: string) {
    updateSaved(saved.map((script) => (script.name === tab.name ? { ...script, name: next } : script)));
    patchTab(tab.id, { name: next });
  }

  /** Script đang mở sẵn thì chuyển sang tab đó, chưa thì mở ra. */
  function openScript(script: SavedScript) {
    const opened = tabs.find((item) => item.name === script.name);
    if (opened) activate(opened.id);
    else openTab(reopenedTab(script.name, script.versions[0].code));
  }

  /** Xóa một script đã lưu khỏi danh sách, đóng luôn tab đang mở của nó. */
  function deleteScript(script: SavedScript) {
    setConfirming({
      title: "Delete script",
      message: `Delete script "${script.name}"? This cannot be undone.`,
      confirmLabel: "Delete",
      onConfirm: () => {
        updateSaved(saved.filter((item) => item.name !== script.name));
        tabs.filter((item) => item.name === script.name).forEach(closeTab);
      },
    });
  }

  return {
    // Tab
    tabs,
    tab,
    titleOf,
    patchTab,
    activate,
    addTab,
    openTab,
    requestClose,
    viewSource,
    // Script đã lưu
    saved,
    /** Script của tab đang mở đã được lưu ít nhất một lần. */
    isSaved,
    /** Tab đang mở có thay đổi chưa lưu. */
    unsaved: isUnsaved(tab),
    nameError,
    save,
    saveAs,
    renameTo,
    openScript,
    deleteScript,
    // Popup
    naming,
    setNaming,
    listing,
    setListing,
    confirming,
    setConfirming,
  };
}
