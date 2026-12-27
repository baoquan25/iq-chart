import { useEffect, useRef } from "react";
import { formatTime } from "../../shared/format-time";
import type { ConsoleEntry } from "./use-console";

/** Nhãn mức log kiểu VS Code (`[info]`, `[error]`…), tô màu theo mức. */
const LEVELS = {
  info: { label: "[info]", className: "text-(--fg)" },
  success: { label: "[success]", className: "text-(--profit)" },
  warning: { label: "[warning]", className: "text-amber-500" },
  error: { label: "[error]", className: "text-(--loss)" },
};

interface Props {
  entries: ConsoleEntry[];
  locale: string;
  timeZone: string;
  onGoToLine(line: number): void;
}

/**
 * Log của script, kiểu khung Output của VS Code: chữ monospace, mỗi mục một dòng gồm giờ (nếu có),
 * nhãn mức và nội dung; dòng cũ ở trên, dòng mới nhất ở cuối và khung tự cuộn xuống theo.
 */
export default function Console({ entries, locale, timeZone, onGoToLine }: Props) {
  const end = useRef<HTMLLIElement>(null);

  // Mục mới nằm cuối danh sách: giữ khung cuộn bám đáy như VS Code.
  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest" });
  }, [entries]);

  // Chưa có dòng nào: gợi ý ngắn như bên Backtest, viết bằng tiếng Anh.
  if (!entries.length) {
    return <div className="flex h-full min-h-24 items-center justify-center text-(--fg-muted)">Run a script to see its output here.</div>;
  }

  return (
    <ul className="font-mono text-[12px] leading-5">
      {entries.map((entry) => {
        const level = LEVELS[entry.level];
        return (
          <li key={entry.key} className="flex items-start gap-2 rounded-sm px-1 hover:bg-(--hover)">
            {entry.time != null && <time className="shrink-0 text-(--fg-muted) tabular-nums">{formatTime(entry.time, locale, timeZone)}</time>}
            <span className={`w-[9ch] shrink-0 ${level.className}`}>{level.label}</span>
            <span className={`min-w-0 flex-1 break-words whitespace-pre-wrap ${level.className}`}>{entry.text}</span>
            <RepeatCount count={entry.count} />
            {entry.line && <GoToLine line={entry.line} onClick={onGoToLine} />}
          </li>
        );
      })}
      <li ref={end} aria-hidden="true" />
    </ul>
  );
}

/** Số lần một dòng lặp lại, dạng viên tròn cùng cỡ với số đếm ở tab Console. */
function RepeatCount({ count }: { count: number }) {
  if (count < 2) return null;
  return (
    <span
      title="Repeat count"
      className="inline-flex h-4 min-w-6 shrink-0 items-center justify-center rounded-full bg-(--hover) px-1.5 text-[11px] leading-none text-(--fg-muted) tabular-nums"
    >
      ×{count}
    </span>
  );
}

export function GoToLine({ line, onClick }: { line: number; onClick(line: number): void }) {
  return (
    <button
      type="button"
      className="cursor-pointer text-(--accent-bright) underline underline-offset-2"
      onClick={() => onClick(line)}
    >
      Go to line {line}
    </button>
  );
}
