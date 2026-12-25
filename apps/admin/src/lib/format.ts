import { ApiError } from "@/api/client";
import { ERRORS } from "./labels";

const MONTHS = ["yan", "fev", "mar", "apr", "may", "iyn", "iyl", "avg", "sen", "okt", "noy", "dek"];
const pad = (value: number) => String(value).padStart(2, "0");

export function formatDay(iso: string) {
  const date = new Date(iso.length === 10 ? `${iso}T00:00:00` : iso);
  return `${date.getDate()}-${MONTHS[date.getMonth()]}`;
}

export function formatDate(iso: string | null, empty = "—") {
  if (!iso) return empty;
  return `${formatDay(iso)}, ${new Date(iso).getFullYear()}`;
}

export function formatDateTime(iso: string | null, empty = "—") {
  if (!iso) return empty;
  const date = new Date(iso);
  return `${formatDate(iso)}, ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export const formatNumber = (value: number) => String(value).replace(/\B(?=(\d{3})+$)/g, "\u00a0");

export function formatSize(bytes: number) {
  const units = ["B", "KB", "MB", "GB", "TB"];
  let index = 0;
  while (bytes >= 1024 && index < units.length - 1) {
    bytes /= 1024;
    index++;
  }
  return `${index && bytes < 100 ? bytes.toFixed(1) : Math.round(bytes)} ${units[index]}`;
}

export function formatDuration(seconds: number) {
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return days ? `${days} kun ${hours} soat` : hours ? `${hours} soat ${minutes} daqiqa` : `${minutes} daqiqa`;
}

/** What went wrong, in words. Validation messages name the fields the server refused. */
export function errorText(error: unknown): string {
  if (!(error instanceof ApiError)) return "Kutilmagan xato yuz berdi.";
  const fields = Object.entries(error.fields ?? {});
  if (fields.length) return fields.map(([name, message]) => `${name}: ${message}`).join("; ");
  return ERRORS[error.code] ?? error.message;
}

/** Value for <input type="datetime-local"> in the browser's own time zone. */
export function toLocalInput(iso: string | null) {
  if (!iso) return "";
  const date = new Date(iso);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
