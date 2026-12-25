import { Paperclip, X } from "lucide-react";
import { useId, useRef } from "react";
import { useI18n } from "@/i18n";
import { formatSize } from "@/lib/format";
import { ACCEPT } from "./files";

interface Props {
  files: File[];
  onChange: (files: File[]) => void;
  problem: string | null;
  hint?: string;
}

export function FilePicker({ files, onChange, problem, hint }: Props) {
  const { t } = useI18n();
  const input = useRef<HTMLInputElement>(null);
  const id = useId();
  return (
    <div>
      <input
        ref={input}
        id={id}
        type="file"
        multiple
        accept={ACCEPT}
        aria-label={t("support.files")}
        aria-describedby={`${id}-note`}
        className="sr-only"
        tabIndex={-1}
        onChange={(event) => {
          onChange([...files, ...(event.target.files ?? [])]);
          event.target.value = ""; // the same file can be picked again after removal
        }}
      />
      <button type="button" className="button-quiet" onClick={() => input.current?.click()}>
        <Paperclip className="size-4.5" aria-hidden />
        {t("support.files")}
      </button>
      {files.length > 0 && (
        <ul className="mt-3 space-y-1.5">
          {files.map((file, index) => (
            <li key={index} className="flex items-center gap-2 text-[15px]">
              <span className="min-w-0 truncate">{file.name}</span>
              <span className="shrink-0 text-sm text-muted">{formatSize(file.size)}</span>
              <button
                type="button"
                className="icon-button -my-1.5"
                aria-label={t("support.removeFile", { name: file.name })}
                onClick={() => onChange(files.filter((_, i) => i !== index))}
              >
                <X className="size-4" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      <p id={`${id}-note`} role={problem ? "alert" : undefined} className={`mt-1.5 text-sm ${problem ? "text-danger" : "text-muted"}`}>
        {problem ?? hint}
      </p>
    </div>
  );
}
