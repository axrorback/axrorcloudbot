import { request } from "./client";
import { API } from "./hooks";
import type { Media } from "./types";

export function uploadMedia(file: File, signal?: AbortSignal) {
  const form = new FormData();
  form.append("files", file);
  return request<Media>(`${API}/media`, { method: "POST", body: form, signal });
}
