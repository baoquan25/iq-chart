import {
  acceptCompletion,
  autocompletion,
  closeCompletion,
  completionKeymap,
  ifNotIn,
  selectedCompletion,
  snippet,
  type Completion,
  type CompletionContext,
  type CompletionResult,
} from "@codemirror/autocomplete";
import { Prec } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import { GLOBALS, KEYWORDS, MEMBERS } from "./commands";

/** Phần mô tả hiện cạnh danh sách: cú pháp đầy đủ và ý nghĩa. */
function infoOf(signature: string, description: string | undefined) {
  return () => {
    const dom = document.createElement("div");
    const code = dom.appendChild(document.createElement("code"));
    code.textContent = signature;
    if (description) dom.appendChild(document.createElement("p")).textContent = description;
    return dom;
  };
}

/** Điền tên hàm kèm các tham số bắt buộc; `Tab` để nhảy qua từng tham số. */
function applyCall(name: string, params: string[]): Completion["apply"] {
  const required = params.filter((param) => !param.endsWith("?"));
  const fields = required.map((param) => `\${${param}}`).join(", ");
  // Chỉ có tham số tùy chọn thì đặt con trỏ giữa hai ngoặc.
  const call = snippet(`${name}(${fields || (params.length ? "${}" : "")})`);
  return (view, completion, from, to) => {
    // Đã có sẵn ngoặc thì chỉ thay tên.
    if (view.state.sliceDoc(to, to + 1) === "(")
      view.dispatch({ changes: { from, to, insert: name }, selection: { anchor: from + name.length } });
    else call(view, completion, from, to);
  };
}

/** Đọc danh sách lệnh trong `commands.ts`. `scope` là phần đứng trước dấu chấm. */
function parse(list: string, scope = ""): Completion[] {
  return list
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line, index) => {
      const [syntax, description] = line.split(" | ");
      const [, name, args] = /^(\w+)(?:\((.*)\))?$/.exec(syntax)!;
      const boost = -index / 1000; // giữ thứ tự trong file thay vì xếp theo ABC
      const info = description || args ? infoOf(scope + syntax, description) : undefined;
      if (args === undefined) return { label: name, type: "variable", info, boost };
      const params = args ? args.split(", ") : [];
      return { label: name, type: "function", info, boost, apply: applyCall(name, params) };
    });
}

const members = new Map(
  Object.entries(MEMBERS).map(([path, list]) => [path, parse(list, `${path}.`)]),
);
// Nhóm con như `strategy.risk`, `chart.point` cũng hiện trong danh sách của nhóm cha.
for (const path of Object.keys(MEMBERS)) {
  const [parent, child] = path.split(".");
  const options = members.get(parent);
  if (child && options && !options.some((option) => option.label === child))
    options.push({
      label: child,
      displayLabel: `${child}.`,
      type: "namespace",
      apply: `${child}.`,
      boost: -1, // xếp sau các lệnh
    });
}

const roots = [...new Set(Object.keys(MEMBERS).map((path) => path.split(".")[0]))];
const globals: Completion[] = [
  ...parse(GLOBALS),
  ...roots.map((name) => ({
    label: name,
    displayLabel: `${name}.`,
    type: "namespace",
    apply: `${name}.`,
  })),
  ...KEYWORDS.map((label) => ({ label, type: "keyword" })),
];
const globalNames = new Set(globals.map((option) => option.label));

/** Biến và hàm người dùng tự khai báo ở đầu dòng: `len = …`, `float x = …`, `f(a) => …`. */
function declared(code: string, typing: string): Completion[] {
  const found = new Map<string, Completion>();
  const pattern =
    /^[ \t]*(?:[\w.<>[\]]+[ \t]+)*([A-Za-z_]\w*)[ \t]*(\([^)\n]*\)[ \t]*=>|=(?![=>]))/gm;
  for (const [, label, rest] of code.matchAll(pattern)) {
    if (label !== typing && !globalNames.has(label))
      found.set(label, { label, type: rest.startsWith("(") ? "function" : "variable", boost: 1 });
  }
  return [...found.values()];
}

function complete(context: CompletionContext): CompletionResult | null {
  const path = context.matchBefore(/(?:[A-Za-z_]\w*\.)+\w*/);
  if (path) {
    const dot = path.text.lastIndexOf(".");
    const options = members.get(path.text.slice(0, dot));
    return options ? { from: path.from + dot + 1, options, validFor: /^\w*$/ } : null;
  }

  const word = context.matchBefore(/[A-Za-z_]\w*/);
  // Đợi đủ 2 ký tự, để các tên ngắn như `x`, `f` không bị danh sách chen vào.
  if (!context.explicit && (!word || word.text.length < 2)) return null;
  // Đang gõ dở một số (`10ab`) hoặc gọi phương thức trên kết quả (`f(x).ab`).
  if (word && word.from > 0 && /[\w.]/.test(context.state.sliceDoc(word.from - 1, word.from)))
    return null;
  return {
    from: word?.from ?? context.pos,
    options: [...globals, ...declared(context.state.doc.toString(), word?.text ?? "")],
    validFor: /^\w*$/,
  };
}

/** Đã gõ trọn tên (`close`, `else`…) thì Enter vẫn xuống dòng, không bị danh sách giữ lại. */
function skipExactMatch(view: EditorView): boolean {
  const option = selectedCompletion(view.state);
  if (!option || option.type === "function" || option.type === "namespace") return false;
  const { head } = view.state.selection.main;
  const line = view.state.doc.lineAt(head);
  const typed = /\w*$/.exec(line.text.slice(0, head - line.from))![0];
  if (typed === option.label) closeCompletion(view);
  return false;
}

const popup = EditorView.theme({
  ".cm-tooltip": {
    backgroundColor: "var(--bg)",
    color: "var(--fg)",
    border: "1px solid var(--border)",
    borderRadius: "6px",
    boxShadow: "0 4px 16px rgb(0 0 0 / 0.25)",
  },
  ".cm-tooltip.cm-tooltip-autocomplete > ul": { fontFamily: "inherit", maxHeight: "14em" },
  ".cm-tooltip.cm-tooltip-autocomplete > ul > li": { padding: "2px 8px 2px 4px" },
  ".cm-tooltip.cm-tooltip-autocomplete > ul > li[aria-selected]": {
    backgroundColor: "color-mix(in srgb, var(--accent) 30%, transparent)",
    color: "var(--fg-bright)",
  },
  ".cm-completionMatchedText": { textDecoration: "none", color: "var(--accent-bright)" },
  ".cm-tooltip.cm-completionInfo": { padding: "6px 8px", maxWidth: "280px" },
  ".cm-completionInfo code": { fontSize: "12px", color: "var(--fg-bright)" },
  ".cm-completionInfo p": { marginTop: "4px", fontFamily: "var(--font-app), sans-serif" },
  ".cm-snippetField": { backgroundColor: "color-mix(in srgb, var(--fg) 12%, transparent)" },
});

export const pineCompletion = [
  autocompletion({
    override: [ifNotIn(["comment", "string", "meta"], complete)],
    defaultKeymap: false, // dùng bảng phím bên dưới, có thêm skipExactMatch
    // Chọn `ta` xong thì mở luôn danh sách của `ta.`.
    activateOnCompletion: (option) => option.type === "namespace",
  }),
  Prec.highest(
    keymap.of([
      { key: "Enter", run: skipExactMatch },
      ...completionKeymap,
      { key: "Tab", run: acceptCompletion },
    ]),
  ),
  popup,
];
