import { useQuery } from "@tanstack/react-query";
import { logsQuery, staffQuery } from "@/api/queries";
import { describe } from "@/components/ActivityList";
import { Empty, Filter, Load, PageHead, Pager, useFilters } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { ACTIONS } from "@/lib/labels";

const GROUPS = { "article.": "Maqolalar", "media.": "Fayllar", "content.": "Profil va havolalar", "ticket.": "Murojaatlar", "user.": "Foydalanuvchilar", "auth.": "Kirish va chiqish", "settings.": "Sozlamalar" };

export function Logs() {
  const [filters, set] = useFilters(["action", "actor_id", "from", "to"]);
  const query = useQuery(logsQuery(filters));
  const staff = useQuery(staffQuery).data ?? [];
  return (
    <>
      <PageHead title="Harakatlar jurnali" note="Kim, qachon va nima qilgani. Yozuvlarni o‘zgartirib bo‘lmaydi." />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Filter label="Bo‘lim" value={filters.action ?? ""} options={GROUPS} onChange={(value) => set("action", value)} />
        <Filter label="Kim" value={filters.actor_id ?? ""} options={Object.fromEntries(staff.map((person) => [person.id, person.display_name]))} onChange={(value) => set("actor_id", value)} />
        <input type="date" aria-label="Sanadan" className="field w-auto" value={filters.from ?? ""} onChange={(event) => set("from", event.target.value)} />
        <span className="text-muted">–</span>
        <input type="date" aria-label="Sanagacha" className="field w-auto" value={filters.to ?? ""} onChange={(event) => set("to", event.target.value)} />
      </div>
      <div className="panel">
        <Load query={query}>
          {(data) =>
            data.items.length === 0 ? (
              <Empty>Yozuv topilmadi.</Empty>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Vaqt</th>
                        <th>Kim</th>
                        <th>Harakat</th>
                        <th>Tafsilot</th>
                        <th>IP</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.items.map((item) => (
                        <tr key={item.id}>
                          <td className="whitespace-nowrap text-muted">{formatDateTime(item.created_at)}</td>
                          <td className="whitespace-nowrap">{item.actor_name || "Tizim"}</td>
                          <td>{ACTIONS[item.action] ?? item.action}</td>
                          <td className="min-w-48">{describe(item) || "—"}</td>
                          <td className="font-mono text-[13px] whitespace-nowrap">{item.ip ?? "—"}</td>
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
