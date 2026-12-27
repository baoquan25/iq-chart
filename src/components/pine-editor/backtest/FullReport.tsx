import { useEffect, type ReactNode } from "react";
import { HEADER_BUTTON } from "../ui/button-styles";
import { CollapseIcon } from "../../shared/icons";

/** Báo cáo phóng to: phủ khung chart, cùng lớp màu của cửa sổ Pine; z cao hơn cửa sổ Pine. `children` là báo cáo. */
export default function FullReport({ onCollapse, children }: { onCollapse(): void; children: ReactNode }) {
  // Esc thu báo cáo phóng to về lại bảng dưới.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onCollapse();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCollapse]);

  return (
    <section
      role="dialog"
      aria-label="Backtest report"
      className="pine-panel absolute inset-2 z-36 flex flex-col rounded-md border compact:inset-0 compact:rounded-none compact:border-0 border-(--border) bg-(--bg) text-[12px] text-(--fg) shadow-[0_25px_50px_-12px_rgb(0_0_0/0.35),0_4px_10px_rgb(0_0_0/0.15)]"
    >
      <header className="flex h-10 shrink-0 items-center justify-between border-b border-(--border) px-4">
        <h2 className="text-[13px] font-semibold text-(--fg-bright)">Strategy report</h2>
        <div className="flex items-center gap-0.5">
          <button type="button" className={HEADER_BUTTON} aria-label="Collapse" title="Collapse (Esc)" onClick={onCollapse}>
            <CollapseIcon />
          </button>
        </div>
      </header>
      <div className="min-h-0 flex-1 overflow-auto px-4 py-2">
        {children}
      </div>
    </section>
  );
}
