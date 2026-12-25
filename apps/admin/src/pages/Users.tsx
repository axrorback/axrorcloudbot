import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { usersQuery } from "@/api/queries";
import { Badge, Empty, Filter, Load, PageHead, Pager, SearchField, useFilters } from "@/components/ui";
import { formatDate, formatDateTime } from "@/lib/format";
import { ROLES } from "@/lib/labels";

export function Users() {
  const [filters, set] = useFilters(["q", "role", "status", "ordering"]);
  const query = useQuery(usersQuery(filters));
  return (
    <>
      <PageHead title="Foydalanuvchilar" />
      <div className="mb-4 flex flex-wrap gap-2">
        <SearchField label="Ism, username yoki Telegram ID" value={filters.q ?? ""} onSearch={(value) => set("q", value)} />
        <Filter label="Rol" value={filters.role ?? ""} options={ROLES} onChange={(value) => set("role", value)} />
        <Filter label="Holat" value={filters.status ?? ""} options={{ active: "Faol", blocked: "Bloklangan" }} onChange={(value) => set("status", value)} />
        <select aria-label="Tartib" className="field w-auto" value={filters.ordering ?? "-date_joined"} onChange={(event) => set("ordering", event.target.value)}>
          <option value="-date_joined">Avval yangilari</option>
          <option value="date_joined">Avval eskilari</option>
          <option value="-last_activity">So‘nggi faollik bo‘yicha</option>
        </select>
      </div>
      <div className="panel">
        <Load query={query}>
          {(data) =>
            data.items.length === 0 ? (
              <Empty>Foydalanuvchi topilmadi.</Empty>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Ism</th>
                        <th>Telegram ID</th>
                        <th>Rol</th>
                        <th>Qo‘shilgan</th>
                        <th>So‘nggi faollik</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.items.map((user) => (
                        <tr key={user.id}>
                          <td className="min-w-52">
                            <Link to={`/users/${user.id}`} className="font-medium hover:text-accent">
                              {user.display_name}
                            </Link>{" "}
                            {user.status === "blocked" && <Badge tone="danger">Bloklangan</Badge>}
                            {user.telegram_username && <span className="block text-sm text-muted">@{user.telegram_username}</span>}
                          </td>
                          <td className="tabular-nums">{user.telegram_id ?? "—"}</td>
                          <td className="whitespace-nowrap">{ROLES[user.role]}</td>
                          <td className="whitespace-nowrap">{formatDate(user.date_joined)}</td>
                          <td className="whitespace-nowrap text-muted">{formatDateTime(user.last_activity)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <Pager data={data} onPage={(page) => set("page", page)} />
              </>
            )
          }
        </Load>
      </div>
    </>
  );
}
