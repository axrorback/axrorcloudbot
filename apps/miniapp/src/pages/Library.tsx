import { useInfiniteQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router";
import { bookmarksQuery, historyQuery, useClearHistory } from "@/api/queries";
import { ArticleRow } from "@/components/ArticleRow";
import { SignInPrompt } from "@/components/SignIn";
import { ConfirmButton, Empty, Failure, LoadMore, Loading, PageTitle } from "@/components/ui";
import { useTitle } from "@/hooks/useTitle";
import { errorText, useI18n } from "@/i18n";
import { formatDateTime } from "@/lib/format";
import { useSession } from "@/stores/session";
import { useToast } from "@/stores/toast";

function Browse() {
  const { t } = useI18n();
  return (
    <Link to="/articles" className="button-primary">
      {t("library.browse")}
    </Link>
  );
}

function Saved() {
  const { t } = useI18n();
  const query = useInfiniteQuery(bookmarksQuery);
  if (query.isPending) return <Loading />;
  if (query.isError) return <Failure error={query.error} onRetry={() => void query.refetch()} />;
  const items = query.data.pages.flatMap((page) => page.items);
  if (items.length === 0) {
    return (
      <Empty title={t("library.noSaved")} hint={t("library.noSavedHint")}>
        <Browse />
      </Empty>
    );
  }
  return (
    <>
      {items.map((article) => (
        <ArticleRow key={article.id} article={article} />
      ))}
      <LoadMore query={query} />
    </>
  );
}

function History() {
  const { t, language } = useI18n();
  const query = useInfiniteQuery(historyQuery);
  const clear = useClearHistory();
  const showToast = useToast((state) => state.show);
  if (query.isPending) return <Loading />;
  if (query.isError) return <Failure error={query.error} onRetry={() => void query.refetch()} />;
  const items = query.data.pages.flatMap((page) => page.items);
  if (items.length === 0) {
    return (
      <Empty title={t("library.noHistory")} hint={t("library.noHistoryHint")}>
        <Browse />
      </Empty>
    );
  }
  return (
    <>
      {items.map((item) => (
        <ArticleRow
          key={item.article.id}
          article={item.article}
          note={`${formatDateTime(item.last_read_at, language)}, ${t("articles.progress", { n: item.progress })}`}
        />
      ))}
      <LoadMore query={query} />
      <div className="mt-8">
        <ConfirmButton
          label={t("library.clear")}
          question={t("library.clearConfirm")}
          disabled={clear.isPending}
          onConfirm={() => clear.mutate(undefined, { onError: (error) => showToast(errorText(error, t)) })}
        />
      </div>
    </>
  );
}

export function Library() {
  const { t } = useI18n();
  useTitle(t("nav.library"));
  const status = useSession((state) => state.status);
  const [params, setParams] = useSearchParams();
  const history = params.get("tab") === "history";
  if (status !== "member") return <SignInPrompt title={t("nav.library")} hint={t("library.noSavedHint")} />;
  return (
    <>
      <PageTitle>{t("nav.library")}</PageTitle>
      <div className="mb-6 flex gap-2">
        <button className="chip" aria-pressed={!history} onClick={() => setParams({}, { replace: true })}>
          {t("library.saved")}
        </button>
        <button className="chip" aria-pressed={history} onClick={() => setParams({ tab: "history" }, { replace: true })}>
          {t("library.history")}
        </button>
      </div>
      {history ? <History /> : <Saved />}
    </>
  );
}
