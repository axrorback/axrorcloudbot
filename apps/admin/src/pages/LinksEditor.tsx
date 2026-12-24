import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { request } from "@/api/client";
import { API, useAction } from "@/api/hooks";
import { linksQuery } from "@/api/queries";
import { LINK_KINDS, type SiteLink } from "@/api/types";
import { Repeater, withKeys, withoutKeys } from "@/components/Repeater";
import { Load, PageHead, SelectField, TextField } from "@/components/ui";

const KINDS = Object.fromEntries(
  LINK_KINDS.map((kind) => [kind, { github: "GitHub", linkedin: "LinkedIn", website: "Veb-sayt", telegram: "Telegram", youtube: "YouTube", x: "X", instagram: "Instagram", project: "Loyiha", other: "Boshqa" }[kind]]),
) as Record<SiteLink["kind"], string>;

function Form({ links }: { links: SiteLink[] }) {
  const [rows, setRows] = useState(() => withKeys(links));
  const save = useAction(() => request(`${API}/links`, { method: "PUT", body: { items: withoutKeys(rows) } }), { done: "Havolalar saqlandi" });
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate(undefined);
      }}
    >
      <PageHead title="Havolalar" note="Botdagi “Havolalar” bo‘limi va saytda shu tartibda ko‘rinadi.">
        <button className="button-primary" disabled={save.isPending}>
          Saqlash
        </button>
      </PageHead>
      <Repeater<SiteLink> title="Ro‘yxat" name={(row) => row.title} rows={rows} blank={{ title: "", url: "", kind: "website", description: "" }} onChange={setRows}>
        {(row, set) => (
          <div className="grid gap-3 sm:grid-cols-2">
            <TextField label="Nomi" required maxLength={100} value={row.title} onChange={(title) => set({ title })} />
            <SelectField label="Turi" value={row.kind} options={KINDS} onChange={(kind) => set({ kind })} />
            <TextField label="Manzil" type="url" required maxLength={500} placeholder="https://" value={row.url} onChange={(url) => set({ url })} />
            <TextField label="Izoh" maxLength={300} value={row.description} onChange={(description) => set({ description })} />
          </div>
        )}
      </Repeater>
    </form>
  );
}

export function LinksEditor() {
  const query = useQuery({ ...linksQuery, staleTime: 0, gcTime: 0 });
  return <Load query={query}>{(data) => <Form links={data.items} />}</Load>;
}
