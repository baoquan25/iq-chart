import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { COMPACT_QUERY, useMediaQuery } from "../../shared/use-media-query";

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const MIN_WIDTH = 360;
const MIN_HEIGHT = 276;
/** Chiều cao mặc định khi chưa kéo (px); chart thấp hơn thì thu lại để không tràn. */
const DEFAULT_HEIGHT = 560;
/** Chiều rộng mặc định (px); chart hẹp hơn thì thu lại để không tràn. */
const DEFAULT_WIDTH = 640;

/** Phần thanh tiêu đề (px) luôn phải còn nằm trong khung để còn kéo cửa sổ trở lại. */
const KEEP_VISIBLE = 120;
const HEADER_HEIGHT = 38;

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), Math.max(min, max));

interface Props {
  label: string;
  hidden: boolean;
  header: ReactNode;
  children: ReactNode;
}

/**
 * Cửa sổ nổi trên chart. Mặc định hiện giữa khung chart; kéo thanh tiêu đề để di chuyển (được lấn ra ngoài khung, thanh tiêu đề vẫn phải còn lộ),
 * kéo cạnh trên/trái/phải/dưới để đổi kích thước, nhấp đúp thanh tiêu đề để trả về giữa.
 * Trên màn hình hẹp, cửa sổ phủ kín khung chart, không kéo hay đổi kích thước được.
 * Gắn vào đáy chart thì không dùng cửa sổ này mà nằm trong Trading Terminal.
 */
export default function FloatingPanel({ label, hidden, header, children }: Props) {
  const panel = useRef<HTMLElement>(null);
  /** `null` nghĩa là chưa ai kéo: vị trí do CSS quyết định nên tự nằm giữa khung chart. */
  const [rect, setRect] = useState<Rect | null>(null);
  const compact = useMediaQuery(COMPACT_QUERY);
  /** Phần đáy khung chart bị bàn phím ảo che (px), để cửa sổ thu lên phía trên bàn phím. */
  const [keyboard, setKeyboard] = useState(0);

  // Bàn phím ảo chỉ thu nhỏ visual viewport, khung chart vẫn cao như cũ: phải tự trừ phần bị che.
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!compact || hidden || !viewport) return;
    const update = () => {
      const parent = panel.current?.offsetParent;
      if (!parent) return;
      const covered = parent.getBoundingClientRect().bottom - (viewport.offsetTop + viewport.height);
      setKeyboard(Math.max(0, Math.round(covered)));
    };
    const frame = requestAnimationFrame(update);
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    return () => {
      cancelAnimationFrame(frame);
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
      setKeyboard(0);
    };
  }, [compact, hidden]);

  function drag(event: ReactPointerEvent<HTMLElement>, next: (from: Rect, dx: number, dy: number, parent: HTMLElement) => Rect) {
    const element = panel.current;
    const parent = element?.offsetParent as HTMLElement | null;
    if (!element || !parent || event.button !== 0) return;
    event.preventDefault();

    const handle = event.currentTarget;
    const { clientX, clientY, pointerId } = event;
    const from = { x: element.offsetLeft, y: element.offsetTop, w: element.offsetWidth, h: element.offsetHeight };
    const move = (e: PointerEvent) => setRect(next(from, e.clientX - clientX, e.clientY - clientY, parent));
    const stop = () => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("lostpointercapture", stop);
    };
    handle.setPointerCapture(pointerId);
    handle.addEventListener("pointermove", move);
    handle.addEventListener("lostpointercapture", stop);
  }

  function resize(event: ReactPointerEvent<HTMLElement>, side: "left" | "right" | null, edge: "top" | "bottom" | null) {
    drag(event, (from, dx, dy, parent) => {
      let { x, y, w, h } = from;
      if (side === "left") {
        w = clamp(from.w - dx, MIN_WIDTH, from.x + from.w);
        x = from.x + from.w - w;
      } else if (side === "right") {
        w = clamp(from.w + dx, MIN_WIDTH, parent.clientWidth - from.x);
      }
      if (edge === "bottom") {
        h = clamp(from.h + dy, MIN_HEIGHT, parent.clientHeight - from.y);
      } else if (edge === "top") {
        h = clamp(from.h - dy, MIN_HEIGHT, from.y + from.h);
        y = from.y + from.h - h;
      }
      return { x, y, w, h };
    });
  }

  // Cho phép kéo cửa sổ lấn ra ngoài khung, miễn thanh tiêu đề còn lộ ra; `clamp` trong CSS giữ điều đó khi chart bị thu nhỏ.
  const style = compact
    ? { top: 0, left: 0, right: 0, bottom: keyboard }
    : rect
    ? {
        left: `clamp(${KEEP_VISIBLE - rect.w}px, ${rect.x}px, 100% - ${KEEP_VISIBLE}px)`,
        top: `clamp(0px, ${rect.y}px, 100% - ${HEADER_HEIGHT}px)`,
        width: rect.w,
        height: rect.h,
      }
    : {
        // Mặc định giữa khung chart như popup thường; chart nhỏ hơn thì cửa sổ thu lại để không tràn.
        width: `min(${DEFAULT_WIDTH}px, 100% - 32px)`,
        height: `min(${DEFAULT_HEIGHT}px, 100% - 64px)`,
        left: `calc(50% - min(${DEFAULT_WIDTH / 2}px, 50% - 16px))`,
        top: `calc(50% - min(${DEFAULT_HEIGHT / 2}px, 50% - 32px))`,
      };

  return (
    <section
      ref={panel}
      role="dialog"
      aria-label={label}
      hidden={hidden}
      style={style}
      // z-35: trên các lớp của chart, dưới hộp thoại (40) và menu (50) của Vela.
      className={`pine-panel absolute z-35 flex max-h-full max-w-full flex-col bg-(--bg) text-[12px] text-(--fg) ${
        compact ? "" : "rounded-md border border-(--border) shadow-[0_25px_50px_-12px_rgb(0_0_0/0.35),0_4px_10px_rgb(0_0_0/0.15)]"
      }`}
    >
      <div className={`flex min-h-0 flex-1 flex-col overflow-hidden ${compact ? "" : "rounded-[5px]"}`}>
        <header
          className={`flex shrink-0 border-b border-(--border) bg-(--bg) select-none ${compact ? "h-11" : "h-[38px] cursor-move touch-none"}`}
          onPointerDown={(event) => {
            if (compact || (event.target as Element).closest("button, [role=menu]")) return;
            drag(event, (from, dx, dy, parent) => ({
              ...from,
              x: clamp(from.x + dx, KEEP_VISIBLE - from.w, parent.clientWidth - KEEP_VISIBLE),
              y: clamp(from.y + dy, 0, parent.clientHeight - HEADER_HEIGHT),
            }));
          }}
          onDoubleClick={(event) => {
            if (!compact && !(event.target as Element).closest("button, [role=menu]")) setRect(null);
          }}
        >
          {header}
        </header>
        {children}
      </div>
      {!compact && (
        <>
          <div className="absolute inset-y-0 -left-1 w-2 cursor-ew-resize touch-none" onPointerDown={(event) => resize(event, "left", null)} />
          <div className="absolute inset-y-0 -right-1 w-2 cursor-ew-resize touch-none" onPointerDown={(event) => resize(event, "right", null)} />
          <div className="absolute inset-x-0 -top-1 h-2 cursor-ns-resize touch-none" onPointerDown={(event) => resize(event, null, "top")} />
          <div className="absolute -top-1 -left-1 size-3 cursor-nwse-resize touch-none" onPointerDown={(event) => resize(event, "left", "top")} />
          <div className="absolute -top-1 -right-1 size-3 cursor-nesw-resize touch-none" onPointerDown={(event) => resize(event, "right", "top")} />
          <div className="absolute inset-x-0 -bottom-1 h-2 cursor-ns-resize touch-none" onPointerDown={(event) => resize(event, null, "bottom")} />
          <div className="absolute -bottom-1 -left-1 size-4 cursor-nesw-resize touch-none" onPointerDown={(event) => resize(event, "left", "bottom")} />
          <div className="absolute -right-1 -bottom-1 size-4 cursor-nwse-resize touch-none" onPointerDown={(event) => resize(event, "right", "bottom")} />
        </>
      )}
    </section>
  );
}
