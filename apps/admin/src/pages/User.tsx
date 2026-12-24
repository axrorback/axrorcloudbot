import { useQuery } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Link, useParams } from "react-router";
import { request } from "@/api/client";
import { ID, useAction } from "@/api/hooks";
import { userActivityQuery, userQuery } from "@/api/queries";
import type { AdminUser, Role } from "@/api/types";
import { TicketBadge } from "@/components/badges";
import { Badge, Confirm, Dialog, Empty, Load, PageHead, Panel, SelectField, TextField } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { ROLES } from "@/lib/labels";
import { useCan, useSession } from "@/stores/session";

function Facts({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="space-y-2.5">
      {items.map(([name, value]) => (
        <div key={name} className="flex justify-between gap-4">
          <dt className="text-muted">{name}</dt>
          <dd className="min-w-0 text-right break-words">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function BlockDialog({ user, onClose }: { user: AdminUser; onClose: () => void }) {
  const [reason, setReason] = useState("");
  const block = useAction(() => request(`${ID}/admin/users/${user.id}/block`, { method: "POST", body: { reason } }), {
    refresh: ["user", "users", "dashboard"],
    done: "Foydalanuvchi bloklandi",
    onDone: onClose,
  });
  return (
    <Dialog title="Foydalanuvchini bloklash" onClose={onClose}>
      <p className="mb-4">{user.display_name} darhol tizimdan chiqariladi va qayta kira olmaydi.</p>
      <TextField label="Sabab" maxLength={255} value={reason} onChange={setReason} hint="Faqat jamoa ko‘radi." />
      <div className="mt-5 flex justify-end">
        <button className="button-danger" disabled={block.isPending} onClick={() => block.mutate(undefined)}>
          Bloklash
        </button>
      </div>
    </Dialog>
  );
}

function CredentialsDialog({ user, onClose }: { user: AdminUser; onClose: () => void }) {
  const [username, setUsername] = useState(user.username ?? "");
  const [password, setPassword] = useState("");
  const save = useAction(() => request(`${ID}/admin/users/${user.id}/credentials`, { method: "POST", body: { username, password } }), {
    refresh: ["user"],
    done: "Kirish ma’lumoti saqlandi",
    onDone: onClose,
  });
  return (
    <Dialog title="Login va parol" onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          save.mutate(undefined);
        }}
      >
        <TextField label="Login" required pattern="[A-Za-z0-9_.\-]{3,64}" autoComplete="off" value={username} onChange={setUsername} />
        <TextField label="Yangi parol" type="password" required minLength={12} autoComplete="new-password" value={password} onChange={setPassword} hint="Kamida 12 belgi. Eski sessiyalar yopiladi." />
        <div className="flex justify-end">
          <button className="button-primary" disabled={save.isPending}>
            Saqlash
          </button>
        </div>
      </form>
    </Dialog>
  );
}

const RANK: Record<Role, number> = { user: 0, support_manager: 1, editor: 1, admin: 2, super_admin: 3 };

function Access({ user }: { user: AdminUser }) {
  const can = useCan();
  const me = useSession((state) => state.user)!;
  const [dialog, setDialog] = useState<"block" | "credentials" | null>(null);
  const [role, setRole] = useState(user.role);
  const saveRole = useAction((next: Role) => request(`${ID}/admin/users/${user.id}/role`, { method: "PATCH", body: { role: next } }), {
    refresh: ["user", "users", "staff"],
    done: "Rol o‘zgartirildi",
  });
  const unblock = useAction(() => request(`${ID}/admin/users/${user.id}/unblock`, { method: "POST", body: {} }), {
    refresh: ["user", "users", "dashboard"],
    done: "Blokdan chiqarildi",
  });
  // Same rule as the server: nobody manages an equal, except super admins.
  const above = me.id !== user.id && (me.role === "super_admin" || RANK[me.role] > RANK[user.role]);
  if (!above || !(can("users.block") || can("users.role"))) return null;
  const roles = Object.fromEntries(Object.entries(ROLES).filter(([key]) => me.role === "super_admin" || RANK[key as Role] < RANK[me.role]));
  return (
    <Panel title="Ruxsatlar">
      <div className="space-y-4">
        {can("users.role") && (
          <div className="flex items-end gap-2">
            <SelectField label="Rol" className="flex-1" value={role} options={roles} onChange={setRole} />
            <Confirm label="Rolni saqlash" question={`${user.display_name} endi “${ROLES[role]}” bo‘ladi.`} disabled={role === user.role || saveRole.isPending} onConfirm={() => saveRole.mutate(role)} />
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          {can("users.role") && user.role !== "user" && (
            <button className="button-quiet" onClick={() => setDialog("credentials")}>
              Login va parol
            </button>
          )}
          {can("users.block") &&
            (user.status === "blocked" ? (
              <button className="button-quiet" disabled={unblock.isPending} onClick={() => unblock.mutate(undefined)}>
                Blokdan chiqarish
              </button>
            ) : (
              <button className="button-quiet text-danger" onClick={() => setDialog("block")}>
                Bloklash
              </button>
            ))}
        </div>
      </div>
      {dialog === "block" && <BlockDialog user={user} onClose={() => setDialog(null)} />}
      {dialog === "credentials" && <CredentialsDialog user={user} onClose={() => setDialog(null)} />}
    </Panel>
  );
}

export function User() {
  const { id = "" } = useParams();
  const can = useCan();
  const query = useQuery(userQuery(id));
  const activity = useQuery(userActivityQuery(id));
  return (
    <>
      <Link to="/users" className="mb-3 inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden /> Foydalanuvchilar
      </Link>
      <Load query={query}>
        {(user) => (
          <>
            <PageHead
              title={user.display_name}
              note={
                <span className="flex flex-wrap items-center gap-2">
                  {ROLES[user.role]}
                  {user.status === "blocked" && <Badge tone="danger">Bloklangan</Badge>}
                  {user.blocked_reason && <span>Sabab: {user.blocked_reason}</span>}
                </span>
              }
            />
            <div className="grid items-start gap-5 lg:grid-cols-2">
              <Panel title="Telegram va hisob">
                <Facts
                  items={[
                    ["Telegram ID", user.telegram_id ?? "Ulanmagan"],
                    ["Username", user.telegram_username ? `@${user.telegram_username}` : "—"],
                    ["Telegram tili", user.telegram_language || "—"],
                    ["Premium", user.is_premium ? "Ha" : "Yo‘q"],
                    ["Bot xabar yubora oladi", user.can_receive_messages ? "Ha" : "Yo‘q"],
                    ["Qo‘shilgan", formatDateTime(user.date_joined)],
                    ["So‘nggi faollik", formatDateTime(user.last_activity)],
                    ...(user.username ? [["Panel logini", user.username] as [string, ReactNode]] : []),
                  ]}
                />
              </Panel>
              <Access key={user.role + user.status} user={user} />
              <Load query={activity}>
                {(data) => (
                  <>
                    <Panel title={`Murojaatlar (${data.ticket_count})`}>
                      {data.tickets.length === 0 ? (
                        <Empty>Murojaat yubormagan.</Empty>
                      ) : (
                        <ul className="space-y-3">
                          {data.tickets.map((ticket) => (
                            <li key={ticket.id} className="flex items-start justify-between gap-3">
                              <span className="min-w-0">
                                {can("tickets.view") ? (
                                  <Link to={`/tickets/${ticket.id}`} className="block truncate font-medium hover:text-accent">
                                    {ticket.subject}
                                  </Link>
                                ) : (
                                  ticket.subject
                                )}
                                <span className="text-sm text-muted">
                                  {ticket.number}, {formatDateTime(ticket.created_at)}
                                </span>
                              </span>
                              <TicketBadge status={ticket.status} />
                            </li>
                          ))}
                        </ul>
                      )}
                    </Panel>
                    <Panel title={`O‘qigan maqolalari (${data.reading_count})`}>
                      <p className="mb-3 text-sm text-muted">
                        Oxirigacha o‘qigan: {data.completed_count}. Saqlab qo‘ygan: {data.bookmark_count}.
                      </p>
                      {data.reading.length === 0 ? (
                        <Empty>Hali maqola o‘qimagan.</Empty>
                      ) : (
                        <ul className="space-y-2.5">
                          {data.reading.map((item) => (
                            <li key={item.article.id} className="flex justify-between gap-3">
                              <span className="min-w-0 truncate">{item.article.title}</span>
                              <span className="shrink-0 text-muted tabular-nums">{item.progress}%</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </Panel>
                  </>
                )}
              </Load>
            </div>
          </>
        )}
      </Load>
    </>
  );
}
