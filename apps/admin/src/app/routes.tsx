import type { ReactNode } from "react";
import { Link, type RouteObject, useRouteError } from "react-router";
import type { Permission } from "@/api/types";
import { Allowed, Layout } from "@/components/Layout";
import { Empty, Loading } from "@/components/ui";
import { Account } from "@/pages/Account";
import { ArticleEditor } from "@/pages/ArticleEditor";
import { ArticlePreview } from "@/pages/ArticlePreview";
import { Articles } from "@/pages/Articles";
import { LinksEditor } from "@/pages/LinksEditor";
import { Login } from "@/pages/Login";
import { Logs } from "@/pages/Logs";
import { MediaLibrary } from "@/pages/MediaLibrary";
import { Overview } from "@/pages/Overview";
import { ProfileEditor } from "@/pages/ProfileEditor";
import { ProtectionSettings } from "@/pages/ProtectionSettings";
import { Staff } from "@/pages/Staff";
import { System } from "@/pages/System";
import { Taxonomy } from "@/pages/Taxonomy";
import { Ticket } from "@/pages/Ticket";
import { Tickets } from "@/pages/Tickets";
import { User } from "@/pages/User";
import { Users } from "@/pages/Users";

const page = (path: string, element: ReactNode, ...any: Permission[]): RouteObject => ({
  path,
  element: <Allowed any={any}>{element}</Allowed>,
});

function Crash() {
  const error = useRouteError();
  console.error(error);
  return (
    <Empty
      action={
        <button className="button-primary" onClick={() => window.location.reload()}>
          Sahifani yangilash
        </button>
      }
    >
      Sahifada kutilmagan xato yuz berdi.
    </Empty>
  );
}

export const routes: RouteObject[] = [
  { path: "/login", element: <Login /> },
  {
    element: <Layout />,
    errorElement: <Crash />,
    hydrateFallbackElement: <Loading />,
    children: [
      {
        errorElement: <Crash />,
        children: [
          page("/", <Overview />, "dashboard.view"),
          page("/articles", <Articles />, "articles.write"),
          page("/articles/new", <ArticleEditor />, "articles.write"),
          page("/articles/:id", <ArticleEditor />, "articles.write"),
          page("/articles/:id/preview", <ArticlePreview />, "articles.write"),
          page("/taxonomy", <Taxonomy />, "taxonomy.manage"),
          page("/media", <MediaLibrary />, "articles.write", "content.manage"),
          page("/profile", <ProfileEditor />, "content.manage"),
          page("/links", <LinksEditor />, "content.manage"),
          page("/tickets", <Tickets />, "tickets.view"),
          page("/tickets/:id", <Ticket />, "tickets.view"),
          page("/users", <Users />, "users.view"),
          page("/users/:id", <User />, "users.view"),
          page("/staff", <Staff />, "users.role"),
          page("/system", <System />, "system.view"),
          page("/logs", <Logs />, "logs.view"),
          page("/settings", <ProtectionSettings />, "settings.manage"),
          { path: "/account", element: <Account /> },
          {
            path: "*",
            element: (
              <Empty action={<Link to="/" className="button-primary">Bosh sahifa</Link>}>Bunday sahifa yo‘q.</Empty>
            ),
          },
        ],
      },
    ],
  },
];
