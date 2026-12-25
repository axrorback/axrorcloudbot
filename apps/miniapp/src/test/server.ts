import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import type { ArticleCard, ArticleDetail, TicketDetail, TokenResponse } from "@/api/types";

export const card = (change: Partial<ArticleCard> = {}): ArticleCard => ({
  id: "a1",
  title: "Go va PostgreSQL",
  slug: "go-va-postgresql",
  excerpt: "Ulanishlar havzasi haqida",
  cover_url: "",
  category: { id: "c1", name: "Backend", slug: "backend" },
  tags: [{ id: "t1", name: "go", slug: "go" }],
  author: { id: "u1", name: "Ahrorjon" },
  visibility: "public",
  locked: false,
  featured: false,
  price: { amount: "50000.00", currency: "UZS" },
  reading_minutes: 7,
  view_count: 3,
  published_at: "2026-11-02T08:00:00Z",
  updated_at: "2026-11-02T08:00:00Z",
  bookmarked: false,
  progress: 0,
  ...change,
});

export const detail = (change: Partial<ArticleDetail> = {}): ArticleDetail => ({
  ...card(),
  content_html:
    '<h2 id="h-pool">Havza</h2><p>Matn</p><pre><code class="language-go">package main</code></pre><h2 id="h-xulosa">Xulosa</h2>',
  toc: [
    { id: "h-pool", text: "Havza", level: 2 },
    { id: "h-xulosa", text: "Xulosa", level: 2 },
  ],
  seo: { title: "", description: "", keywords: "" },
  protection: null,
  previous: null,
  next: null,
  related: [],
  ...change,
});

export const ticket = (change: Partial<TicketDetail> = {}): TicketDetail => ({
  id: "k1",
  number: "AX-000001",
  subject: "Migratsiya",
  category: "django_python",
  status: "new",
  priority: "normal",
  created_at: "2026-11-02T08:00:00Z",
  last_message_at: "2026-11-02T08:00:00Z",
  messages: [
    { id: "m1", author_kind: "user", author_name: "Aziz", body: "Ishlamayapti", attachments: [], created_at: "2026-11-02T08:00:00Z" },
  ],
  ...change,
});

export const tokens = (access_token = "token-1"): TokenResponse => ({
  access_token,
  expires_in: 900,
  user: {
    id: "u2",
    display_name: "Aziz Karimov",
    first_name: "Aziz",
    last_name: "Karimov",
    username: null,
    telegram_username: "aziz",
    photo_url: "",
    role: "user",
    language: "uz",
  },
});

export const page = <T>(items: T[], total = items.length, number = 1) => ({ items, page: number, page_size: 12, total });

export const apiError = (status: number, code: string, fields?: Record<string, string>) =>
  HttpResponse.json({ error: { code, message: code, fields, request_id: "r" } }, { status });

export const server = setupServer(
  http.get("/api/v1/categories", () => HttpResponse.json({ items: [{ id: "c1", name: "Backend", slug: "backend", article_count: 2 }] })),
  http.get("/api/v1/tags", () => HttpResponse.json({ items: [] })),
  http.post("/api/v1/articles/:slug/view", () => new HttpResponse(null, { status: 204 })),
  http.get("/identity/v1/me/preferences", () => HttpResponse.json({ preferences: null, updated_at: null })),
);
