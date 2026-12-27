import { useSyncExternalStore } from "react";

export interface LocalStore<T> {
  subscribe(listener: () => void): () => void;
  get(): T;
  set(next: T): void;
}

/**
 * Một giá trị lưu trong localStorage, đọc qua {@link useLocalStore}. Ở server và lúc hydrate luôn
 * là `fallback`, rồi React render lại với giá trị đã lưu: HTML từ server vẫn khớp với client.
 */
export function createLocalStore<T>(key: string, fallback: T, parse: (raw: string) => T): LocalStore<T> {
  let current: { value: T } | null = null;
  const listeners = new Set<() => void>();
  const read = (): T => {
    try {
      const raw = localStorage.getItem(key);
      return raw === null ? fallback : parse(raw);
    } catch {
      return fallback;
    }
  };
  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    get() {
      if (typeof window === "undefined") return fallback;
      current ??= { value: read() };
      return current.value;
    },
    set(next) {
      current = { value: next };
      try {
        localStorage.setItem(key, JSON.stringify(next));
      } catch {
        // Hết chỗ hoặc bị chặn: vẫn giữ giá trị trong phiên này.
      }
      listeners.forEach((listener) => listener());
    },
  };
}

export function useLocalStore<T>(store: LocalStore<T>, fallback: T): T {
  return useSyncExternalStore(store.subscribe, store.get, () => fallback);
}
