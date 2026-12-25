import { Lock } from "lucide-react";
import { Link } from "react-router";
import type { ArticleCard } from "@/api/types";
import { useI18n } from "@/i18n";
import { formatDate, formatPrice } from "@/lib/format";

export function ArticleMeta({ article }: { article: ArticleCard }) {
  const { t, language } = useI18n();
  const parts = [
    article.author.name,
    article.published_at && formatDate(article.published_at, language),
    t("common.minutes", { n: article.reading_minutes }),
    article.price && formatPrice(article.price),
  ].filter(Boolean);
  return (
    <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
      {parts.map((part, index) => (
        <span key={index}>{part}</span>
      ))}
      {article.visibility === "members" && (
        <span className="inline-flex items-center gap-1 font-medium text-warn">
          <Lock className="size-3.5" aria-hidden />
          {t("articles.members")}
        </span>
      )}
    </p>
  );
}

function Cover({ url, className }: { url: string; className: string }) {
  return <img src={url} alt="" loading="lazy" className={`rounded-lg bg-line object-cover ${className}`} />;
}

/** The large form, for the one article that leads a page. */
export function LeadArticle({ article }: { article: ArticleCard }) {
  return (
    <article className="group relative">
      {article.cover_url && <Cover url={article.cover_url} className="mb-4 aspect-[2/1] w-full" />}
      {article.category && <p className="mb-1 text-sm font-medium text-accent">{article.category.name}</p>}
      <h3 className="font-serif text-2xl leading-snug font-semibold">
        <Link to={`/articles/${article.slug}`} className="after:absolute after:inset-0 group-hover:text-accent">
          {article.title}
        </Link>
      </h3>
      {article.excerpt && <p className="mt-2 mb-3 line-clamp-3 text-muted">{article.excerpt}</p>}
      <ArticleMeta article={article} />
    </article>
  );
}

export function ArticleRow({ article, note }: { article: ArticleCard; note?: string }) {
  const { t } = useI18n();
  return (
    <article className="group relative flex gap-4 border-t border-line py-5 first:border-t-0 first:pt-0">
      <div className="min-w-0 flex-1">
        <p className="mb-1 flex flex-wrap gap-x-3 text-sm">
          {article.category && <span className="font-medium text-accent">{article.category.name}</span>}
          {article.featured && <span className="text-muted">{t("articles.featured")}</span>}
          {article.tags.slice(0, 3).map((tag) => (
            <span key={tag.id} className="text-muted">
              #{tag.name}
            </span>
          ))}
        </p>
        <h3 className="font-serif text-lg leading-snug font-semibold">
          <Link to={`/articles/${article.slug}`} className="after:absolute after:inset-0 group-hover:text-accent">
            {article.title}
          </Link>
        </h3>
        {article.excerpt && <p className="mt-1 mb-2 line-clamp-2 text-[15px] text-muted">{article.excerpt}</p>}
        <ArticleMeta article={article} />
        {(note || article.progress > 0) && (
          <p className="mt-2 text-sm text-muted">{note ?? t("articles.progress", { n: article.progress })}</p>
        )}
      </div>
      {article.cover_url && <Cover url={article.cover_url} className="size-22 shrink-0 sm:h-28 sm:w-44" />}
    </article>
  );
}
