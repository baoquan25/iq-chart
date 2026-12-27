// Mọi icon của app. Đặt tên theo hình hoặc theo việc nó làm, để phần nào cũng dùng lại được.

import type { ReactNode } from "react";
import { icon } from "@luxalgo/vela-ui/icons";

// ── Pine Editor ──

function Icon({ path, className = "size-4", strokeWidth = 1.8 }: { path: string; className?: string; strokeWidth?: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={path} />
    </svg>
  );
}

/** Tam giác bo góc trên lưới 16px, tô đặc và không viền nên không dùng chung khung `Icon`. */
export const RunIcon = () => (
  <svg viewBox="0 0 16 16" className="size-3" fill="currentColor" aria-hidden="true">
    <path d="M4.5 2.7a.8.8 0 0 1 1.2-.7l8 5.3a.8.8 0 0 1 0 1.4l-8 5.3a.8.8 0 0 1-1.2-.7V2.7z" />
  </svg>
);
/** Chữ "JS" kiểu logo JavaScript, không nền. Vàng sậm hơn logo để còn đọc được trên nền trắng. */
export const FileIcon = () => (
  <span aria-hidden="true" className="shrink-0 font-[Arial,sans-serif] text-[9px] leading-none font-bold text-[#e5a800] compact:text-[11px]">
    JS
  </span>
);
/** Ba cột cao thấp, tô đặc, cùng lưới với `LedgerIcon`: trang Tổng quan của báo cáo. */
export const OverviewIcon = () => (
  <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <rect x="2.5" y="12" width="4.5" height="9.5" />
    <rect x="9.75" y="2.5" width="4.5" height="19" />
    <rect x="17" y="7.5" width="4.5" height="14" />
  </svg>
);
/** Ba dòng lệnh, mỗi dòng một ô đánh dấu và một thanh nội dung, tô đặc như `OverviewIcon`: trang Sổ lệnh. */
export const LedgerIcon = () => (
  <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    {[2.5, 9.75, 17].map((y) => (
      <g key={y}>
        <rect x="2.5" y={y} width="4.5" height="4.5" />
        <rect x="9.5" y={y} width="12" height="4.5" />
      </g>
    ))}
  </svg>
);
export const PlusIcon = () => <Icon path="M12 5v14M5 12h14" />;
/** Ba dòng có chấm đầu dòng: mở danh sách script. */
export const ListIcon = () => <Icon path="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" strokeWidth={2.2} />;
export const RenameIcon = () => <VelaIcon id="pen" />;
/** Logo Excel một màu, theo màu chữ của nút. */
export const ExcelIcon = () => (
  <svg viewBox="0 0 26 26" className="size-3.5 shrink-0" fill="currentColor" aria-hidden="true">
    <path d="M25.162,3H16v2.984h3.031v2.031H16V10h3v2h-3v2h3v2h-3v2h3v2h-3v3h9.162C25.623,23,26,22.609,26,22.13V3.87C26,3.391,25.623,3,25.162,3z M24,20h-4v-2h4V20z M24,16h-4v-2h4V16z M24,12h-4v-2h4V12z M24,8h-4V6h4V8z" />
    <path d="M0,2.889v20.223L15,26V0L0,2.889z M9.488,18.08l-1.745-3.299c-0.066-0.123-0.134-0.349-0.205-0.678H7.511C7.478,14.258,7.4,14.494,7.277,14.81l-1.751,3.27H2.807l3.228-5.064L3.082,7.951h2.776l1.448,3.037c0.113,0.24,0.214,0.525,0.304,0.854h0.028c0.057-0.198,0.163-0.492,0.318-0.883l1.61-3.009h2.542l-3.037,5.022l3.122,5.107L9.488,18.08L9.488,18.08z" />
  </svg>
);
/** Icon lấy từ bộ icon Vela (cùng nét với menu trên chart); rộng 1em nên cỡ chữ quyết định kích thước. */
const VelaIcon = ({ id }: { id: string }) => (
  <span aria-hidden="true" className="inline-flex text-base leading-none" dangerouslySetInnerHTML={{ __html: icon(id) }} />
);
export const TrashIcon = () => <VelaIcon id="trash" />;
export const PinIcon = () => <VelaIcon id="pin" />;
/** Ba chấm dọc: nút mở menu thao tác thêm. */
export const MoreIcon = () => (
  <svg viewBox="0 0 24 24" className="size-4" fill="currentColor" aria-hidden="true">
    <circle cx="12" cy="5" r="1.8" />
    <circle cx="12" cy="12" r="1.8" />
    <circle cx="12" cy="19" r="1.8" />
  </svg>
);
export const ChevronDownIcon = () => <Icon className="size-3.5 shrink-0" path="M6 9l6 6 6-6" />;
/** Mở rộng / thu nhỏ bảng: bốn góc hướng ra / hướng vào. */
export const ExpandIcon = () => <Icon className="size-3.5" path="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />;
export const CollapseIcon = () => <Icon className="size-3.5" path="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" />;
export const CloseIcon = () => <Icon className="size-3.5" path="M6 6l12 12M18 6L6 18" />;

// Khung báo lỗi trong khung soạn (`error-marker.ts`) do CodeMirror dựng, không phải React, nên dùng chuỗi SVG.
export const ERROR_SVG =
  '<svg viewBox="0 0 24 24" width="10" height="10" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round"><path d="M12 5v8M12 19h.01"/></svg>';
export const CLOSE_SVG =
  '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>';

// ── Trading Terminal ──

/** Icon của hai nút bên phải hàng tab, trên lưới 28px như nút thanh công cụ của chart. */
function TerminalIcon({ children }: { children: ReactNode }) {
  return (
    <svg viewBox="0 0 28 28" className="size-7" fill="none" stroke="currentColor" strokeWidth={1} aria-hidden="true">
      {children}
    </svg>
  );
}

/** Thu nhỏ: một vạch nằm sát đáy. */
export const MinimizeIcon = () => (
  <TerminalIcon>
    <path d="M8 19.5h12" />
  </TerminalIcon>
);
/** Mở lại sau khi thu nhỏ: mũi tên hướng lên. */
export const RestoreUpIcon = () => (
  <TerminalIcon>
    <path d="M9.5 16.5 14 12l4.5 4.5" />
  </TerminalIcon>
);
/** Phóng to: hai ngoặc trên dưới mở ra ngoài. */
export const MaximizeIcon = () => (
  <TerminalIcon>
    <path d="M7.5 11.5V9.2c0-.9.8-1.7 1.7-1.7h9.6c.9 0 1.7.8 1.7 1.7v2.3M7.5 16.5v2.3c0 .9.8 1.7 1.7 1.7h9.6c.9 0 1.7-.8 1.7-1.7v-2.3" />
  </TerminalIcon>
);
/** Trả về cỡ cũ sau khi phóng to: hai ngoặc úp vào trong. */
export const UnmaximizeIcon = () => (
  <TerminalIcon>
    <path d="M7.5 6.5v2.3c0 .9.8 1.7 1.7 1.7h9.6c.9 0 1.7-.8 1.7-1.7V6.5M7.5 21.5v-2.3c0-.9.8-1.7 1.7-1.7h9.6c.9 0 1.7.8 1.7 1.7v2.3" />
  </TerminalIcon>
);

// ── Chart ──
// Icon đăng ký vào chart qua `registerIcon` của Vela, nên là chuỗi SVG chứ không phải component React.

/**
 * Pine Script kí hiệu bằng chữ "JS" khối đặc, tô theo màu chữ.
 * Lưới 24 cắt còn 20 cho chữ cao ~10px, cùng cỡ với các icon bên cạnh trên topbar.
 */
export const PINE_JS_SVG =
  '<svg viewBox="2 2 20 20" width="1em" height="1em" fill="currentColor"><path d="M6.4 7H11v10H4v-5h2.6v2.6h1.8V9.4H5.2zM13 7h7l-1.1 2.4h-3.3v1.4H20V17h-7l1.1-2.4h3.3v-1.4H13z"/></svg>';

/** Cặp ngoặc nhọn: xem code của chỉ báo. Chỉ là phần nét vẽ, khung do `svg16` của Vela thêm vào. */
export const VIEW_CODE_PATH =
  '<path d="M6.7 2.6h-1c-1 0-1.7.7-1.7 1.7v1.5c0 .9-.8 1.7-2.2 2.2 1.4.5 2.2 1.3 2.2 2.2v1.5c0 1 .7 1.7 1.7 1.7h1M9.3 2.6h1c1 0 1.7.7 1.7 1.7v1.5c0 .9.8 1.7 2.2 2.2-1.4.5-2.2 1.3-2.2 2.2v1.5c0 1-.7 1.7-1.7 1.7h-1" stroke-width="1"/>';
