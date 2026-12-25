import { create } from "zustand";
import { persist } from "zustand/middleware";
import { request } from "@/api/client";
import type { Language, ReadingPreferences } from "@/api/types";
import { contrast, MIN_CONTRAST } from "@/lib/color";

export const DEFAULTS: ReadingPreferences = {
  theme: "system",
  font_family: "serif",
  font_size: 18,
  line_height: 1.7,
  paragraph_spacing: 1.2,
  content_width: 68,
  text_align: "left",
  background_color: null,
  text_color: null,
  accent_color: null,
};

interface PreferencesState {
  language: Language;
  reading: ReadingPreferences;
  /** When the reading settings last changed here. 0 means never. */
  changedAt: number;
  setLanguage(language: Language): void;
  update(change: Partial<ReadingPreferences>): void;
  reset(): void;
}

const guessLanguage = (): Language => (navigator.language.toLowerCase().startsWith("en") ? "en" : "uz");

export const usePreferences = create<PreferencesState>()(
  persist(
    (set) => ({
      language: guessLanguage(),
      reading: DEFAULTS,
      changedAt: 0,
      setLanguage: (language) => set({ language }),
      update: (change) => set((state) => ({ reading: { ...state.reading, ...change }, changedAt: Date.now() })),
      reset: () => set({ reading: DEFAULTS, changedAt: Date.now() }),
    }),
    { name: "preferences", version: 1 },
  ),
);

/** Unreadable color pairs are neither applied nor saved. */
export function readableColors({ background_color, text_color }: ReadingPreferences): boolean {
  return !background_color || !text_color || contrast(background_color, text_color) >= MIN_CONTRAST;
}

interface Stored {
  preferences: ReadingPreferences | null;
  updated_at: string | null;
}

const PATH = "/identity/v1/me/preferences";

/** Merges the account's settings with this device's: the newer ones win. */
export async function pullPreferences(): Promise<void> {
  const remote = await request<Stored>(PATH);
  const { changedAt, reading } = usePreferences.getState();
  const remoteAt = remote.updated_at ? Date.parse(remote.updated_at) : 0;
  if (remote.preferences && remoteAt >= changedAt) {
    usePreferences.setState({ reading: remote.preferences, changedAt: remoteAt });
  } else if (changedAt > 0) {
    await pushPreferences(reading);
  }
}

async function pushPreferences(reading: ReadingPreferences): Promise<void> {
  if (!readableColors(reading)) return;
  const stored = await request<Stored>(PATH, { method: "PUT", body: reading });
  if (stored.updated_at && usePreferences.getState().reading === reading) {
    usePreferences.setState({ changedAt: Date.parse(stored.updated_at) });
  }
}

/** Saves changes to the account while someone is signed in. Returns a stop function. */
export function syncPreferences(delay = 800): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const unsubscribe = usePreferences.subscribe((state, before) => {
    if (state.reading === before.reading) return;
    clearTimeout(timer);
    timer = setTimeout(() => {
      // Losing one save is harmless: the device keeps it and the next sign-in retries.
      pushPreferences(state.reading).catch(() => undefined);
    }, delay);
  });
  return () => {
    clearTimeout(timer);
    unsubscribe();
  };
}
