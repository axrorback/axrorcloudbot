import type { RouteObject } from "react-router";
import { Layout } from "@/components/Layout";
import { Loading } from "@/components/ui";
import { Articles } from "@/pages/Articles";
import { AuthTelegram } from "@/pages/AuthTelegram";
import { Home } from "@/pages/Home";
import { NotFound } from "@/pages/NotFound";

export const routes: RouteObject[] = [
  {
    element: <Layout />,
    hydrateFallbackElement: <Loading />,
    children: [
      { path: "/", element: <Home /> },
      { path: "/articles", element: <Articles /> },
      { path: "/articles/:slug", lazy: async () => ({ Component: (await import("@/pages/Article")).Article }) },
      { path: "/about", lazy: async () => ({ Component: (await import("@/pages/About")).About }) },
      { path: "/links", lazy: async () => ({ Component: (await import("@/pages/Links")).Links }) },
      { path: "/library", lazy: async () => ({ Component: (await import("@/pages/Library")).Library }) },
      { path: "/support", lazy: async () => ({ Component: (await import("@/pages/Support")).Support }) },
      { path: "/support/new", lazy: async () => ({ Component: (await import("@/pages/NewTicket")).NewTicket }) },
      { path: "/support/:id", lazy: async () => ({ Component: (await import("@/pages/Ticket")).Ticket }) },
      { path: "/settings", lazy: async () => ({ Component: (await import("@/pages/Settings")).Settings }) },
      { path: "/auth/telegram", element: <AuthTelegram /> },
      { path: "*", element: <NotFound /> },
    ],
  },
];
