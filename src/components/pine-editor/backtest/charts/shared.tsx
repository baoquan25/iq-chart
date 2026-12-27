import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

/** Bề rộng thật của phần tử, cập nhật khi cửa sổ Pine hoặc bảng dưới đổi kích thước. */
export function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setWidth(el.clientWidth);
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}


export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
  size = "md",
}: {
  /** Mục có icon (phần tử thứ ba) thì chỉ hiện icon; tên thành tooltip và aria-label. */
  options: readonly (readonly [NoInfer<T>, string, ReactNode?])[];
  value: T;
  onChange(next: NoInfer<T>): void;
  label: string;
  size?: "sm" | "md";
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="inline-flex max-w-full shrink-0 overflow-x-auto rounded-md bg-(--seg-track) p-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {options.map(([key, text, icon]) => (
        <button
          key={key}
          type="button"
          aria-pressed={value === key}
          aria-label={icon ? text : undefined}
          title={icon ? text : undefined}
          onClick={() => onChange(key)}
          className={`cursor-pointer rounded-md whitespace-nowrap text-(--fg-muted) transition-colors hover:text-(--fg-bright) aria-pressed:bg-(--seg-thumb) aria-pressed:font-medium aria-pressed:text-(--fg-bright) aria-pressed:shadow-[0_1px_3px_rgb(0_0_0/0.12)] ${
            size === "sm" ? "px-2.5 py-0.5 text-[11px]" : "px-3 py-1 text-[12px]"
          }`}
        >
          {icon ? <span className="flex h-[18px] items-center text-(--fg-bright)">{icon}</span> : text}
        </button>
      ))}
    </div>
  );
}

/** Mục chú giải: chấm màu (hoặc vạch) + tên, kèm giá trị tuỳ chọn. */
export function LegendItem({ color, label, value, line }: { color: string; label: string; value?: ReactNode; line?: "solid" | "dashed" }) {
  return (
    <span className="flex items-center gap-1.5 whitespace-nowrap">
      {line ? (
        <span aria-hidden="true" className="w-3 border-t-[1.5px]" style={{ borderColor: color, borderStyle: line }} />
      ) : (
        <span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ background: color }} />
      )}
      <span className="text-(--fg)">{label}</span>
      {value != null && <span className="font-medium tabular-nums">{value}</span>}
    </span>
  );
}
