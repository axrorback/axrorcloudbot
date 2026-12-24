import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import type { AdminTicketDetail, Article, Me, Permission, Role, TokenResponse } from "@/api/types";

export const API = "/api/v1/admin";
export const ID = "/identity/v1";

export const PERMISSIONS: Record<Exclude<Role, "user">, Permission[]> = {
  support_manager: ["dashboard.view", "users.view", "tickets.view", "tickets.reply", "tickets.assign"],
  editor: ["dashboard.view", "articles.write", "articles.publish", "taxonomy.manage", "content.manage"],
  admin: ["dashboard.view", "users.view", "users.block", "users.role", "articles.write", "articles.publish", "articles.delete", "taxonomy.manage", "content.manage", "tickets.view", "tickets.reply", "tickets.assign", "logs.view", "system.view"],
  super_admin: ["dashboard.view", "users.view", "users.block", "users.role", "articles.write", "articles.publish", "articles.delete", "taxonomy.manage", "content.manage", "tickets.view", "tickets.reply", "tickets.assign", "logs.view", "system.view", "settings.manage"],
};

export const me = (role: Exclude<Role, "user"> = "super_admin"): Me => ({
  id: "u1",
  display_name: "Ahrorjon",
  username: "axror",
  role,
  permissions: PERMISSIONS[role],
});

export const tokens = (role?: Exclude<Role, "user">): TokenResponse => ({ access_token: "token-1", expires_in: 900, user: me(role) });

export const article = (change: Partial<Article> = {}): Article => ({
  id: "a1",
  title: "Go va PostgreSQL",
  slug: "go-va-postgresql",
  excerpt: "",
  cover_url: "",
  cover_media_id: null,
  category: null,
  tags: [],
  author: { id: "u1", name: "Ahrorjon" },
  visibility: "public",
  featured: false,
  protected: false,
  price: null,
  reading_minutes: 4,
  reading_override: false,
  view_count: 12,
  status: "draft",
  published_at: null,
  scheduled_at: null,
  created_at: "2026-11-02T08:00:00Z",
  updated_at: "2026-11-02T08:00:00Z",
  version: 3,
  seo: { title: "", description: "", keywords: "" },
  content_html: "<p>Matn</p>",
  ...change,
});

export const ticket = (change: Partial<AdminTicketDetail> = {}): AdminTicketDetail => ({
  id: "k1",
  number: "AX-000001",
  subject: "Migratsiya",
  category: "django_python",
  status: "new",
  priority: "normal",
  created_at: "2026-11-02T08:00:00Z",
  last_message_at: "2026-11-02T08:00:00Z",
  closed_at: null,
  user: { id: "u9", name: "Aziz" },
  assignee: null,
  messages: [
    { id: "m1", author_kind: "user", author_name: "Aziz", body: "Ishlamayapti", internal: false, attachments: [], created_at: "2026-11-02T08:00:00Z" },
  ],
  ...change,
});

export const page = <T>(items: T[]) => ({ items, page: 1, page_size: 25, total: items.length });
export const apiError = (status: number, code: string, fields?: Record<string, string>) =>
  HttpResponse.json({ error: { code, message: code, fields, request_id: "r" } }, { status });

export const server = setupServer(
  http.get(`${API}/categories`, () => HttpResponse.json({ items: [{ id: "c1", name: "Backend", slug: "backend", description: "", position: 0, article_count: 1 }] })),
  http.get(`${API}/tags`, () => HttpResponse.json({ items: [{ id: "t1", name: "go", slug: "go", article_count: 1 }] })),
  http.get(`${ID}/admin/staff`, () => HttpResponse.json([{ id: "u1", display_name: "Ahrorjon", role: "super_admin", permissions: PERMISSIONS.super_admin }])),
);
