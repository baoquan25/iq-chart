import { Context } from "pinets";

const LEVELS = ["info", "warning", "error"] as const;

type PineLogFn = (message: string, ...args: unknown[]) => void;

/** Phần nội bộ của PineTS mà bản vá dựa vào (đã kiểm tra với pinets 0.13.1). */
interface PineLog extends Record<(typeof LEVELS)[number], PineLogFn> {
  context: PineContext;
  _formatTimestamp(): string;
  logFormat: (message: string, ...args: unknown[]) => string;
}
interface PineContext {
  pine: { log?: PineLog };
  isSecondaryContext?: boolean;
  warn(message: string, method?: string): void;
  bindContextObject(...args: unknown[]): void;
}

let patched = false;

/**
 * PineTS chỉ in `log.info/warning/error` ra console của worker, nên terminal của trang web không thấy.
 * Hàm này đưa chúng qua kênh cảnh báo có sẵn (`context.warn`), nên chart phát ra sự kiện
 * `warning` với `method` là `log.info`, `log.warning` hoặc `log.error`.
 */
export function forwardPineToTerminal(): void {
  const proto = Context.prototype as unknown as PineContext;
  const bind = proto.bindContextObject;
  if (typeof bind !== "function") return; // pinets đã đổi cấu trúc, giữ nguyên bản gốc

  // Lớp Log không được export, nên lấy nó từ context đầu tiên được tạo ra.
  proto.bindContextObject = function (this: PineContext, ...args) {
    bind.apply(this, args);
    const log = this.pine?.log;
    if (patched || !log) return;
    patched = true;
    const logProto = Object.getPrototypeOf(log) as PineLog;
    for (const level of LEVELS) {
      logProto[level] = function (this: PineLog, message, ...rest) {
        if (this.context.isSecondaryContext) return;
        this.context.warn(
          `${this._formatTimestamp()} ${this.logFormat(message, ...rest)}`,
          `log.${level}`,
        );
      };
    }
  };
}
