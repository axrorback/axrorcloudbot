import "@fontsource-variable/jetbrains-mono";
import "@fontsource-variable/literata";
import "@fontsource-variable/onest";
import "./styles/index.css";
import { QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, RouterProvider } from "react-router";
import { registerSW } from "virtual:pwa-register";
import { createQueryClient } from "./app/queryClient";
import { routes } from "./app/routes";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { loadConfig } from "./lib/config";
import { loadTelegram } from "./lib/telegram";
import { startSession } from "./stores/session";

// Pages depend on who is signed in, so the session is settled before the first render.
await Promise.all([loadConfig(), loadTelegram().then(startSession)]);

const queryClient = createQueryClient();
// Created after Telegram's SDK has read the launch data from the address.
const router = createBrowserRouter(routes);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </ErrorBoundary>
  </StrictMode>,
);

registerSW({ immediate: true });
