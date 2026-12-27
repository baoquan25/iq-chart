/** Script đã lưu trong trình duyệt. `versions[0]` là bản mới nhất, các bản sau là lịch sử. */
export interface SavedScript {
  name: string;
  versions: { time: number; code: string }[];
}

const LIST_KEY = "vela-chart:pine-scripts";
const MAX_VERSIONS = 20;

export function loadScripts(): SavedScript[] {
  try {
    return JSON.parse(localStorage.getItem(LIST_KEY) ?? "[]");
  } catch {
    return [];
  }
}

export function storeScripts(scripts: SavedScript[]) {
  localStorage.setItem(LIST_KEY, JSON.stringify(scripts));
}

/** Thêm một phiên bản cho script `name`, tạo mới nếu chưa có. */
export function withVersion(scripts: SavedScript[], name: string, code: string): SavedScript[] {
  const old = scripts.find((script) => script.name === name)?.versions ?? [];
  const versions = [{ time: Date.now(), code }, ...old].slice(0, MAX_VERSIONS);
  return [{ name, versions }, ...scripts.filter((script) => script.name !== name)];
}
