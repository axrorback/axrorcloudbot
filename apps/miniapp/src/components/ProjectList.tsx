import type { Project } from "@/api/types";
import { useI18n } from "@/i18n";
import { ExternalLink } from "./ExternalLink";

export function ProjectList({ projects }: { projects: Project[] }) {
  const { t } = useI18n();
  return (
    <ul className="grid gap-x-8 gap-y-7 sm:grid-cols-2">
      {projects.map((project) => (
        <li key={project.id}>
          {project.image_url && (
            <img
              src={project.image_url}
              alt=""
              loading="lazy"
              className="mb-3 aspect-video w-full rounded-lg bg-line object-cover"
            />
          )}
          <h3 className="font-semibold">{project.title}</h3>
          {project.summary && <p className="mt-1 text-[15px] whitespace-pre-line text-muted">{project.summary}</p>}
          {project.technologies.length > 0 && (
            <p className="mt-2 font-mono text-[13px] text-muted">{project.technologies.join(", ")}</p>
          )}
          <p className="mt-2 flex gap-4 text-[15px]">
            {project.url && (
              <ExternalLink href={project.url} className="text-link">
                {t("about.visit")}
              </ExternalLink>
            )}
            {project.repo_url && (
              <ExternalLink href={project.repo_url} className="text-link">
                {t("about.source")}
              </ExternalLink>
            )}
          </p>
        </li>
      ))}
    </ul>
  );
}
