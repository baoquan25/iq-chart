import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    resolveAlias: {
      // Không dùng worker nhúng sẵn của vela-pinets, xem ghi chú trong file này.
      "inline-worker:./worker.ts":
        "./src/components/pine-editor/worker/no-inline-worker.ts",
    },
    rules: {
      // Mã nguồn thư viện Pine trong src/vela/pine/pine-libs, import thành chuỗi.
      "*.pine": { type: "text" },
      // Icon của chart (src/vela/chart/icons): `*.svg?raw` import thành chuỗi.
      "*.svg": { condition: { query: "?raw" }, type: "text" },
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
