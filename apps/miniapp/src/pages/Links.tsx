import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight } from "lucide-react";
import { linksQuery } from "@/api/queries";
import { ExternalLink } from "@/components/ExternalLink";
import { Empty, Failure, Loading, PageTitle } from "@/components/ui";
import { useTitle } from "@/hooks/useTitle";
import { useI18n } from "@/i18n";

export function Links() {
  const { t } = useI18n();
  useTitle(t("nav.links"));
  const { data, error, refetch } = useQuery(linksQuery);
  return (
    <>
      <PageTitle>{t("nav.links")}</PageTitle>
      {error && !data ? (
        <Failure error={error} onRetry={() => void refetch()} />
      ) : !data ? (
        <Loading />
      ) : data.items.length === 0 ? (
        <Empty title={t("links.empty")} />
      ) : (
        <ul className="max-w-2xl divide-y divide-line border-y border-line">
          {data.items.map((link) => (
            <li key={link.id}>
              <ExternalLink href={link.url} className="group flex items-center gap-4 py-4">
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold group-hover:text-accent">{link.title}</span>
                  <span className="block truncate text-[15px] text-muted">
                    {link.description || new URL(link.url).hostname.replace(/^www\./, "")}
                  </span>
                </span>
                <ArrowUpRight className="size-5 shrink-0 text-muted group-hover:text-accent" aria-hidden />
              </ExternalLink>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
