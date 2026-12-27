import { useCallback, useEffect, useRef, useState } from "react";
import type { ConsoleMessage } from "../run/diagnostics";

const MAX_ENTRIES = 1000;

export interface ConsoleInput extends ConsoleMessage {
  /**
   * Các dòng cùng nhóm luôn gộp vào dòng đầu tiên của nhóm, dù nội dung khác nhau hay không
   * liền nhau. Dùng cho lỗi realtime lặp lại ở mỗi giá mới.
   */
  group?: string;
}

export interface ConsoleEntry extends ConsoleInput {
  key: number;
  /** Số lần lặp lại: nến đang chạy tính lại theo từng giá mới. */
  count: number;
}

/** Nối một loạt dòng mới vào log: dòng lặp lại hoặc cùng nhóm thì chỉ tăng bộ đếm. */
function append(previous: ConsoleEntry[], batch: ConsoleEntry[]): ConsoleEntry[] {
  const next = [...previous];
  for (const entry of batch) {
    const grouped = entry.group ? next.findIndex((item) => item.group === entry.group) : -1;
    if (grouped >= 0) {
      next[grouped] = { ...next[grouped], count: next[grouped].count + 1 };
      continue;
    }
    const last = next.at(-1);
    if (last && last.text === entry.text && last.level === entry.level && last.time === entry.time)
      next[next.length - 1] = { ...last, count: last.count + 1 };
    else next.push(entry);
  }
  return next.slice(-MAX_ENTRIES);
}

/**
 * Console của các script, mỗi tab (`tabId`) một log riêng. Gom nhiều dòng vào một lần vẽ,
 * vì script có thể ghi ra console ở mọi cây nến.
 */
export function useConsole() {
  const [entries, setEntries] = useState<Readonly<Record<string, ConsoleEntry[]>>>({});
  const pending = useRef(new Map<string, ConsoleInput[]>());
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const nextKey = useRef(0);

  useEffect(
    () => () => {
      clearTimeout(timer.current);
      timer.current = undefined;
    },
    [],
  );

  const add = useCallback((tabId: string, message: ConsoleInput) => {
    const queue = pending.current.get(tabId);
    if (queue) queue.push(message);
    else pending.current.set(tabId, [message]);
    if (timer.current !== undefined) return; // đã hẹn giờ vẽ
    timer.current = setTimeout(() => {
      timer.current = undefined;
      const batches = [...pending.current].map(
        ([id, messages]) => [id, messages.slice(-MAX_ENTRIES).map((m) => ({ ...m, key: nextKey.current++, count: 1 }))] as const,
      );
      pending.current.clear();
      if (!batches.length) return;
      setEntries((previous) => {
        const next = { ...previous };
        for (const [id, batch] of batches) next[id] = append(next[id] ?? [], batch);
        return next;
      });
    }, 100);
  }, []);

  /** Xóa log của một tab. */
  const clear = useCallback((tabId: string) => {
    pending.current.delete(tabId);
    setEntries((previous) => {
      if (!(tabId in previous)) return previous;
      const next = { ...previous };
      delete next[tabId];
      return next;
    });
  }, []);

  return { entries, add, clear };
}

export type ScriptConsole = ReturnType<typeof useConsole>;

export const hasErrors = (entries: ConsoleEntry[] | undefined) => entries?.some((entry) => entry.level === "error") ?? false;
