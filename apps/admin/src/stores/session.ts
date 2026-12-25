import { create } from "zustand";
import { ApiError, onTokenExpired, request, setAccessToken } from "@/api/client";
import type { Me, Permission, TokenResponse } from "@/api/types";

const AUTH = "/identity/v1/auth";
/** Remembers that a refresh cookie may exist, so the login page causes no failing request. */
const HINT = "admin-signed-in";

export const useSession = create<{ user: Me | null }>()(() => ({ user: null }));

const post = (path: string, body: unknown) =>
  request<TokenResponse>(AUTH + path, { method: "POST", body, auth: false });

function enter(tokens: TokenResponse) {
  setAccessToken(tokens.access_token);
  localStorage.setItem(HINT, "1");
  useSession.setState({ user: tokens.user });
}

function leave() {
  setAccessToken(null);
  localStorage.removeItem(HINT);
  useSession.setState({ user: null });
}

const refresh = () => post("/refresh", { client: "admin" });

export async function startSession() {
  onTokenExpired(async () => {
    try {
      const tokens = await refresh();
      // Roles can change at any time, so permissions follow every renewal.
      useSession.setState({ user: tokens.user });
      return tokens;
    } catch (error) {
      if (!(error instanceof ApiError && (error.status === 0 || error.status >= 500))) leave();
      return null;
    }
  });
  if (!localStorage.getItem(HINT)) return;
  await refresh().then(enter, leave);
}

export async function signIn(username: string, password: string) {
  enter(await post("/admin/login", { username, password }));
}

export async function signOut() {
  await request(`${AUTH}/logout`, { method: "POST", body: { client: "admin" }, auth: false }).catch(() => undefined);
  leave();
}

/** Hides what a person may not use. The server decides again on every request. */
export function useCan(): (permission: Permission) => boolean {
  const user = useSession((state) => state.user);
  return (permission) => !!user?.permissions.includes(permission);
}
