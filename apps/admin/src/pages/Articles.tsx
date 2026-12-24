import { useQuery } from "@tanstack/react-query";
import { Star } from "lucide-react";
import { Link } from "react-router";
import { articlesQuery, categoriesQuery } from "@/api/queries";
import { ArticleBadge } from "@/components/badges";
import { Empty, Filter, Load, PageHead, Pager, SearchField, useFilters } from "@/components/ui";
import { formatDateTime, formatNumber } from "@/lib/format";
import { ARTICLE_STATUS, VISIBILITY } from "@/lib/labels";

export function Articles() {
  const [filters, set] = useFilters(["q", "status", "visibility", "category_id"]);
  const query = useQuery(articlesQuery(filters));
  const categories = useQuery(categoriesQuery).data?.items ?? [];
  const create = (
    <Link to="/articles/new" className="button-primary">
      Yangi maqola
    </Link>
  );
  return (
    <>
      <PageHead title="Maqolalar">{create}</PageHead>
      <div className="mb-4 flex flex-wrap gap-2">
        <SearchField label="Sarlavha bo‘yicha qidirish" value={filters.q ?? ""} onSearch={(value) => set("q", value)} />
        <Filter label="Holat" value={filters.status ?? ""} options={ARTICLE_STATUS} onChange={(value) => set("status", value)} />
        <Filter label="Kimga" value={filters.visibility ?? ""} options={VISIBILITY} onChange={(value) => set("visibility", value)} />
        <Filter
          label="Bo‘lim"
          value={filters.category_id ?? ""}
          options={Object.fromEntries(categories.map((category) => [category.id, category.name]))}
          onChange={(value) => set("category_id", value)}
        />
      </div>
      <div className="panel">
        <Load query={query}>
          {(data) =>
            data.items.length === 0 ? (
              <Empty action={create}>Maqola topilmadi.</Empty>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Sarlavha</th>
                        <th>Holat</th>
                        <th>Kimga</th>
                        <th>Bo‘lim</th>
                        <th className="text-right">Ko‘rishlar</th>
                        <th>Yangilangan</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.items.map((article) => (
                        <tr key={article.id}>
                          <td className="min-w-64">
                            <Link to={`/articles/${article.id}`} className="font-medium hover:text-accent">
                              {article.title}
                            </Link>
                            {article.featured && <Star className="ml-1.5 inline size-4 fill-warn text-warn" aria-label="Tanlangan" />}
                            <span className="block text-sm text-muted">{article.author.name}</span>
                          </td>
                          <td>
                            <ArticleBadge status={article.status} />
                            {article.status === "scheduled" && <span className="mt-1 block text-sm whitespace-nowrap text-muted">{formatDateTime(article.scheduled_at)}</span>}
                          </td>
                          <td className="whitespace-nowrap">{VISIBILITY[article.visibility]}</td>
                          <td>{article.category?.name ?? "—"}</td>
                          <td className="text-right tabular-nums">{formatNumber(article.view_count)}</td>
                          <td className="whitespace-nowrap text-muted">{formatDateTime(article.updated_at)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <Pager data={data} onPage={(page) => set("page", page)} />
              </>
            )
          }
        </Load>
      </div>
    </>
  );
}
