import { useEffect, useRef } from "react";
import { CloseIcon } from "../../shared/icons";

interface Props {
  title: string;
  message: string;
  confirmLabel: string;
  onConfirm(): void;
  onClose(): void;
}

/**
 * Popup hỏi xác nhận, thay cho `window.confirm`. Cùng kiểu `<dialog>` modal với `NameDialog`: trình
 * duyệt tự giữ focus trong popup, đóng bằng Esc và trả focus về nút đã mở nó. Focus mặc định ở nút
 * Hủy để lỡ nhấn Enter cũng không làm mất dữ liệu.
 */
export default function ConfirmDialog({ title, message, confirmLabel, onConfirm, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const close = () => dialog.current?.close();

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-labelledby="confirm-dialog-title"
      aria-describedby="confirm-dialog-message"
      className="mx-auto mt-16 mb-auto w-120 max-w-[calc(100vw-32px)] rounded-md border border-(--border) bg-(--bg) text-(--fg) shadow-[0_25px_50px_-12px_rgb(0_0_0/0.35),0_4px_10px_rgb(0_0_0/0.15)] backdrop:bg-black/40"
      onClose={onClose}
      // Bấm ra nền mờ thì đóng; bấm trong popup luôn trúng một phần tử con.
      onPointerDown={(event) => event.target === event.currentTarget && close()}
    >
      <div className="flex h-12 items-center justify-between border-b border-(--border) pr-3 pl-4">
        <h2 id="confirm-dialog-title" className="text-base font-bold text-(--fg-bright)">
          {title}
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
      <div className="px-3.5 pt-3.5 pb-3.5">
        <p id="confirm-dialog-message" className="px-0.5 text-[13px] leading-5 text-(--fg)">
          {message}
        </p>
        <div className="mt-4 grid grid-cols-2 gap-2">
          <button
            type="button"
            autoFocus
            className="h-9 cursor-pointer rounded-md border border-(--border-strong) bg-(--bg) text-[13px] font-semibold text-(--fg-bright) hover:bg-(--hover)"
            onClick={close}
          >
            Cancel
          </button>
          <button
            type="button"
            className="h-9 cursor-pointer rounded-md bg-(--fg-bright) text-[13px] font-semibold text-(--bg) hover:opacity-90 active:opacity-80"
            onClick={() => {
              onConfirm();
              close();
            }}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </dialog>
  );
}
