import { useEffect, useRef } from "react";
import type { SavedScript } from "./saved-scripts";
import { formatTime } from "../../shared/format-time";
import { CloseIcon, FileIcon, TrashIcon } from "../../shared/icons";

interface Props {
  scripts: SavedScript[];
  /** Tên script của tab đang mở, để đánh dấu trong danh sách. */
  currentName: string;
  locale: string;
  timeZone: string;
  onOpen(script: SavedScript): void;
  /** Xóa script đã lưu; popup vẫn mở để xóa tiếp. */
  onDelete(script: SavedScript): void;
  onClose(): void;
}

/**
 * Popup xem các script đã lưu; bấm một dòng để mở script đó. Cùng kiểu `<dialog>` modal với
 * `NameDialog`: trình duyệt tự giữ focus trong popup, đóng bằng Esc và trả focus về nút đã mở nó.
 */
export default function ScriptListDialog({ scripts, currentName, locale, timeZone, onOpen, onDelete, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const close = () => dialog.current?.close();

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-labelledby="script-list-title"
      className="mx-auto mt-16 mb-auto w-120 max-w-[calc(100vw-32px)] rounded-md border border-(--border) bg-(--bg) text-(--fg) shadow-[0_25px_50px_-12px_rgb(0_0_0/0.35),0_4px_10px_rgb(0_0_0/0.15)] backdrop:bg-black/40"
      onClose={onClose}
      // Bấm ra nền mờ thì đóng; bấm trong popup luôn trúng một phần tử con.
      onPointerDown={(event) => event.target === event.currentTarget && close()}
    >
      <div className="flex h-12 items-center justify-between border-b border-(--border) pr-3 pl-4">
        <h2 id="script-list-title" className="text-base font-bold text-(--fg-bright)">
          Script list
        </h2>
        <button
          type="button"
          className="flex size-7 cursor-pointer items-center justify-center rounded-md text-(--fg-muted) hover:bg-(--hover) hover:text-(--fg-bright) [&>svg]:size-4.5"
          aria-label="Close"
          onClick={close}
        >
          <CloseIcon />
        </button>
      </div>
      {scripts.length ? (
        <ul className="max-h-[60vh] overflow-y-auto p-1.5">
          {scripts.map((script) => (
            <li key={script.name} className="group flex items-center rounded-md hover:bg-(--hover)">
              <button
                type="button"
                className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-2 text-left"
                onClick={() => {
                  onOpen(script);
                  close();
                }}
              >
                <span className="shrink-0 text-(--fg-muted)">
                  <FileIcon />
                </span>
                <span className="min-w-0 flex-1 truncate text-[13px] text-(--fg-bright)">{script.name}</span>
                {script.name === currentName && <span className="shrink-0 text-[11px] text-(--fg-muted)">Open</span>}
                <span className="shrink-0 text-[11px] text-(--fg-muted) tabular-nums">{formatTime(script.versions[0].time, locale, timeZone)}</span>
              </button>
              {/* Nút xóa: rê chuột vào dòng mới hiện; màn hình cảm ứng không rê chuột được nên luôn hiện. */}
              <button
                type="button"
                className="mr-1.5 flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-(--fg-muted) opacity-0 group-hover:opacity-100 hover:bg-(--active) hover:text-(--fg-bright) focus-visible:opacity-100 pointer-coarse:opacity-100"
                aria-label={`Delete ${script.name}`}
                title="Delete script"
                onClick={() => onDelete(script)}
              >
                <TrashIcon />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-4 py-8 text-center text-[13px] text-(--fg-muted)">No saved scripts yet.</p>
      )}
    </dialog>
  );
}
