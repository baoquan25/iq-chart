import { StreamLanguage, type StringStream } from "@codemirror/language";

const words = (list: string) => new Set(list.split(" "));

const KEYWORDS = words(
  "if else for to by in while switch break continue return var varip import export method type enum and or not as",
);
const TYPES = words(
  "int float bool string color line label box table linefill polyline array matrix map series simple const",
);
const CONSTANTS = words("true false na");
const BUILTINS = words(
  "open high low close volume time time_close bar_index last_bar_index last_bar_time hl2 hlc3 ohlc4 hlcc4 timenow",
);

interface State {
  /** Từ vừa đọc là dấu chấm: tên đứng sau là thành viên, không phải từ khóa. */
  member: boolean;
}

/** Trả về tên loại của đoạn chữ vừa đọc; `highlight.ts` gán màu cho từng tên. */
function token(stream: StringStream, state: State): string | null {
  if (stream.eatSpace()) return null;
  const member = state.member;
  state.member = false;

  if (stream.match("//")) {
    const annotation = stream.peek() === "@";
    stream.skipToEnd();
    return annotation ? "meta" : "comment";
  }
  if (stream.match(/^"(?:[^"\\]|\\.)*"?/) || stream.match(/^'(?:[^'\\]|\\.)*'?/)) return "string";
  if (stream.match(/^#(?:[\da-fA-F]{8}|[\da-fA-F]{6})\b/)) return "atom";
  if (stream.match(/^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/)) return "number";

  if (stream.match(/^[A-Za-z_]\w*/)) {
    const word = stream.current();
    const called = stream.match(/^\s*\(/, false);
    if (member) return called ? "variableName.function" : "propertyName";
    if (KEYWORDS.has(word)) return "keyword";
    if (CONSTANTS.has(word) && !called) return "atom";
    if (stream.peek() === ".") return "namespace";
    if (called) return "variableName.function";
    if (TYPES.has(word)) return "typeName";
    if (BUILTINS.has(word)) return "variableName.standard";
    return "variableName";
  }

  if (stream.eat(".")) {
    state.member = true;
    return "punctuation";
  }
  if (stream.match(/^(?::=|=>|[-+*/%=!<>]=|[-+*/%=<>?:])/)) return "operator";
  stream.next();
  return null;
}

export const pineLanguage = StreamLanguage.define<State>({
  name: "pine",
  startState: () => ({ member: false }),
  token,
  languageData: { commentTokens: { line: "//" } }, // cho phím tắt Ctrl+/
});
