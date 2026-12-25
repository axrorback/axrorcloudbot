import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { homeQuery } from "@/api/queries";
import type { Home as HomeData } from "@/api/types";
import { ArticleRow, LeadArticle } from "@/components/ArticleRow";
import { ExternalLink } from "@/components/ExternalLink";
import { ProjectList } from "@/components/ProjectList";
import { Empty, Failure, Loading, Section } from "@/components/ui";
import { useTitle } from "@/hooks/useTitle";
import { useI18n } from "@/i18n";
import { formatDate } from "@/lib/format";
import { useSession } from "@/stores/session";

function Intro({ profile }: Pick<HomeData, "profile">) {
  const { t } = useI18n();
  const user = useSession((state) => state.user);
  return (
    <section>
      <p className="text-muted">
        {user ? t("home.hello", { name: user.first_name || user.display_name }) : t("home.welcome")}
      </p>
      <div className="mt-3 flex items-center gap-5">
        {profile.avatar_url && (
          <img src={profile.avatar_url} alt="" className="size-20 shrink-0 rounded-full object-cover sm:size-24" />
        )}
        <div className="min-w-0">
          <h1 className="text-[1.9rem] leading-tight font-bold sm:text-4xl">{profile.full_name || "Axror Cloud"}</h1>
          {profile.headline && <p className="mt-1.5 text-[17px] text-muted">{profile.headline}</p>}
        </div>
      </div>
      <div className="mt-6 flex flex-wrap gap-3">
        <Link to="/support/new" className="button-primary">
          {t("home.ask")}
        </Link>
        <Link to="/about" className="button-quiet">
          {t("nav.about")}
        </Link>
        <Link to="/links" className="button-quiet">
          {t("nav.links")}
        </Link>
      </div>
    </section>
  );
}

function Updates({ updates }: Pick<HomeData, "updates">) {
  const { t, language } = useI18n();
  return (
    <ul className="space-y-4">
      {updates.map((update) => (
        <li key={update.kind + update.at + update.title}>
          <p className="text-sm text-muted">
            {t(`update.${update.kind}`)}, <time dateTime={update.at}>{formatDate(update.at, language)}</time>
          </p>
          {update.kind === "article" ? (
            <Link to={`/articles/${update.slug}`} className="font-medium hover:text-accent">
              {update.title}
            </Link>
          ) : update.url ? (
            <ExternalLink href={update.url} className="font-medium hover:text-accent">
              {update.title}
            </ExternalLink>
          ) : (
            <Link to="/about" className="font-medium hover:text-accent">
              {update.title}
            </Link>
          )}
        </li>
      ))}
    </ul>
  );
}

export function Home() {
  const { t } = useI18n();
  const { data, error, refetch } = useQuery(homeQuery);
  useTitle();
  if (error && !data) return <Failure error={error} onRetry={() => void refetch()} />;
  if (!data) return <Loading />;

  const lead = data.featured.find((article) => article.cover_url) ?? data.featured[0];
  const featured = data.featured.filter((article) => article !== lead);
  const shown = new Set(data.featured.map((article) => article.id));
  const latest = data.latest.filter((article) => !shown.has(article.id));
  const all = (
    <Link to="/articles" className="text-link text-[15px]">
      {t("common.all")}
    </Link>
  );

  return (
    <>
      <Intro profile={data.profile} />
      {lead && (
        <Section title={t("home.featured")} action={all}>
          <div className={featured.length ? "grid gap-8 md:grid-cols-[1.2fr_1fr]" : "max-w-2xl"}>
            <LeadArticle article={lead} />
            {featured.length > 0 && (
              <div>
                {featured.map((article) => (
                  <ArticleRow key={article.id} article={{ ...article, cover_url: "", featured: false }} />
                ))}
              </div>
            )}
          </div>
        </Section>
      )}
      {latest.length > 0 && (
        <Section title={t("home.latest")} action={lead ? undefined : all}>
          {latest.map((article) => (
            <ArticleRow key={article.id} article={article} />
          ))}
        </Section>
      )}
      {!lead && latest.length === 0 && <Empty title={t("home.empty")} hint={t("home.emptyHint")} />}
      {data.projects.length > 0 && (
        <Section
          title={t("home.projects")}
          action={
            <Link to="/about" className="text-link text-[15px]">
              {t("common.all")}
            </Link>
          }
        >
          <ProjectList projects={data.projects} />
        </Section>
      )}
      <div className="mt-11 grid gap-10 md:grid-cols-2">
        {data.updates.length > 0 && (
          <section>
            <h2 className="mb-4 text-xl font-semibold">{t("home.updates")}</h2>
            <Updates updates={data.updates} />
          </section>
        )}
        <section className="self-start rounded-xl bg-tint p-6">
          <h2 className="text-xl font-semibold">{t("home.contactTitle")}</h2>
          <p className="mt-2 mb-5">{t("home.contactText")}</p>
          <Link to="/support/new" className="button-primary">
            {t("home.ask")}
          </Link>
        </section>
      </div>
    </>
  );
}
