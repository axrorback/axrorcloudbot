import { useQuery } from "@tanstack/react-query";
import { SendHorizontal } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useParams } from "react-router";
import { ApiError } from "@/api/client";
import { ticketQuery, useCloseTicket, useReply } from "@/api/queries";
import type { TicketDetail, TicketMessage, TicketStatus } from "@/api/types";
import { SignInPrompt } from "@/components/SignIn";
import { ConfirmButton, Failure, Loading } from "@/components/ui";
import { AttachmentItem } from "@/features/support/AttachmentItem";
import { FilePicker } from "@/features/support/FilePicker";
import { fileProblem } from "@/features/support/files";
import { Status } from "@/features/support/Status";
import { useTitle } from "@/hooks/useTitle";
import { errorText, useI18n } from "@/i18n";
import { formatDateTime } from "@/lib/format";
import { useSession } from "@/stores/session";
import { useToast } from "@/stores/toast";
import { NotFound } from "./NotFound";

function Message({ message }: { message: TicketMessage }) {
  const { t, language } = useI18n();
  const time = <time dateTime={message.created_at}>{formatDateTime(message.created_at, language)}</time>;
  if (message.author_kind === "event") {
    const status = message.body.replace("status:", "") as TicketStatus;
    return (
      <li className="py-1 text-center text-sm text-muted">
        {t("support.statusChanged", { status: t(`status.${status}`) })}, {time}
      </li>
    );
  }
  const mine = message.author_kind === "user";
  return (
    <li className={`flex ${mine ? "justify-end" : ""}`}>
      <div className={`max-w-[88%] rounded-xl px-4 py-3 sm:max-w-[75%] ${mine ? "bg-tint" : "border border-line bg-surface"}`}>
        <p className="mb-1 flex flex-wrap gap-x-3 text-sm text-muted">
          <span className="font-semibold text-ink">{mine ? t("support.you") : message.author_name || t("support.team")}</span>
          {time}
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

function Reply({ id }: { id: string }) {
  const { t } = useI18n();
  const reply = useReply(id);
  const [body, setBody] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const problem = fileProblem(files, t);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!body.trim() || problem) return;
    reply.mutate(
      { body: body.trim(), files },
      {
        onSuccess: () => {
          setBody("");
          setFiles([]);
        },
      },
    );
  }

  return (
    <form onSubmit={submit} className="mt-8 border-t border-line pt-5">
      <textarea
        value={body}
        rows={4}
        maxLength={10000}
        aria-label={t("support.reply")}
        placeholder={t("support.reply")}
        className="field"
        onChange={(event) => setBody(event.target.value)}
      />
      <div className="mt-3 flex flex-wrap items-start justify-between gap-3">
        <FilePicker files={files} onChange={setFiles} problem={problem} />
        <button className="button-primary" disabled={!body.trim() || !!problem || reply.isPending}>
          {t(reply.isPending ? "support.sending" : "support.send")}
          <SendHorizontal className="size-4.5" aria-hidden />
        </button>
      </div>
      {reply.isError && (
        <p role="alert" className="mt-2 text-danger">
          {errorText(reply.error, t)}
        </p>
      )}
    </form>
  );
}

function Conversation({ ticket }: { ticket: TicketDetail }) {
  const { t } = useI18n();
  const close = useCloseTicket(ticket.id);
  const showToast = useToast((state) => state.show);
  useTitle(ticket.subject);
  const finished = ticket.status === "closed" || ticket.status === "rejected";
  return (
    <div className="mx-auto max-w-2xl">
      <header className="mb-7">
        <p className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
          <span>{ticket.number}</span>
          <span>{t(`category.${ticket.category}`)}</span>
          <span>
            {t("support.priority")}: {t(`priority.${ticket.priority}`)}
          </span>
        </p>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h1 className="min-w-0 text-2xl leading-tight font-bold">{ticket.subject}</h1>
          <Status status={ticket.status} />
        </div>
      </header>
      <ol className="space-y-4" aria-live="polite">
        {ticket.messages.map((message) => (
          <Message key={message.id} message={message} />
        ))}
      </ol>
      {finished ? (
        <p className="mt-8 border-t border-line pt-5 text-muted">{t("support.closedHint")}</p>
      ) : (
        <>
          <Reply id={ticket.id} />
          <div className="mt-8">
            <ConfirmButton
              label={t("support.closeTicket")}
              question={t("support.closeConfirm")}
              disabled={close.isPending}
              onConfirm={() => close.mutate(undefined, { onError: (error) => showToast(errorText(error, t)) })}
            />
          </div>
        </>
      )}
    </div>
  );
}

export function Ticket() {
  const { t } = useI18n();
  const { id = "" } = useParams();
  const member = useSession((state) => state.status === "member");
  const { data, error, refetch } = useQuery({ ...ticketQuery(id), enabled: member });
  if (!member) return <SignInPrompt title={t("support.signIn")} hint={t("support.signInHint")} />;
  if (data) return <Conversation ticket={data} />;
  if (error instanceof ApiError && error.status === 404) return <NotFound />;
  if (error) return <Failure error={error} onRetry={() => void refetch()} />;
  return <Loading />;
}
