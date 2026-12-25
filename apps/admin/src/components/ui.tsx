import { ChevronLeft, ChevronRight, LoaderCircle, X } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useSearchParams } from "react-router";
import type { Page } from "@/api/types";
import { errorText, formatNumber } from "@/lib/format";
import { useToast } from "@/stores/toast";

export function Loading() {
  return (
    <div role="status" className="flex justify-center py-16 text-muted">
      <LoaderCircle className="size-6 animate-spin" aria-hidden />
      <span className="sr-only">Yuklanmoqda</span>
    </div>
  );
}

/** Shows loading and failure in one place, and the content once there is data. */
export function Load<T>({
  query,
  children,
}: {
  query: { data: T | undefined; error: unknown; refetch: () => unknown };
  children: (data: T) => ReactNode;
}) {
  if (query.data !== undefined) return children(query.data);
  if (!query.error) return <Loading />;
  return (
    <div role="alert" className="py-14 text-center">
      <p>{errorText(query.error)}</p>
      <button className="button-quiet mt-4" onClick={() => void query.refetch()}>
        Qayta urinish
      </button>
    </div>
  );
}

export function Empty({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="px-4 py-14 text-center text-muted">
      <p>{children}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function PageHead({ title, note, children }: { title: string; note?: ReactNode; children?: ReactNode }) {
  useEffect(() => {
    document.title = `${title} | Boshqaruv`;
  }, [title]);
  return (
    <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-2xl font-bold">{title}</h1>
        {note && <div className="mt-1 text-sm text-muted">{note}</div>}
      </div>
      {children && <div className="flex flex-wrap gap-2">{children}</div>}
    </div>
  );
}

export function Panel({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="panel p-5">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="text-base font-semibold">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

const TONES = {
  accent: "bg-tint text-accent",
  strong: "bg-accent text-on-accent",
  warn: "border border-warn text-warn",
  danger: "border border-danger text-danger",
  muted: "border border-line text-muted",
};
export type Tone = keyof typeof TONES;

export function Badge({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <span className={`inline-flex rounded px-2 py-0.5 text-[13px] font-medium whitespace-nowrap ${TONES[tone]}`}>{children}</span>;
}

export function Field({
  label,
  hint,
  className,
  children,
}: {
  label: string;
  hint?: string;
  className?: string;
  children: (props: { id: string; "aria-describedby"?: string }) => ReactNode;
}) {
  const id = useId();
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1 block text-sm font-medium">
        {label}
      </label>
      {children({ id, "aria-describedby": hint ? `${id}-hint` : undefined })}
      {hint && (
        <p id={`${id}-hint`} className="mt-1 text-[13px] text-muted">
          {hint}
        </p>
      )}
    </div>
  );
}

export function TextField({
  label,
  hint,
  value,
  onChange,
  className,
  area,
  ...rest
}: {
  label: string;
  hint?: string;
  value: string;
  onChange: (value: string) => void;
  className?: string;
  area?: number;
  type?: string;
  required?: boolean;
  maxLength?: number;
  minLength?: number;
  placeholder?: string;
  pattern?: string;
  autoComplete?: string;
  min?: number;
  max?: number;
}) {
  return (
    <Field label={label} hint={hint} className={className}>
      {(props) =>
        area ? (
          <textarea {...props} rows={area} maxLength={rest.maxLength} required={rest.required} placeholder={rest.placeholder} className="field" value={value} onChange={(event) => onChange(event.target.value)} />
        ) : (
          <input {...props} {...rest} className="field" value={value} onChange={(event) => onChange(event.target.value)} />
        )
      }
    </Field>
  );
}

export function SelectField<T extends string>({
  label,
  value,
  options,
  onChange,
  className,
  disabled,
}: {
  label: string;
  value: T;
  options: Partial<Record<T, string>>;
  onChange: (value: T) => void;
  className?: string;
  disabled?: boolean;
}) {
  return (
    <Field label={label} className={className}>
      {(props) => (
        <select {...props} className="field" value={value} disabled={disabled} onChange={(event) => onChange(event.target.value as T)}>
          {(Object.entries(options) as [T, string][]).map(([key, text]) => (
            <option key={key} value={key}>
              {text}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}

export function Check({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-start gap-2.5">
      <input type="checkbox" className="mt-1 size-4 accent-(--accent)" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      <span>
        {label}
        {hint && <span className="block text-[13px] text-muted">{hint}</span>}
      </span>
    </label>
  );
}

export function Dialog({ title, onClose, wide, children }: { title: string; onClose: () => void; wide?: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useId();
  useEffect(() => {
    if (ref.current && !ref.current.open) ref.current.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={heading}
      onClose={onClose}
      className={`m-auto max-h-[90dvh] w-[calc(100%-2rem)] overflow-y-auto rounded-xl bg-surface p-5 text-ink ${wide ? "max-w-4xl" : "max-w-md"}`}
    >
      <div className="mb-4 flex items-center justify-between gap-4">
        <h2 id={heading} className="text-lg font-semibold">
          {title}
        </h2>
        <button type="button" className="icon-button -mr-1" aria-label="Yopish" onClick={() => ref.current?.close()}>
          <X className="size-5" aria-hidden />
        </button>
      </div>
      {children}
    </dialog>
  );
}

/** A button that asks before a step that is hard to undo. */
export function Confirm({
  label,
  question,
  onConfirm,
  disabled,
  className = "button-quiet",
  children,
}: {
  label: string;
  question: string;
  onConfirm: () => void;
  disabled?: boolean;
  className?: string;
  children?: ReactNode;
}) {
  const [asking, setAsking] = useState(false);
  return (
    <>
      <button type="button" className={className} disabled={disabled} aria-label={children ? label : undefined} onClick={() => setAsking(true)}>
        {children ?? label}
      </button>
      {asking && (
        <Dialog title={label} onClose={() => setAsking(false)}>
          <p>{question}</p>
          <div className="mt-6 flex justify-end gap-2">
            <button type="button" className="button-quiet" onClick={() => setAsking(false)}>
              Bekor qilish
            </button>
            <button
              type="button"
              className="button-danger"
              onClick={() => {
                setAsking(false);
                onConfirm();
              }}
            >
              {label}
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}

export function Toast() {
  const message = useToast((state) => state.message);
  return (
    <div role="status" className="pointer-events-none fixed inset-x-4 bottom-6 z-50 flex justify-center">
      {message && <p className="max-w-xl rounded-md bg-ink px-4 py-2.5 text-sm text-page shadow-lg">{message}</p>}
    </div>
  );
}

/** Filters live in the address, so a filtered list can be reloaded and shared. */
export function useFilters<K extends string>(keys: readonly K[]) {
  const [params, setParams] = useSearchParams();
  const filters = { page: Number(params.get("page")) || 1 } as { page: number } & Partial<Record<K, string>>;
  for (const key of keys) {
    const value = params.get(key);
    if (value) Object.assign(filters, { [key]: value });
  }
  const set = (key: K | "page", value: string) =>
    setParams(
      (old) => {
        const next = new URLSearchParams(old);
        if (value) next.set(key, value);
        else next.delete(key);
        if (key !== "page") next.delete("page");
        return next;
      },
      { replace: true },
    );
  return [filters, set] as const;
}

export function SearchField({ label, value, onSearch }: { label: string; value: string; onSearch: (value: string) => void }) {
  return (
    <form
      role="search"
      className="min-w-48 flex-1"
      onSubmit={(event) => {
        event.preventDefault();
        onSearch(String(new FormData(event.currentTarget).get("q")).trim());
      }}
    >
      <input
        key={value}
        type="search"
        name="q"
        defaultValue={value}
        maxLength={100}
        aria-label={label}
        placeholder={label}
        className="field"
        onBlur={(event) => event.target.value.trim() !== value && onSearch(event.target.value.trim())}
      />
    </form>
  );
}

export function Filter<T extends string>({ label, value, options, onChange }: { label: string; value: string; options: Record<T, string>; onChange: (value: string) => void }) {
  return (
    <select aria-label={label} className="field w-auto" value={value} onChange={(event) => onChange(event.target.value)}>
      <option value="">{label}: hammasi</option>
      {(Object.entries(options) as [T, string][]).map(([key, text]) => (
        <option key={key} value={key}>
          {text}
        </option>
      ))}
    </select>
  );
}

export function Pager({ data, onPage }: { data: Page<unknown>; onPage: (page: string) => void }) {
  const last = Math.max(1, Math.ceil(data.total / data.page_size));
  return (
    <div className="flex items-center justify-between gap-3 border-t border-line px-4 py-2.5 text-sm text-muted">
      <span>Jami: {formatNumber(data.total)}</span>
      {last > 1 && (
        <span className="flex items-center gap-1">
          <button className="icon-button" aria-label="Oldingi sahifa" disabled={data.page <= 1} onClick={() => onPage(String(data.page - 1))}>
            <ChevronLeft className="size-4" aria-hidden />
          </button>
          {data.page} / {last}
          <button className="icon-button" aria-label="Keyingi sahifa" disabled={data.page >= last} onClick={() => onPage(String(data.page + 1))}>
            <ChevronRight className="size-4" aria-hidden />
          </button>
        </span>
      )}
    </div>
  );
}
