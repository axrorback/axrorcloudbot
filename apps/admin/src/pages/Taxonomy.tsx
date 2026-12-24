import { useQuery } from "@tanstack/react-query";
import { Pencil, Trash2 } from "lucide-react";
import { useState } from "react";
import { request } from "@/api/client";
import { API, useAction } from "@/api/hooks";
import { categoriesQuery, tagsQuery } from "@/api/queries";
import type { Category, Tag } from "@/api/types";
import { Confirm, Dialog, Empty, Load, PageHead, Panel, TextField } from "@/components/ui";

type Kind = "categories" | "tags";
type Item = Partial<Category> & Pick<Tag, "name" | "slug">;

function EditDialog({ kind, item, onClose }: { kind: Kind; item: Item; onClose: () => void }) {
  const [name, setName] = useState(item.name);
  const [slug, setSlug] = useState(item.slug);
  const [description, setDescription] = useState(item.description ?? "");
  const [position, setPosition] = useState(String(item.position ?? 0));
  const save = useAction(
    () =>
      request(`${API}/${kind}${item.id ? `/${item.id}` : ""}`, {
        method: item.id ? "PUT" : "POST",
        body: kind === "tags" ? { name, slug } : { name, slug, description, position: Number(position) },
      }),
    { refresh: [kind, "articles"], done: "Saqlandi", onDone: onClose },
  );
  return (
    <Dialog title={kind === "tags" ? "Teg" : "Bo‘lim"} onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          save.mutate(undefined);
        }}
      >
        <TextField label="Nomi" required maxLength={kind === "tags" ? 50 : 80} value={name} onChange={setName} />
        <TextField label="Manzil (slug)" maxLength={80} pattern="[a-z0-9]+(-[a-z0-9]+)*" value={slug} onChange={setSlug} hint="Bo‘sh qoldirilsa, nomidan yasaladi." />
        {kind === "categories" && (
          <>
            <TextField label="Tavsif" area={2} maxLength={300} value={description} onChange={setDescription} />
            <TextField label="Tartib raqami" type="number" min={0} max={10000} value={position} onChange={setPosition} hint="Kichik raqam oldin turadi." />
          </>
        )}
        <div className="flex justify-end">
          <button className="button-primary" disabled={!name.trim() || save.isPending}>
            Saqlash
          </button>
        </div>
      </form>
    </Dialog>
  );
}

function TermPanel({ kind, title, items }: { kind: Kind; title: string; items: (Category | Tag)[] }) {
  const [editing, setEditing] = useState<Item | null>(null);
  const remove = useAction((id: string) => request<void>(`${API}/${kind}/${id}`, { method: "DELETE" }), {
    refresh: [kind, "articles"],
    done: "O‘chirildi",
  });
  return (
    <Panel
      title={title}
      action={
        <button className="button-quiet" onClick={() => setEditing({ name: "", slug: "" })}>
          Qo‘shish
        </button>
      }
    >
      {items.length === 0 ? (
        <Empty>Hali qo‘shilmagan.</Empty>
      ) : (
        <ul className="divide-y divide-line">
          {items.map((item) => (
            <li key={item.id} className="flex items-center gap-2 py-2">
              <span className="min-w-0 flex-1">
                <span className="font-medium">{item.name}</span>
                <span className="block text-sm text-muted">
                  {item.slug}, {item.article_count} maqola
                </span>
              </span>
              <button className="icon-button" aria-label={`${item.name}: tahrirlash`} onClick={() => setEditing(item)}>
                <Pencil className="size-4" aria-hidden />
              </button>
              <Confirm
                label="O‘chirish"
                className="icon-button"
                question={`“${item.name}” o‘chiriladi. Maqolalar saqlanib qoladi, faqat bu belgi olib tashlanadi.`}
                onConfirm={() => remove.mutate(item.id)}
              >
                <Trash2 className="size-4" aria-hidden />
              </Confirm>
            </li>
          ))}
        </ul>
      )}
      {editing && <EditDialog kind={kind} item={editing} onClose={() => setEditing(null)} />}
    </Panel>
  );
}

export function Taxonomy() {
  const categories = useQuery(categoriesQuery);
  const tags = useQuery(tagsQuery);
  return (
    <>
      <PageHead title="Bo‘lim va teglar" />
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <Load query={categories}>{(data) => <TermPanel kind="categories" title="Bo‘limlar" items={data.items} />}</Load>
        <Load query={tags}>{(data) => <TermPanel kind="tags" title="Teglar" items={data.items} />}</Load>
      </div>
    </>
  );
}
