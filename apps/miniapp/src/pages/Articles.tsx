import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import { articlesQuery, categoriesQuery, tagsQuery } from "@/api/queries";
import type { CountedTerm } from "@/api/types";
import { ArticleRow } from "@/components/ArticleRow";
import { Empty, Failure, LoadMore, Loading, PageTitle } from "@/components/ui";
import { useTitle } from "@/hooks/useTitle";
import { useI18n } from "@/i18n";

function Chips({
  label,
  terms,
  active,
  onPick,
}: {
  label: string;
  terms: CountedTerm[];
  active: string;
  onPick: (slug: string) => void;
}) {
  const used = terms.filter((term) => term.article_count > 0 || term.slug === active);
  if (used.length === 0) return null;
  return (
    <div role="group" aria-label={label} className="-mx-4 flex gap-2 overflow-x-auto px-4 py-1 sm:mx-0 sm:flex-wrap sm:px-0">
      {used.map((term) => (
        <button
          key={term.id}
          className="chip"
          aria-pressed={term.slug === active}
          onClick={() => onPick(term.slug === active ? "" : term.slug)}
        >
          {term.name}
          <span className="ml-1.5 text-muted">{term.article_count}</span>
        </button>
      ))}
    </div>
  );
}

function SearchBox({ value, onSearch }: { value: string; onSearch: (text: string) => void }) {
  const { t } = useI18n();
  const [text, setText] = useState(value);
  const [sent, setSent] = useState(value);
  const [seen, setSeen] = useState(value);
  // The address can also change from outside, for example when filters are cleared.
  if (value !== seen) {
    setSeen(value);
    if (value !== sent) {
      setSent(value);
      setText(value);
    }
  }
  useEffect(() => {
    const next = text.trim();
    if (next === sent) return;
    const timer = setTimeout(() => {
      setSent(next);
      onSearch(next);
    }, 350);
    return () => clearTimeout(timer);
  }, [text, sent, onSearch]);
  return (
    <div className="relative" role="search">
      <Search className="pointer-events-none absolute top-3 left-3 size-5 text-muted" aria-hidden />
      <input
        type="search"
        value={text}
        maxLength={100}
        aria-label={t("articles.search")}
        placeholder={t("articles.search")}
        className="field pl-10.5"
        onChange={(event) => setText(event.target.value)}
      />
    </div>
  );
}

export function Articles() {
  const { t } = useI18n();
  useTitle(t("nav.articles"));
  const [params, setParams] = useSearchParams();
  const get = (key: string) => params.get(key) ?? "";
  const set = (key: string, value: string) =>
    setParams(
      (old) => {
        const next = new URLSearchParams(old);
        if (value) next.set(key, value);
        else next.delete(key);
        return next;
      },
      { replace: true },
    );

  const popular = get("sort") === "popular";
  const featured = get("featured") === "1";
  const filters = {
    q: get("q"),
    category: get("category"),
    tag: get("tag"),
    featured,
    sort: popular ? ("popular" as const) : undefined,
  };
  const articles = useInfiniteQuery({ ...articlesQuery(filters), placeholderData: keepPreviousData });
  const categories = useQuery(categoriesQuery);
  const tags = useQuery(tagsQuery);
  const items = articles.data?.pages.flatMap((page) => page.items) ?? [];
  const total = articles.data?.pages[0]?.total ?? 0;
  const filtered = !!(filters.q || filters.category || filters.tag || featured);

  return (
    <>
      <PageTitle>{t("nav.articles")}</PageTitle>
      <div className="space-y-3">
        <SearchBox value={get("q")} onSearch={(text) => set("q", text)} />
        <Chips
          label={t("articles.categories")}
          terms={categories.data?.items ?? []}
          active={filters.category}
          onPick={(slug) => set("category", slug)}
        />
        <Chips label={t("articles.tags")} terms={tags.data?.items ?? []} active={filters.tag} onPick={(slug) => set("tag", slug)} />
        <div className="flex flex-wrap items-center gap-2 pb-3">
          <button className="chip" aria-pressed={!popular} onClick={() => set("sort", "")}>
            {t("articles.latest")}
          </button>
          <button className="chip" aria-pressed={popular} onClick={() => set("sort", "popular")}>
            {t("articles.popular")}
          </button>
          <button className="chip" aria-pressed={featured} onClick={() => set("featured", featured ? "" : "1")}>
            {t("articles.featured")}
          </button>
          <p role="status" className="ml-auto text-sm text-muted">
            {articles.isSuccess && t("articles.found", { n: total })}
          </p>
        </div>
      </div>
      {articles.isPending ? (
        <Loading />
      ) : articles.isError && items.length === 0 ? (
        <Failure error={articles.error} onRetry={() => void articles.refetch()} />
      ) : items.length === 0 ? (
        filtered ? (
          <Empty title={t("articles.none")} hint={t("articles.noneHint")}>
            <button className="button-quiet" onClick={() => setParams({}, { replace: true })}>
              {t("articles.clear")}
            </button>
          </Empty>
        ) : (
          <Empty title={t("home.empty")} hint={t("home.emptyHint")} />
        )
      ) : (
        <div className="border-t border-line pt-5" aria-busy={articles.isPlaceholderData}>
          {items.map((article) => (
            <ArticleRow key={article.id} article={article} />
          ))}
          <LoadMore query={articles} />
        </div>
      )}
    </>
  );
}
