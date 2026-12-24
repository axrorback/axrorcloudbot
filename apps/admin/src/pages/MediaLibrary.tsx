import { useQuery } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import { request } from "@/api/client";
import { API, useAction } from "@/api/hooks";
import { mediaQuery } from "@/api/queries";
import { ACCEPT, MediaThumb, UploadButton } from "@/components/MediaPicker";
import { Badge, Confirm, Empty, Filter, Load, PageHead, Pager, SearchField, useFilters } from "@/components/ui";
import { formatDate, formatSize } from "@/lib/format";

export function MediaLibrary() {
  const [filters, set] = useFilters(["q", "kind"]);
  const query = useQuery(mediaQuery(filters));
  const remove = useAction((id: string) => request<void>(`${API}/media/${id}`, { method: "DELETE" }), {
    refresh: ["media"],
    done: "Fayl o‘chirildi",
  });
  return (
    <>
      <PageHead title="Fayllar" note="Rasm, video va audio. Murojaatlarga biriktirilgan fayllar bu yerda ko‘rinmaydi.">
        <UploadButton accept={ACCEPT.any} primary />
      </PageHead>
      <div className="mb-4 flex flex-wrap gap-2">
        <SearchField label="Fayl nomi" value={filters.q ?? ""} onSearch={(value) => set("q", value)} />
        <Filter label="Turi" value={filters.kind ?? ""} options={{ image: "Rasm", video: "Video", audio: "Audio" }} onChange={(value) => set("kind", value)} />
      </div>
      <Load query={query}>
        {(data) =>
          data.items.length === 0 ? (
            <div className="panel">
              <Empty>Fayl topilmadi.</Empty>
            </div>
          ) : (
            <>
              <ul className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                {data.items.map((media) => (
                  <li key={media.id} className="panel overflow-hidden">
                    <a href={media.url} target="_blank" rel="noopener noreferrer" aria-label={`${media.original_name}: ochish`}>
                      <MediaThumb media={media} />
                    </a>
                    <div className="flex items-start gap-1 py-2 pr-1 pl-3">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium" title={media.original_name}>
                          {media.original_name}
                        </p>
                        <p className="mb-1.5 text-[13px] text-muted">
                          {[media.width && `${media.width}×${media.height}`, formatSize(media.size_bytes), formatDate(media.created_at)].filter(Boolean).join(", ")}
                        </p>
                        {media.in_use && <Badge tone="accent">Ishlatilmoqda</Badge>}
                      </div>
                      <Confirm
                        label="O‘chirish"
                        className="icon-button"
                        question={
                          media.in_use
                            ? "Bu fayl maqola yoki profilda ishlatilmoqda. Avval u yerdan olib tashlang."
                            : `“${media.original_name}” butunlay o‘chiriladi.`
                        }
                        disabled={media.in_use}
                        onConfirm={() => remove.mutate(media.id)}
                      >
                        <Trash2 className="size-4" aria-hidden />
                      </Confirm>
                    </div>
                  </li>
                ))}
              </ul>
              <div className="panel">
                <Pager data={data} onPage={(page) => set("page", page)} />
              </div>
            </>
          )
        }
      </Load>
    </>
  );
}
