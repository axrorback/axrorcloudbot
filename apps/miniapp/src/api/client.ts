import type { TokenResponse } from "./types";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly fields: Record<string, string> = {},
    readonly retryAfter = 0,
  ) {
    super(message);
  }
}

// The access token lives in memory only: a script that reads localStorage finds nothing.
let accessToken: string | null = null;
let recover: (() => Promise<TokenResponse | null>) | null = null;
let recovering: Promise<TokenResponse | null> | null = null;

export function setAccessToken(token: string | null) {
  accessToken = token;
}

/** Registers how to get a new access token when the current one stops working. */
export function onTokenExpired(handler: typeof recover) {
  recover = handler;
}

function renew() {
  // Requests that fail together share one renewal, because refresh tokens rotate.
  recovering ??= (recover?.() ?? Promise.resolve(null)).finally(() => {
    recovering = null;
  });
  return recovering;
}

interface Options {
  method?: string;
  body?: unknown;
  signal?: AbortSignal;
  auth?: boolean;
}

export async function send(path: string, options: Options = {}): Promise<Response> {
  const { method = "GET", body, signal, auth = true } = options;
  const attempt = () => {
    const headers: Record<string, string> = { "X-Requested-With": "platform" };
    if (auth && accessToken) headers.Authorization = `Bearer ${accessToken}`;
    if (body !== undefined && !(body instanceof FormData)) headers["Content-Type"] = "application/json";
    return fetch(path, {
      method,
      headers,
      signal,
      credentials: "same-origin",
      body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body),
    });
  };

  let response: Response;
  try {
    response = await attempt();
    if (response.status === 401 && auth && accessToken) {
      setAccessToken((await renew())?.access_token ?? null);
      response = await attempt();
    }
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new ApiError(0, "network", "Network error");
  }
  if (!response.ok) throw await toError(response);
  return response;
}

export async function request<T>(path: string, options?: Options): Promise<T> {
  const response = await send(path, options);
  return (response.status === 204 ? undefined : await response.json()) as T;
}

async function toError(response: Response): Promise<ApiError> {
  const retryAfter = Number(response.headers.get("Retry-After")) || 0;
  try {
    const { error } = await response.json();
    return new ApiError(response.status, error.code, error.message, error.fields, retryAfter);
  } catch {
    return new ApiError(response.status, "unknown", response.statusText, {}, retryAfter);
  }
}

export function query(params: Record<string, string | number | boolean | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "" && value !== false) search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : "";
}
