/** Ngày giờ ngắn gọn theo ngôn ngữ và múi giờ của chart. */
export const formatTime = (ms: number, locale: string, timeZone: string) =>
  new Date(ms).toLocaleString(locale, { dateStyle: "short", timeStyle: "short", timeZone });
