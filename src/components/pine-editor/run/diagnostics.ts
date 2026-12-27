import type { EngineWarning } from "@luxalgo/vela/plugin";
import type { ScriptRun } from "@luxalgo/vela";

export type ConsoleLevel = "info" | "success" | "warning" | "error";

export interface ConsoleMessage {
  level: ConsoleLevel;
  text: string;
  /** Thời điểm của cây nến phát ra dòng console. */
  time?: number;
  /** Dòng trong code (từ 1), khi biết được. */
  line?: number;
}

/** Bắt sớm những script mà PineTS không báo lỗi: nó coi là JavaScript hoặc chờ mãi. */
export function checkSource(code: string): string | null {
  if (!code.trim()) return "There is no code to run.";
  if (!/^\s*\/\/\s*@version\s*=\s*\d+/m.test(code))
    return "Missing the //@version=6 line at the top of the script.";
  if (!/^(indicator|strategy|library)\s*\(/m.test(code))
    return "Missing an indicator(...) or strategy(...) declaration.";
  return null;
}

/** Tìm dòng gây lỗi: đọc từ thông báo, hoặc tìm tên bị báo lỗi trong code. */
export function errorLine(message: string, code: string): number | undefined {
  const position = /\bat (\d+):\d+/.exec(message);
  if (position) return Number(position[1]);

  const name =
    /Undeclared identifier "([^"]+)"/.exec(message)?.[1] ??
    /^([\w.]+) is not a function/.exec(message)?.[1];
  if (!name) return undefined;
  const pattern = new RegExp(`(?<![\\w.])${name.replaceAll(".", "\\.")}(?!\\w)`);
  const index = code
    .split("\n")
    .findIndex((line) => pattern.test(line.replace(/"[^"]*"|'[^']*'|\/\/.*/g, "")));
  return index < 0 ? undefined : index + 1;
}

/** Cảnh báo của engine, gồm cả `log.*` do forward-terminal.ts chuyển ra. */
export function fromEngineWarning({ message, method }: EngineWarning): ConsoleMessage {
  const level = method?.startsWith("log.") ? (method.slice(4) as ConsoleLevel) : "warning";
  const stamped = /^\[([^\]]+)\] ([\s\S]*)$/.exec(message);
  const time = stamped ? Date.parse(stamped[1]) : NaN;
  return stamped && !Number.isNaN(time)
    ? { level, text: stamped[2], time }
    : { level, text: message };
}


export async function emptyPlots(run: ScriptRun): Promise<string[]> {
  const keys = Object.keys(run.plots);
  const series = await Promise.all(keys.map((key) => run.series(key)));
  return keys.filter(
    (_, i) => series[i].length > 0 && !series[i].some((point) => Number.isFinite(point.value)),
  );
}
