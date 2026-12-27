import { EditorView, ViewPlugin, type ViewUpdate } from "@codemirror/view";

/** Bề rộng thanh cuộn dọc của khung soạn (px), khớp `::-webkit-scrollbar` trong globals.css; minimap nằm sát cạnh trái nó. */
const SCROLLBAR = 14;
/** Bề rộng minimap (px): mỗi ký tự là 1px nên tối đa ~90 cột hiện ra. */
const WIDTH = 90;
/** Mỗi dòng mã vẽ cao 2px và cách dòng sau 1px. */
const ROW = 3;
const ROW_INK = 2;
/** Mỗi ký tự chiếm 1px; tab tính 2 cột như thụt lề của khung soạn. */
const TAB_COLUMNS = 2;

/**
 * Bản đồ thu nhỏ của mã ở mép phải khung soạn, kiểu VS Code: mỗi dòng là một vệt nhỏ theo độ dài và độ thụt,
 * dòng chú thích `//` có màu riêng, một khung mờ đánh dấu vùng đang xem. Bấm hoặc kéo trong đó để cuộn nhanh.
 * Màu lấy từ biến CSS của cửa sổ Pine (`--fg`, `--syn-comment`) nên đổi theme là đổi theo.
 * Không có phần phụ thuộc ngoài: vẽ bằng canvas, đọc lại tài liệu theo từng lần cập nhật.
 */
class Minimap {
  private readonly root: HTMLDivElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly slider: HTMLDivElement;
  private frame = 0;
  private readonly onScroll = () => this.schedule();

  constructor(private readonly view: EditorView) {
    const doc = view.dom.ownerDocument;
    this.root = doc.createElement("div");
    this.root.className = "pine-minimap";
    this.root.setAttribute("aria-hidden", "true");
    this.root.style.cssText = `position:absolute;top:0;right:${SCROLLBAR}px;bottom:0;width:${WIDTH}px;z-index:5;overflow:hidden;cursor:pointer;touch-action:none;user-select:none;`;
    this.canvas = doc.createElement("canvas");
    this.canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;";
    this.slider = doc.createElement("div");
    this.slider.style.cssText =
      "position:absolute;inset-inline:0;background:color-mix(in srgb,var(--fg,#888) 12%,transparent);transition:background .1s ease;pointer-events:none;";
    this.root.append(this.canvas, this.slider);
    this.root.addEventListener("pointerenter", () => (this.slider.style.background = "color-mix(in srgb,var(--fg,#888) 20%,transparent)"));
    this.root.addEventListener("pointerleave", () => (this.slider.style.background = "color-mix(in srgb,var(--fg,#888) 12%,transparent)"));
    this.root.addEventListener("pointerdown", (event) => this.press(event));
    view.dom.appendChild(this.root);
    view.scrollDOM.addEventListener("scroll", this.onScroll, { passive: true });
    this.schedule();
  }

  update(update: ViewUpdate) {
    if (update.docChanged || update.geometryChanged || update.viewportChanged) this.schedule();
  }

  destroy() {
    cancelAnimationFrame(this.frame);
    this.view.scrollDOM.removeEventListener("scroll", this.onScroll);
    this.root.remove();
  }

  private schedule() {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.draw();
    });
  }

  /** Độ cao toàn bộ minimap, độ cao khung nhìn của nó và phần đã cuộn lên (khi mã dài hơn khung). */
  private metrics() {
    const { scrollDOM, state } = this.view;
    const total = state.doc.lines * ROW;
    const height = this.root.clientHeight;
    const scrollable = Math.max(1, scrollDOM.scrollHeight - scrollDOM.clientHeight);
    const progress = Math.min(1, Math.max(0, scrollDOM.scrollTop / scrollable));
    const offset = total > height ? progress * (total - height) : 0;
    return { total, height, offset, scrollable };
  }

  private draw() {
    const { view, canvas } = this;
    // Khung code chừa một dòng trống trên dòng 1 (padding của `.cm-content`): minimap bắt đầu cùng độ cao với dòng 1.
    this.root.style.top = `${parseFloat(getComputedStyle(view.contentDOM).paddingTop) || 0}px`;
    const { scrollDOM, state } = view;
    const { total, height, offset } = this.metrics();
    const dpr = window.devicePixelRatio || 1;
    const width = this.root.clientWidth || WIDTH;
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const style = getComputedStyle(view.dom);
    const ink = style.getPropertyValue("--fg").trim() || "#888";
    const comment = style.getPropertyValue("--syn-comment").trim() || ink;
    const first = Math.max(1, Math.floor(offset / ROW) + 1);
    const last = Math.min(state.doc.lines, Math.ceil((offset + height) / ROW));
    for (let n = first; n <= last; n++) {
      const text = state.doc.line(n).text;
      const y = (n - 1) * ROW - offset;
      let x = 0;
      let start = -1;
      const isComment = text.trimStart().startsWith("//");
      ctx.fillStyle = isComment ? comment : ink;
      ctx.globalAlpha = isComment ? 0.55 : 0.4;
      // Mỗi cụm ký tự liền nhau là một vệt; khoảng trắng để trống nên độ thụt hiện ra.
      const flush = (end: number) => {
        if (start >= 0) ctx.fillRect(start, y, Math.min(end, width) - start, ROW_INK);
        start = -1;
      };
      for (let i = 0; i < text.length && x < width; i++) {
        const ch = text[i];
        if (ch === " " || ch === "\t") {
          flush(x);
          x += ch === "\t" ? TAB_COLUMNS : 1;
        } else {
          if (start < 0) start = x;
          x += 1;
        }
      }
      flush(x);
    }
    ctx.globalAlpha = 1;

    // Khung đánh dấu vùng đang xem trong khung soạn.
    const shown = (scrollDOM.clientHeight / Math.max(1, scrollDOM.scrollHeight)) * total;
    const top = (scrollDOM.scrollTop / Math.max(1, scrollDOM.scrollHeight)) * total - offset;
    this.slider.style.top = `${Math.max(0, top)}px`;
    this.slider.style.height = `${Math.max(8, Math.min(shown, height))}px`;
  }

  /** Cuộn khung soạn sao cho điểm đang trỏ trong minimap nằm giữa khung nhìn. */
  private scrollTo(clientY: number) {
    const { scrollDOM } = this.view;
    const { total, offset } = this.metrics();
    const y = clientY - this.root.getBoundingClientRect().top + offset;
    const target = (y / Math.max(1, total)) * scrollDOM.scrollHeight - scrollDOM.clientHeight / 2;
    scrollDOM.scrollTop = Math.max(0, target);
  }

  private press(event: PointerEvent) {
    if (event.button !== 0) return;
    event.preventDefault();
    const root = this.root;
    this.scrollTo(event.clientY);
    root.setPointerCapture(event.pointerId);
    const move = (e: PointerEvent) => this.scrollTo(e.clientY);
    const stop = () => {
      root.removeEventListener("pointermove", move);
      root.removeEventListener("lostpointercapture", stop);
    };
    root.addEventListener("pointermove", move);
    root.addEventListener("lostpointercapture", stop);
  }
}

/** Chừa chỗ bên phải nội dung để chữ không chui xuống dưới minimap; thanh cuộn dọc vẫn ở mép phải ngoài cùng. */
const room = EditorView.theme({ ".cm-content": { paddingRight: `${WIDTH + SCROLLBAR}px` } });

export const minimap = [ViewPlugin.fromClass(Minimap), room];
