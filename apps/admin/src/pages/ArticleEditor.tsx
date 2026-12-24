import { useQuery } from "@tanstack/react-query";
import type { Editor } from "ckeditor5";
import { ArrowLeft, ImagePlus } from "lucide-react";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Link, useBlocker, useNavigate, useParams } from "react-router";
import { request } from "@/api/client";
import { API, useAction } from "@/api/hooks";
import { articleQuery, categoriesQuery, tagsQuery } from "@/api/queries";
import type { Article, ArticleInput, Media, Tag } from "@/api/types";
import { ArticleBadge } from "@/components/badges";
import { ImageField, MediaPicker } from "@/components/MediaPicker";
import { Check, Confirm, Dialog, Load, Loading, PageHead, Panel, SelectField, TextField } from "@/components/ui";
import { config } from "@/lib/config";
import { formatDateTime, toLocalInput } from "@/lib/format";
import { VISIBILITY } from "@/lib/labels";
import { useCan } from "@/stores/session";
import { useToast } from "@/stores/toast";

const RichEditor = lazy(() => import("@/features/editor/RichEditor"));

const EMPTY: ArticleInput = {
  title: "", slug: "", excerpt: "", content_html: "", cover_media_id: null, category_id: null, tag_ids: [], visibility: "public",
  featured: false, protected: false, price: null, reading_minutes: null, seo: { title: "", description: "", keywords: "" }, version: 0,
};

const toInput = (article: Article): ArticleInput => ({
  title: article.title,
  slug: article.slug,
  excerpt: article.excerpt,
  content_html: article.content_html ?? "",
  cover_media_id: article.cover_media_id,
  category_id: article.category?.id ?? null,
  tag_ids: article.tags.map((tag) => tag.id),
  visibility: article.visibility,
  featured: article.featured,
  protected: article.protected,
  price: article.price,
  reading_minutes: article.reading_override ? article.reading_minutes : null,
  seo: article.seo,
  version: article.version,
});

function TagPicker({ value, onChange }: { value: string[]; onChange: (ids: string[]) => void }) {
  const tags = useQuery(tagsQuery).data?.items ?? [];
  const can = useCan();
  const [name, setName] = useState("");
  const create = useAction((text: string) => request<Tag>(`${API}/tags`, { method: "POST", body: { name: text } }), {
    refresh: ["tags"],
    onDone: (tag) => {
      onChange([...value, tag.id]);
      setName("");
    },
  });
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-medium">Teglar</legend>
      <div className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto">
        {tags.map((tag) => {
          const on = value.includes(tag.id);
          return (
            <button
              key={tag.id}
              type="button"
              aria-pressed={on}
              className="min-h-7 rounded border border-line px-2 text-sm aria-pressed:border-accent aria-pressed:bg-tint"
              onClick={() => onChange(on ? value.filter((id) => id !== tag.id) : [...value, tag.id])}
            >
              {tag.name}
            </button>
          );
        })}
      </div>
      {can("taxonomy.manage") && (
        <div className="mt-2 flex gap-2">
          <input aria-label="Yangi teg" placeholder="Yangi teg" maxLength={50} className="field" value={name} onChange={(event) => setName(event.target.value)} />
          <button type="button" className="button-quiet" disabled={!name.trim() || create.isPending} onClick={() => create.mutate(name.trim())}>
            Qo‘shish
          </button>
        </div>
      )}
    </fieldset>
  );
}

function ScheduleDialog({ initial, onSchedule, onClose }: { initial: string | null; onSchedule: (iso: string) => void; onClose: () => void }) {
  const [value, setValue] = useState(toLocalInput(initial));
  const [opened] = useState(() => Date.now());
  const past = value !== "" && Date.parse(value) <= opened;
  return (
    <Dialog title="Chiqarishni rejalashtirish" onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onSchedule(new Date(value).toISOString());
        }}
      >
        <TextField label="Sana va vaqt" type="datetime-local" required value={value} onChange={setValue} hint={past ? "Kelajakdagi vaqtni tanlang." : "Sizning mahalliy vaqtingiz bo‘yicha."} />
        <div className="mt-5 flex justify-end">
          <button className="button-primary" disabled={!value || past}>
            Rejalashtirish
          </button>
        </div>
      </form>
    </Dialog>
  );
}

function Form({ article }: { article: Article | null }) {
  const navigate = useNavigate();
  const can = useCan();
  const show = useToast((state) => state.show);
  const categories = useQuery(categoriesQuery).data?.items ?? [];
  const [saved, setSaved] = useState(article);
  const [input, setInput] = useState<ArticleInput>(article ? toInput(article) : EMPTY);
  const [cover, setCover] = useState(article?.cover_url ?? "");
  const [dirty, setDirty] = useState(false);
  const [words, setWords] = useState(0);
  const [picking, setPicking] = useState(false);
  const [scheduling, setScheduling] = useState(false);
  const editor = useRef<Editor | null>(null);
  const leaving = useRef(false); // set when we navigate away ourselves

  function change(part: Partial<ArticleInput>) {
    setInput((old) => ({ ...old, ...part }));
    setDirty(true);
  }

  async function save(): Promise<Article> {
    const result = await request<Article>(saved ? `${API}/articles/${saved.id}` : `${API}/articles`, {
      method: saved ? "PUT" : "POST",
      body: { ...input, title: input.title.trim() },
    });
    setSaved(result);
    setInput((old) => ({ ...old, slug: result.slug, version: result.version }));
    setDirty(false);
    return result;
  }

  /** Saves pending changes first, so what is published is what is on the screen. */
  const step = useAction(
    async ({ path, body }: { path?: string; body?: unknown }) => {
      const current = dirty || !saved ? await save() : saved;
      if (!path) return current;
      const result = await request<Article>(`${API}/articles/${current.id}/${path}`, { method: "POST", body });
      setSaved(result);
      setInput((old) => ({ ...old, version: result.version }));
      return result;
    },
    { refresh: ["articles", "dashboard", "categories", "tags"] },
  );
  const run = (done: string, path?: string, body?: unknown) =>
    step.mutate(
      { path, body },
      {
        onSuccess: (result) => {
          show(done);
          if (!article) {
            leaving.current = true;
            void navigate(`/articles/${result.id}`, { replace: true });
          }
        },
      },
    );

  const remove = useAction(() => request<void>(`${API}/articles/${saved!.id}`, { method: "DELETE" }), {
    refresh: ["articles", "dashboard"],
    done: "Maqola o‘chirildi",
    onDone: () => {
      leaving.current = true;
      void navigate("/articles");
    },
  });

  const blocker = useBlocker(() => dirty && !leaving.current);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  function insert(media: Media) {
    setPicking(false);
    const target = editor.current;
    if (!target) return;
    if (media.kind === "image") {
      target.execute("insertImage", { source: media.url });
    } else {
      const view = target.data.processor.toView(`<${media.kind} src="${media.url.replaceAll("&", "&amp;")}" controls="controls"></${media.kind}>`);
      target.model.insertContent(target.data.toModel(view));
    }
    target.editing.view.focus();
  }

  const status = saved?.status ?? "draft";
  const busy = step.isPending || remove.isPending;
  const ready = input.title.trim() !== "" && !busy;
  const priceValid = !input.price || /^\d{1,10}(\.\d{1,2})?$/.test(input.price.amount);

  return (
    <>
      <Link to="/articles" className="mb-3 inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden /> Maqolalar
      </Link>
      <PageHead
        title={saved ? "Maqolani tahrirlash" : "Yangi maqola"}
        note={
          <span className="flex flex-wrap items-center gap-2">
            <ArticleBadge status={status} />
            {status === "scheduled" && formatDateTime(saved!.scheduled_at)}
            {status === "published" && formatDateTime(saved!.published_at)}
            <span role="status">{dirty ? "Saqlanmagan o‘zgarishlar bor" : saved ? "Saqlangan" : ""}</span>
          </span>
        }
      >
        {saved && !dirty && (
          <Link to={`/articles/${saved.id}/preview`} className="button-quiet">
            Ko‘rib chiqish
          </Link>
        )}
        {status === "published" && saved?.visibility !== "private" && config.site_url && (
          <a href={`${config.site_url}/articles/${saved!.slug}`} target="_blank" rel="noopener noreferrer" className="button-quiet">
            Saytda ochish
          </a>
        )}
        <button className="button-quiet" disabled={!ready || !dirty || !priceValid} onClick={() => run("Saqlandi")}>
          {status === "draft" ? "Qoralamani saqlash" : "Saqlash"}
        </button>
        {can("articles.publish") && (
          <>
            {status !== "published" && (
              <button className="button-quiet" disabled={!ready || !priceValid} onClick={() => setScheduling(true)}>
                Rejalashtirish
              </button>
            )}
            {status !== "draft" && (
              <Confirm
                label="Qoralamaga qaytarish"
                question="Maqola o‘quvchilarga ko‘rinmay qoladi. Davom etilsinmi?"
                disabled={!ready}
                onConfirm={() => run("Qoralamaga qaytarildi", "unpublish")}
              />
            )}
            {status !== "published" && (
              <button className="button-primary" disabled={!ready || !priceValid} onClick={() => run("Maqola chiqarildi", "publish")}>
                Chiqarish
              </button>
            )}
          </>
        )}
      </PageHead>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="min-w-0 space-y-4">
          <TextField label="Sarlavha" required maxLength={200} value={input.title} onChange={(title) => change({ title })} />
          <TextField label="Qisqa tavsif" area={2} maxLength={500} value={input.excerpt} onChange={(excerpt) => change({ excerpt })} />
          <div>
            <div className="mb-1.5 flex items-end justify-between gap-3">
              <span className="text-sm font-medium">Matn</span>
              <button type="button" className="button-quiet" onClick={() => setPicking(true)}>
                <ImagePlus className="size-4" aria-hidden /> Fayllardan qo‘shish
              </button>
            </div>
            <Suspense fallback={<Loading />}>
              <RichEditor
                label="Maqola matni"
                initial={article?.content_html ?? ""}
                onReady={(ready) => {
                  editor.current = ready;
                }}
                onChange={(content_html) => change({ content_html })}
                onWords={setWords}
              />
            </Suspense>
            <p className="mt-1.5 text-sm text-muted">{words} so‘z</p>
          </div>
        </div>
        <div className="space-y-4">
          <Panel title="Chiqarish">
            <div className="space-y-4">
              <SelectField label="Kim o‘qiy oladi" value={input.visibility} options={VISIBILITY} onChange={(visibility) => change({ visibility })} />
              <SelectField
                label="Bo‘lim"
                value={input.category_id ?? ""}
                options={{ "": "Bo‘limsiz", ...Object.fromEntries(categories.map((category) => [category.id, category.name])) }}
                onChange={(id) => change({ category_id: id || null })}
              />
              <TagPicker value={input.tag_ids} onChange={(tag_ids) => change({ tag_ids })} />
              <Check label="Tanlangan maqola" hint="Bosh sahifada ko‘rsatiladi" checked={input.featured} onChange={(featured) => change({ featured })} />
              <Check
                label="Matnni himoyalash"
                hint="Nusxalashni qiyinlashtiradi va suv belgisi qo‘yadi"
                checked={input.protected}
                onChange={(value) => change({ protected: value })}
              />
            </div>
          </Panel>
          <Panel title="Muqova">
            <ImageField
              label="Muqova rasmi"
              url={cover}
              onChange={(id, url) => {
                setCover(url);
                change({ cover_media_id: id });
              }}
            />
          </Panel>
          <Panel title="Qo‘shimcha">
            <div className="space-y-4">
              <TextField label="Manzil (slug)" maxLength={80} pattern="[a-z0-9]+(-[a-z0-9]+)*" value={input.slug} onChange={(slug) => change({ slug })} hint="Bo‘sh qoldirilsa, sarlavhadan yasaladi." />
              <TextField
                label="O‘qish vaqti, daqiqa"
                type="number"
                min={1}
                max={600}
                value={input.reading_minutes?.toString() ?? ""}
                onChange={(value) => change({ reading_minutes: value ? Number(value) : null })}
                hint="Bo‘sh qoldirilsa, matndan hisoblanadi."
              />
              <div>
                <div className="flex gap-2">
                  <TextField
                    label="Narx"
                    className="flex-1"
                    value={input.price?.amount ?? ""}
                    onChange={(amount) => change({ price: amount ? { amount: amount.replace(",", "."), currency: input.price?.currency ?? "UZS" } : null })}
                  />
                  <SelectField
                    label="Valyuta"
                    className="w-24"
                    value={input.price?.currency ?? "UZS"}
                    options={{ UZS: "UZS", USD: "USD", EUR: "EUR", RUB: "RUB" }}
                    disabled={!input.price}
                    onChange={(currency) => input.price && change({ price: { ...input.price, currency } })}
                  />
                </div>
                <p className={`mt-1 text-[13px] ${priceValid ? "text-muted" : "text-danger"}`}>
                  {priceValid ? "Faqat ko‘rsatish uchun. To‘lov qabul qilinmaydi." : "Narx raqam bo‘lishi kerak, masalan 49000 yoki 9.50."}
                </p>
              </div>
            </div>
          </Panel>
          <Panel title="Qidiruv tizimlari (SEO)">
            <div className="space-y-4">
              <TextField label="SEO sarlavha" maxLength={200} value={input.seo.title} onChange={(title) => change({ seo: { ...input.seo, title } })} />
              <TextField label="SEO tavsif" area={3} maxLength={300} value={input.seo.description} onChange={(description) => change({ seo: { ...input.seo, description } })} />
              <TextField label="Kalit so‘zlar" maxLength={300} value={input.seo.keywords} onChange={(keywords) => change({ seo: { ...input.seo, keywords } })} />
            </div>
          </Panel>
          {saved && can("articles.delete") && (
            <Confirm
              label="Maqolani o‘chirish"
              question={`“${saved.title}” butunlay o‘chiriladi. Buni ortga qaytarib bo‘lmaydi.`}
              className="button-quiet w-full text-danger"
              disabled={busy}
              onConfirm={() => remove.mutate(undefined)}
            />
          )}
        </div>
      </div>

      {picking && <MediaPicker title="Matnga qo‘shish" onPick={insert} onClose={() => setPicking(false)} />}
      {scheduling && (
        <ScheduleDialog
          initial={saved?.scheduled_at ?? null}
          onClose={() => setScheduling(false)}
          onSchedule={(publish_at) => {
            setScheduling(false);
            run("Rejalashtirildi", "schedule", { publish_at });
          }}
        />
      )}
      {blocker.state === "blocked" && (
        <Dialog title="Saqlanmagan o‘zgarishlar" onClose={() => blocker.reset?.()}>
          <p>Sahifadan chiqsangiz, saqlanmagan o‘zgarishlar yo‘qoladi.</p>
          <div className="mt-6 flex justify-end gap-2">
            <button className="button-quiet" onClick={() => blocker.reset()}>
              Tahrirlashda davom etish
            </button>
            <button className="button-danger" onClick={() => blocker.proceed()}>
              Chiqish
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}

export function ArticleEditor() {
  const { id } = useParams();
  const query = useQuery({ ...articleQuery(id ?? ""), enabled: !!id });
  if (!id) return <Form key="new" article={null} />;
  return <Load query={query}>{(article) => <Form key={article.id} article={article} />}</Load>;
}
