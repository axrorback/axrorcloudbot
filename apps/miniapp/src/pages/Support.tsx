import { useInfiniteQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { ticketsQuery } from "@/api/queries";
import { SignInPrompt } from "@/components/SignIn";
import { Empty, Failure, LoadMore, Loading, PageTitle } from "@/components/ui";
import { Status } from "@/features/support/Status";
import { useTitle } from "@/hooks/useTitle";
import { useI18n } from "@/i18n";
import { formatDateTime } from "@/lib/format";
import { useSession } from "@/stores/session";

function Tickets() {
  const { t, language } = useI18n();
  const query = useInfiniteQuery(ticketsQuery);
  const create = (
    <Link to="/support/new" className="button-primary">
      {t("support.new")}
    </Link>
  );
  if (query.isPending) return <Loading />;
  if (query.isError) return <Failure error={query.error} onRetry={() => void query.refetch()} />;
  const items = query.data.pages.flatMap((page) => page.items);
  if (items.length === 0) {
    return (
      <Empty title={t("support.none")} hint={t("support.noneHint")}>
        {create}
      </Empty>
    );
  }
  return (
    <>
      <PageTitle action={create}>{t("support.title")}</PageTitle>
      <ul className="divide-y divide-line border-y border-line">
        {items.map((ticket) => (
          <li key={ticket.id}>
            <Link to={`/support/${ticket.id}`} className="group flex items-start justify-between gap-4 py-4">
              <span className="min-w-0">
                <span className="block font-semibold group-hover:text-accent">{ticket.subject}</span>
                <span className="mt-0.5 flex flex-wrap gap-x-3 text-sm text-muted">
                  <span>{ticket.number}</span>
                  <span>{t(`category.${ticket.category}`)}</span>
                  <span>{formatDateTime(ticket.last_message_at, language)}</span>
                </span>
              </span>
              <Status status={ticket.status} />
            </Link>
          </li>
        ))}
      </ul>
      <LoadMore query={query} />
    </>
  );
}

export function Support() {
  const { t } = useI18n();
  useTitle(t("support.title"));
  const status = useSession((state) => state.status);
  if (status !== "member") return <SignInPrompt title={t("support.signIn")} hint={t("support.signInHint")} />;
  return <Tickets />;
}
