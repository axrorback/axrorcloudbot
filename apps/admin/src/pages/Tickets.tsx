import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { staffQuery, ticketsQuery } from "@/api/queries";
import { PriorityBadge, TicketBadge } from "@/components/badges";
import { Empty, Filter, Load, PageHead, Pager, SearchField, useFilters } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { TICKET_CATEGORY, TICKET_PRIORITY, TICKET_STATUS } from "@/lib/labels";

export function Tickets() {
  const [filters, set] = useFilters(["q", "status", "category", "priority", "assignee"]);
  const query = useQuery(ticketsQuery(filters));
  const staff = useQuery(staffQuery).data ?? [];
  return (
    <>
      <PageHead title="Murojaatlar" />
      <div className="mb-4 flex flex-wrap gap-2">
        <SearchField label="Raqam yoki mavzu" value={filters.q ?? ""} onSearch={(value) => set("q", value)} />
        <Filter label="Holat" value={filters.status ?? ""} options={TICKET_STATUS} onChange={(value) => set("status", value)} />
        <Filter label="Turi" value={filters.category ?? ""} options={TICKET_CATEGORY} onChange={(value) => set("category", value)} />
        <Filter label="Muhimlik" value={filters.priority ?? ""} options={TICKET_PRIORITY} onChange={(value) => set("priority", value)} />
        <Filter
          label="Mas’ul"
          value={filters.assignee ?? ""}
          options={{ me: "Menga biriktirilgan", none: "Biriktirilmagan", ...Object.fromEntries(staff.map((person) => [person.id, person.display_name])) }}
          onChange={(value) => set("assignee", value)}
        />
      </div>
      <div className="panel">
        <Load query={query}>
          {(data) =>
            data.items.length === 0 ? (
              <Empty>Murojaat topilmadi.</Empty>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Mavzu</th>
                        <th>Holat</th>
                        <th>Muhimlik</th>
                        <th>Kimdan</th>
                        <th>Mas’ul</th>
                        <th>So‘nggi xabar</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.items.map((ticket) => (
                        <tr key={ticket.id}>
                          <td className="min-w-64">
                            <Link to={`/tickets/${ticket.id}`} className="font-medium hover:text-accent">
                              {ticket.subject}
                            </Link>
                            <span className="block text-sm text-muted">
                              {ticket.number}, {TICKET_CATEGORY[ticket.category] ?? ticket.category}
                            </span>
                          </td>
                          <td>
                            <TicketBadge status={ticket.status} />
                          </td>
                          <td>
                            <PriorityBadge priority={ticket.priority} />
                          </td>
                          <td>{ticket.user.name}</td>
                          <td>{ticket.assignee?.name ?? <span className="text-muted">—</span>}</td>
                          <td className="whitespace-nowrap text-muted">{formatDateTime(ticket.last_message_at)}</td>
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
