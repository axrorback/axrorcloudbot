import type { TicketStatus } from "@/api/types";
import { useI18n } from "@/i18n";

const TONE: Record<TicketStatus, string> = {
  new: "bg-tint text-accent",
  in_review: "bg-tint text-accent",
  in_progress: "bg-tint text-accent",
  waiting_for_user: "border border-warn text-warn",
  answered: "bg-accent text-on-accent",
  closed: "border border-line text-muted",
  rejected: "border border-danger text-danger",
};

export function Status({ status }: { status: TicketStatus }) {
  const { t } = useI18n();
  return (
    <span className={`inline-flex rounded-md px-2 py-0.5 text-[13px] font-medium whitespace-nowrap ${TONE[status]}`}>
      {t(`status.${status}`)}
    </span>
  );
}
