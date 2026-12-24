import { Bookmark, House, LifeBuoy, Newspaper, Settings, UserRound } from "lucide-react";
import { useEffect } from "react";
import { NavLink, Outlet, ScrollRestoration, useLocation, useNavigate } from "react-router";
import { useTheme } from "@/hooks/useTheme";
import { useI18n } from "@/i18n";
import { webApp } from "@/lib/telegram";
import { Toast } from "./ui";

const tabs = [
  { to: "/", label: "nav.home", icon: House },
  { to: "/articles", label: "nav.articles", icon: Newspaper },
  { to: "/library", label: "nav.library", icon: Bookmark },
  { to: "/support", label: "nav.support", icon: LifeBuoy },
  { to: "/about", label: "nav.about", icon: UserRound },
] as const;

function useTelegramBack() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    const button = webApp()?.BackButton;
    if (!button || pathname === "/") return;
    // A deep link from the bot has no earlier page to go back to.
    const back = () => void (window.history.state?.idx > 0 ? navigate(-1) : navigate("/"));
    button.onClick(back);
    button.show();
    return () => {
      button.offClick(back);
      button.hide();
    };
  }, [pathname, navigate]);
}

export function Layout() {
  const { t, language } = useI18n();
  useTheme();
  useTelegramBack();
  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  return (
    <>
      <a href="#main" className="button-primary fixed top-2 left-2 z-50 -translate-y-20 focus:translate-y-0">
        {t("nav.skip")}
      </a>
      <header className="no-print border-b border-line">
        <div className="mx-auto flex h-14 max-w-4xl items-center gap-1 px-4 sm:px-6">
          <NavLink to="/" className="mr-auto text-lg font-bold">
            Axror Cloud
          </NavLink>
          <nav aria-label={t("nav.main")} className="hidden items-center md:flex">
            {tabs.slice(1).map(({ to, label }) => (
              <NavLink
                key={to}
                to={to}
                className="flex h-14 items-center border-b-2 border-transparent px-3 text-[15px] text-muted hover:text-ink aria-[current=page]:border-accent aria-[current=page]:text-ink"
              >
                {t(label)}
              </NavLink>
            ))}
          </nav>
          <NavLink to="/settings" className="icon-button -mr-2 md:ml-2" aria-label={t("nav.settings")}>
            <Settings className="size-5" aria-hidden />
          </NavLink>
        </div>
      </header>
      <main id="main" tabIndex={-1} className="mx-auto max-w-4xl px-4 pt-7 pb-28 outline-none sm:px-6 md:pb-16">
        <Outlet />
      </main>
      <nav
        aria-label={t("nav.main")}
        className="no-print fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        <ul className="mx-auto flex max-w-lg">
          {tabs.map(({ to, label, icon: Icon }) => (
            <li key={to} className="min-w-0 flex-1">
              <NavLink
                to={to}
                end={to === "/"}
                className="flex h-15 flex-col items-center justify-center gap-1 text-[11px] text-muted aria-[current=page]:font-semibold aria-[current=page]:text-accent"
              >
                <Icon className="size-5.5" strokeWidth={1.8} aria-hidden />
                <span className="max-w-full truncate px-0.5">{t(label)}</span>
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
      <Toast />
      <ScrollRestoration />
    </>
  );
}
