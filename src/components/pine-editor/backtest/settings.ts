import type { BacktestSettings } from "./Report";

/** Phí mỗi lần khớp (%) khi mở trang; áp dụng cả khi script khai mức khác. */
export const DEFAULT_FEE = 0.15;
/** Vốn người dùng tự đặt được nhớ trên trình duyệt; phí thì mỗi lần mở trang lại về mặc định. */
const CAPITAL_KEY = "pine-editor:capital";

export const loadSettings = (): BacktestSettings => {
  const capital = localStorage.getItem(CAPITAL_KEY);
  return { fee: DEFAULT_FEE, capital: capital === null ? null : Number(capital) };
};

export function storeCapital(capital: number | null) {
  if (capital === null) localStorage.removeItem(CAPITAL_KEY);
  else localStorage.setItem(CAPITAL_KEY, String(capital));
}

/** Khai báo đè lên strategy() theo thiết lập; phí luôn tính theo %. */
export const overrideProps = ({ fee, capital }: BacktestSettings) => ({
  commission_type: "percent",
  commission_value: fee,
  ...(capital === null ? {} : { initial_capital: capital }),
});
