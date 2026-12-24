import { useQuery } from "@tanstack/react-query";
import { CircleAlert, CircleCheck, CircleMinus, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { eventsQuery, healthQuery } from "@/api/queries";
import type { SystemEvent, SystemHealth } from "@/api/types";
import { Badge, Empty, Load, PageHead, Pager, Panel } from "@/components/ui";
import { formatDateTime, formatDuration, formatSize } from "@/lib/format";
import { SERVICES } from "@/lib/labels";

type Status = SystemHealth["services"][number]["status"];
const STATUS: Record<Status, { label: string; icon: typeof CircleCheck; color: string }> = {
  ok: { label: "Ishlayapti", icon: CircleCheck, color: "text-ok" },
  degraded: { label: "Sekin yoki qisman", icon: TriangleAlert, color: "text-warn" },
  error: { label: "Ishlamayapti", icon: CircleAlert, color: "text-danger" },
  disabled: { label: "O‘chirilgan", icon: CircleMinus, color: "text-muted" },
};

function Meter({ label, percent, note }: { label: string; percent: number; note?: string }) {
  const color = percent >= 90 ? "bg-danger" : percent >= 75 ? "bg-warn" : "bg-accent";
  return (
    <div>
      <div className="flex justify-between gap-3">
        <span>{label}</span>
        <span className="tabular-nums">{Math.round(percent)}%</span>
      </div>
      <div role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(percent)} className="mt-1.5 h-2 overflow-hidden rounded-full bg-line">
        <div className={`h-full rounded-full ${color}`} style={{ width: `${Math.min(100, percent)}%` }} />
      </div>
      {note && <p className="mt-1 text-sm text-muted">{note}</p>}
    </div>
  );
}

function Backup({ backup }: { backup: SystemHealth["backup"] }) {
  if (!backup.enabled) return <p>Avtomatik zaxiralash o‘chirilgan. Uni BACKUP_ENABLED=true bilan yoqing.</p>;
  const rows: [string, string][] = [
    ["Oxirgi muvaffaqiyatli nusxa", formatDateTime(backup.last_success_at, "Hali olinmagan")],
    ["Tiklab tekshirilgan", formatDateTime(backup.last_verified_at, "Hali tekshirilmagan")],
    ["Keyingi nusxa", formatDateTime(backup.next_run_at)],
    ["Hajmi", backup.size_bytes ? formatSize(backup.size_bytes) : "—"],
    ["Shifrlangan", backup.encrypted ? "Ha" : "Yo‘q"],
    ["Tashqi omborga nusxalanadi", backup.offsite ? "Ha" : "Yo‘q"],
    ["Saqlash muddati", backup.retention_days ? `${backup.retention_days} kun` : "—"],
  ];
  return (
    <>
      {backup.error && (
        <p role="alert" className="mb-4 text-danger">
          Oxirgi urinishda xato: {backup.error}
        </p>
      )}
      <dl className="space-y-2">
        {rows.map(([name, value]) => (
          <div key={name} className="flex justify-between gap-4">
            <dt className="text-muted">{name}</dt>
            <dd className="text-right">{value}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}

function Events({ items }: { items: SystemEvent[] }) {
  if (items.length === 0) return <Empty>Yozuv yo‘q.</Empty>;
  return (
    <ul className="divide-y divide-line">
      {items.map((event) => (
        <li key={event.id} className="px-5 py-3">
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
            <Badge tone={event.level === "error" ? "danger" : event.level === "warning" ? "warn" : "muted"}>
              {{ error: "Xato", warning: "Ogohlantirish", info: "Ma’lumot" }[event.level]}
            </Badge>
            {event.source}
            <span>{formatDateTime(event.created_at)}</span>
          </p>
          <p className="mt-1 break-words">{event.message}</p>
          {Object.keys(event.metadata ?? {}).length > 0 && (
            <details className="mt-1 text-sm">
              <summary className="cursor-pointer text-muted">Tafsilot</summary>
              <pre className="mt-1 overflow-x-auto font-mono text-[13px]">{JSON.stringify(event.metadata, null, 2)}</pre>
            </details>
          )}
        </li>
      ))}
    </ul>
  );
}

function EventLog() {
  const [level, setLevel] = useState("");
  const [page, setPage] = useState(1);
  const query = useQuery(eventsQuery({ level: level || undefined, page }));
  return (
    <section className="panel">
      <div className="flex items-center justify-between gap-3 px-5 py-3">
        <h2 className="font-semibold">Tizim hodisalari</h2>
        <select
          aria-label="Daraja"
          className="field w-auto"
          value={level}
          onChange={(event) => {
            setLevel(event.target.value);
            setPage(1);
          }}
        >
          <option value="">Hammasi</option>
          <option value="error">Xatolar</option>
          <option value="warning">Ogohlantirishlar</option>
          <option value="info">Ma’lumotlar</option>
        </select>
      </div>
      <div className="border-t border-line">
        <Load query={query}>
          {(data) => (
            <>
              <Events items={data.items} />
              <Pager data={data} onPage={(value) => setPage(Number(value))} />
            </>
          )}
        </Load>
      </div>
    </section>
  );
}

export function System() {
  const query = useQuery(healthQuery);
  return (
    <>
      <PageHead title="Tizim holati" note={query.data && `Tekshirildi: ${formatDateTime(query.data.checked_at)}. Har 15 soniyada yangilanadi.`} />
      <Load query={query}>
        {(health) => (
          <div className="space-y-5">
            <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {health.services.map((service) => {
                const { label, icon: Icon, color } = STATUS[service.status];
                return (
                  <li key={service.name} className="panel flex items-start gap-3 p-4">
                    <Icon className={`mt-0.5 size-5 shrink-0 ${color}`} aria-hidden />
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium">{SERVICES[service.name] ?? service.name}</span>
                      <span className="block text-sm text-muted">{[label, service.detail].filter(Boolean).join(": ")}</span>
                    </span>
                    {service.status !== "disabled" && <span className="text-sm text-muted tabular-nums">{service.latency_ms} ms</span>}
                  </li>
                );
              })}
            </ul>
            <div className="grid items-start gap-5 lg:grid-cols-2">
              <Panel title="Server">
                <div className="space-y-4">
                  <Meter label="Protsessor" percent={health.cpu_percent} />
                  <Meter label="Xotira" percent={health.memory.percent} note={`${formatSize(health.memory.used_bytes)} / ${formatSize(health.memory.total_bytes)}`} />
                  <Meter label="Disk" percent={health.disk.percent} note={`${formatSize(health.disk.used_bytes)} / ${formatSize(health.disk.total_bytes)}`} />
                  <p className="text-sm text-muted">
                    Baza hajmi {formatSize(health.database_size_bytes)}. Platforma API {formatDuration(health.uptime_seconds)}dan beri ishlayapti.
                  </p>
                </div>
              </Panel>
              <Panel title="Zaxira nusxa">
                <Backup backup={health.backup} />
              </Panel>
            </div>
          </div>
        )}
      </Load>
      <div className="mt-5">
        <EventLog />
      </div>
    </>
  );
}
