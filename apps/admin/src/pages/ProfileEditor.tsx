import { useQuery } from "@tanstack/react-query";
import { lazy, Suspense, useState, type FormEvent } from "react";
import { request } from "@/api/client";
import { API, useAction } from "@/api/hooks";
import { profileQuery } from "@/api/queries";
import type { Education, Experience, Profile, Project, Skill } from "@/api/types";
import { ImageField } from "@/components/MediaPicker";
import { Repeater, withKeys, withoutKeys } from "@/components/Repeater";
import { Check, Load, Loading, PageHead, Panel, SelectField, TextField } from "@/components/ui";

const RichEditor = lazy(() => import("@/features/editor/RichEditor"));

const EXPERIENCE: Experience = { company: "", title: "", location: "", url: "", started_on: "", ended_on: null, description: "" };
const EDUCATION: Education = { institution: "", degree: "", field: "", start_year: new Date().getFullYear(), end_year: null, description: "" };
const SKILL: Skill = { name: "", kind: "technology", level: null };
const PROJECT: Project = { title: "", summary: "", url: "", repo_url: "", technologies: [], image_media_id: null, image_url: "", featured: false };
const LEVELS = { "": "—", "1": "1", "2": "2", "3": "3", "4": "4", "5": "5" };

function Form({ profile }: { profile: Profile }) {
  const [basic, setBasic] = useState(profile);
  const [experiences, setExperiences] = useState(() => withKeys(profile.experiences));
  const [education, setEducation] = useState(() => withKeys(profile.education));
  const [skills, setSkills] = useState(() => withKeys(profile.skills));
  const [projects, setProjects] = useState(() => withKeys(profile.projects));
  const change = (part: Partial<Profile>) => setBasic((old) => ({ ...old, ...part }));

  const save = useAction(
    () =>
      request<Profile>(`${API}/profile`, {
        method: "PUT",
        body: {
          ...basic,
          telegram_username: basic.telegram_username.replace(/^@/, ""),
          experiences: withoutKeys(experiences),
          education: withoutKeys(education),
          skills: withoutKeys(skills),
          projects: withoutKeys(projects).map((project) => ({ ...project, technologies: project.technologies.map((name) => name.trim()).filter(Boolean) })),
        },
      }),
    { done: "Profil saqlandi", refresh: ["media"] },
  );

  return (
    <form
      className="space-y-5"
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        save.mutate(undefined);
      }}
    >
      <PageHead title="Profil" note="“Men haqimda” sahifasidagi hamma ma’lumot shu yerdan olinadi.">
        <button className="button-primary" disabled={save.isPending}>
          {save.isPending ? "Saqlanmoqda" : "Saqlash"}
        </button>
      </PageHead>
      <Panel title="Asosiy ma’lumot">
        <div className="grid gap-5 sm:grid-cols-[9rem_1fr]">
          <ImageField label="Rasm" url={basic.avatar_url} className="aspect-square" onChange={(avatar_media_id, avatar_url) => change({ avatar_media_id, avatar_url })} />
          <div className="grid content-start gap-4 sm:grid-cols-2">
            <TextField label="Ism va familiya" required maxLength={120} value={basic.full_name} onChange={(full_name) => change({ full_name })} />
            <TextField label="Mutaxassislik" maxLength={200} value={basic.headline} onChange={(headline) => change({ headline })} />
            <TextField label="Joylashuv" maxLength={120} value={basic.location} onChange={(location) => change({ location })} />
            <TextField label="Email" type="email" maxLength={200} value={basic.email} onChange={(email) => change({ email })} hint="Saytda hammaga ko‘rinadi." />
            <TextField label="Telegram" maxLength={64} placeholder="@username" value={basic.telegram_username} onChange={(telegram_username) => change({ telegram_username })} />
            <TextField label="Veb-sayt" type="url" maxLength={500} value={basic.website} onChange={(website) => change({ website })} />
          </div>
        </div>
        <p className="mt-5 mb-1.5 text-sm font-medium">Tarjimai hol</p>
        <Suspense fallback={<Loading />}>
          <RichEditor simple label="Tarjimai hol" initial={profile.bio_html} onChange={(bio_html) => change({ bio_html })} />
        </Suspense>
      </Panel>
      <Repeater title="Ish tajribasi" name={(row) => row.company} rows={experiences} blank={EXPERIENCE} onChange={setExperiences}>
        {(row, set) => (
          <div className="grid gap-3 sm:grid-cols-2">
            <TextField label="Lavozim" required maxLength={150} value={row.title} onChange={(title) => set({ title })} />
            <TextField label="Kompaniya" required maxLength={150} value={row.company} onChange={(company) => set({ company })} />
            <TextField label="Boshlangan sana" type="date" required value={row.started_on} onChange={(started_on) => set({ started_on })} />
            <TextField label="Tugagan sana" type="date" value={row.ended_on ?? ""} onChange={(value) => set({ ended_on: value || null })} hint="Hozir ham ishlayotgan bo‘lsangiz, bo‘sh qoldiring." />
            <TextField label="Joylashuv" maxLength={120} value={row.location} onChange={(location) => set({ location })} />
            <TextField label="Kompaniya sayti" type="url" maxLength={500} value={row.url} onChange={(url) => set({ url })} />
            <TextField label="Tavsif" className="sm:col-span-2" area={3} maxLength={5000} value={row.description} onChange={(description) => set({ description })} />
          </div>
        )}
      </Repeater>
      <Repeater title="Ko‘nikmalar" name={(row) => row.name} rows={skills} blank={SKILL} onChange={setSkills}>
        {(row, set) => (
          <div className="grid gap-3 sm:grid-cols-[1fr_14rem_7rem]">
            <TextField label="Nomi" required maxLength={80} value={row.name} onChange={(name) => set({ name })} />
            <SelectField label="Turi" value={row.kind} options={{ language: "Dasturlash tili", technology: "Texnologiya", skill: "Yo‘nalish" }} onChange={(kind) => set({ kind })} />
            <SelectField<string> label="Daraja" value={row.level?.toString() ?? ""} options={LEVELS} onChange={(level) => set({ level: level ? Number(level) : null })} />
          </div>
        )}
      </Repeater>
      <Repeater title="Loyihalar" name={(row) => row.title} rows={projects} blank={PROJECT} onChange={setProjects}>
        {(row, set) => (
          <div className="grid gap-4 sm:grid-cols-[11rem_1fr]">
            <ImageField label="Rasm" className="aspect-video" url={row.image_url} onChange={(image_media_id, image_url) => set({ image_media_id, image_url })} />
            <div className="grid gap-3 sm:grid-cols-2">
              <TextField label="Nomi" required maxLength={150} value={row.title} onChange={(title) => set({ title })} />
              <TextField label="Texnologiyalar" placeholder="Go, Redis" value={row.technologies.join(",")} onChange={(value) => set({ technologies: value ? value.split(",") : [] })} hint="Vergul bilan ajrating." />
              <TextField label="Havola" type="url" maxLength={500} value={row.url} onChange={(url) => set({ url })} />
              <TextField label="Manba kodi" type="url" maxLength={500} value={row.repo_url} onChange={(repo_url) => set({ repo_url })} />
              <TextField label="Tavsif" className="sm:col-span-2" area={3} maxLength={2000} value={row.summary} onChange={(summary) => set({ summary })} />
              <Check label="Bosh sahifada ko‘rsatish" checked={row.featured} onChange={(featured) => set({ featured })} />
            </div>
          </div>
        )}
      </Repeater>
      <Repeater title="Ta’lim" name={(row) => row.institution} rows={education} blank={EDUCATION} onChange={setEducation}>
        {(row, set) => (
          <div className="grid gap-3 sm:grid-cols-2">
            <TextField label="O‘quv yurti" className="sm:col-span-2" required maxLength={200} value={row.institution} onChange={(institution) => set({ institution })} />
            <TextField label="Daraja" maxLength={150} value={row.degree} onChange={(degree) => set({ degree })} />
            <TextField label="Yo‘nalish" maxLength={150} value={row.field} onChange={(field) => set({ field })} />
            <TextField label="Boshlangan yil" type="number" required min={1950} max={2100} value={String(row.start_year || "")} onChange={(value) => set({ start_year: Number(value) })} />
            <TextField label="Tugagan yil" type="number" min={1950} max={2100} value={row.end_year?.toString() ?? ""} onChange={(value) => set({ end_year: value ? Number(value) : null })} />
            <TextField label="Tavsif" className="sm:col-span-2" area={2} maxLength={3000} value={row.description} onChange={(description) => set({ description })} />
          </div>
        )}
      </Repeater>
    </form>
  );
}

export function ProfileEditor() {
  // Always the latest text: an old copy must not overwrite a colleague's change.
  const query = useQuery({ ...profileQuery, staleTime: 0, gcTime: 0 });
  return <Load query={query}>{(profile) => <Form profile={profile} />}</Load>;
}
