import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { EditorView } from "@codemirror/view";
import { tags } from "@lezer/highlight";

// Giá trị các biến `--syn-*` (bảng màu Dark+/Light+ của VS Code) nằm trong `globals.css`.
const colors = HighlightStyle.define([
  { tag: tags.comment, color: "var(--syn-comment)" },
  { tag: tags.meta, color: "var(--syn-comment)" },
  { tag: tags.keyword, color: "var(--syn-keyword)" },
  { tag: tags.string, color: "var(--syn-string)" },
  { tag: tags.number, color: "var(--syn-number)" },
  { tag: tags.atom, color: "var(--syn-constant)" },
  { tag: tags.typeName, color: "var(--syn-type)" },
  { tag: tags.namespace, color: "var(--syn-type)" },
  { tag: tags.function(tags.variableName), color: "var(--syn-function)" },
  { tag: tags.variableName, color: "var(--syn-variable)" },
  { tag: tags.propertyName, color: "var(--syn-variable)" },
  { tag: tags.standard(tags.variableName), color: "var(--syn-variable)" },
]);

const layout = EditorView.theme({
  "&": { height: "100%", color: "var(--fg-bright)", backgroundColor: "transparent" },
  "&.cm-focused": { outline: "none" },
  ".cm-scroller": { fontFamily: 'Consolas, "Cascadia Mono", monospace', fontSize: "14px", lineHeight: "19px" },
  // Chừa trống đúng một dòng (19px, bằng `line-height`) phía trên dòng 1 để không dính sát hàng tab; số dòng bên lề tự lệch theo.
  ".cm-content": { caretColor: "var(--fg-bright)", padding: "19px 0 0" },
  ".cm-cursor": { borderLeft: "2px solid var(--fg-bright)" },
  ".cm-gutters": { backgroundColor: "var(--bg)", color: "var(--fg-muted)", border: "none" },
  ".cm-lineNumbers .cm-gutterElement": { minWidth: "52px", padding: "0 14px 0 8px" },
  ".cm-activeLine": { backgroundColor: "var(--surface)" },
  ".cm-activeLineGutter": { backgroundColor: "transparent", color: "var(--line-active)" },
  ".cm-tooltip": { backgroundColor: "var(--bar)", border: "1px solid var(--border)", borderRadius: "4px" },
  ".cm-tooltip-autocomplete > ul > li[aria-selected]": { backgroundColor: "var(--accent)", color: "#fff" },
  "&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground": {
    backgroundColor: "color-mix(in srgb, var(--accent) 35%, transparent)",
  },
  "&.cm-focused .cm-matchingBracket": {
    backgroundColor: "transparent",
    outline: "1px solid var(--fg-muted)",
  },
});

export const pineTheme = [layout, syntaxHighlighting(colors)];
