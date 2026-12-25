import { useQueryClient } from "@tanstack/react-query";
import type { Language } from "@/api/types";
import { TelegramLogin } from "@/components/SignIn";
import { PageTitle, Section } from "@/components/ui";
import { ReadingSettings } from "@/features/reader/ReadingSettings";
import { useTitle } from "@/hooks/useTitle";
import { useI18n } from "@/i18n";
import { webApp } from "@/lib/telegram";
import { changeLanguage, signOut, useSession } from "@/stores/session";

const LANGUAGES: Record<Language, string> = { uz: "O‘zbekcha", en: "English" };

export function Settings() {
  const { t, language } = useI18n();
  useTitle(t("nav.settings"));
  const client = useQueryClient();
  const { user, status } = useSession();
  return (
    <div className="max-w-2xl">
      <PageTitle>{t("nav.settings")}</PageTitle>
      <h2 className="mb-3 text-xl font-semibold">{t("settings.language")}</h2>
      <div className="flex gap-2">
        {(Object.keys(LANGUAGES) as Language[]).map((code) => (
          <button key={code} lang={code} className="chip" aria-pressed={language === code} onClick={() => changeLanguage(code)}>
            {LANGUAGES[code]}
          </button>
        ))}
      </div>
      <Section title={t("settings.account")}>
        {user ? (
          <div className="flex flex-wrap items-center gap-4">
            {user.photo_url && <img src={user.photo_url} alt="" className="size-12 rounded-full" referrerPolicy="no-referrer" />}
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{user.display_name}</p>
              {user.telegram_username && <p className="text-muted">@{user.telegram_username}</p>}
            </div>
            {!webApp() && (
              <button
                className="button-quiet"
                // Nothing personal may stay in memory.
                onClick={() => void signOut().then(() => client.clear())}
              >
                {t("settings.signOut")}
              </button>
            )}
          </div>
        ) : status === "blocked" ? (
          <p className="text-danger">{t("error.account_blocked")}</p>
        ) : (
          <div className="space-y-5">
            <p>{t("settings.guest")}</p>
            <TelegramLogin />
          </div>
        )}
      </Section>
      <Section title={t("prefs.title")}>
        <ReadingSettings />
      </Section>
    </div>
  );
}
