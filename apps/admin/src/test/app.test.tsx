import { QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";
import { setAccessToken } from "@/api/client";
import type { Role } from "@/api/types";
import { createQueryClient } from "@/app/queryClient";
import { routes } from "@/app/routes";
import { fillDays } from "@/components/BarChart";
import { renderContent } from "@/lib/content";
import { browserName } from "@/pages/Account";
import { startSession, useSession } from "@/stores/session";
import { API, apiError, article, ID, me, page, server, ticket, tokens } from "./server";

function renderApp(path: string, role?: Exclude<Role, "user">) {
  if (role) {
    setAccessToken("token-1");
    useSession.setState({ user: me(role) });
  }
  const client = createQueryClient();
  client.setDefaultOptions({ queries: { retry: false } });
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}

const dashboard = {
  days: 30,
  users: { total: 1240, active: 80, active_today: 7, new: 12, blocked: 1, registrations: [] },
  articles: { total: 5, published: 4, draft: 1, scheduled: 0, views: 900, views_period: 321 },
  tickets: { total: 3, new: 1, pending: 1, answered: 1, by_status: {} },
  views_per_day: [],
  tickets_per_day: [],
  popular: [],
  recent_activity: [],
};

describe("access", () => {
  it("sends a signed-out person to the login page and back after signing in", async () => {
    server.use(
      http.get(`${API}/articles`, () => HttpResponse.json(page([article()]))),
      http.post(`${ID}/auth/admin/login`, async ({ request }) =>
        ((await request.json()) as { password: string }).password === "right" ? HttpResponse.json(tokens()) : apiError(401, "invalid_credentials"),
      ),
    );
    const router = renderApp("/articles?status=draft");
    expect(router.state.location.pathname).toBe("/login");
    await userEvent.type(screen.getByLabelText("Login"), "axror");
    await userEvent.type(screen.getByLabelText("Parol"), "wrong");
    await userEvent.click(screen.getByRole("button", { name: "Kirish" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Login yoki parol noto‘g‘ri.");
    await userEvent.type(screen.getByLabelText("Parol"), "right");
    await userEvent.click(screen.getByRole("button", { name: "Kirish" }));
    expect(await screen.findByRole("link", { name: "Go va PostgreSQL" })).toBeVisible();
    expect(router.state.location.search).toBe("?status=draft");
    expect(JSON.stringify({ ...localStorage })).not.toContain("token-1");
  });

  it.each([
    ["support_manager", ["Murojaatlar", "Foydalanuvchilar"], ["Maqolalar", "Tizim holati", "Jamoa"]],
    ["editor", ["Maqolalar", "Fayllar", "Profil"], ["Murojaatlar", "Foydalanuvchilar", "Harakatlar jurnali"]],
    ["admin", ["Maqolalar", "Murojaatlar", "Jamoa", "Tizim holati"], ["Kontent himoyasi"]],
  ] as const)("shows %s only its own sections", async (role, shown, hidden) => {
    server.use(http.get(`${API}/dashboard`, () => HttpResponse.json(dashboard)));
    renderApp("/", role);
    const menu = screen.getByRole("navigation", { name: "Asosiy menyu" });
    for (const name of shown) expect(within(menu).getByRole("link", { name })).toBeInTheDocument();
    for (const name of hidden) expect(within(menu).queryByRole("link", { name })).toBeNull();
    expect(await screen.findByText(/^1\s240$/)).toBeVisible();
  });

  it("refuses a forbidden page opened by address, without asking the server", () => {
    renderApp("/articles", "support_manager"); // an unhandled request would fail the test
    expect(screen.getByText("Bu sahifani ko‘rishga ruxsatingiz yo‘q.")).toBeVisible();
  });

  it("returns to the login page when the session was revoked", async () => {
    localStorage.setItem("admin-signed-in", "1");
    let calls = 0;
    server.use(
      http.post(`${ID}/auth/refresh`, () => (calls++ ? apiError(401, "token_revoked") : HttpResponse.json(tokens()))),
      http.get(`${API}/articles`, () => apiError(401, "token_revoked")),
    );
    await startSession();
    const router = renderApp("/articles");
    await waitFor(() => expect(router.state.location.pathname).toBe("/login"));
  });
});

describe("articles", () => {
  it("saves a new draft, then publishes it", async () => {
    const calls: string[] = [];
    let current = article({ version: 1 });
    server.use(
      http.post(`${API}/articles`, async ({ request }) => {
        const body = (await request.json()) as Record<string, unknown>;
        calls.push("create");
        expect(body).toMatchObject({ title: "Yangi", content_html: "<p>Salom</p>", category_id: "c1", tag_ids: ["t1"], price: { amount: "49000", currency: "UZS" }, version: 0 });
        current = article({ title: "Yangi", version: 1 });
        return HttpResponse.json(current, { status: 201 });
      }),
      http.get(`${API}/articles/a1`, () => HttpResponse.json(current)),
      http.post(`${API}/articles/a1/publish`, () => {
        calls.push("publish");
        current = { ...current, status: "published", published_at: "2026-12-24T10:00:00Z", version: 2 };
        return HttpResponse.json(current);
      }),
    );
    const router = renderApp("/articles/new", "editor");
    expect(screen.getByRole("button", { name: "Chiqarish" })).toBeDisabled();
    await userEvent.type(screen.getByLabelText("Sarlavha"), "Yangi");
    await userEvent.type(await screen.findByLabelText("Maqola matni"), "<p>Salom</p>");
    await userEvent.selectOptions(await screen.findByLabelText("Bo‘lim"), "c1");
    await userEvent.click(await screen.findByRole("button", { name: "go" }));
    await userEvent.type(screen.getByLabelText("Narx"), "49000");
    await userEvent.click(screen.getByRole("button", { name: "Qoralamani saqlash" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/articles/a1"));
    expect(screen.queryByRole("button", { name: "Maqolani o‘chirish" })).toBeNull(); // editors may not delete
    await userEvent.click(await screen.findByRole("button", { name: "Chiqarish" }));
    expect(await screen.findByText("Chiqarilgan")).toBeVisible();
    expect(calls).toEqual(["create", "publish"]);
  });

  it("saves pending edits before publishing and reports a conflict", async () => {
    server.use(
      http.get(`${API}/articles/a1`, () => HttpResponse.json(article())),
      http.put(`${API}/articles/a1`, async ({ request }) => {
        expect(((await request.json()) as { version: number }).version).toBe(3);
        return apiError(409, "conflict");
      }),
    );
    renderApp("/articles/a1", "admin");
    await userEvent.type(await screen.findByLabelText("Sarlavha"), "!");
    await userEvent.click(screen.getByRole("button", { name: "Chiqarish" }));
    expect(await screen.findByText(/Holat allaqachon o‘zgargan/)).toBeVisible();
    expect(screen.getByText("Saqlanmagan o‘zgarishlar bor")).toBeVisible();
  });

  it("warns before unsaved changes are lost", async () => {
    server.use(
      http.get(`${API}/articles/a1`, () => HttpResponse.json(article())),
      http.get(`${API}/articles`, () => HttpResponse.json(page([]))),
    );
    const router = renderApp("/articles/a1", "admin");
    await userEvent.type(await screen.findByLabelText("Sarlavha"), "!");
    await userEvent.click(screen.getAllByRole("link", { name: "Maqolalar" }).at(-1)!);
    const dialog = await screen.findByRole("dialog", { name: "Saqlanmagan o‘zgarishlar" });
    expect(router.state.location.pathname).toBe("/articles/a1");
    await userEvent.click(within(dialog).getByRole("button", { name: "Chiqish" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/articles"));
  });
});

describe("tickets", () => {
  it("answers, writes internal notes and changes the status", async () => {
    const sent: Record<string, unknown>[] = [];
    let current = ticket();
    server.use(
      http.get(`${API}/tickets/k1`, () => HttpResponse.json(current)),
      http.post(`${API}/tickets/k1/messages`, async ({ request }) => {
        const form = Object.fromEntries(await request.formData());
        sent.push(form);
        const internal = form.internal === "true";
        current = {
          ...current,
          messages: [...current.messages, { id: `m${sent.length + 1}`, author_kind: "staff", author_name: "Ahrorjon", body: String(form.body), internal, attachments: [], created_at: "2026-11-02T09:00:00Z" }],
        };
        return HttpResponse.json(current, { status: 201 });
      }),
      http.patch(`${API}/tickets/k1`, async ({ request }) => {
        current = { ...current, ...((await request.json()) as object) };
        return HttpResponse.json(current);
      }),
    );
    renderApp("/tickets/k1", "support_manager");
    await userEvent.type(await screen.findByLabelText("Javob matni"), "Logni yuboring");
    await userEvent.selectOptions(screen.getByLabelText("Javobdan keyin holat"), "waiting_for_user");
    await userEvent.click(screen.getByRole("button", { name: "Yuborish" }));
    expect(await screen.findByText("Logni yuboring", { selector: "li p" })).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Ichki izoh" }));
    await userEvent.type(screen.getByLabelText("Ichki izoh matni"), "Avval ham yozgan");
    await userEvent.click(screen.getByRole("button", { name: "Saqlash" }));
    expect(await screen.findByText("Ichki izoh", { selector: "span" })).toBeVisible();
    expect(sent).toEqual([
      { body: "Logni yuboring", internal: "false", status: "waiting_for_user" },
      { body: "Avval ham yozgan", internal: "true" },
    ]);
    await userEvent.selectOptions(screen.getByLabelText("Holat"), "closed");
    await waitFor(() => expect(screen.getByLabelText("Holat")).toHaveValue("closed"));
  });
});

describe("users", () => {
  const user = {
    id: "u9", display_name: "Aziz", first_name: "Aziz", last_name: "", username: null, telegram_id: 777, telegram_username: "aziz", telegram_language: "uz", is_premium: false, photo_url: "",
    role: "user", status: "active", blocked_reason: "", can_receive_messages: true, date_joined: "2026-11-02T08:00:00Z", last_activity: null, last_login: null,
  };
  const activity = { tickets: [], ticket_count: 0, reading: [], reading_count: 0, bookmark_count: 0, last_article_at: null, completed_count: 0 };

  it("blocks a user with a reason", async () => {
    let status = "active";
    server.use(
      http.get(`${ID}/admin/users/u9`, () => HttpResponse.json({ ...user, status, blocked_reason: status === "blocked" ? "spam" : "" })),
      http.get(`${API}/users/u9/activity`, () => HttpResponse.json(activity)),
      http.post(`${ID}/admin/users/u9/block`, async ({ request }) => {
        expect(await request.json()).toEqual({ reason: "spam" });
        status = "blocked";
        return HttpResponse.json({ ...user, status });
      }),
    );
    renderApp("/users/u9", "admin");
    await userEvent.click(await screen.findByRole("button", { name: "Bloklash" }));
    const dialog = screen.getByRole("dialog");
    await userEvent.type(within(dialog).getByLabelText("Sabab"), "spam");
    await userEvent.click(within(dialog).getByRole("button", { name: "Bloklash" }));
    expect(await screen.findByRole("button", { name: "Blokdan chiqarish" })).toBeVisible();
    expect(screen.getByText("Sabab: spam")).toBeVisible();
  });

  it("offers no access controls to people who may not use them, or on equals", async () => {
    server.use(
      http.get(`${ID}/admin/users/u9`, () => HttpResponse.json({ ...user, role: "admin" })),
      http.get(`${API}/users/u9/activity`, () => HttpResponse.json(activity)),
    );
    renderApp("/users/u9", "admin");
    expect(await screen.findByRole("heading", { level: 1, name: "Aziz" })).toBeVisible();
    expect(screen.queryByRole("heading", { name: "Ruxsatlar" })).toBeNull();
  });
});

it("shows real service states, including failures", async () => {
  server.use(
    http.get(`${API}/system/health`, () =>
      HttpResponse.json({
        checked_at: "2026-12-24T10:00:00Z",
        services: [
          { name: "postgresql", status: "ok", latency_ms: 2, detail: "" },
          { name: "telegram_bot", status: "error", latency_ms: 0, detail: "not reachable" },
        ],
        backup: { enabled: true, state: "failed", error: "disk full", started_at: null, finished_at: null, last_success_at: null, last_verified_at: null, next_run_at: null, file: "", size_bytes: 0, encrypted: false, offsite: false, retention_days: 30 },
        database_size_bytes: 1048576, cpu_percent: 12, memory: { used_bytes: 1, total_bytes: 2, percent: 50 }, disk: { used_bytes: 95, total_bytes: 100, percent: 95 },
        uptime_seconds: 7200, recent_errors: [], recent_events: [],
      }),
    ),
    http.get(`${API}/system/events`, () => HttpResponse.json(page([]))),
  );
  renderApp("/system", "admin");
  expect(await screen.findByText("Ishlamayapti: not reachable")).toBeVisible();
  expect(screen.getByRole("alert")).toHaveTextContent("disk full");
  expect(screen.getByRole("meter", { name: "Disk" })).toHaveAttribute("aria-valuenow", "95");
  expect(screen.getByText("Hali olinmagan")).toBeVisible();
});

describe("helpers", () => {
  it("fills missing days with zero", () => {
    expect(fillDays([{ day: "2026-12-23", count: 5 }], 3, new Date(2026, 11, 24))).toEqual([
      { day: "2026-12-22", count: 0 },
      { day: "2026-12-23", count: 5 },
      { day: "2026-12-24", count: 0 },
    ]);
  });
  it("renders previews without scripts", () => {
    const html = renderContent('<p onclick="x()">a</p><script>x()</script><figure class="media"><oembed url="https://www.youtube.com/watch?v=dQw4w9WgXcQ"></oembed></figure>');
    expect(html).not.toMatch(/onclick|<script/);
    expect(html).toContain("youtube-nocookie.com/embed/dQw4w9WgXcQ");
  });
  it("names browsers", () => {
    expect(browserName("Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36")).toBe("Chrome, Linux");
  });
});
