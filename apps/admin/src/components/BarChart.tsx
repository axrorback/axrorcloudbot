import { useState } from "react";
import type { DayCount } from "@/api/types";
import { formatDay, formatNumber } from "@/lib/format";

/** Every day of the period, so quiet days show as gaps instead of disappearing. */
export function fillDays(values: DayCount[], days: number, today = new Date()): DayCount[] {
  const known = new Map(values.map((value) => [value.day, value.count]));
  return Array.from({ length: days }, (_, index) => {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() - (days - 1 - index));
    const day = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
    return { day, count: known.get(day) ?? 0 };
  });
}

/** A round axis limit at or above the largest value. */
function limit(max: number) {
  if (max <= 4) return 4;
  const step = 10 ** Math.floor(Math.log10(max));
  return [1, 2, 5, 10].map((factor) => factor * step).find((value) => value >= max)!;
}

const HEIGHT = 150;

/** Daily counts of one kind. One series, so one color and no legend. */
export function BarChart({ title, data }: { title: string; data: DayCount[] }) {
  const [active, setActive] = useState<number | null>(null);
  const top = limit(Math.max(0, ...data.map((value) => value.count)));
  const total = data.reduce((sum, value) => sum + value.count, 0);
  const shown = active === null ? null : data[active];
  const slot = 100 / data.length;
  const labelEvery = Math.ceil(data.length / 6);

  return (
    <figure className="panel p-5">
      <figcaption className="flex items-baseline justify-between gap-3">
        <span className="font-semibold">{title}</span>
        <span className="text-sm text-muted">Jami {formatNumber(total)}</span>
      </figcaption>
      <div className="mt-4 flex gap-2">
        <div className="flex flex-col justify-between text-right text-xs text-muted tabular-nums" style={{ height: HEIGHT }} aria-hidden>
          <span className="-mt-2">{formatNumber(top)}</span>
          <span>{formatNumber(top / 2)}</span>
          <span className="-mb-2">0</span>
        </div>
        <div className="min-w-0 flex-1">
          <div className="relative" onPointerLeave={() => setActive(null)}>
          <svg viewBox={`0 0 100 ${HEIGHT}`} preserveAspectRatio="none" className="block w-full" style={{ height: HEIGHT }} role="img" aria-label={`${title}: jami ${total}. Jadval pastda.`}>
            {[0, 0.5, 1].map((share) => (
              <line key={share} x1="0" x2="100" y1={HEIGHT * share} y2={HEIGHT * share} stroke="var(--line)" vectorEffect="non-scaling-stroke" />
            ))}
          </svg>
          <div className="absolute inset-0 flex items-end">
            {data.map((value, index) => (
              <div key={value.day} className="flex h-full flex-1 items-end justify-center px-px" onPointerEnter={() => setActive(index)}>
                <div
                  className={`w-full max-w-6 rounded-t bg-accent ${active !== null && active !== index ? "opacity-45" : ""}`}
                  style={{ height: `${(value.count / top) * 100}%`, minHeight: value.count ? 3 : 0 }}
                />
              </div>
            ))}
          </div>
          {shown && active !== null && (
            <div
              className="pointer-events-none absolute -top-2 z-10 -translate-y-full rounded-md bg-ink px-2.5 py-1.5 text-sm whitespace-nowrap text-page"
              style={active < data.length / 2 ? { left: `${active * slot}%` } : { right: `${(data.length - 1 - active) * slot}%` }}
            >
              <strong>{formatNumber(shown.count)}</strong> {formatDay(shown.day)}
            </div>
          )}
          </div>
          <div className="mt-1.5 flex text-xs text-muted" aria-hidden>
            {data.map((value, index) => (
              <span key={value.day} className="flex flex-1 justify-center overflow-visible whitespace-nowrap">
                {(data.length - 1 - index) % labelEvery === 0 ? <span className="w-0"><span className="inline-block -translate-x-1/2">{formatDay(value.day)}</span></span> : null}
              </span>
            ))}
          </div>
        </div>
      </div>
      <details className="mt-3 text-sm">
        <summary className="cursor-pointer text-muted">Jadval</summary>
        <div className="mt-2 max-h-48 overflow-y-auto">
          <table className="w-full">
            <thead className="sr-only">
              <tr>
                <th>Kun</th>
                <th>Soni</th>
              </tr>
            </thead>
            <tbody>
              {data.toReversed().map((value) => (
                <tr key={value.day}>
                  <td className="py-0.5">{formatDay(value.day)}</td>
                  <td className="py-0.5 text-right tabular-nums">{formatNumber(value.count)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}
