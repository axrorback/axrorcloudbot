import { useQuery } from "@tanstack/react-query";
import { Download, FileText } from "lucide-react";
import { useEffect, useMemo } from "react";
import { send } from "@/api/client";
import type { Attachment } from "@/api/types";
import { errorText, useI18n } from "@/i18n";
import { formatSize } from "@/lib/format";
import { useToast } from "@/stores/toast";

const fetchFile = async (id: string, signal?: AbortSignal) =>
  (await send(`/api/v1/attachments/${id}`, { signal })).blob();

function save(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Attachments are private, so they are fetched with the access token, never through a plain link. */
export function AttachmentItem({ file }: { file: Attachment }) {
  const { t } = useI18n();
  const showToast = useToast((state) => state.show);
  const isImage = file.mime_type.startsWith("image/");
  const image = useQuery({
    queryKey: ["attachment", file.id],
    queryFn: ({ signal }) => fetchFile(file.id, signal),
    enabled: isImage,
    staleTime: Infinity,
  });
  const preview = useMemo(() => (image.data ? URL.createObjectURL(image.data) : null), [image.data]);
  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);

  return (
    <button
      type="button"
      className="group block max-w-full text-left"
      aria-label={`${t("support.download")}: ${file.original_name}`}
      onClick={() => {
        fetchFile(file.id).then(
          (blob) => save(blob, file.original_name),
          (error: unknown) => showToast(errorText(error, t)),
        );
      }}
    >
      {preview && <img src={preview} alt="" className="mb-1 max-h-64 max-w-full rounded-lg" />}
      <span className="flex items-center gap-2 text-sm">
        {isImage ? null : <FileText className="size-4 shrink-0" aria-hidden />}
        <span className="truncate underline-offset-2 group-hover:underline">{file.original_name}</span>
        <span className="shrink-0 opacity-75">{formatSize(file.size_bytes)}</span>
        <Download className="size-4 shrink-0" aria-hidden />
      </span>
    </button>
  );
}
