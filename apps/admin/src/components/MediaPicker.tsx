import { useQuery } from "@tanstack/react-query";
import { FileAudio, FileVideo, ImageOff, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { useAction } from "@/api/hooks";
import { uploadMedia } from "@/api/media";
import { mediaQuery } from "@/api/queries";
import type { Media } from "@/api/types";
import { Dialog, Empty, Load, Pager, SearchField } from "./ui";

export const ACCEPT = { image: "image/png,image/jpeg,image/webp,image/gif", any: "image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm,audio/mpeg" };

export function UploadButton({ accept, onDone, primary }: { accept: string; onDone?: (media: Media) => void; primary?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const upload = useAction(
    async (files: File[]) => {
      const done: Media[] = [];
      for (const file of files) done.push(await uploadMedia(file)); // one request per file, as the API expects
      return done;
    },
    { refresh: ["media"], done: "Yuklandi", onDone: (media) => media[0] && onDone?.(media[0]) },
  );
  return (
    <>
      <input
        ref={input}
        type="file"
        multiple={!onDone}
        accept={accept}
        aria-label="Fayl yuklash"
        className="sr-only"
        tabIndex={-1}
        onChange={(event) => {
          const files = [...(event.target.files ?? [])];
          event.target.value = "";
          if (files.length) upload.mutate(files);
        }}
      />
      <button type="button" className={primary ? "button-primary" : "button-quiet"} disabled={upload.isPending} onClick={() => input.current?.click()}>
        <Upload className="size-4" aria-hidden />
        {upload.isPending ? "Yuklanmoqda" : "Fayl yuklash"}
      </button>
    </>
  );
}

export function MediaThumb({ media }: { media: Media }) {
  if (media.kind === "image") return <img src={media.url} alt="" loading="lazy" className="aspect-[4/3] w-full bg-line object-cover" />;
  const Icon = media.kind === "video" ? FileVideo : FileAudio;
  return (
    <span className="flex aspect-[4/3] w-full items-center justify-center bg-tint text-accent">
      <Icon className="size-8" aria-hidden />
    </span>
  );
}

export function MediaPicker({ title, imagesOnly, onPick, onClose }: { title: string; imagesOnly?: boolean; onPick: (media: Media) => void; onClose: () => void }) {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const query = useQuery(mediaQuery({ q: search || undefined, kind: imagesOnly ? "image" : undefined, page }));
  return (
    <Dialog title={title} wide onClose={onClose}>
      <div className="mb-4 flex flex-wrap gap-2">
        <SearchField
          label="Fayl nomi"
          value={search}
          onSearch={(value) => {
            setSearch(value);
            setPage(1);
          }}
        />
        <UploadButton accept={imagesOnly ? ACCEPT.image : ACCEPT.any} onDone={onPick} />
      </div>
      <Load query={query}>
        {(data) =>
          data.items.length === 0 ? (
            <Empty>Fayl topilmadi. Yangisini yuklang.</Empty>
          ) : (
            <>
              <ul className="grid grid-cols-2 gap-3 pb-4 sm:grid-cols-4">
                {data.items.map((media) => (
                  <li key={media.id}>
                    <button type="button" className="panel block w-full overflow-hidden text-left hover:border-accent" onClick={() => onPick(media)}>
                      <MediaThumb media={media} />
                      <span className="block truncate px-2 py-1.5 text-sm">{media.original_name}</span>
                    </button>
                  </li>
                ))}
              </ul>
              <Pager data={data} onPage={(value) => setPage(Number(value))} />
            </>
          )
        }
      </Load>
    </Dialog>
  );
}

/** One chosen image with buttons to replace or remove it. */
export function ImageField({
  label,
  url,
  onChange,
  className = "aspect-[2/1]",
}: {
  label: string;
  url: string;
  onChange: (id: string | null, url: string) => void;
  className?: string;
}) {
  const [picking, setPicking] = useState(false);
  return (
    <div>
      <p className="mb-1 text-sm font-medium">{label}</p>
      {url ? (
        <img src={url} alt="" className={`w-full rounded-md bg-line object-cover ${className}`} />
      ) : (
        <div className={`flex w-full items-center justify-center rounded-md border border-dashed border-line text-muted ${className}`}>
          <ImageOff className="size-5" aria-hidden />
        </div>
      )}
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" className="button-quiet" aria-label={`${label}: tanlash`} onClick={() => setPicking(true)}>
          Tanlash
        </button>
        {url && (
          <button type="button" className="button-quiet" aria-label={`${label}: olib tashlash`} onClick={() => onChange(null, "")}>
            Olib tashlash
          </button>
        )}
      </div>
      {picking && (
        <MediaPicker
          title={label}
          imagesOnly
          onClose={() => setPicking(false)}
          onPick={(media) => {
            onChange(media.id, media.url);
            setPicking(false);
          }}
        />
      )}
    </div>
  );
}
