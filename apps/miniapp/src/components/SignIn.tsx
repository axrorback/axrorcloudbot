import { useEffect, useRef } from "react";
import { useLocation } from "react-router";
import { useI18n } from "@/i18n";
import { config } from "@/lib/config";
import { ExternalLink } from "./ExternalLink";
import { Empty } from "./ui";

export const LOGIN_KEY = "login";

/** Telegram's official login button. Telegram sends the person back to /auth/telegram. */
export function TelegramLogin() {
  const box = useRef<HTMLDivElement>(null);
  const { language, t } = useI18n();
  const { pathname, search } = useLocation();
  const from = pathname + search;

  useEffect(() => {
    const element = box.current;
    if (!element || !config.bot_username) return;
    // The state ties the answer to this browser tab, so nobody can sign a visitor
    // in to someone else's account with a prepared link.
    const state = crypto.randomUUID();
    sessionStorage.setItem(LOGIN_KEY, JSON.stringify({ state, from }));
    const script = document.createElement("script");
    script.src = "https://telegram.org/js/telegram-widget.js?22";
    script.async = true;
    script.dataset.telegramLogin = config.bot_username;
    script.dataset.size = "large";
    script.dataset.radius = "8";
    script.dataset.lang = language;
    script.dataset.authUrl = `${window.location.origin}/auth/telegram?state=${state}`;
    element.replaceChildren(script);
    return () => element.replaceChildren();
  }, [language, from]);

  if (!config.bot_username) return null;
  return (
    <div className="flex flex-col items-center gap-3">
      <div ref={box} className="min-h-10" />
      <ExternalLink href={`https://t.me/${config.bot_username}`} className="text-link text-[15px]">
        {t("auth.inTelegram")}
      </ExternalLink>
    </div>
  );
}

export function SignInPrompt({ title, hint }: { title: string; hint: string }) {
  return (
    <Empty title={title} hint={hint}>
      <TelegramLogin />
    </Empty>
  );
}
