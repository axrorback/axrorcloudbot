import { create } from "zustand";
import { persist } from "zustand/middleware";

export type Theme = "light" | "dark" | "system";

export const useTheme = create<{ theme: Theme; setTheme(theme: Theme): void }>()(
  persist((set) => ({ theme: "system", setTheme: (theme) => set({ theme }) }), { name: "admin-theme" }),
);

/** Keeps the document in the chosen theme, following the system when asked to. */
export function applyTheme() {
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  const apply = () => {
    const { theme } = useTheme.getState();
    document.documentElement.dataset.theme = theme === "system" ? (media.matches ? "dark" : "light") : theme;
  };
  apply();
  media.addEventListener("change", apply);
  useTheme.subscribe(apply);
}
