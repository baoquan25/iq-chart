// Font chung của toàn bộ trang và chart, chỉ cần đổi ở file này.
// Ví dụ đổi sang Roboto: thay `Inter` bằng `Roboto` ở dòng import và dòng gọi bên dưới.
import { Inter } from "next/font/google";

export const appFont = Inter({
  variable: "--font-app",
  subsets: ["latin", "vietnamese"],
});

/** Chuỗi `font-family` cho chart, dùng được cả trong CSS lẫn chữ vẽ trên canvas. */
export const FONT_FAMILY = `${appFont.style.fontFamily}, sans-serif`;
