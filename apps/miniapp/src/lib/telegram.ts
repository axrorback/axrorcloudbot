/** The parts of Telegram's WebApp object that this application uses. */
interface WebApp {
  initData: string;
  colorScheme: "light" | "dark";
  ready(): void;
  expand(): void;
  setHeaderColor?(color: string): void;
  setBackgroundColor?(color: string): void;
  openLink(url: string): void;
  openTelegramLink(url: string): void;
  onEvent(event: "themeChanged", handler: () => void): void;
  offEvent(event: "themeChanged", handler: () => void): void;
  BackButton?: { show(): void; hide(): void; onClick(fn: () => void): void; offClick(fn: () => void): void };
}

declare global {
  interface Window {
    Telegram?: { WebApp?: WebApp };
  }
}

const SDK_URL = "https://telegram.org/js/telegram-web-app.js";

/** True when Telegram opened the page, also after a reload inside Telegram. */
function launchedByTelegram(): boolean {
  if (window.location.hash.includes("tgWebAppData=")) return true;
  try {
    return (sessionStorage.getItem("__telegram__initParams") ?? "").includes("tgWebAppData");
  } catch {
    return false;
  }
}

/** Loads Telegram's SDK, but only inside Telegram: a normal browser needs no third-party script. */
export async function loadTelegram(timeout = 6000): Promise<void> {
  if (window.Telegram?.WebApp || !launchedByTelegram()) return;
  await new Promise<void>((resolve) => {
    const script = document.createElement("script");
    script.src = SDK_URL;
    script.onload = script.onerror = () => resolve();
    setTimeout(resolve, timeout);
    document.head.append(script);
  });
  const app = webApp();
  app?.ready();
  app?.expand();
}

export function webApp(): WebApp | undefined {
  const app = window.Telegram?.WebApp;
  return app?.initData ? app : undefined;
}

/** Opens an external address. Inside Telegram links must go through the SDK. */
export function openExternal(url: string) {
  const app = webApp();
  if (!app) window.open(url, "_blank", "noopener,noreferrer");
  else if (/^https:\/\/t\.me\//.test(url)) app.openTelegramLink(url);
  else app.openLink(url);
}
