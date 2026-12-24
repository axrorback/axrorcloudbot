import { useQuery } from "@tanstack/react-query";
import { Check as Tick } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { request } from "@/api/client";
import { ID, useAction } from "@/api/hooks";
import { rolesQuery, staffQuery } from "@/api/queries";
import type { Permission, Role } from "@/api/types";
import { Dialog, Load, PageHead, SelectField, TextField } from "@/components/ui";
import { PERMISSIONS, ROLES } from "@/lib/labels";
import { useSession } from "@/stores/session";

function CreateDialog({ onClose }: { onClose: () => void }) {
  const isSuper = useSession((state) => state.user?.role === "super_admin");
  const [form, setForm] = useState({ first_name: "", last_name: "", username: "", password: "", role: "support_manager" as Role });
  const set = (part: Partial<typeof form>) => setForm({ ...form, ...part });
  const create = useAction(() => request(`${ID}/admin/staff`, { method: "POST", body: form }), {
    refresh: ["staff", "users"],
    done: "Xodim qo‘shildi",
    onDone: onClose,
  });
  const { support_manager, editor, admin, super_admin } = ROLES;
  const lower = { support_manager, editor };
  return (
    <Dialog title="Yangi xodim" onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          create.mutate(undefined);
        }}
      >
        <TextField label="Ism" required maxLength={128} value={form.first_name} onChange={(first_name) => set({ first_name })} />
        <TextField label="Familiya" maxLength={128} value={form.last_name} onChange={(last_name) => set({ last_name })} />
        <SelectField<Role> label="Rol" value={form.role} options={isSuper ? { ...lower, admin, super_admin } : lower} onChange={(role) => set({ role })} />
        <TextField label="Login" required pattern="[A-Za-z0-9_.\-]{3,64}" autoComplete="off" value={form.username} onChange={(username) => set({ username })} />
        <TextField label="Parol" type="password" required minLength={12} autoComplete="new-password" value={form.password} onChange={(password) => set({ password })} hint="Kamida 12 belgi. Xodimga xavfsiz yo‘l bilan yetkazing." />
        <div className="flex justify-end">
          <button className="button-primary" disabled={create.isPending}>
            Qo‘shish
          </button>
        </div>
      </form>
    </Dialog>
  );
}

export function Staff() {
  const staff = useQuery(staffQuery);
  const roles = useQuery(rolesQuery);
  const [creating, setCreating] = useState(false);
  return (
    <>
      <PageHead title="Jamoa" note="Boshqaruv paneliga kira oladigan odamlar.">
        <button className="button-primary" onClick={() => setCreating(true)}>
          Xodim qo‘shish
        </button>
      </PageHead>
      <Load query={staff}>
        {(people) => (
          <ul className="panel mb-7 divide-y divide-line">
            {people.map((person) => (
              <li key={person.id} className="flex justify-between gap-4 px-5 py-3">
                <Link to={`/users/${person.id}`} className="font-medium hover:text-accent">
                  {person.display_name}
                </Link>
                <span className="text-muted">{ROLES[person.role]}</span>
              </li>
            ))}
          </ul>
        )}
      </Load>
      <h2 className="mb-3 text-lg font-semibold">Rollar nimaga ruxsat beradi</h2>
      <Load query={roles}>
        {(list) => {
          const shown = list.filter((info) => info.role !== "user");
          return (
            <div className="panel overflow-x-auto">
              <table className="table">
                <thead>
                  <tr>
                    <th>Ruxsat</th>
                    {shown.map((info) => (
                      <th key={info.role} className="text-center">
                        {ROLES[info.role]}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {(Object.keys(PERMISSIONS) as Permission[]).map((permission) => (
                    <tr key={permission}>
                      <td className="whitespace-nowrap">{PERMISSIONS[permission]}</td>
                      {shown.map((info) => (
                        <td key={info.role} className="text-center">
                          {info.permissions.includes(permission) ? <Tick className="mx-auto size-4 text-ok" aria-label="Bor" /> : <span className="text-muted" aria-label="Yo‘q">—</span>}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }}
      </Load>
      {creating && <CreateDialog onClose={() => setCreating(false)} />}
    </>
  );
}
