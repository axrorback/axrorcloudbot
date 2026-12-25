import {
  Activity,
  FileText,
  FolderTree,
  Image,
  LayoutDashboard,
  LifeBuoy,
  Link2,
  LogOut,
  Menu,
  Newspaper,
  ScrollText,
  Settings,
  ShieldCheck,
  UserCog,
  UserRound,
  Users,
  X,
} from "lucide-react";
import { useState } from "react";
import { Navigate, NavLink, Outlet, useLocation } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import type { Permission } from "@/api/types";
import { ROLES } from "@/lib/labels";
import { signOut, useCan, useSession } from "@/stores/session";
import { Empty, Toast } from "./ui";

const GROUPS: { label?: string; items: { to: string; label: string; icon: typeof Users; any: Permission[] }[] }[] = [
  { items: [{ to: "/", label: "Umumiy ko‘rinish", icon: LayoutDashboard, any: ["dashboard.view"] }] },
  {
    label: "Kontent",
    items: [
      { to: "/articles", label: "Maqolalar", icon: Newspaper, any: ["articles.write"] },
      { to: "/taxonomy", label: "Bo‘lim va teglar", icon: FolderTree, any: ["taxonomy.manage"] },
      { to: "/media", label: "Fayllar", icon: Image, any: ["articles.write", "content.manage"] },
      { to: "/profile", label: "Profil", icon: FileText, any: ["content.manage"] },
      { to: "/links", label: "Havolalar", icon: Link2, any: ["content.manage"] },
    ],
  },
  {
    label: "Odamlar",
    items: [
      { to: "/tickets", label: "Murojaatlar", icon: LifeBuoy, any: ["tickets.view"] },
      { to: "/users", label: "Foydalanuvchilar", icon: Users, any: ["users.view"] },
      { to: "/staff", label: "Jamoa", icon: UserCog, any: ["users.role"] },
    ],
  },
  {
    label: "Tizim",
    items: [
      { to: "/system", label: "Tizim holati", icon: Activity, any: ["system.view"] },
      { to: "/logs", label: "Harakatlar jurnali", icon: ScrollText, any: ["logs.view"] },
      { to: "/settings", label: "Kontent himoyasi", icon: ShieldCheck, any: ["settings.manage"] },
    ],
  },
];

function Sidebar({ onNavigate }: { onNavigate: () => void }) {
  const user = useSession((state) => state.user)!;
  const can = useCan();
  const client = useQueryClient();
  return (
    <div className="flex h-full flex-col overflow-y-auto px-3 py-4">
      <p className="px-3 pb-4 text-lg font-bold">Axror Cloud</p>
      <nav aria-label="Asosiy menyu" className="flex-1 space-y-5">
        {GROUPS.map(({ label, items }) => {
          const visible = items.filter((item) => item.any.some(can));
          if (visible.length === 0) return null;
          return (
            <div key={label ?? "main"}>
              {label && <p className="px-3 pb-1.5 text-[13px] text-muted">{label}</p>}
              <ul className="space-y-0.5">
                {visible.map(({ to, label, icon: Icon }) => (
                  <li key={to}>
                    <NavLink
                      to={to}
                      end={to === "/"}
                      onClick={onNavigate}
                      className="flex min-h-9 items-center gap-3 rounded-md px-3 hover:bg-tint aria-[current=page]:bg-tint aria-[current=page]:font-semibold aria-[current=page]:text-accent"
                    >
                      <Icon className="size-4.5 shrink-0" strokeWidth={1.8} aria-hidden />
                      {label}
                    </NavLink>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </nav>
      <div className="mt-6 border-t border-line pt-3">
        <NavLink to="/account" onClick={onNavigate} className="flex items-center gap-3 rounded-md px-3 py-2 hover:bg-tint aria-[current=page]:bg-tint">
          <UserRound className="size-4.5 shrink-0" strokeWidth={1.8} aria-hidden />
          <span className="min-w-0 flex-1">
            <span className="block truncate font-medium">{user.display_name}</span>
            <span className="block truncate text-[13px] text-muted">{ROLES[user.role]}</span>
          </span>
          <Settings className="size-4 text-muted" aria-hidden />
        </NavLink>
        <button
          className="mt-0.5 flex min-h-9 w-full items-center gap-3 rounded-md px-3 hover:bg-tint"
          onClick={() => void signOut().then(() => client.clear())}
        >
          <LogOut className="size-4.5" strokeWidth={1.8} aria-hidden />
          Chiqish
        </button>
      </div>
    </div>
  );
}

export function Layout() {
  const user = useSession((state) => state.user);
  const location = useLocation();
  const [open, setOpen] = useState(false);
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  return (
    <div className="lg:pl-60">
      <a href="#main" className="button-primary fixed top-2 left-2 z-50 -translate-y-20 focus:translate-y-0">
        Asosiy qismga o‘tish
      </a>
      <header className="sticky top-0 z-20 flex h-13 items-center gap-2 border-b border-line bg-surface px-3 lg:hidden">
        <button className="icon-button" aria-label={open ? "Menyuni yopish" : "Menyuni ochish"} aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? <X className="size-5" aria-hidden /> : <Menu className="size-5" aria-hidden />}
        </button>
        <span className="font-bold">Axror Cloud</span>
      </header>
      {open && <div className="fixed inset-0 z-20 bg-black/40 lg:hidden" onClick={() => setOpen(false)} />}
      <aside className={`fixed inset-y-0 left-0 z-30 w-60 border-r border-line bg-surface ${open ? "" : "hidden"} lg:block`}>
        <Sidebar onNavigate={() => setOpen(false)} />
      </aside>
      <main id="main" tabIndex={-1} className="mx-auto max-w-7xl p-4 pb-16 outline-none sm:p-7">
        <Outlet />
      </main>
      <Toast />
    </div>
  );
}

/** A page is reachable by address too, so the permission is checked here as well. */
export function Allowed({ any, children }: { any: Permission[]; children: React.ReactNode }) {
  const can = useCan();
  return any.some(can) ? children : <Empty>Bu sahifani ko‘rishga ruxsatingiz yo‘q.</Empty>;
}
