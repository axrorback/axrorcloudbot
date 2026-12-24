import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

const identity = process.env.DEV_IDENTITY_URL ?? "http://127.0.0.1:8000";
const platform = process.env.DEV_PLATFORM_URL ?? "http://127.0.0.1:8090";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  // The security policy allows no data: fonts. The editor is large by nature and loads on its own page only.
  build: { assetsInlineLimit: 0, chunkSizeWarningLimit: 1800 },
  server: { port: 5174, proxy: { "/identity": identity, "/api": platform } },
  test: { environment: "jsdom", globals: true, setupFiles: "./src/test/setup.tsx", css: false },
});
