// Mã nguồn các thư viện mà script Pine gọi bằng `import <user>/<tên>/<phiên bản>`.
// Thêm thư viện: đặt file vào `<user>/<tên>/<phiên bản>.pine`, đúng cả chữ hoa và chữ thường,
// và giữ nguyên phần giấy phép ở đầu file.
// next.config.ts đọc `*.pine` thành chuỗi; mỗi file chỉ được tải khi có script cần tới.
const files = import.meta.glob<string>("./*/*/*.pine", { import: "default" });

/** Trả về mã nguồn của thư viện (ví dụ `TradingView/ZigZag/7`), hoặc null nếu chưa có. */
export async function resolvePineLibrary(path: string): Promise<string | null> {
  return (await files[`./${path}.pine`]?.()) ?? null;
}
