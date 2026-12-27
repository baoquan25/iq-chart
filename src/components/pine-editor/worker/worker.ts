// Điểm vào của worker chạy Pine Script (VelaChart.tsx tạo worker từ file này):
// worker gốc của vela-pinets, cộng thêm phần chuyển `log.*` ra terminal của chart.
import "@/vela/pine/pinets-worker/worker";
import { forwardPineToTerminal } from "./forward-terminal";

forwardPineToTerminal();
