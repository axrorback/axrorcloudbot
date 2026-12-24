import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, Bookmark, Lock, Type } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { ApiError } from "@/api/client";
import { articleQuery, recordView, useBookmark } from "@/api/queries";
import type { ArticleDetail, Heading } from "@/api/types";
import { ArticleMeta, ArticleRow } from "@/components/ArticleRow";
import { TelegramLogin } from "@/components/SignIn";
import { Dialog, Failure, Loading, Section } from "@/components/ui";
import { readerAppearance } from "@/features/reader/appearance";
import { ArticleBody } from "@/features/reader/ArticleBody";
import { ReadingSettings } from "@/features/reader/ReadingSettings";
import { useResolvedTheme } from "@/hooks/useTheme";
import { useTitle } from "@/hooks/useTitle";
import { useI18n } from "@/i18n";
import { formatDate } from "@/lib/format";
import { usePreferences } from "@/stores/preferences";
import { useSession } from "@/stores/session";
import { NotFound } from "./NotFound";

function Contents({ headings }: { headings: Heading[] }) {
  const { t } = useI18n();
  if (headings.length < 2) return null;
  const top = Math.min(...headings.map((heading) => heading.level));
  return (
    <details className="mb-8 rounded-lg border border-line px-4 py-3" open={headings.length <= 6}>
      <summary className="cursor-pointer font-semibold">{t("article.contents")}</summary>
      <nav aria-label={t("article.contents")}>
        <ol className="mt-3 space-y-2 text-[15px]">
          {headings.map((heading) => (
            <li key={heading.id} style={{ paddingLeft: `${(heading.level - top) * 1.1}rem` }}>
              <a
                href={`#${heading.id}`}
                className="text-muted hover:text-accent"
                onClick={(event) => {
                  // A changed hash would drop Telegram's launch data from the address.
                  event.preventDefault();
                  const target = document.getElementById(heading.id);
                  target?.scrollIntoView({ behavior: "smooth" });
                  target?.setAttribute("tabindex", "-1");
                  target?.focus({ preventScroll: true });
                }}
              >
                {heading.text}
              </a>
            </li>
          ))}
        </ol>
      </nav>
    </details>
  );
}

function BookmarkButton({ article }: { article: ArticleDetail }) {
  const { t } = useI18n();
  const signedIn = useSession((state) => state.status === "member");
  const bookmark = useBookmark(article);
  if (!signedIn) return null;
  return (
    <button
      className="icon-button"
      aria-label={t(article.bookmarked ? "article.bookmarked" : "article.bookmark")}
      aria-pressed={article.bookmarked}
      disabled={bookmark.isPending}
      onClick={() => bookmark.mutate(!article.bookmarked)}
    >
      <Bookmark className={`size-5 ${article.bookmarked ? "fill-accent text-accent" : ""}`} aria-hidden />
    </button>
  );
}

function Locked() {
  const { t } = useI18n();
  return (
    <div className="rounded-xl border border-line bg-surface px-5 py-9 text-center">
      <Lock className="mx-auto size-6 text-warn" aria-hidden />
      <h2 className="mt-3 text-lg font-semibold">{t("article.lockedTitle")}</h2>
      <p className="mx-auto mt-1.5 mb-5 max-w-sm text-muted">{t("article.lockedText")}</p>
      <TelegramLogin />
    </div>
  );
}

function Neighbours({ article: { previous, next } }: { article: ArticleDetail }) {
  const { t } = useI18n();
  if (!previous && !next) return null;
  return (
    <nav className="mt-14 grid gap-6 border-t border-line pt-6 sm:grid-cols-2">
      {previous && (
        <Link to={`/articles/${previous.slug}`} className="group">
          <span className="flex items-center gap-1.5 text-sm text-muted">
            <ArrowLeft className="size-4" aria-hidden /> {t("article.previous")}
          </span>
          <span className="mt-1 block font-serif font-semibold group-hover:text-accent">{previous.title}</span>
        </Link>
      )}
      {next && (
        <Link to={`/articles/${next.slug}`} className="group sm:col-start-2 sm:text-right">
          <span className="flex items-center gap-1.5 text-sm text-muted sm:justify-end">
            {t("article.next")} <ArrowRight className="size-4" aria-hidden />
          </span>
          <span className="mt-1 block font-serif font-semibold group-hover:text-accent">{next.title}</span>
        </Link>
      )}
    </nav>
  );
}

function resume(percent: number) {
  const body = document.querySelector<HTMLElement>(".reader");
  if (!body) return;
  const { top, height } = body.getBoundingClientRect();
  window.scrollTo({ top: window.scrollY + top + (height * percent) / 100 - window.innerHeight, behavior: "smooth" });
}

function Reader({ article }: { article: ArticleDetail }) {
  const { t, language } = useI18n();
  const reading = usePreferences((state) => state.reading);
  const appearance = readerAppearance(reading, useResolvedTheme());
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [stoppedAt] = useState(article.progress);
  useTitle(article.seo.title || article.title);

  useEffect(() => {
    // A failed counter must not disturb reading.
    recordView(article.slug).catch(() => undefined);
  }, [article.slug]);

  const edited =
    article.published_at && Date.parse(article.updated_at) - Date.parse(article.published_at) > 24 * 3600_000;

  return (
    <div
      data-theme={appearance.theme}
      style={appearance.style}
      className="-mx-4 -mt-7 bg-page px-4 pt-7 pb-6 text-ink sm:-mx-6 sm:px-6 lg:rounded-b-xl"
    >
      <article>
        <header className="reader-column mb-8">
          <div className="mb-3 flex items-center justify-between gap-3">
            {article.category ? (
              <Link to={`/articles?category=${article.category.slug}`} className="text-link text-[15px]">
                {article.category.name}
              </Link>
            ) : (
              <span />
            )}
            <div className="-mr-2 flex">
              <BookmarkButton article={article} />
              <button className="icon-button" aria-label={t("article.settings")} onClick={() => setSettingsOpen(true)}>
                <Type className="size-5" aria-hidden />
              </button>
            </div>
          </div>
          <h1 className="font-serif text-[2rem] leading-[1.2] font-bold sm:text-[2.6rem]">{article.title}</h1>
          {article.excerpt && <p className="mt-4 text-lg text-muted">{article.excerpt}</p>}
          <div className="mt-5">
            <ArticleMeta article={article} />
          </div>
          {edited && (
            <p className="mt-1 text-sm text-muted">
              {t("article.updated", { date: formatDate(article.updated_at, language) })}
            </p>
          )}
          {article.cover_url && (
            <img src={article.cover_url} alt="" className="mt-7 aspect-[2/1] w-full rounded-lg object-cover" />
          )}
          {!article.locked && stoppedAt > 5 && stoppedAt < 95 && (
            <button className="button-quiet mt-6" onClick={() => resume(stoppedAt)}>
              {t("article.resume", { n: stoppedAt })}
            </button>
          )}
        </header>
        <div className="reader-column">{article.locked ? <Locked /> : <Contents headings={article.toc} />}</div>
        {!article.locked && <ArticleBody article={article} />}
        <footer className="reader-column">
          {article.tags.length > 0 && (
            <ul className="mt-10 flex flex-wrap gap-2" aria-label={t("articles.tags")}>
              {article.tags.map((tag) => (
                <li key={tag.id}>
                  <Link to={`/articles?tag=${tag.slug}`} className="chip">
                    {tag.name}
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <Neighbours article={article} />
          {article.related.length > 0 && (
            <Section title={t("article.related")}>
              {article.related.map((related) => (
                <ArticleRow key={related.id} article={related} />
              ))}
            </Section>
          )}
        </footer>
      </article>
      {settingsOpen && (
        <Dialog title={t("prefs.title")} onClose={() => setSettingsOpen(false)}>
          <ReadingSettings />
        </Dialog>
      )}
    </div>
  );
}

export function Article() {
  const { slug = "" } = useParams();
  const { data, error, refetch } = useQuery(articleQuery(slug));
  if (data) return <Reader key={data.id} article={data} />;
  if (error instanceof ApiError && error.status === 404) return <NotFound />;
  if (error) return <Failure error={error} onRetry={() => void refetch()} />;
  return <Loading />;
}
