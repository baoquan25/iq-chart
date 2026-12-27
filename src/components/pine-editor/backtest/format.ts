/** Bộ định dạng số, tiền, ngày cho báo cáo, theo ngôn ngữ và múi giờ của chart. */
export interface Fmt {
  num(n: number | undefined, digits?: number): string;
  /** Có dấu: "+1.234,50" / "−56,00". */
  signed(n: number | undefined, digits?: number): string;
  pct(n: number | undefined, digits?: number): string;
  signedPct(n: number | undefined, digits?: number): string;
  /** Rút gọn cho trục: 12,5K / 1,2M. */
  compact(n: number): string;
  date(ms: number): string;
  /** Ngày không kèm giờ, đủ ngày tháng năm, cho danh sách lệnh. */
  tradeDate(ms: number): string;
  /** Nhãn trục thời gian: ngày và tháng, hoặc giờ khi dữ liệu chỉ kéo dài trong ngày. */
  axisDate(ms: number, timeOnly: boolean): string;
  /** Thời điểm đầy đủ kèm thứ và múi giờ, cho thẻ chú giải. */
  stamp(ms: number): string;
  duration(ms: number | undefined): string;
}

const MINUS = "\u2212";

export function makeFormat(locale: string, timeZone: string): Fmt {
  const cache = new Map<number, Intl.NumberFormat>();
  const numberFormat = (digits: number) => {
    let f = cache.get(digits);
    if (!f) cache.set(digits, (f = new Intl.NumberFormat(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits })));
    return f;
  };
  const compactFormat = new Intl.NumberFormat(locale, { notation: "compact", maximumFractionDigits: 1 });
  const dateFormat = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone });
  const dayFormat = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", timeZone });
  const timeFormat = new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone });
  const stampFormat = new Intl.DateTimeFormat(locale, { weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone, timeZoneName: "short" });
  const tradeDateFormat = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone });
  const valid = (n: number | undefined): n is number => n != null && Number.isFinite(n);

  const num = (n: number | undefined, digits = 2) => (valid(n) ? numberFormat(digits).format(n).replace("-", MINUS) : "—");
  const signed = (n: number | undefined, digits = 2) =>
    !valid(n) ? "—" : n > 0 ? `+${numberFormat(digits).format(n)}` : num(n, digits);

  return {
    num,
    signed,
    pct: (n, digits = 2) => (valid(n) ? `${num(n, digits)}%` : "—"),
    signedPct: (n, digits = 2) => (valid(n) ? `${signed(n, digits)}%` : "—"),
    compact: (n) => compactFormat.format(n).replace("-", MINUS),
    date: (ms) => dateFormat.format(ms),
    tradeDate: (ms) => tradeDateFormat.format(ms),
    axisDate: (ms, timeOnly) => (timeOnly ? timeFormat : dayFormat).format(ms),
    stamp: (ms) => stampFormat.format(ms),
    duration(ms) {
      if (!valid(ms)) return "—";
      const minutes = Math.round(ms / 60_000);
      const days = Math.floor(minutes / 1440);
      const hours = Math.floor((minutes % 1440) / 60);
      const mins = minutes % 60;
      if (days) return hours ? `${days}d ${hours}h` : `${days}d`;
      if (hours) return mins ? `${hours}h ${mins}m` : `${hours}h`;
      return `${mins}m`;
    },
  };
}

/** "1 trade" / "5 trades". */
export const tradeCount = (n: number) => `${n} ${n === 1 ? "trade" : "trades"}`;

/** Lớp màu chữ theo dấu: lãi xanh, lỗ đỏ, bằng 0 giữ màu thường. */
export const tone = (n: number | undefined) => (!n || !Number.isFinite(n) ? "" : n > 0 ? "text-(--profit)" : "text-(--loss)");
