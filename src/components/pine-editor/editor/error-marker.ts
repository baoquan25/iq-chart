import { StateEffect, StateField, type EditorState, type Extension } from "@codemirror/state";
import { Decoration, EditorView, WidgetType, type DecorationSet } from "@codemirror/view";
import { CLOSE_SVG, ERROR_SVG } from "../../shared/icons";

export interface EditorError {
  /** Dòng lỗi, tính từ 1. */
  line: number;
  message: string;
}

/** Hiện lỗi ngay dưới dòng của nó; `null` để ẩn. */
export const setEditorError = StateEffect.define<EditorError | null>();

/** Khung thông báo lỗi nằm giữa dòng lỗi và dòng kế tiếp. */
class ErrorWidget extends WidgetType {
  constructor(readonly message: string) {
    super();
  }

  eq(other: ErrorWidget) {
    return other.message === this.message;
  }

  toDOM(view: EditorView) {
    const box = document.createElement("div");
    box.className = "cm-pine-error";
    box.setAttribute("role", "alert");

    const head = document.createElement("div");
    head.className = "cm-pine-error-head";
    const icon = document.createElement("span");
    icon.className = "cm-pine-error-icon";
    icon.innerHTML = ERROR_SVG;
    const title = document.createElement("span");
    title.textContent = "Error";
    const close = document.createElement("button");
    close.type = "button";
    close.className = "cm-pine-error-close";
    close.title = "Close";
    close.setAttribute("aria-label", "Close error message");
    close.innerHTML = CLOSE_SVG;
    close.addEventListener("click", () => view.dispatch({ effects: setEditorError.of(null) }));
    head.append(icon, title, close);

    const text = document.createElement("div");
    text.className = "cm-pine-error-text";
    text.textContent = this.message;

    box.append(head, text);
    return box;
  }

  // Để nút Đóng và việc bôi đen chữ trong khung hoạt động, không chuyển sự kiện cho khung soạn.
  ignoreEvent() {
    return true;
  }
}

function build(state: EditorState, error: EditorError | null): DecorationSet {
  if (!error) return Decoration.none;
  const line = state.doc.line(Math.min(Math.max(error.line, 1), state.doc.lines));
  const indent = /^\s*/.exec(line.text)![0].length;
  const ranges = [
    Decoration.line({ class: "cm-pine-error-line" }).range(line.from),
    Decoration.widget({ widget: new ErrorWidget(error.message), block: true, side: 1 }).range(line.to),
  ];
  if (line.from + indent < line.to) {
    ranges.push(Decoration.mark({ class: "cm-pine-error-mark" }).range(line.from + indent, line.to));
  }
  return Decoration.set(ranges, true);
}

const errorField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(value, transaction) {
    for (const effect of transaction.effects) {
      if (effect.is(setEditorError)) return build(transaction.state, effect.value);
    }
    // Sửa code thì lỗi cũ không còn đúng chỗ, nên ẩn đi.
    return transaction.docChanged ? Decoration.none : value;
  },
  provide: (field) => EditorView.decorations.from(field),
});

const theme = EditorView.theme({
  ".cm-pine-error-line": { backgroundColor: "color-mix(in srgb, var(--loss) 10%, transparent)" },
  ".cm-pine-error-mark": {
    textDecoration: "underline wavy var(--loss)",
    textDecorationSkipInk: "none",
    textUnderlineOffset: "3px",
  },
  ".cm-pine-error": {
    margin: "2px 0",
    padding: "0 0 8px 60px",
    fontFamily: "var(--font-app), system-ui, sans-serif",
    fontSize: "12px",
    lineHeight: "19px",
    color: "var(--fg-bright)",
    backgroundColor: "color-mix(in srgb, var(--loss) 8%, var(--bg))",
    borderTop: "1px solid color-mix(in srgb, var(--loss) 45%, transparent)",
    borderBottom: "1px solid color-mix(in srgb, var(--loss) 45%, transparent)",
  },
  ".cm-pine-error-head": {
    display: "flex",
    alignItems: "center",
    gap: "8px",
    height: "28px",
    paddingRight: "8px",
    color: "var(--fg-muted)",
  },
  ".cm-pine-error-icon": {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    width: "16px",
    height: "16px",
    borderRadius: "50%",
    color: "#fff",
    backgroundColor: "var(--loss)",
  },
  ".cm-pine-error-close": {
    marginLeft: "auto",
    display: "flex",
    padding: "2px",
    borderRadius: "4px",
    color: "inherit",
    cursor: "pointer",
  },
  ".cm-pine-error-close:hover": { backgroundColor: "var(--hover)", color: "var(--fg-bright)" },
  ".cm-pine-error-text": {
    paddingRight: "12px",
    whiteSpace: "pre-wrap",
    wordBreak: "break-word",
    userSelect: "text",
    cursor: "text",
  },
});

export const errorMarker: Extension = [errorField, theme];
