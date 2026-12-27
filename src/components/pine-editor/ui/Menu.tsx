import { useEffect, useRef, useState, type ReactNode } from "react";

export interface MenuItem {
  key: string;
  label: string;
  checked?: boolean;
  /** Biểu tượng đầu dòng; có thì thay cho ô dấu ✓. */
  icon?: ReactNode;
  disabled?: boolean;
  onSelect(): void;
  /** Kẻ vạch ngăn phía trên mục này. */
  separator?: boolean;
}

interface Props {
  label: string;
  trigger: ReactNode;
  items: MenuItem[];
  className: string;
  disabled?: boolean;
  align?: "left" | "right";
}

/** Nút bấm mở danh sách thả xuống; đóng khi bấm ra ngoài hoặc nhấn Esc. */
export default function Menu({ label, trigger, items, className, disabled, align = "left" }: Props) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  return (
    <div ref={root} className="relative min-w-0">
      <button
        type="button"
        className={className}
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen(!open)}
      >
        {trigger}
      </button>
      {open && (
        <div
          role="menu"
          className={`absolute top-full z-30 mt-1 max-h-72 min-w-48 cursor-default overflow-auto rounded-md border border-(--border) bg-(--bg) py-1 shadow-xl ${align === "right" ? "right-0" : "left-0"}`}
        >
          {items.map((item) => (
            <button
              key={item.key}
              type="button"
              role="menuitem"
              disabled={item.disabled}
              className={`flex w-full cursor-pointer items-center gap-2 px-3 py-1.5 text-left whitespace-nowrap hover:bg-(--hover) disabled:cursor-default disabled:opacity-40 compact:py-2.5 compact:text-[14px] ${item.separator ? "mt-1 border-t border-(--border) pt-2" : ""}`}
              onClick={() => {
                setOpen(false);
                item.onSelect();
              }}
            >
              {item.icon ? (
                <span className="flex size-4 shrink-0 items-center justify-center text-(--fg-muted)">{item.icon}</span>
              ) : (
                <span className="w-3">{item.checked ? "✓" : ""}</span>
              )}
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
