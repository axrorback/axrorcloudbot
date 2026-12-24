import "@fontsource-variable/jetbrains-mono";
import "@fontsource-variable/onest";
import "./styles/index.css";
import { QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, RouterProvider } from "react-router";
import { createQueryClient } from "./app/queryClient";
import { routes } from "./app/routes";
import { loadConfig } from "./lib/config";
import { startSession } from "./stores/session";
import { applyTheme } from "./stores/theme";

applyTheme();
await Promise.all([loadConfig(), startSession()]);

const router = createBrowserRouter(routes);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={createQueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
);
