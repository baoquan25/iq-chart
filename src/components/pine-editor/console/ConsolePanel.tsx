import type { PointerEvent as ReactPointerEvent } from "react";
import { ICON_BUTTON } from "../ui/button-styles";
import { CloseIcon, RunIcon } from "../../shared/icons";
import Console from "./Console";
import { hasErrors, type ConsoleEntry } from "./use-console";

/** Nút Chạy là thao tác chính nên có chữ kèm biểu tượng, cao bằng các nút bên cạnh. */
const RUN_BUTTON =
  "flex h-6 compact:h-8 cursor-pointer items-center gap-1.5 rounded-md bg-(--fg-bright) pr-3 pl-2 compact:pr-4 compact:pl-3 text-[11px] font-semibold text-(--bg) hover:opacity-85 active:opacity-75";
/** Nút Lưu bằng chữ, cùng cỡ với Run nhưng nền xám nhạt thay vì nền đặc, không viền. */
const SAVE_BUTTON =
  "flex h-6 compact:h-8 cursor-pointer items-center rounded-md bg-(--surface) px-3.5 compact:px-4 text-[11px] font-semibold text-(--fg-bright) hover:bg-(--hover) disabled:cursor-default disabled:opacity-40 disabled:hover:bg-transparent";

interface Props {
  /** Log của tab đang mở. */
  entries: ConsoleEntry[];
  open: boolean;
  onOpenChange(open: boolean): void;
  /** Chiều cao sau khi kéo; `null` là mặc định. */
  height: number | null;
  onHeightChange(height: number | null): void;
  docked: boolean;
  /** Tab đang mở có thay đổi chưa lưu. */
  unsaved: boolean;
  onSave(): void;
  onRun(): void;
  onGoToLine(line: number): void;
  locale: string;
  timeZone: string;
}

/**
 * Bảng dưới khung soạn, kiểu VS Code: hàng nút (Console, Save, Run) nằm trên, log mở ra bên dưới.
 * Backtest là tab cùng cấp với Pine Editor (trong Trading Terminal khi gắn đáy, ở thanh tiêu đề khi thả nổi), nên bảng này chỉ có Console.
 */
export default function ConsolePanel({
  entries,
  open,
  onOpenChange,
  height,
  onHeightChange,
  docked,
  unsaved,
  onSave,
  onRun,
  onGoToLine,
  locale,
  timeZone,
}: Props) {
  /**
   * Kéo mép trên của bảng dưới: kéo xuống quá thấp thì đóng, kéo lên thì mở lại.
   * `maxHeight` trên bảng giữ lại chỗ cho khung soạn.
   */
  function resize(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    event.preventDefault();
    const sash = event.currentTarget;
    const { clientY, pointerId } = event;
    const from = sash.parentElement!.offsetHeight;
    // Terminal đang thấp thì hiệu này có thể âm; 80 là mức thấp nhất mà bảng còn mở.
    const max = Math.max(sash.parentElement!.parentElement!.clientHeight - 176, 80);
    const before = height;
    const move = (e: PointerEvent) => {
      const next = from + clientY - e.clientY;
      // Đóng thì trả lại chiều cao trước khi kéo, để lần mở sau không bị lùn.
      onOpenChange(next >= 80);
      onHeightChange(next < 80 ? before : Math.min(next, max));
    };
    const stop = () => {
      sash.removeEventListener("pointermove", move);
      sash.removeEventListener("lostpointercapture", stop);
    };
    sash.setPointerCapture(pointerId);
    sash.addEventListener("pointermove", move);
    sash.addEventListener("lostpointercapture", stop);
  }

  return (
    <div
      // Gắn đáy: không bao giờ thấp hơn hàng nút của chính nó, dù `max-h` đã về 0.
      className={`relative flex max-h-[calc(100%-176px)] compact:max-h-[calc(100%-200px)] flex-col bg-(--panel) ${
        docked ? (open ? "min-h-[36px]" : "min-h-[35px]") : "min-h-0"
      }`}
      style={open ? { height: height ?? "40%" } : undefined}
    >
      <div
        role="separator"
        aria-orientation="horizontal"
        aria-label="Drag to resize"
        // Vùng bắt chuột cao 6px cho dễ kéo (16px khi chạm bằng tay), còn vạch nhìn thấy chỉ 1px.
        className="absolute inset-x-0 -top-0.5 z-10 h-1.5 cursor-ns-resize touch-none after:absolute after:inset-x-0 after:top-0.5 after:h-px pointer-coarse:-top-2 pointer-coarse:h-4 pointer-coarse:after:top-2 hover:after:bg-(--accent) active:after:bg-(--accent)"
        onPointerDown={resize}
        onDoubleClick={() => onHeightChange(null)}
      />
      {/* Cùng kiểu với hàng tab script: nền trắng, tab đang mở là ô xám, tab còn lại không nền và ngăn nhau bằng vạch. */}
      <div
        className={`flex shrink-0 items-stretch gap-1 border-t border-(--border) bg-(--bg) py-1 pl-1.5 select-none ${
          // Bảng đang mở thì nút X nằm sát mép phải.
          open ? "h-[36px] border-b pr-1 compact:h-[42px]" : "h-[35px] pr-3 compact:h-[41px]"
        }`}
      >
        <button
          type="button"
          // Không nền; đang mở thì chữ đen, đóng thì xám.
          className={`flex shrink-0 cursor-pointer items-center gap-1.5 rounded-md px-2.5 text-[13px] hover:bg-(--hover) hover:text-(--fg-bright) ${
            open ? "text-(--fg-bright)" : "text-(--fg-muted)"
          }`}
          aria-expanded={open}
          onClick={() => onOpenChange(!open)}
        >
          Console
          {entries.length > 0 && (
            <span
              // Cao 16px như biểu tượng lỗi; một chữ số thì tròn đều, nhiều chữ số thì giãn ngang.
              className={`inline-flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[11px] leading-none font-semibold tabular-nums ${hasErrors(entries) ? "bg-(--loss) text-white" : "bg-(--fg-muted)/20"}`}
            >
              {entries.length}
            </span>
          )}
        </button>
        <div className="ml-auto flex items-center">
          {/* Lưu và Run nằm cùng hàng với tab Console. */}
          <div className={`flex items-center gap-2 ${open ? "mr-3" : "mr-1"}`}>
            <button type="button" className={SAVE_BUTTON} title="Save" disabled={!unsaved} onClick={onSave}>
              Save
            </button>
            <button type="button" className={RUN_BUTTON} title="Run (Ctrl+Enter)" onClick={onRun}>
              <RunIcon />
              Run
            </button>
          </div>
          {open && (
            <button type="button" className={ICON_BUTTON} aria-label="Collapse panel" title="Collapse panel" onClick={() => onOpenChange(false)}>
              <CloseIcon />
            </button>
          )}
        </div>
      </div>
      {open && (
        // Lớp ngoài cắt phần lề của lớp trong khi bảng chỉ còn cao bằng hàng nút.
        <div className="min-h-0 flex-1 overflow-hidden">
          <div className="h-full overflow-auto px-4 py-2">
            <Console entries={entries} locale={locale} timeZone={timeZone} onGoToLine={onGoToLine} />
          </div>
        </div>
      )}
    </div>
  );
}
