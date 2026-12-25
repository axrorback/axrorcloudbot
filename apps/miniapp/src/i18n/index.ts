import { useCallback } from "react";
import { ApiError } from "@/api/client";
import type { Language } from "@/api/types";
import { usePreferences } from "@/stores/preferences";
import { messages, type MessageKey } from "./messages";

export type Translate = (key: MessageKey, values?: Record<string, string | number>) => string;

export function translate(language: Language, key: MessageKey, values: Record<string, string | number> = {}) {
  return messages[language][key].replace(/\{(\w+)\}/g, (match, name: string) => String(values[name] ?? match));
}

export function useI18n() {
  const language = usePreferences((state) => state.language);
  const t = useCallback<Translate>((key, values) => translate(language, key, values), [language]);
  return { t, language };
}

/** A message a person can act on. Server messages are English and meant for logs. */
export function errorText(error: unknown, t: Translate): string {
  const key = `error.${error instanceof ApiError ? error.code : "unknown"}` as MessageKey;
  return key in messages.uz ? t(key) : t("error.unknown");
}
