import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { request } from "@/api/client";
import { ID, useAction } from "@/api/hooks";
import { sessionsQuery } from "@/api/queries";
import { Badge, Confirm, Load, PageHead, Panel, TextField } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { ROLES } from "@/lib/labels";
import { useSession } from "@/stores/session";
import { useTheme, type Theme } from "@/stores/theme";

const THEMES: Record<Theme, string> = { light: "Yorug‘", dark: "Qorong‘i", system: "Tizim" };

/** "Chrome, Linux" out of a long browser signature. */
export function browserName(agent: string) {
  const browser = /Edg\//.test(agent) ? "Edge" : /OPR\//.test(agent) ? "Opera" : /Firefox\//.test(agent) ? "Firefox" : /Chrome\//.test(agent) ? "Chrome" : /Safari\//.test(agent) ? "Safari" : "Noma’lum brauzer";
  const system = /iPhone|iPad/.test(agent) ? "iOS" : /Android/.test(agent) ? "Android" : /Mac OS/.test(agent) ? "macOS" : /Windows/.test(agent) ? "Windows" : /Linux/.test(agent) ? "Linux" : "";
  return [browser, system].filter(Boolean).join(", ");
}

function Password() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [repeat, setRepeat] = useState("");
  const save = useAction(
    () => request<void>(`${ID}/me/password`, { method: "POST", body: { current_password: current, new_password: next } }),
    {
      refresh: ["sessions"],
      done: "Parol o‘zgartirildi",
      onDone: () => {
        setCurrent("");
        setNext("");
        setRepeat("");
      },
    },
  );
  const differs = repeat !== "" && repeat !== next;
  return (
    <form
      className="max-w-sm space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate(undefined);
      }}
    >
      <TextField label="Hozirgi parol" type="password" required autoComplete="current-password" value={current} onChange={setCurrent} />
      <TextField label="Yangi parol" type="password" required minLength={12} autoComplete="new-password" value={next} onChange={setNext} hint="Kamida 12 belgi." />
      <TextField label="Yangi parol, yana bir marta" type="password" required autoComplete="new-password" value={repeat} onChange={setRepeat} hint={differs ? "Parollar mos kelmadi." : undefined} />
      <button className="button-primary" disabled={!current || !next || next !== repeat || save.isPending}>
        Parolni o‘zgartirish
      </button>
    </form>
  );
}

function Sessions() {
  const query = useQuery(sessionsQuery);
  const end = useAction((id: string) => request<void>(`${ID}/me/sessions/${id}`, { method: "DELETE" }), { refresh: ["sessions"], done: "Sessiya yopildi" });
  return (
    <Load query={query}>
      {(data) => (
        <ul className="divide-y divide-line">
          {data.items.map((session) => (
            <li key={session.id} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
              <div>
                <p className="flex flex-wrap items-center gap-2">
                  {browserName(session.user_agent)}
                  {session.client === "miniapp" && <Badge tone="muted">Mini App</Badge>}
                  {session.current && <Badge tone="accent">Shu qurilma</Badge>}
                </p>
                <p className="text-sm text-muted">{[session.ip, formatDateTime(session.rotated_at ?? session.created_at)].filter(Boolean).join(", ")}</p>
              </div>
              {!session.current && <Confirm label="Yopish" question="Bu qurilma tizimdan chiqariladi." onConfirm={() => end.mutate(session.id)} />}
            </li>
          ))}
        </ul>
      )}
    </Load>
  );
}

export function Account() {
  const user = useSession((state) => state.user)!;
  const { theme, setTheme } = useTheme();
  return (
    <div className="max-w-2xl space-y-5">
      <PageHead title={user.display_name} note={`${user.username ?? ""}, ${ROLES[user.role]}`} />
      <Panel title="Mavzu">
        <div className="flex gap-1">
          {(Object.keys(THEMES) as Theme[]).map((value) => (
            <button key={value} aria-pressed={theme === value} className="button-quiet aria-pressed:border-accent aria-pressed:bg-tint" onClick={() => setTheme(value)}>
              {THEMES[value]}
            </button>
          ))}
        </div>
      </Panel>
      <Panel title="Parol">
        <Password />
      </Panel>
      <Panel title="Ochiq sessiyalar">
        <Sessions />
      </Panel>
    </div>
  );
}
