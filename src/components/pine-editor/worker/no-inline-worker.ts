// Vela mặc định nhúng sẵn worker dưới dạng chuỗi code (`import ... from "inline-worker:./worker.ts"`).
// App tự tạo worker bằng `createWorker` trong VelaChart.tsx nên không cần chuỗi đó:
// next.config.ts trỏ import trên về file rỗng này.
const workerCode = "";
export default workerCode;
