import { ArrowDown, ArrowUp, Trash2 } from "lucide-react";
import type { ReactNode } from "react";
import { Empty, Panel } from "./ui";

export type Row<T> = T & { key: string };

/** Rows need a stable key while they are edited and moved; new rows have no id yet. */
export const withKeys = <T extends { id?: string }>(items: T[]): Row<T>[] =>
  items.map((item) => ({ ...item, key: item.id ?? crypto.randomUUID() }));

export const withoutKeys = <T,>(rows: Row<T>[]): T[] =>
  rows.map(({ key: _key, ...item }) => item as unknown as T);

/** An editable, reorderable list. */
export function Repeater<T>({
  title,
  name,
  rows,
  blank,
  onChange,
  children,
}: {
  title: string;
  name: (row: T) => string;
  rows: Row<T>[];
  blank: T;
  onChange: (rows: Row<T>[]) => void;
  children: (row: T, change: (part: Partial<T>) => void) => ReactNode;
}) {
  function move(index: number, by: number) {
    const next = [...rows];
    const [row] = next.splice(index, 1);
    next.splice(index + by, 0, row!);
    onChange(next);
  }
  return (
    <Panel
      title={title}
      action={
        <button type="button" className="button-quiet" onClick={() => onChange([...rows, { ...blank, key: crypto.randomUUID() }])}>
          Qo‘shish
        </button>
      }
    >
      {rows.length === 0 && <Empty>Hali qo‘shilmagan.</Empty>}
      <ul className="divide-y divide-line">
        {rows.map((row, index) => (
          <li key={row.key} className="py-4 first:pt-0 last:pb-0">
            <div className="mb-2 flex items-center gap-1">
              <span className="mr-auto min-w-0 truncate text-sm text-muted">{name(row) || `${index + 1}-yozuv`}</span>
              <button type="button" className="icon-button" aria-label="Yuqoriga" disabled={index === 0} onClick={() => move(index, -1)}>
                <ArrowUp className="size-4" aria-hidden />
              </button>
              <button type="button" className="icon-button" aria-label="Pastga" disabled={index === rows.length - 1} onClick={() => move(index, 1)}>
                <ArrowDown className="size-4" aria-hidden />
              </button>
              <button type="button" className="icon-button" aria-label="Olib tashlash" onClick={() => onChange(rows.filter((item) => item !== row))}>
                <Trash2 className="size-4" aria-hidden />
              </button>
            </div>
            {children(row, (part) => onChange(rows.map((item) => (item === row ? { ...item, ...part } : item))))}
          </li>
        ))}
      </ul>
    </Panel>
  );
}
