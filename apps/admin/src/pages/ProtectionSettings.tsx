import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { request } from "@/api/client";
import { API, useAction } from "@/api/hooks";
import { settingsQuery } from "@/api/queries";
import type { Settings } from "@/api/types";
import { Check, Field, Load, PageHead, Panel, TextField } from "@/components/ui";

function Form({ settings }: { settings: Settings }) {
  const [form, setForm] = useState(settings);
  const set = (part: Partial<Settings>) => setForm({ ...form, ...part });
  const save = useAction(() => request<Settings>(`${API}/settings`, { method: "PUT", body: form }), { refresh: ["settings"], done: "Sozlamalar saqlandi" });
  const sample = form.watermark_template.replace("{name}", "Aziz Karimov").replace("{id}", "c0a4582d99cb").replace("{date}", "2026-12-24");
  return (
    <form
      className="max-w-2xl space-y-5"
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate(undefined);
      }}
    >
      <PageHead title="Kontent himoyasi" note="Faqat “Matnni himoyalash” yoqilgan maqolalarga ta’sir qiladi.">
        <button className="button-primary" disabled={save.isPending}>
          Saqlash
        </button>
      </PageHead>
      <p className="panel p-4">
        Bu choralar oddiy nusxalashni qiyinlashtiradi, lekin to‘liq himoya emas: ekranda ko‘ringan matnni suratga olish yoki ko‘chirib yozish mumkin. Maqolani
        yashirish uchun uning “Kim o‘qiy oladi” sozlamasidan foydalaning, uni server tekshiradi.
      </p>
      <Panel title="Nusxalash">
        <div className="space-y-3">
          <Check label="Matnni belgilashni cheklash" checked={form.block_selection} onChange={(block_selection) => set({ block_selection })} />
          <Check label="O‘ng tugma menyusini cheklash" checked={form.block_context_menu} onChange={(block_context_menu) => set({ block_context_menu })} />
          <Check label="Ctrl/Cmd + A va C tugmalarini cheklash" hint="Faqat maqola matnida. Boshqa tugmalar ishlayveradi." checked={form.block_shortcuts} onChange={(block_shortcuts) => set({ block_shortcuts })} />
        </div>
      </Panel>
      <Panel title="Suv belgisi">
        <div className="space-y-4">
          <Check label="Suv belgisini ko‘rsatish" hint="Har bir o‘quvchiga o‘zining belgisi chiqadi." checked={form.watermark_enabled} onChange={(watermark_enabled) => set({ watermark_enabled })} />
          <TextField label="Matn" maxLength={120} value={form.watermark_template} onChange={(watermark_template) => set({ watermark_template })} hint="{name}, {id} va {date} o‘rniga o‘quvchi ma’lumoti qo‘yiladi." />
          <Field label={`Ko‘rinish kuchi: ${Math.round(form.watermark_opacity * 100)}%`}>
            {(props) => (
              <input {...props} type="range" min={0.02} max={0.3} step={0.01} className="w-full accent-(--accent)" value={form.watermark_opacity} onChange={(event) => set({ watermark_opacity: Number(event.target.value) })} />
            )}
          </Field>
          {form.watermark_enabled && (
            <div className="relative overflow-hidden rounded-md border border-line p-5">
              <p>Yaxshi yozilgan kod hikoya kabi o‘qiladi: har bir qator keyingisiga yo‘l ochadi.</p>
              <p aria-hidden className="pointer-events-none absolute inset-0 flex -rotate-12 items-center justify-center whitespace-nowrap" style={{ opacity: form.watermark_opacity }}>
                {sample}
              </p>
            </div>
          )}
        </div>
      </Panel>
    </form>
  );
}

export function ProtectionSettings() {
  const query = useQuery(settingsQuery);
  return <Load query={query}>{(settings) => <Form settings={settings} />}</Load>;
}
