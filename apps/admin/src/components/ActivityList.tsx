import type { Activity } from "@/api/types";
import { formatDateTime } from "@/lib/format";
import { ACTIONS, ROLES, TICKET_PRIORITY, TICKET_STATUS } from "@/lib/labels";
import { Empty } from "./ui";

const WORDS: Record<string, string> = { ...ROLES, ...TICKET_STATUS, ...TICKET_PRIORITY };

/** The most telling value of the event, for example a title or the new status. */
export function describe(activity: Activity): string {
  const data = activity.metadata;
  const value = ["title", "number", "name", "username", "to", "status", "role", "priority", "reason"]
    .map((key) => data[key])
    .filter((item) => typeof item === "string" && item && !/^[0-9a-f-]{36}$/.test(item))
    .map((item) => WORDS[item as string] ?? item);
  return [...new Set(value)].join(", ");
}

export function ActivityList({ items }: { items: Activity[] }) {
  if (items.length === 0) return <Empty>Hali harakat qayd etilmagan.</Empty>;
  return (
    <ul className="space-y-3">
      {items.map((item) => (
        <li key={item.id}>
          <span className="font-medium">{item.actor_name || "Tizim"}</span> {(ACTIONS[item.action] ?? item.action).toLowerCase()}
          <span className="block truncate text-sm text-muted">
            {[formatDateTime(item.created_at), describe(item)].filter(Boolean).join(", ")}
          </span>
        </li>
      ))}
    </ul>
  );
}
