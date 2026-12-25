import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { linksQuery, profileQuery } from "@/api/queries";
import type { Profile } from "@/api/types";
import { ExternalLink } from "@/components/ExternalLink";
import { ProjectList } from "@/components/ProjectList";
import { Empty, Failure, Loading, Section } from "@/components/ui";
import { useTitle } from "@/hooks/useTitle";
import { useI18n } from "@/i18n";
import { sanitizeRich } from "@/lib/content";
import { formatMonth } from "@/lib/format";

function Entry({ when, title, place, children }: { when: string; title: string; place: ReactNode; children?: string }) {
  return (
    <li className="grid gap-x-8 gap-y-1 sm:grid-cols-[11rem_1fr]">
      <p className="text-[15px] text-muted sm:pt-0.5">{when}</p>
      <div>
        <h3 className="font-semibold">{title}</h3>
        <p className="text-[15px] text-muted">{place}</p>
        {children && <p className="mt-2 whitespace-pre-line">{children}</p>}
      </div>
    </li>
  );
}

function Skills({ skills }: Pick<Profile, "skills">) {
  const { t } = useI18n();
  return (
    <div className="grid gap-8 sm:grid-cols-3">
      {(["language", "technology", "skill"] as const).map((kind) => {
        const group = skills.filter((skill) => skill.kind === kind);
        if (group.length === 0) return null;
        return (
          <div key={kind}>
            <h3 className="mb-3 text-[15px] text-muted">{t(`about.${kind}`)}</h3>
            <ul className="space-y-2">
              {group.map((skill) => (
                <li key={skill.id} className="flex items-center justify-between gap-3">
                  <span>{skill.name}</span>
                  {skill.level && (
                    <span role="img" aria-label={t("about.level", { n: skill.level })} className="flex gap-1">
                      {[1, 2, 3, 4, 5].map((step) => (
                        <span key={step} className={`h-1.5 w-3 rounded-sm ${step <= skill.level! ? "bg-accent" : "bg-line"}`} />
                      ))}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}

export function About() {
  const { t, language } = useI18n();
  useTitle(t("nav.about"));
  const { data: profile, error, refetch } = useQuery(profileQuery);
  const links = useQuery(linksQuery).data?.items ?? [];
  if (error && !profile) return <Failure error={error} onRetry={() => void refetch()} />;
  if (!profile) return <Loading />;
  if (!profile.full_name) return <Empty title={t("about.empty")} hint={t("about.emptyHint")} />;

  const contacts = [
    profile.telegram_username && {
      href: `https://t.me/${profile.telegram_username}`,
      label: "Telegram",
      text: `@${profile.telegram_username}`,
    },
    profile.email && { href: `mailto:${profile.email}`, label: "Email", text: profile.email },
    profile.website && { href: profile.website, label: "Web", text: profile.website.replace(/^https?:\/\/|\/$/g, "") },
    ...links.filter((link) => link.kind !== "project").map((link) => ({ href: link.url, label: link.title, text: link.description || link.url.replace(/^https?:\/\/|\/$/g, "") })),
  ].filter((contact) => !!contact);

  return (
    <>
      <header className="flex flex-col gap-6 sm:flex-row sm:items-center">
        {profile.avatar_url && (
          <img src={profile.avatar_url} alt={profile.full_name} className="size-28 rounded-full object-cover" />
        )}
        <div>
          <h1 className="text-3xl leading-tight font-bold sm:text-4xl">{profile.full_name}</h1>
          {profile.headline && <p className="mt-1.5 text-lg text-muted">{profile.headline}</p>}
          {profile.location && <p className="mt-1 text-[15px] text-muted">{profile.location}</p>}
        </div>
      </header>
      {profile.bio_html && (
        <div
          className="rich mt-7 max-w-2xl text-[17px] leading-relaxed"
          dangerouslySetInnerHTML={{ __html: sanitizeRich(profile.bio_html) }}
        />
      )}
      {profile.experiences.length > 0 && (
        <Section title={t("about.experience")}>
          <ul className="space-y-7">
            {profile.experiences.map((job) => (
              <Entry
                key={job.id}
                when={`${formatMonth(job.started_on, language)} – ${job.ended_on ? formatMonth(job.ended_on, language) : t("about.now")}`}
                title={job.title}
                place={
                  <>
                    {job.url ? (
                      <ExternalLink href={job.url} className="text-link">
                        {job.company}
                      </ExternalLink>
                    ) : (
                      job.company
                    )}
                    {job.location && `, ${job.location}`}
                  </>
                }
              >
                {job.description}
              </Entry>
            ))}
          </ul>
        </Section>
      )}
      {profile.skills.length > 0 && (
        <Section title={t("about.skills")}>
          <Skills skills={profile.skills} />
        </Section>
      )}
      {profile.projects.length > 0 && (
        <Section title={t("about.projects")}>
          <ProjectList projects={profile.projects} />
        </Section>
      )}
      {profile.education.length > 0 && (
        <Section title={t("about.education")}>
          <ul className="space-y-7">
            {profile.education.map((school) => (
              <Entry
                key={school.id}
                when={`${school.start_year} – ${school.end_year ?? t("about.now")}`}
                title={school.institution}
                place={[school.degree, school.field].filter(Boolean).join(", ")}
              >
                {school.description}
              </Entry>
            ))}
          </ul>
        </Section>
      )}
      {contacts.length > 0 && (
        <Section title={t("about.contact")}>
          <dl className="grid gap-x-8 gap-y-3 sm:grid-cols-[auto_1fr]">
            {contacts.map((contact) => (
              <div key={contact.href} className="contents">
                <dt className="text-muted">{contact.label}</dt>
                <dd className="-mt-2 min-w-0 sm:mt-0">
                  <ExternalLink href={contact.href} className="text-link break-words">
                    {contact.text}
                  </ExternalLink>
                </dd>
              </div>
            ))}
          </dl>
        </Section>
      )}
    </>
  );
}
