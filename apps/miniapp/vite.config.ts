import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
import { defineConfig } from "vitest/config";

const identity = process.env.DEV_IDENTITY_URL ?? "http://127.0.0.1:8000";
const platform = process.env.DEV_PLATFORM_URL ?? "http://127.0.0.1:8090";

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: "autoUpdate",
      injectRegister: false,
      manifest: {
        name: "Axror Cloud",
        short_name: "Axror",
        description: "Texnik maqolalar, tajriba va murojaatlar",
        lang: "uz",
        start_url: "/",
        display: "standalone",
        background_color: "#f5f7f6",
        theme_color: "#0b6e5b",
        icons: [
          { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        // Only the application shell is cached. API answers and article bodies are
        // personal and access-controlled, so they never enter the cache.
        globPatterns: ["**/*.{js,css,html,svg,png}", "**/*-latin-wght-normal*.woff2"],
        navigateFallback: "/index.html",
        navigateFallbackDenylist: [/^\/(api|identity|telegram)\//, /^\/app-config\.json/],
      },
    }),
  ],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  build: { assetsInlineLimit: 0 }, // the content security policy allows no data: fonts
  server: {
    port: 5173,
    proxy: { "/identity": identity, "/api": platform },
  },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: "./src/test/setup.ts",
    css: false,
  },
});
