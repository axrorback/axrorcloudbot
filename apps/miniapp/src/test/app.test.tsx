import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { describe, expect, it, vi } from "vitest";
import { usePreferences } from "@/stores/preferences";
import { useSession } from "@/stores/session";
import { apiError, card, detail, page, server, ticket, tokens } from "./server";
import { renderApp, signIn } from "./render";

const API = "/api/v1";
const article = (change = {}) =>
  http.get(`${API}/articles/go-va-postgresql`, () => HttpResponse.json(detail(change)));

describe("articles", () => {
  it("lists articles, then searches and filters through the address", async () => {
    const seen: string[] = [];
    server.use(
      http.get(`${API}/articles`, ({ request }) => {
        const url = new URL(request.url);
        seen.push(url.search);
        return HttpResponse.json(page(url.searchParams.get("q") === "yo‘q" ? [] : [card()]));
      }),
    );
    const { router } = renderApp("/articles");
    expect(await screen.findByRole("link", { name: "Go va PostgreSQL" })).toHaveAttribute("href", "/articles/go-va-postgresql");
    expect(screen.getByText(/UZS/)).toHaveTextContent("50");
    await userEvent.click(screen.getByRole("button", { name: /Backend/ }));
    await waitFor(() => expect(seen.at(-1)).toContain("category=backend"));
    await userEvent.type(screen.getByRole("searchbox"), "yo‘q");
    expect(await screen.findByText("Hech narsa topilmadi")).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Filtrlarni tozalash" }));
    expect(await screen.findByRole("link", { name: "Go va PostgreSQL" })).toBeVisible();
    expect(router.state.location.search).toBe("");
    expect(screen.getByRole("searchbox")).toHaveValue("");
  });

  it("loads further pages", async () => {
    server.use(
      http.get(`${API}/articles`, ({ request }) => {
        const number = Number(new URL(request.url).searchParams.get("page"));
        return HttpResponse.json(page([card({ id: `a${number}`, title: `Maqola ${number}` })], 13, number));
      }),
    );
    renderApp("/articles");
    await userEvent.click(await screen.findByRole("button", { name: "Yana ko‘rsatish" }));
    expect(await screen.findByRole("link", { name: "Maqola 2" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Yana ko‘rsatish" })).toBeNull();
  });

  it("offers a retry after a failure", async () => {
    let fail = true;
    server.use(http.get(`${API}/articles`, () => (fail ? apiError(500, "internal") : HttpResponse.json(page([card()])))));
    renderApp("/articles");
    await screen.findByRole("alert");
    fail = false;
    await userEvent.click(screen.getByRole("button", { name: "Qayta urinish" }));
    expect(await screen.findByRole("link", { name: "Go va PostgreSQL" })).toBeVisible();
  });
});

describe("reader", () => {
  it("shows contents, and copying works on an open article", async () => {
    server.use(article());
    renderApp("/articles/go-va-postgresql");
    expect(await screen.findByRole("heading", { level: 1, name: "Go va PostgreSQL" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Xulosa" })).toHaveAttribute("href", "#h-xulosa");
    expect(screen.getByRole("button", { name: "Nusxalash" })).toBeVisible();
    expect(fireEvent.contextMenu(screen.getByText("Matn"))).toBe(true);
  });

  it("deters copying from a protected article but leaves other shortcuts alone", async () => {
    server.use(
      article({
        protection: { block_selection: true, block_context_menu: true, block_shortcuts: true, watermark: { text: "Aziz · 2026", opacity: 0.07 } },
      }),
    );
    renderApp("/articles/go-va-postgresql");
    const text = await screen.findByText("Matn");
    expect(screen.queryByRole("button", { name: "Nusxalash" })).toBeNull();
    expect(screen.getByText("Aziz · 2026").closest("svg")).toHaveAttribute("aria-hidden", "true");
    // fireEvent returns false when the default action was prevented.
    expect(fireEvent.contextMenu(text)).toBe(false);
    expect(fireEvent.copy(text)).toBe(false);
    for (const modifier of ["ctrlKey", "metaKey"]) {
      expect(fireEvent.keyDown(document.body, { key: "a", code: "KeyA", [modifier]: true })).toBe(false);
    }
    expect(await screen.findByText("Maqola matni himoyalangan")).toBeVisible();
    expect(fireEvent.keyDown(document.body, { key: "I", code: "KeyI", ctrlKey: true, shiftKey: true })).toBe(true);
    expect(fireEvent.keyDown(document.body, { key: "F12" })).toBe(true);
    expect(fireEvent.keyDown(document.body, { key: "f", code: "KeyF", ctrlKey: true })).toBe(true);
    // Outside the article nothing changes.
    expect(fireEvent.contextMenu(screen.getByRole("link", { name: "Axror Cloud" }))).toBe(true);
  });

  it("asks a guest to sign in to a members' article", async () => {
    server.use(article({ locked: true, content_html: "", visibility: "members", toc: [] }));
    renderApp("/articles/go-va-postgresql");
    expect(await screen.findByRole("heading", { name: "Bu maqola a’zolar uchun" })).toBeVisible();
  });

  it("shows a missing article as not found", async () => {
    server.use(http.get(`${API}/articles/:slug`, () => apiError(404, "not_found")));
    renderApp("/articles/yoq");
    expect(await screen.findByText("Sahifa topilmadi")).toBeVisible();
  });

  it("bookmarks for members and rolls back on failure", async () => {
    signIn();
    let saved = false;
    server.use(
      http.get(`${API}/articles/go-va-postgresql`, () => HttpResponse.json(detail({ bookmarked: saved }))),
      http.put(`${API}/me/bookmarks/a1`, () => {
        saved = true;
        return new HttpResponse(null, { status: 204 });
      }),
      http.delete(`${API}/me/bookmarks/a1`, () => apiError(500, "internal")),
      http.put(`${API}/me/history/a1`, () => new HttpResponse(null, { status: 204 })),
    );
    renderApp("/articles/go-va-postgresql");
    await userEvent.click(await screen.findByRole("button", { name: "Saqlab qo‘yish" }));
    await userEvent.click(await screen.findByRole("button", { name: "Saqlangan" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Saqlangan" })).toBeEnabled());
    expect(saved).toBe(true);
  });

  it("changes and keeps reading settings", async () => {
    server.use(article());
    renderApp("/articles/go-va-postgresql");
    await userEvent.click(await screen.findByRole("button", { name: "O‘qish sozlamalari" }));
    const dialog = screen.getByRole("dialog");
    fireEvent.change(within(dialog).getByRole("slider", { name: "Shrift o‘lchami" }), { target: { value: "24" } });
    await userEvent.click(within(dialog).getByRole("radio", { name: "Qorong‘i" }));
    expect(document.documentElement.dataset.theme).toBe("dark");
    fireEvent.change(within(dialog).getByLabelText("Fon"), { target: { value: "#e0e0e0" } });
    expect(within(dialog).getByRole("alert")).toHaveTextContent("juda yaqin");
    expect(usePreferences.getState().reading).toMatchObject({ font_size: 24, theme: "dark", background_color: null });
    expect(localStorage.getItem("preferences")).toContain('"font_size":24');
  });
});

describe("support", () => {
  it("does not request tickets for guests", async () => {
    renderApp("/support");
    expect(await screen.findByText("Murojaat yuborish uchun kiring")).toBeVisible();
  });

  it("validates, then sends a ticket with files and opens it", async () => {
    signIn();
    let sent: FormData | undefined;
    server.use(
      http.post(`${API}/tickets`, async ({ request }) => {
        sent = await request.formData();
        return HttpResponse.json(ticket(), { status: 201 });
      }),
      http.get(`${API}/tickets/k1`, () => HttpResponse.json(ticket())),
    );
    const { router } = renderApp("/support/new");
    await userEvent.click(await screen.findByRole("button", { name: "Yuborish" }));
    expect(screen.getAllByText("Bu maydonni to‘ldiring.")).toHaveLength(2);
    expect(sent).toBeUndefined();

    await userEvent.type(screen.getByLabelText("Mavzu"), "Migratsiya");
    await userEvent.selectOptions(screen.getByLabelText("Turi"), "django_python");
    await userEvent.type(screen.getByLabelText("Batafsil"), "Ishlamayapti");
    await userEvent.upload(screen.getByLabelText("Fayl biriktirish"), new File(["log"], "xato.log", { type: "text/plain" }));
    await userEvent.click(screen.getByRole("button", { name: "Yuborish" }));

    expect(await screen.findByText("AX-000001")).toBeVisible();
    expect(router.state.location.pathname).toBe("/support/k1");
    expect(Object.fromEntries(sent!)).toMatchObject({ subject: "Migratsiya", category: "django_python", priority: "normal" });
    expect(sent!.getAll("files")).toHaveLength(1);
  });

  it("explains the request limit", async () => {
    signIn();
    server.use(http.post(`${API}/tickets`, () => apiError(429, "rate_limited")));
    renderApp("/support/new");
    await userEvent.type(await screen.findByLabelText("Mavzu"), "a");
    await userEvent.type(screen.getByLabelText("Batafsil"), "b");
    await userEvent.click(screen.getByRole("button", { name: "Yuborish" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Juda ko‘p so‘rov");
  });

  it("shows the conversation, replies and closes", async () => {
    signIn();
    const answer = { id: "m2", author_kind: "staff" as const, author_name: "Ahrorjon", body: "Logni yuboring", attachments: [], created_at: "2026-11-02T09:00:00Z" };
    const change = { ...answer, id: "m3", author_kind: "event" as const, body: "status:waiting_for_user" };
    const open = ticket({ status: "waiting_for_user", messages: [...ticket().messages, answer, change] });
    server.use(
      http.get(`${API}/tickets/k1`, () => HttpResponse.json(open)),
      http.post(`${API}/tickets/k1/messages`, async ({ request }) =>
        HttpResponse.json({
          ...open,
          messages: [...open.messages, { ...answer, id: "m4", author_kind: "user", body: (await request.formData()).get("body") }],
        }),
      ),
      http.post(`${API}/tickets/k1/close`, () => HttpResponse.json({ ...open, status: "closed" })),
    );
    renderApp("/support/k1");
    expect(await screen.findByText("Logni yuboring")).toBeVisible();
    expect(screen.getByText(/Holat o‘zgardi: Sizdan javob kutilmoqda/)).toBeVisible();
    await userEvent.type(screen.getByLabelText("Xabar yozing"), "Mana");
    await userEvent.click(screen.getByRole("button", { name: "Yuborish" }));
    expect(await screen.findByText("Mana")).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Murojaatni yopish" }));
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Murojaatni yopish" }));
    expect(await screen.findByText(/Bu murojaat yopilgan/)).toBeVisible();
    expect(screen.queryByLabelText("Xabar yozing")).toBeNull();
  });
});

describe("login through the browser", () => {
  const address = "/auth/telegram?state=s1&id=5&first_name=Aziz&auth_date=1700000000&hash=abc";

  it("completes a login this tab started and returns to the page", async () => {
    sessionStorage.setItem("login", JSON.stringify({ state: "s1", from: "/links" }));
    server.use(
      http.post("/identity/v1/auth/telegram/widget", async ({ request }) => {
        expect(await request.json()).toEqual({ id: 5, first_name: "Aziz", auth_date: 1700000000, hash: "abc" });
        return HttpResponse.json(tokens());
      }),
      http.get(`${API}/links`, () => HttpResponse.json({ items: [] })),
    );
    const { router } = renderApp(address);
    await waitFor(() => expect(router.state.location.pathname).toBe("/links"));
    expect(useSession.getState().status).toBe("member");
  });

  it("refuses a login link prepared by someone else", async () => {
    const login = vi.fn(() => HttpResponse.json(tokens()));
    server.use(http.post("/identity/v1/auth/telegram/widget", login));
    renderApp(address);
    expect(await screen.findByText("Kirib bo‘lmadi")).toBeVisible();
    expect(login).not.toHaveBeenCalled();
  });
});

describe("pages from the API", () => {
  it("shows the profile and hides empty parts", async () => {
    server.use(
      http.get(`${API}/links`, () => HttpResponse.json({ items: [{ id: "l", title: "GitHub", url: "https://github.com/x", kind: "github", description: "" }] })),
      http.get(`${API}/profile`, () =>
        HttpResponse.json({
          full_name: "Ism Familiya", headline: "Backend", bio_html: "<p>Salom</p>", avatar_url: "", location: "", email: "", telegram_username: "someone", website: "",
          experiences: [{ id: "e", company: "Kompaniya", title: "Muhandis", location: "", url: "", started_on: "2022-01-01", ended_on: null, description: "" }],
          education: [], projects: [], skills: [{ id: "s", name: "Go", kind: "language", level: 4 }],
        }),
      ),
    );
    renderApp("/about");
    expect(await screen.findByRole("heading", { name: "Ism Familiya" })).toBeVisible();
    expect(screen.getByText(/hozirgacha/)).toBeVisible();
    expect(screen.getByRole("img", { name: "5 dan 4" })).toBeVisible();
    expect(screen.queryByRole("heading", { name: "Ta’lim" })).toBeNull();
    expect(await screen.findByRole("link", { name: "github.com/x" })).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("shows an honest empty home page and switches the language", async () => {
    server.use(
      http.get(`${API}/home`, () =>
        HttpResponse.json({ profile: { full_name: "", headline: "", avatar_url: "", location: "" }, featured: [], latest: [], projects: [], updates: [] }),
      ),
    );
    renderApp("/");
    expect(await screen.findByText("Hozircha maqola yo‘q")).toBeVisible();
    await userEvent.click(screen.getByRole("link", { name: "Sozlamalar" }));
    await userEvent.click(await screen.findByRole("button", { name: "English" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Settings" })).toBeVisible();
    expect(document.documentElement.lang).toBe("en");
  });
});
