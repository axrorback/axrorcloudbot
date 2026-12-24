import { useEffect, useSyncExternalStore } from "react";
import { webApp } from "@/lib/telegram";
import { usePreferences } from "@/stores/preferences";

const media = () => window.matchMedia("(prefers-color-scheme: dark)");

function subscribe(notify: () => void) {
  const query = media();
  query.addEventListener("change", notify);
  webApp()?.onEvent("themeChanged", notify);
  return () => {
    query.removeEventListener("change", notify);
    webApp()?.offEvent("themeChanged", notify);
  };
}

const systemTheme = () => webApp()?.colorScheme ?? (media().matches ? "dark" : "light");

export function useResolvedTheme(): "light" | "dark" {
  const chosen = usePreferences((state) => state.reading.theme);
  const system = useSyncExternalStore(subscribe, systemTheme);
  return chosen === "system" ? system : chosen;
}

/** Applies the chosen theme to the document and to Telegram's own header. */
export function useTheme() {
  const theme = useResolvedTheme();

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = theme;
    const page = getComputedStyle(root).getPropertyValue("--page").trim();
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", page);
    if (page) {
      webApp()?.setHeaderColor?.(page);
      webApp()?.setBackgroundColor?.(page);
    }
  }, [theme]);
}
