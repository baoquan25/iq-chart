import { useEffect, useRef, useState } from "react";
import { CloseIcon } from "../../shared/icons";

interface Props {
  title: string;
  submitLabel: string;
  initialName: string;
  /** Trả về lời báo lỗi nếu tên không dùng được, `null` nếu dùng được. */
  validate(name: string): string | null;
  onSubmit(name: string): void;
  onClose(): void;
}

/**
 * Popup đặt tên script. Dùng `<dialog>` dạng modal nên trình duyệt tự lo giữ focus trong popup,
 * đóng bằng Esc và trả focus về nút đã mở nó.
 */
export default function NameDialog({ title, submitLabel, initialName, validate, onSubmit, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState(initialName);
  const name = value.trim();
  const error = name ? validate(name) : null;
  const close = () => dialog.current?.close();

  useEffect(() => {
    dialog.current?.showModal();
    input.current?.select();
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-labelledby="name-dialog-title"
      // Nằm gần mép trên thay vì giữa màn hình: lề trên cố định, lề dưới `auto` đẩy phần dư xuống dưới.
      className="mx-auto mt-16 mb-auto w-120 max-w-[calc(100vw-32px)] rounded-md border border-(--border) bg-(--bg) text-(--fg) shadow-[0_25px_50px_-12px_rgb(0_0_0/0.35),0_4px_10px_rgb(0_0_0/0.15)] backdrop:bg-black/40"
      onClose={onClose}
      // Bấm ra nền mờ thì đóng; bấm trong popup luôn trúng một phần tử con.
      onPointerDown={(event) => event.target === event.currentTarget && close()}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!name || error) return;
          onSubmit(name);
          close();
        }}
      >
        <div className="flex h-12 items-center justify-between border-b border-(--border) pr-3 pl-4">
          <h2 id="name-dialog-title" className="text-base font-bold text-(--fg-bright)">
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
        <div className="px-3.5 pt-3.5 pb-2.5">
          <input
            ref={input}
            autoFocus
            type="text"
            value={value}
            spellCheck={false}
            autoComplete="off"
            aria-label="Script name"
            aria-invalid={error !== null}
            className="h-9.5 w-full rounded-md border border-(--border) bg-(--surface) px-2.5 text-[13px] text-(--fg-bright) outline-none focus:border-(--fg-muted) aria-invalid:border-(--loss)"
            onChange={(event) => setValue(event.target.value)}
          />
          {error && (
            <p role="alert" className="mt-1.5 text-[11px] leading-4 text-(--loss)">
              {error}
            </p>
          )}
          <div className="mt-2.5 grid grid-cols-2 gap-2">
            <button
              type="button"
              className="h-9 cursor-pointer rounded-md bg-(--surface) text-[13px] font-semibold text-(--fg-bright) hover:bg-(--hover)"
              onClick={close}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!name || error !== null}
              className="h-9 cursor-pointer rounded-md bg-(--fg) text-[13px] font-semibold text-(--bg) hover:opacity-90 active:opacity-80 disabled:cursor-default disabled:opacity-40"
            >
              {submitLabel}
            </button>
          </div>
        </div>
      </form>
    </dialog>
  );
}
