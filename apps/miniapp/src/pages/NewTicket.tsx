import { LoaderCircle } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { ApiError } from "@/api/client";
import { useCreateTicket } from "@/api/queries";
import { TICKET_CATEGORIES } from "@/api/types";
import { SignInPrompt } from "@/components/SignIn";
import { Field, PageTitle } from "@/components/ui";
import { FilePicker } from "@/features/support/FilePicker";
import { fileProblem } from "@/features/support/files";
import { useTitle } from "@/hooks/useTitle";
import { errorText, useI18n } from "@/i18n";
import { config } from "@/lib/config";
import { useSession } from "@/stores/session";
import { useToast } from "@/stores/toast";

function TicketForm() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const showToast = useToast((state) => state.show);
  const create = useCreateTicket();
  const [files, setFiles] = useState<File[]>([]);
  const [missing, setMissing] = useState<string[]>([]);
  const problem = fileProblem(files, t);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const fields = Object.fromEntries(
      ["subject", "category", "priority", "description"].map((name) => [name, String(data.get(name) ?? "").trim()]),
    );
    const empty = ["subject", "description"].filter((name) => !fields[name]);
    setMissing(empty);
    if (empty[0]) (event.currentTarget.elements.namedItem(empty[0]) as HTMLElement).focus();
    if (empty.length || problem) return;
    create.mutate(
      { fields, files },
      {
        onSuccess: (ticket) => {
          showToast(t("support.created", { number: ticket.number }));
          void navigate(`/support/${ticket.id}`, { replace: true });
        },
      },
    );
  }

  const serverFields = create.error instanceof ApiError ? create.error.fields : {};
  const errorFor = (name: string) =>
    missing.includes(name) ? t("support.required") : serverFields[name] ? t("error.validation_error") : undefined;

  return (
    <form onSubmit={submit} noValidate className="max-w-2xl space-y-5">
      <Field label={t("support.subject")} error={errorFor("subject")}>
        {(props) => (
          <input {...props} name="subject" required maxLength={200} className="field" placeholder={t("support.subjectHint")} />
        )}
      </Field>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label={t("support.category")}>
          {(props) => (
            <select {...props} name="category" className="field" defaultValue="general">
              {TICKET_CATEGORIES.map((category) => (
                <option key={category} value={category}>
                  {t(`category.${category}`)}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label={t("support.priority")}>
          {(props) => (
            <select {...props} name="priority" className="field" defaultValue="normal">
              {(["low", "normal", "high"] as const).map((priority) => (
                <option key={priority} value={priority}>
                  {t(`priority.${priority}`)}
                </option>
              ))}
            </select>
          )}
        </Field>
      </div>
      <Field label={t("support.description")} error={errorFor("description")}>
        {(props) => (
          <textarea
            {...props}
            name="description"
            required
            rows={8}
            maxLength={10000}
            className="field"
            placeholder={t("support.descriptionHint")}
          />
        )}
      </Field>
      <FilePicker
        files={files}
        onChange={setFiles}
        problem={problem}
        hint={t("support.filesHint", { n: config.attachment_max_mb })}
      />
      {create.isError && (
        <p role="alert" className="text-danger">
          {errorText(create.error, t)}
        </p>
      )}
      <button className="button-primary w-full sm:w-auto" disabled={create.isPending}>
        {create.isPending && <LoaderCircle className="size-4.5 animate-spin" aria-hidden />}
        {t(create.isPending ? "support.sending" : "support.send")}
      </button>
    </form>
  );
}

export function NewTicket() {
  const { t } = useI18n();
  useTitle(t("support.new"));
  const status = useSession((state) => state.status);
  if (status !== "member") return <SignInPrompt title={t("support.signIn")} hint={t("support.signInHint")} />;
  return (
    <>
      <PageTitle>{t("support.new")}</PageTitle>
      <TicketForm />
    </>
  );
}
