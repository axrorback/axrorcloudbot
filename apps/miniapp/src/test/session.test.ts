import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, it } from "vitest";
import { ApiError, request } from "@/api/client";
import { DEFAULTS, usePreferences } from "@/stores/preferences";
import { signOut, startSession, useSession } from "@/stores/session";
import { apiError, server, tokens } from "./server";

const AUTH = "/identity/v1/auth";

function openInTelegram() {
  window.Telegram = {
    WebApp: { initData: "query_id=1&hash=x", colorScheme: "dark", ready() {}, expand() {}, openLink() {}, openTelegramLink() {}, onEvent() {}, offEvent() {} },
  };
}

describe("session", () => {
  beforeEach(() => localStorage.clear());

  it("keeps a visitor without a session as guest and makes no request", async () => {
    await startSession(); // an unexpected request would fail the test
    expect(useSession.getState().status).toBe("guest");
  });

  it("signs in with Telegram launch data and keeps the token out of storage", async () => {
    openInTelegram();
    server.use(
      http.post(`${AUTH}/telegram/miniapp`, async ({ request }) => {
        expect(await request.json()).toEqual({ init_data: "query_id=1&hash=x" });
        return HttpResponse.json(tokens("secret-token"));
      }),
    );
    await startSession();
    expect(useSession.getState().user?.first_name).toBe("Aziz");
    expect(JSON.stringify({ ...localStorage, ...sessionStorage })).not.toContain("secret-token");
  });

  it("shows a blocked account as blocked", async () => {
    openInTelegram();
    server.use(
      http.post(`${AUTH}/telegram/miniapp`, () => apiError(403, "account_blocked")),
      http.post(`${AUTH}/refresh`, () => apiError(403, "account_blocked")),
    );
    await startSession();
    expect(useSession.getState().status).toBe("blocked");
  });

  it("renews an expired token once for several failing requests", async () => {
    localStorage.setItem("signed-in", "1");
    let renewals = 0;
    server.use(
      http.post(`${AUTH}/refresh`, () => HttpResponse.json(tokens(`token-${++renewals}`))),
      http.get("/api/v1/me/bookmarks", ({ request }) =>
        request.headers.get("Authorization") === "Bearer token-2"
          ? HttpResponse.json({ ok: true })
          : apiError(401, "token_expired"),
      ),
    );
    await startSession();
    const answers = await Promise.all([request("/api/v1/me/bookmarks"), request("/api/v1/me/bookmarks")]);
    expect(answers).toEqual([{ ok: true }, { ok: true }]);
    expect(renewals).toBe(2); // one at the start, one shared renewal
  });

  it("becomes a guest when the session cannot be renewed", async () => {
    localStorage.setItem("signed-in", "1");
    let calls = 0;
    server.use(
      http.post(`${AUTH}/refresh`, () => (calls++ ? apiError(401, "token_revoked") : HttpResponse.json(tokens()))),
      http.get("/api/v1/tickets", () => apiError(401, "token_revoked")),
    );
    await startSession();
    await expect(request("/api/v1/tickets")).rejects.toBeInstanceOf(ApiError);
    expect(useSession.getState().status).toBe("guest");
    expect(localStorage.getItem("signed-in")).toBeNull();
  });

  it("signs out locally even when the server is unreachable", async () => {
    server.use(http.post(`${AUTH}/logout`, () => HttpResponse.error()));
    useSession.setState({ status: "member", user: tokens().user });
    await signOut();
    expect(useSession.getState()).toEqual({ status: "guest", user: null });
  });

  it.each([
    ["the account when it is newer", "2026-11-02T10:00:00Z", 22],
    ["this device when it is newer", "2026-11-02T08:00:00Z", 16],
  ])("takes reading settings from %s", async (_name, updated_at, expected) => {
    localStorage.setItem("signed-in", "1");
    usePreferences.setState({ reading: { ...DEFAULTS, font_size: 16 }, changedAt: Date.parse("2026-11-02T09:00:00Z") });
    let saved: unknown;
    server.use(
      http.post(`${AUTH}/refresh`, () => HttpResponse.json(tokens())),
      http.get("/identity/v1/me/preferences", () =>
        HttpResponse.json({ preferences: { ...DEFAULTS, font_size: 22 }, updated_at }),
      ),
      http.put("/identity/v1/me/preferences", async ({ request }) => {
        saved = await request.json();
        return HttpResponse.json({ preferences: saved, updated_at: "2026-11-02T11:00:00Z" });
      }),
    );
    await startSession();
    await expect.poll(() => usePreferences.getState().changedAt).not.toBe(Date.parse("2026-11-02T09:00:00Z"));
    expect(usePreferences.getState().reading.font_size).toBe(expected);
    expect(!!saved).toBe(expected === 16);
  });
});
