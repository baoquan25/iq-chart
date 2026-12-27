import { useEffect, useRef, useState } from "react";
import { ChevronDownIcon } from "../../shared/icons";

interface Props {
  /** Tên mục, cũng là tiêu đề của khung nhập. */
  title: string;
  /** Tên ngắn trên nút, chữ nhạt. */
  label: string;
  /** Giá trị đang dùng trên nút, chữ đậm. */
  text: string;
  /** Giá trị đang dùng, đã định dạng để điền sẵn vào ô nhập. */
  value: string;
  /** Đọc chữ người dùng nhập; `undefined` là không hợp lệ. */
  parse(input: string): number | undefined;
  /** `null` là trả về theo script / mặc định (khi xoá trống ô). */
  onChange(value: number | null): void;
  /** Khung hẹp (điện thoại): canh khung nhập theo mép này của nút để không tràn ra ngoài. */
  align?: "left" | "right";
}

/** Nút trên thanh công cụ (tên nhạt, giá trị đậm, mũi tên); bấm vào mở khung có ô nhập. */
export default function NumberSetting({ title, label, text, value, parse, onChange, align = "left" }: Props) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);

  /** Đóng khung và áp dụng số vừa nhập, nếu có đổi. */
  function commit() {
    const typed = input.current?.value.trim();
    setOpen(false);
    if (typed === undefined || typed === value) return;
    if (!typed) return onChange(null);
    const next = parse(typed);
    if (next !== undefined) onChange(next);
  }

  // Bấm ra ngoài cũng là xác nhận; chỉ Esc mới bỏ.
  const commitRef = useRef(commit);
  useEffect(() => {
    commitRef.current = commit;
  });
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) commitRef.current();
    };
    document.addEventListener("pointerdown", outside, true);
    return () => document.removeEventListener("pointerdown", outside, true);
  }, [open]);

  return (
    <div ref={root} className="relative">
      <button
        type="button"
        className="flex cursor-pointer items-center gap-1.5 compact:gap-1 rounded-md px-2 compact:px-1.5 py-1 whitespace-nowrap text-(--fg-bright) hover:bg-(--hover) aria-expanded:bg-(--hover)"
        title={title}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => (open ? commit() : setOpen(true))}
      >
        <span className="text-(--fg-muted)">{label}</span>
        <span className="font-semibold tabular-nums">{text}</span>
        <ChevronDownIcon />
      </button>
      {open && (
        <form
          role="dialog"
          aria-label={title}
          className={`absolute top-full left-0 z-10 mt-1 w-56 rounded-md border border-(--border) bg-(--bg) shadow-xl ${align === "right" ? "@max-lg:right-0 @max-lg:left-auto" : ""}`}
          onSubmit={(event) => {
            event.preventDefault();
            commit();
          }}
          onKeyDown={(event) => {
            if (event.key !== "Escape") return;
            event.stopPropagation();
            setOpen(false);
          }}
        >
          <div className="border-b border-(--border) px-4 py-3 text-[13px] font-semibold text-(--fg-bright)">{title}</div>
          <div className="p-3">
            <input
              ref={input}
              type="text"
              inputMode="decimal"
              autoFocus
              defaultValue={value}
              aria-label={title}
              onFocus={(event) => event.currentTarget.select()}
              className="w-full rounded-md border border-(--border) bg-transparent px-3 py-2 text-[13px] text-(--fg-bright) tabular-nums outline-none focus:border-(--accent)"
            />
          </div>
        </form>
      )}
    </div>
  );
}
