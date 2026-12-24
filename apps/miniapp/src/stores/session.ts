import { create } from "zustand";
import { ApiError, onTokenExpired, request, setAccessToken } from "@/api/client";
import type { Language, TokenResponse, User } from "@/api/types";
import { webApp } from "@/lib/telegram";
import { pullPreferences, syncPreferences, usePreferences } from "./preferences";

const AUTH = "/identity/v1/auth";
/** Remembers that a refresh cookie may exist, so guests do not cause failing requests. */
const HINT = "signed-in";

type Status = "loading" | "guest" | "member" | "blocked";

interface SessionState {
  status: Status;
  user: User | null;
}

export const useSession = create<SessionState>()(() => ({ status: "loading", user: null }));

let stopSync: (() => void) | undefined;

function enter(tokens: TokenResponse) {
  setAccessToken(tokens.access_token);
  localStorage.setItem(HINT, "1");
  useSession.setState({ status: "member", user: tokens.user });
  usePreferences.getState().setLanguage(tokens.user.language);
  stopSync?.();
  stopSync = syncPreferences();
  pullPreferences().catch(() => undefined);
}

function leave(status: Status = "guest") {
  setAccessToken(null);
  localStorage.removeItem(HINT);
  stopSync?.();
  stopSync = undefined;
  useSession.setState({ status, user: null });
}

const post = (path: string, body: unknown) =>
  request<TokenResponse>(AUTH + path, { method: "POST", body, auth: false });

const refresh = () => post("/refresh", { client: "miniapp" });

async function obtainTokens(): Promise<TokenResponse | null> {
  const initData = webApp()?.initData;
  // Inside Telegram the signed launch data says who is there now, which also
  // handles people who switch between Telegram accounts.
  if (initData) return post("/telegram/miniapp", { init_data: initData }).catch(() => refresh());
  return localStorage.getItem(HINT) ? refresh() : null;
}

export async function startSession(): Promise<void> {
  onTokenExpired(async () => {
    try {
      const tokens = await refresh().catch(() => obtainTokens());
      if (tokens) {
        useSession.setState({ user: tokens.user });
        return tokens;
      }
    } catch (error) {
      if (isBlocked(error)) {
        leave("blocked");
        return null;
      }
      if (error instanceof ApiError && error.status === 0) return null; // offline: keep the session
    }
    leave();
    return null;
  });
  try {
    const tokens = await obtainTokens();
    if (tokens) enter(tokens);
    else leave();
  } catch (error) {
    leave(isBlocked(error) ? "blocked" : "guest");
  }
}

const isBlocked = (error: unknown) => error instanceof ApiError && error.code === "account_blocked";

export async function signInWithWidget(data: Record<string, string>): Promise<void> {
  enter(await post("/telegram/widget", { ...data, id: Number(data.id), auth_date: Number(data.auth_date) }));
}

export async function signOut(): Promise<void> {
  await request(`${AUTH}/logout`, { method: "POST", body: { client: "miniapp" }, auth: false }).catch(() => undefined);
  leave();
}

export function changeLanguage(language: Language) {
  usePreferences.getState().setLanguage(language);
  if (useSession.getState().status === "member") {
    request("/identity/v1/me", { method: "PATCH", body: { language } }).catch(() => undefined);
  }
}
