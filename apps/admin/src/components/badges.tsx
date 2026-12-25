import type { ArticleStatus, TicketPriority, TicketStatus } from "@/api/types";
import { ARTICLE_STATUS, TICKET_PRIORITY, TICKET_STATUS } from "@/lib/labels";
import { Badge, type Tone } from "./ui";

const ARTICLE: Record<ArticleStatus, Tone> = { draft: "muted", scheduled: "warn", published: "accent" };
const TICKET: Record<TicketStatus, Tone> = {
  new: "strong",
  in_review: "accent",
  in_progress: "accent",
  waiting_for_user: "warn",
  answered: "muted",
  closed: "muted",
  rejected: "danger",
};
const PRIORITY: Record<TicketPriority, Tone> = { low: "muted", normal: "muted", high: "warn", urgent: "danger" };

export const ArticleBadge = ({ status }: { status: ArticleStatus }) => <Badge tone={ARTICLE[status]}>{ARTICLE_STATUS[status]}</Badge>;
export const TicketBadge = ({ status }: { status: TicketStatus }) => <Badge tone={TICKET[status]}>{TICKET_STATUS[status]}</Badge>;
export const PriorityBadge = ({ priority }: { priority: TicketPriority }) => <Badge tone={PRIORITY[priority]}>{TICKET_PRIORITY[priority]}</Badge>;
