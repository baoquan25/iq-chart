import { useSyncExternalStore } from "react";

/** Theo dõi một media query; lúc render ở server luôn là `false`. */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const list = window.matchMedia(query);
      list.addEventListener("change", onChange);
      return () => list.removeEventListener("change", onChange);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

/**
 * Điện thoại: cửa sổ Pine phủ kín khung chart và chỉ hiện một script. Cùng mốc với bố cục mobile của
 * chart (`layout-mode.ts`): hẹp hơn 640px, hoặc màn hình cảm ứng hẹp hơn 920px (điện thoại xoay ngang).
 * Biến thể `compact:` trong globals.css phải khớp điều kiện này.
 */
export const COMPACT_QUERY = "(max-width: 639px), (pointer: coarse) and (max-width: 919px)";
