import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, FileText, Paperclip, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link, useParams } from "react-router";
import { request, send } from "@/api/client";
import { API, useAction } from "@/api/hooks";
import { staffQuery, ticketQuery } from "@/api/queries";
import type { AdminTicketDetail, Attachment, TicketMessage, TicketStatus } from "@/api/types";
import { TicketBadge } from "@/components/badges";
import { Badge, Load, PageHead, Panel, SelectField } from "@/components/ui";
import { formatDateTime, formatSize } from "@/lib/format";
import { TICKET_CATEGORY, TICKET_PRIORITY, TICKET_STATUS } from "@/lib/labels";
import { useCan } from "@/stores/session";

const fetchFile = async (id: string, signal?: AbortSignal) => (await send(`/api/v1/attachments/${id}`, { signal })).blob();

/** Attachments are private: they load with the access token and open from memory. */
function AttachmentItem({ file }: { file: Attachment }) {
  const image = file.mime_type.startsWith("image/");
  const { data } = useQuery({
    queryKey: ["attachment", file.id],
    queryFn: ({ signal }) => fetchFile(file.id, signal),
    enabled: image,
    staleTime: Infinity,
  });
  const preview = useMemo(() => (data ? URL.createObjectURL(data) : null), [data]);
  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);
  const download = useAction(async () => {
    const url = URL.createObjectURL(data ?? (await fetchFile(file.id)));
    const link = document.createElement("a");
    link.href = url;
    link.download = file.original_name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  });
  return (
    <button type="button" className="group block max-w-full text-left" aria-label={`Yuklab olish: ${file.original_name}`} onClick={() => download.mutate(undefined)}>
      {preview && <img src={preview} alt="" className="mb-1 max-h-72 max-w-full rounded-md border border-line" />}
      <span className="flex items-center gap-2 text-sm">
        <FileText className="size-4 shrink-0" aria-hidden />
        <span className="truncate group-hover:underline">{file.original_name}</span>
        <span className="shrink-0 text-muted">{formatSize(file.size_bytes)}</span>
      </span>
    </button>
  );
}

function Message({ message }: { message: TicketMessage }) {
  if (message.author_kind === "event") {
    const status = message.body.replace("status:", "") as TicketStatus;
    return (
      <li className="text-center text-sm text-muted">
        {message.author_name ? `${message.author_name}: ` : ""}holat “{TICKET_STATUS[status] ?? status}”, {formatDateTime(message.created_at)}
      </li>
    );
  }
  const look = message.internal ? "border border-dashed border-warn" : message.author_kind === "staff" ? "bg-tint" : "border border-line";
  return (
    <li className={`flex ${message.author_kind === "staff" ? "justify-end" : ""}`}>
      <div className={`max-w-[90%] rounded-lg px-4 py-3 ${look}`}>
        <p className="mb-1 flex flex-wrap items-center gap-x-3 text-sm text-muted">
          <span className="font-semibold text-ink">{message.author_name}</span>
          {formatDateTime(message.created_at)}
          {message.internal && <Badge tone="warn">Ichki izoh</Badge>}
        </p>
        <p className="whitespace-pre-wrap">{message.body}</p>
        {message.attachments.length > 0 && (
          <ul className="mt-3 space-y-2">
            {message.attachments.map((file) => (
              <li key={file.id}>
                <AttachmentItem file={file} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </li>
  );
}

const NEXT = { answered: "Javob berilgan", waiting_for_user: "Mijoz javobi kutilmoqda", in_progress: "Jarayonda", closed: "Yopilgan" };

function Reply({ ticket }: { ticket: AdminTicketDetail }) {
  const [body, setBody] = useState("");
  const [internal, setInternal] = useState(false);
  const [status, setStatus] = useState<keyof typeof NEXT>("answered");
  const [files, setFiles] = useState<File[]>([]);
  const input = useRef<HTMLInputElement>(null);
  const reply = useAction(
    () => {
      const form = new FormData();
      form.set("body", body.trim());
      form.set("internal", String(internal));
      if (!internal) form.set("status", status);
      for (const file of files) form.append("files", file);
      return request(`${API}/tickets/${ticket.id}/messages`, { method: "POST", body: form });
    },
    {
      refresh: ["ticket", "tickets", "dashboard"],
      done: internal ? "Izoh saqlandi" : "Javob yuborildi",
      onDone: () => {
        setBody("");
        setFiles([]);
      },
    },
  );
  const tooMany = files.length > 5;
  return (
    <form
      className="mt-6 border-t border-line pt-5"
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        reply.mutate(undefined);
      }}
    >
      <div role="group" aria-label="Xabar turi" className="mb-2 flex gap-1">
        <button type="button" aria-pressed={!internal} className="button aria-pressed:bg-tint" onClick={() => setInternal(false)}>
          Mijozga javob
        </button>
        <button type="button" aria-pressed={internal} className="button aria-pressed:bg-tint" onClick={() => setInternal(true)}>
          Ichki izoh
        </button>
      </div>
      <textarea
        aria-label={internal ? "Ichki izoh matni" : "Javob matni"}
        placeholder={internal ? "Buni faqat jamoa ko‘radi" : "Javob Telegram orqali ham yetkaziladi"}
        rows={5}
        maxLength={10000}
        className={`field ${internal ? "border-dashed border-warn" : ""}`}
        value={body}
        onChange={(event) => setBody(event.target.value)}
      />
      {files.length > 0 && (
        <ul className="mt-2 space-y-1 text-sm">
          {files.map((file, index) => (
            <li key={index} className="flex items-center gap-2">
              {file.name} <span className="text-muted">{formatSize(file.size)}</span>
              <button type="button" className="icon-button -my-2" aria-label={`${file.name}: olib tashlash`} onClick={() => setFiles(files.filter((_, i) => i !== index))}>
                <X className="size-4" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      {tooMany && <p className="mt-1 text-sm text-danger">Ko‘pi bilan 5 ta fayl biriktiring.</p>}
      <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <input
            ref={input}
            type="file"
            multiple
            aria-label="Fayl biriktirish"
            accept=".png,.jpg,.jpeg,.webp,.gif,.pdf,.txt,.log,.md,.json,.zip"
            className="sr-only"
            tabIndex={-1}
            onChange={(event) => {
              setFiles([...files, ...(event.target.files ?? [])]);
              event.target.value = "";
            }}
          />
          <button type="button" className="button-quiet" onClick={() => input.current?.click()}>
            <Paperclip className="size-4" aria-hidden /> Fayl biriktirish
          </button>
        </div>
        <div className="flex items-end gap-2">
          {!internal && <SelectField label="Javobdan keyin holat" value={status} options={NEXT} onChange={setStatus} />}
          <button className="button-primary" disabled={!body.trim() || tooMany || reply.isPending}>
            {reply.isPending ? "Yuborilmoqda" : internal ? "Saqlash" : "Yuborish"}
          </button>
        </div>
      </div>
    </form>
  );
}

function Details({ ticket }: { ticket: AdminTicketDetail }) {
  const can = useCan();
  const staff = useQuery({ ...staffQuery, enabled: can("tickets.assign") }).data ?? [];
  const update = useAction(
    (body: Record<string, string>) => request(`${API}/tickets/${ticket.id}`, { method: "PATCH", body }),
    { refresh: ["ticket", "tickets", "dashboard"], done: "Saqlandi" },
  );
  const locked = !can("tickets.reply") || update.isPending;
  const people: Record<string, string> = { "": "Biriktirilmagan" };
  if (ticket.assignee) people[ticket.assignee.id] = ticket.assignee.name;
  for (const person of staff) if (person.permissions.includes("tickets.reply")) people[person.id] = person.display_name;
  return (
    <Panel title="Tafsilotlar">
      <div className="space-y-4">
        <SelectField label="Holat" value={ticket.status} options={TICKET_STATUS} disabled={locked} onChange={(status) => update.mutate({ status })} />
        <SelectField label="Muhimlik" value={ticket.priority} options={TICKET_PRIORITY} disabled={locked} onChange={(priority) => update.mutate({ priority })} />
        <SelectField label="Mas’ul" value={ticket.assignee?.id ?? ""} options={people} disabled={locked || !can("tickets.assign")} onChange={(assigned_to) => update.mutate({ assigned_to })} />
        <dl className="space-y-2 border-t border-line pt-4 text-sm">
          <div className="flex justify-between gap-3">
            <dt className="text-muted">Kimdan</dt>
            <dd>
              {can("users.view") ? (
                <Link to={`/users/${ticket.user.id}`} className="text-link">
                  {ticket.user.name}
                </Link>
              ) : (
                ticket.user.name
              )}
            </dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-muted">Turi</dt>
            <dd>{TICKET_CATEGORY[ticket.category] ?? ticket.category}</dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-muted">Yuborilgan</dt>
            <dd>{formatDateTime(ticket.created_at)}</dd>
          </div>
        </dl>
      </div>
    </Panel>
  );
}

export function Ticket() {
  const { id = "" } = useParams();
  const can = useCan();
  const query = useQuery(ticketQuery(id));
  return (
    <>
      <Link to="/tickets" className="mb-3 inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden /> Murojaatlar
      </Link>
      <Load query={query}>
        {(ticket) => (
          <>
            <PageHead title={ticket.subject} note={<span className="flex items-center gap-3">{ticket.number} <TicketBadge status={ticket.status} /></span>} />
            <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_19rem]">
              <section className="panel p-5" aria-label="Yozishmalar">
                <ol className="space-y-4">
                  {ticket.messages.map((message) => (
                    <Message key={message.id} message={message} />
                  ))}
                </ol>
                {can("tickets.reply") && <Reply key={ticket.id} ticket={ticket} />}
              </section>
              <Details ticket={ticket} />
            </div>
          </>
        )}
      </Load>
    </>
  );
}
