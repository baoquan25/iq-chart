// Panel chat "AI Agent" bên phải chart. Hiện chỉ có giao diện, chưa nối model nào.

import { registerSidePanel, registerWidgetAction } from "@luxalgo/vela/plugin";
import { registerIcon, svg16 } from "@luxalgo/vela-ui/icons";
import { t } from "@luxalgo/vela-ui/t";
import { createButton } from "@luxalgo/vela-ui/button";
import { createAiConversation } from "@luxalgo/vela-ui/ai-conversation";
import { createAiMessage } from "@luxalgo/vela-ui/ai-message";
import { createAiPromptInput } from "@luxalgo/vela-ui/ai-prompt-input";
import { createAiResponse } from "@luxalgo/vela-ui/ai-response";
import { AI_AGENT_SVG } from "../shared/icons";

const PANEL_ID = "ai-agent";
const TITLE = "AI Agent";
const NEW_CHAT_ICON = "ai-new-chat";
const NEW_CHAT_SVG = svg16(
  '<path d="M7.5 2.8H4a1.5 1.5 0 0 0-1.5 1.5V12A1.5 1.5 0 0 0 4 13.5h7.7a1.5 1.5 0 0 0 1.5-1.5V8.5"/><path d="M11.9 2.2a1.35 1.35 0 0 1 1.9 1.9L8.4 9.5l-2.5.6.6-2.5z"/>',
);

/** Câu trả lời giả. Khi có backend, thay chỗ gọi hàm này bằng lời gọi model. */
function placeholderReply(): string {
  return "AI is not connected yet. This is only a preview of the chat.";
}

/** Header tối giản: tên ở trái, nút "chat mới" và nút đóng ở phải; đường kẻ dưới tách nó khỏi khung chat.
 *  Cao 41px tính cả đường kẻ, bằng topbar, để hai đường kẻ nối thẳng nhau. */
function createHeader(onNewChat: () => void, onClose: () => void) {
  const el = document.createElement("div");
  Object.assign(el.style, { flex: "none", display: "flex", alignItems: "center", gap: "2px", height: "41px", boxSizing: "border-box", padding: "0 8px 0 14px", borderBottom: `1px solid ${t.border}` });

  const name = document.createElement("span");
  name.textContent = TITLE;
  Object.assign(name.style, { flex: "1", fontWeight: "500", color: `${t.fg.bright}` });

  const buttons = [
    createButton({ variant: "ghost", size: "icon-sm", icon: NEW_CHAT_ICON, label: "New chat", onClick: onNewChat }),
    createButton({ variant: "ghost", size: "icon-sm", icon: "close", label: "Close", onClick: onClose }),
  ];
  for (const button of buttons) button.el.title = button.el.getAttribute("aria-label") ?? "";

  el.append(name, ...buttons.map((button) => button.el));
  return { el, destroy: () => buttons.forEach((button) => button.destroy()) };
}

function mountChat(body: HTMLElement, onClose: () => void): () => void {
  // Panel của Vela tự cuộn cả thân và có lề 8px; ở đây chỉ khung tin nhắn cuộn, ô nhập nằm yên ở đáy.
  Object.assign(body.style, { display: "flex", flexDirection: "column", overflow: "hidden", padding: "0" });

  const conversation = createAiConversation({
    label: TITLE,
    empty: { icon: "ai-sparkle", title: "How can I help?", description: "Ask about the chart, an indicator or a Pine script." },
  });
  const prompt = createAiPromptInput({
    files: false, // chưa có nơi nhận file đính kèm
    onSubmit: ({ text }) => {
      conversation.append(createAiMessage({ from: "user", content: text }).el);
      conversation.append(createAiMessage({ from: "assistant", content: createAiResponse({ text: placeholderReply() }).el }).el);
      conversation.scrollToEnd();
    },
  });

  const footer = document.createElement("div");
  Object.assign(footer.style, { flex: "none", padding: "0 12px 12px" });
  footer.append(prompt.el);
  const header = createHeader(() => conversation.clear(), onClose);
  body.append(header.el, conversation.el, footer);

  return () => {
    header.destroy();
    conversation.destroy();
    prompt.destroy();
  };
}

/** Đăng ký panel và nút mở nó; phải gọi trước khi tạo Workspace. Trả về hàm hủy đăng ký. */
export function registerAiAgent(): () => void {
  registerIcon(PANEL_ID, AI_AGENT_SVG);
  registerIcon(NEW_CHAT_ICON, NEW_CHAT_SVG);
  const unregisterPanel = registerSidePanel({
    id: PANEL_ID,
    title: TITLE,
    icon: PANEL_ID,
    width: 360,
    minWidth: 300,
    resizable: true,
    placement: "column", // từ dưới topbar xuống tận đáy; mặc định chỉ nằm cạnh vùng chart
    header: "none", // vẽ header riêng trong thân panel, xem createHeader
    mount: (_ctx, body, header) => ({ destroy: mountChat(body, header.close) }),
  });
  // Trên desktop, nút mở nằm ở thanh icon bên phải (tùy chọn `sidebar` trong VelaChart.tsx).
  // Thanh đó ẩn trên mobile, nên action này để menu ba chấm của mobile vẫn có dòng AI Agent.
  const unregisterAction = registerWidgetAction({
    id: PANEL_ID,
    target: "topbar",
    label: TITLE,
    icon: PANEL_ID,
    run: (ctx) => ctx.togglePanel(PANEL_ID),
  });
  return () => {
    unregisterPanel();
    unregisterAction();
  };
}
