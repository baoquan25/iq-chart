/** Phím tắt gợi ý khi khung soạn còn trống. */
const SHORTCUTS = [
  ["Run script", ["Ctrl", "Enter"]],
  ["Code suggestions", ["Ctrl", "Space"]],
  ["Toggle comment", ["Ctrl", "/"]],
] as const;

/** Gợi ý phím tắt, hiện khi khung soạn còn trống. */
export default function EditorHint() {
  return (
    <div className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden">
      <dl className="grid w-72 max-w-[calc(100%-32px)] gap-2.5 text-(--fg-muted)">
        {SHORTCUTS.map(([label, keys]) => (
          <div key={label} className="flex items-center justify-between pointer-coarse:hidden">
            <dt>{label}</dt>
            <dd className="flex gap-1">
              {keys.map((key) => (
                <kbd key={key} className="min-w-6 rounded bg-(--surface) px-1.5 py-0.5 text-center font-sans text-[12px]">
                  {key}
                </kbd>
              ))}
            </dd>
          </div>
        ))}
        {/* Màn hình cảm ứng thường không có bàn phím rời nên không gợi ý phím tắt. */}
        <p className="mt-1 border-t border-(--border) pt-3 text-xs pointer-coarse:mt-0 pointer-coarse:border-t-0 pointer-coarse:pt-0 pointer-coarse:text-center">Start typing to hide</p>
      </dl>
    </div>
  );
}
