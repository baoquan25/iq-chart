import { useEffect, useRef } from "react";
import { hasErrors, type ScriptConsole } from "../console/use-console";
import { HEADER_BUTTON } from "../ui/button-styles";
import { ChevronDownIcon, CloseIcon, FileIcon, ListIcon, MoreIcon, PinIcon, PlusIcon, RenameIcon } from "../../shared/icons";
import Menu from "../ui/Menu";
import type { Scripts } from "./use-scripts";

interface Props {
  scripts: Scripts;
  /** Log của mọi tab, để đánh dấu tab có lỗi. */
  consoles: ScriptConsole["entries"];
  /** Điện thoại: chỉ hiện một script. */
  compact: boolean;
  docked: boolean;
  onDockChange(docked: boolean): void;
}

/** Hàng trên khung soạn: các tab script đang mở, nút "+" và menu "Thêm". */
export default function ScriptTabs({ scripts, consoles, compact, docked, onDockChange }: Props) {
  const { tabs, tab, titleOf, activate, addTab, openTab, requestClose, isSaved, unsaved, setNaming, setListing } = scripts;
  const tabStrip = useRef<HTMLDivElement>(null);

  // Hàng tab cuộn ngang được, nên tab vừa mở phải nằm trong tầm nhìn.
  useEffect(() => {
    tabStrip.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [tab.id]);

  /** Menu "Thêm" (đổi tên, xóa, gắn đáy / thả nổi), dùng chung cho máy tính và điện thoại. */
  const menu = (
    <Menu
      label="More"
      className={HEADER_BUTTON}
      align="right"
      trigger={<MoreIcon />}
      items={[
        // Điện thoại không có nút "+": script mới thay cho script đang mở.
        ...(compact ? [{ key: "new", label: "New script", icon: <PlusIcon />, onSelect: () => openTab() }] : []),
        { key: "rename", label: "Rename", icon: <RenameIcon />, disabled: !isSaved, onSelect: () => setNaming("rename") },
        { key: "list", label: "Script list", icon: <ListIcon />, onSelect: () => setListing(true) },
        // Điện thoại không gắn đáy được: cửa sổ luôn phủ kín khung chart.
        ...(compact
          ? []
          : [
              {
                key: "dock",
                label: docked ? "Float window" : "Dock to chart bottom",
                icon: <PinIcon />,
                separator: true,
                onSelect: () => onDockChange(!docked),
              },
            ]),
      ]}
    />
  );

  /** Máy tính: hàng tab và nút "+". */
  const tabRow = (
    <>
      {/* Mỗi tab là một ô xám bo góc trên nền trắng; tab đang mở xám đậm hơn và chữ đậm hơn. */}
      <div
        ref={tabStrip}
        role="tablist"
        aria-label="Open scripts"
        className={`flex min-w-0 items-stretch overflow-x-auto [scrollbar-width:none]! [&::-webkit-scrollbar]:hidden gap-0.5 pt-1 pr-2 ${tabs[0] === tab ? "pl-0" : "pl-2"}`}
        onWheel={(event) => (event.currentTarget.scrollLeft += event.deltaY)}
      >
        {tabs.map((item, index) => {
          const active = item === tab;
          return (
            <div
              key={item.id}
              className={`group relative flex shrink items-center gap-1 pr-1 pl-2 ${
                // Kiểu tab của VS Code (cả cửa sổ nổi lẫn gắn đáy): tab đang mở cùng màu với khung soạn, bo tròn hai góc trên, còn hai góc dưới
                // loe ra thành đường cong lõm (hai ô vuông 4px ở chân tab) để liền với khung soạn; tab khác nằm trên nền xám.
                active
                  ? `bg-(--bg) text-(--fg-bright) ${
                        // Tab đầu sát mép trái: vuông góc trái và không có phần loe, để liền thẳng xuống khung soạn.
                        index === 0
                          ? "rounded-tr"
                          : "rounded-t before:absolute before:bottom-0 before:-left-1 before:size-1 before:[background:radial-gradient(circle_at_top_left,transparent_4px,var(--bg)_4px)]"
                      } after:absolute after:-right-1 after:bottom-0 after:size-1 after:[background:radial-gradient(circle_at_top_right,transparent_4px,var(--bg)_4px)]`
                  : "mb-1 rounded text-(--fg-muted) hover:bg-(--hover) hover:text-(--fg-bright)"
              }`}
            >
              <button
                type="button"
                role="tab"
                aria-selected={active}
                title={titleOf(item)}
                className="flex h-full min-w-0 flex-1 cursor-pointer items-center gap-2"
                onClick={() => activate(item.id)}
              >
                <span className={active ? "text-(--accent)" : ""}>
                  <FileIcon />
                </span>
                <span className="max-w-40 truncate text-[13px] leading-none compact:max-w-28">{titleOf(item)}</span>
                {/* Console chỉ hiện log của tab đang mở, nên tab có lỗi được đánh dấu ngay trên tên. */}
                {hasErrors(consoles[item.id]) && <span role="img" aria-label="Has errors" className="size-1.5 shrink-0 rounded-full bg-(--loss)" />}
              </button>
              {/* Nút đóng: luôn hiện ở tab đang mở, tab khác thì rê chuột vào mới hiện; màn hình cảm ứng không rê chuột được nên luôn hiện. */}
              <button
                type="button"
                className={`flex size-5 shrink-0 cursor-pointer items-center justify-center rounded text-(--fg-muted) hover:bg-(--hover) hover:text-(--fg-bright) focus-visible:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100 compact:size-7 ${
                  active ? "" : "opacity-0"
                }`}
                aria-label={tabs.length === 1 ? "Close" : `Close ${titleOf(item)}`}
                title={tabs.length === 1 ? "Close" : "Close tab"}
                onClick={() => requestClose(item)}
              >
                <CloseIcon />
              </button>
            </div>
          );
        })}
      </div>
      <div className="mb-1 flex flex-1 shrink-0 items-center pr-1.5 pl-1">
        <button type="button" className={HEADER_BUTTON} aria-label="New tab" title="New tab" onClick={() => addTab()}>
          <PlusIcon />
        </button>
        {/* Lưu và Run nằm ở hàng Console; menu "Thêm" nằm cuối hàng tab script. */}
        <div className="ml-auto flex items-center gap-0.5 pl-2">{menu}</div>
      </div>
    </>
  );

  /** Điện thoại: chỉ một script, không có hàng tab và nút "+"; bấm vào tên để mở script khác trong danh sách đã lưu. */
  const scriptRow = (
    <div className="flex min-w-0 flex-1 items-center justify-between gap-2 px-1.5">
      <button
        type="button"
        className="flex h-9 min-w-0 cursor-pointer items-center gap-2 rounded-md px-2.5 text-(--fg-bright) hover:bg-(--hover)"
        aria-haspopup="dialog"
        title="Script list"
        onClick={() => setListing(true)}
      >
        <FileIcon />
        <span className="truncate text-[14px] font-medium">{titleOf(tab)}</span>
        {unsaved && <span role="img" aria-label="Unsaved" className="size-1.5 shrink-0 rounded-full bg-(--fg-muted)" />}
        <ChevronDownIcon />
      </button>
      {menu}
    </div>
  );

  return (
    <div className={`relative z-20 flex h-[36px] compact:h-[42px] shrink-0 border-(--border) select-none bg-(--surface)`}>{compact ? scriptRow : tabRow}</div>
  );
}
