import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { LOGIN_KEY, TelegramLogin } from "@/components/SignIn";
import { Empty, Loading } from "@/components/ui";
import { errorText, useI18n } from "@/i18n";
import { ApiError } from "@/api/client";
import { signInWithWidget } from "@/stores/session";

/** Checks that this browser tab started the login and returns where to go next. */
function takeLogin(state: string | null): string | null {
  const stored = sessionStorage.getItem(LOGIN_KEY);
  sessionStorage.removeItem(LOGIN_KEY);
  try {
    const login = JSON.parse(stored ?? "null") as { state: string; from: string } | null;
    return login && login.state === state ? login.from : null;
  } catch {
    return null;
  }
}

/** Telegram's login button returns here with signed user data in the address. */
export function AuthTelegram() {
  const { t } = useI18n();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const client = useQueryClient();
  const [error, setError] = useState<unknown>(null);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return; // the login data works once
    started.current = true;
    const { state = null, ...data } = Object.fromEntries(params);
    const from = takeLogin(state);
    const login = from && data.hash ? signInWithWidget(data) : Promise.reject(new ApiError(400, "login", "Bad state"));
    login.then(() => {
      void client.invalidateQueries();
      void navigate(from!, { replace: true });
    }, setError);
  }, [params, navigate, client]);

  if (!error) return <Loading />;
  const blocked = error instanceof ApiError && error.code === "account_blocked";
  return (
    <Empty title={t("auth.failed")} hint={blocked ? errorText(error, t) : t("auth.failedHint")}>
      {!blocked && <TelegramLogin />}
    </Empty>
  );
}
