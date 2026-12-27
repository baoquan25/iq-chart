import { useEffect, useImperativeHandle, useRef, type Ref } from "react";
import { defaultKeymap, history, historyKeymap, indentLess, indentMore } from "@codemirror/commands";
import { bracketMatching, indentUnit } from "@codemirror/language";
import { EditorState, Prec, type StateCommand } from "@codemirror/state";
import {
  drawSelection,
  EditorView,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
} from "@codemirror/view";
import { pineCompletion } from "./completion";
import { pineTheme } from "./highlight";
import { errorMarker, setEditorError } from "./error-marker";
import { pineLanguage } from "./language";
import { minimap } from "./minimap";

const INDENT = 4;

/** Tab: thụt cả khối đang chọn, hoặc chèn khoảng trắng tới mốc kế tiếp. */
const insertIndent: StateCommand = (target) => {
  const { state, dispatch } = target;
  const { main } = state.selection;
  if (!main.empty) return indentMore(target);
  const column = main.head - state.doc.lineAt(main.head).from;
  dispatch(
    state.update(state.replaceSelection(" ".repeat(INDENT - (column % INDENT))), {
      scrollIntoView: true,
      userEvent: "input",
    }),
  );
  return true;
};

export interface CodeEditorHandle {
  /** Đặt con trỏ và bôi đen dòng `line` (tính từ 1). */
  goToLine(line: number): void;
  /** Cuộn tới dòng lỗi, gạch sóng dưới code và hiện thông báo ngay sau dòng đó. */
  showError(line: number, message: string): void;
  /** Ẩn thông báo lỗi trong khung soạn. */
  clearError(): void;
  /** Thay toàn bộ nội dung; hoàn tác được bằng Ctrl+Z. */
  setValue(value: string): void;
  /** Nội dung đang có trong khung soạn. */
  getValue(): string;
}

interface Props {
  /** Nội dung lúc mở; sau đó khung soạn tự giữ nội dung. */
  initialValue: string;
  onChange(value: string): void;
  onRun(): void;
  /** Hiện bản đồ thu nhỏ ở mép phải. Đổi giá trị thì khung soạn được tạo lại, nội dung giữ nguyên. */
  minimap?: boolean;
  ref: Ref<CodeEditorHandle>;
}

export default function CodeEditor({ initialValue, onChange, onRun, minimap: withMinimap = true, ref }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const initial = useRef(initialValue);
  // CodeMirror chỉ được tạo một lần, nên đọc hàm mới nhất qua ref.
  const handlers = useRef({ onChange, onRun });
  useEffect(() => {
    handlers.current = { onChange, onRun };
  });

  useEffect(() => {
    const editor = new EditorView({
      parent: host.current!,
      doc: initial.current,
      extensions: [
        lineNumbers(),
        highlightActiveLine(),
        highlightActiveLineGutter(),
        history(),
        drawSelection(),
        bracketMatching(),
        indentUnit.of(" ".repeat(INDENT)),
        EditorState.tabSize.of(INDENT),
        Prec.high(
          keymap.of([
            {
              key: "Mod-Enter",
              run: () => {
                handlers.current.onRun();
                return true;
              },
            },
            { key: "Tab", run: insertIndent, shift: indentLess },
          ]),
        ),
        keymap.of([...defaultKeymap, ...historyKeymap]),
        pineLanguage,
        pineCompletion,
        pineTheme,
        errorMarker,
        ...(withMinimap ? [minimap] : []),
        EditorView.contentAttributes.of({ "aria-label": "Pine Script code" }),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) handlers.current.onChange(update.state.doc.toString());
        }),
      ],
    });
    view.current = editor;
    return () => {
      // Giữ nội dung nếu effect chạy lại (React Strict Mode, hoặc đổi `minimap`).
      initial.current = editor.state.doc.toString();
      editor.destroy();
      view.current = null;
    };
  }, [withMinimap]);

  useImperativeHandle(ref, () => ({
    goToLine(line) {
      const editor = view.current;
      if (!editor) return;
      const { from, to } = editor.state.doc.line(Math.min(Math.max(line, 1), editor.state.doc.lines));
      editor.dispatch({
        selection: { anchor: from, head: to },
        effects: EditorView.scrollIntoView(from, { y: "center" }),
      });
      editor.focus();
    },
    showError(line, message) {
      const editor = view.current;
      if (!editor) return;
      const { from } = editor.state.doc.line(Math.min(Math.max(line, 1), editor.state.doc.lines));
      editor.dispatch({
        selection: { anchor: from },
        effects: [setEditorError.of({ line, message }), EditorView.scrollIntoView(from, { y: "center" })],
      });
      editor.focus();
    },
    clearError() {
      view.current?.dispatch({ effects: setEditorError.of(null) });
    },
    setValue(value) {
      const editor = view.current;
      if (!editor) return;
      editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: value } });
      editor.focus();
    },
    getValue() {
      return view.current?.state.doc.toString() ?? initial.current;
    },
  }), []);

  return <div ref={host} className="min-h-0 flex-1 overflow-hidden font-mono" />;
}
