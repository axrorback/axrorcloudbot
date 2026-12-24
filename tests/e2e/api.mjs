// Talks to a running stack the way the bot, the Mini App and the admin panel do.
import { createHmac } from "node:crypto";

export const env = {
  site: process.env.E2E_SITE_URL ?? "http://127.0.0.1:8080",
  admin: process.env.E2E_ADMIN_URL ?? "http://127.0.0.1:8081",
  telegram: process.env.E2E_TELEGRAM_URL ?? "http://127.0.0.1:8099",
  botToken: process.env.TELEGRAM_BOT_TOKEN,
  username: process.env.E2E_ADMIN_USERNAME ?? "e2e-admin",
  password: process.env.E2E_ADMIN_PASSWORD ?? "correct-horse-battery-e2e",
};

/** Launch data signed like Telegram signs it, so the real verification runs. */
export function initData(user, authDate = Math.floor(Date.now() / 1000)) {
  const fields = { auth_date: String(authDate), query_id: "AAE2E", user: JSON.stringify(user) };
  const text = Object.keys(fields).sort().map((key) => `${key}=${fields[key]}`).join("\n");
  const secret = createHmac("sha256", "WebAppData").update(env.botToken).digest();
  return new URLSearchParams({ ...fields, hash: createHmac("sha256", secret).update(text).digest("hex") }).toString();
}

export async function call(base, path, { method = "GET", token, json, form } = {}) {
  const response = await fetch(base + path, {
    method,
    headers: {
      "X-Requested-With": "platform",
      ...(token && { Authorization: `Bearer ${token}` }),
      ...(json && { "Content-Type": "application/json" }),
    },
    body: json ? JSON.stringify(json) : form,
  });
  const type = response.headers.get("content-type") ?? "";
  return { status: response.status, body: type.includes("json") ? await response.json() : await response.text() };
}

export async function must(...args) {
  const result = await call(...args);
  if (result.status >= 300) throw new Error(`${args[1]}: ${result.status} ${JSON.stringify(result.body)}`);
  return result.body;
}

export const signIn = async (user) =>
  (await must(env.site, "/identity/v1/auth/telegram/miniapp", { method: "POST", json: { init_data: initData(user) } })).access_token;

export const signInAdmin = async () =>
  (await must(env.admin, "/identity/v1/auth/admin/login", {
    method: "POST",
    json: { username: env.username, password: env.password },
  })).access_token;
