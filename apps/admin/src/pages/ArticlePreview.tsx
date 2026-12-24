import { useQuery } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { useMemo } from "react";
import { Link, useParams } from "react-router";
import { previewQuery } from "@/api/queries";
import type { ArticlePreview as Preview } from "@/api/types";
import { Load, PageHead } from "@/components/ui";
import { renderContent } from "@/lib/content";

function Body({ article }: { article: Preview }) {
  const html = useMemo(() => ({ __html: renderContent(article.content_html) }), [article.content_html]);
  return (
    <article className="panel mx-auto max-w-3xl p-6 sm:p-10">
      <p className="text-sm text-muted">
        {[article.category?.name, `${article.reading_minutes} daqiqa`, article.price && `${article.price.amount} ${article.price.currency}`].filter(Boolean).join(", ")}
      </p>
      <h2 className="mt-2 text-3xl leading-tight font-bold">{article.title}</h2>
      {article.excerpt && <p className="mt-3 text-lg text-muted">{article.excerpt}</p>}
      {article.cover_url && <img src={article.cover_url} alt="" className="mt-6 aspect-[2/1] w-full rounded-md object-cover" />}
      <div className="article-body mt-7" dangerouslySetInnerHTML={html} />
    </article>
  );
}

export function ArticlePreview() {
  const { id = "" } = useParams();
  const query = useQuery({ ...previewQuery(id), staleTime: 0 });
  return (
    <>
      <Link to={`/articles/${id}`} className="mb-3 inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden /> Tahrirlashga qaytish
      </Link>
      <PageHead title="Ko‘rib chiqish" note="Oxirgi saqlangan nusxa. Faqat jamoa ko‘radi." />
      <Load query={query}>{(article) => <Body article={article} />}</Load>
    </>
  );
}
