import { useId, useState, type ReactNode } from "react";
import type { ReadingPreferences } from "@/api/types";
import { useResolvedTheme } from "@/hooks/useTheme";
import { useI18n } from "@/i18n";
import type { MessageKey } from "@/i18n/messages";
import { contrast } from "@/lib/color";
import { readableColors, usePreferences } from "@/stores/preferences";
import { useSession } from "@/stores/session";
import { readableAccent, readerAppearance } from "./appearance";

const PALETTES: { label: MessageKey; background: string | null; text: string | null }[] = [
  { label: "prefs.default", background: null, text: null },
  { label: "prefs.paper", background: "#faf3e3", text: "#3a2f1e" },
  { label: "prefs.mist", background: "#e7ecef", text: "#1f2a30" },
  { label: "prefs.night", background: "#1b2230", text: "#d5dcea" },
  { label: "prefs.black", background: "#000000", text: "#d0d0d0" },
];
const ACCENTS = ["#0b6e5b", "#1c5aa6", "#8a2f6b", "#a34700", "#55c2a8", "#8fbdf5"];

function Choice<T extends string>({
  legend,
  value,
  options,
  onChange,
}: {
  legend: string;
  value: T;
  options: { value: T; label: ReactNode }[];
  onChange: (value: T) => void;
}) {
  const name = useId();
  return (
    <fieldset>
      <legend className="mb-2 text-[15px] font-medium">{legend}</legend>
      <div className="flex rounded-lg border border-line p-1">
        {options.map((option) => (
          <label
            key={option.value}
            className="flex min-h-9 flex-1 cursor-pointer items-center justify-center rounded-md px-1 text-sm has-checked:bg-tint has-checked:font-semibold has-focus-visible:outline-2 has-focus-visible:outline-accent"
          >
            <input
              type="radio"
              className="sr-only"
              name={name}
              checked={value === option.value}
              onChange={() => onChange(option.value)}
            />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function Range({
  label,
  value,
  min,
  max,
  step,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
}) {
  const id = useId();
  return (
    <div>
      <div className="flex justify-between text-[15px]">
        <label htmlFor={id} className="font-medium">
          {label}
        </label>
        <output htmlFor={id} className="text-muted tabular-nums">
          {value}
        </output>
      </div>
      <input
        id={id}
        type="range"
        className="h-9 w-full accent-(--accent)"
        {...{ min, max, step, value }}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </div>
  );
}

function ColorInput({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <input
        type="color"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="size-9 rounded-md border border-line bg-transparent p-0.5"
      />
      {label}
    </label>
  );
}

export function ReadingSettings() {
  const { t } = useI18n();
  const { reading, update, reset } = usePreferences();
  const signedIn = useSession((state) => state.status === "member");
  const theme = useResolvedTheme();
  const appearance = readerAppearance(reading, theme);
  const background = reading.background_color ?? appearance.page;
  const text = reading.text_color ?? (appearance.theme === "dark" ? "#e6ebe9" : "#17201d");
  // Shown while it is wrong, so the person sees why the colors were not applied.
  const [rejected, setRejected] = useState<number | null>(null);

  function setColors(change: Partial<ReadingPreferences>) {
    const next = { ...reading, background_color: background, text_color: text, ...change };
    if (!readableColors(next)) {
      setRejected(contrast(next.background_color!, next.text_color!));
    } else {
      setRejected(null);
      update(next);
    }
  }

  function setAccent(accent: string | null) {
    if (accent && !readableAccent(accent, appearance.page)) return setRejected(contrast(accent, appearance.page));
    setRejected(null);
    update({ accent_color: accent });
  }

  return (
    <div className="space-y-5">
      <div data-theme={appearance.theme} style={appearance.style} className="rounded-lg border border-line bg-page p-4 text-ink">
        <p className="reader max-h-36 overflow-hidden">{t("prefs.sample")}</p>
      </div>
      <Choice
        legend={t("prefs.theme")}
        value={reading.theme}
        onChange={(value) => update({ theme: value })}
        options={[
          { value: "light", label: t("prefs.light") },
          { value: "dark", label: t("prefs.dark") },
          { value: "system", label: t("prefs.system") },
        ]}
      />
      <Choice
        legend={t("prefs.font")}
        value={reading.font_family}
        onChange={(value) => update({ font_family: value })}
        options={[
          { value: "serif", label: <span className="font-serif">{t("prefs.serif")}</span> },
          { value: "sans", label: <span className="font-sans">{t("prefs.sans")}</span> },
          { value: "mono", label: <span className="font-mono">{t("prefs.mono")}</span> },
          { value: "system", label: <span className="font-[system-ui]">{t("prefs.systemFont")}</span> },
        ]}
      />
      <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
        <Range label={t("prefs.size")} min={14} max={28} step={1} value={reading.font_size} onChange={(font_size) => update({ font_size })} />
        <Range label={t("prefs.lineHeight")} min={1.3} max={2.4} step={0.1} value={reading.line_height} onChange={(line_height) => update({ line_height })} />
        <Range label={t("prefs.paragraph")} min={0.5} max={3} step={0.1} value={reading.paragraph_spacing} onChange={(paragraph_spacing) => update({ paragraph_spacing })} />
        <Range label={t("prefs.width")} min={45} max={100} step={1} value={reading.content_width} onChange={(content_width) => update({ content_width })} />
      </div>
      <Choice
        legend={t("prefs.align")}
        value={reading.text_align}
        onChange={(value) => update({ text_align: value })}
        options={[
          { value: "left", label: t("prefs.left") },
          { value: "justify", label: t("prefs.justify") },
        ]}
      />
      <fieldset>
        <legend className="mb-2 text-[15px] font-medium">{t("prefs.colors")}</legend>
        <div className="flex flex-wrap gap-2">
          {PALETTES.map((palette) => (
            <button
              key={palette.label}
              type="button"
              aria-pressed={reading.background_color === palette.background && reading.text_color === palette.text}
              onClick={() => {
                setRejected(null);
                update({ background_color: palette.background, text_color: palette.text });
              }}
              style={palette.background ? { background: palette.background, color: palette.text! } : undefined}
              className="min-h-9 rounded-lg border border-line px-3 text-sm aria-pressed:outline-2 aria-pressed:outline-offset-1 aria-pressed:outline-accent"
            >
              {t(palette.label)}
            </button>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2">
          <ColorInput label={t("prefs.background")} value={background} onChange={(background_color) => setColors({ background_color })} />
          <ColorInput label={t("prefs.text")} value={text} onChange={(text_color) => setColors({ text_color })} />
        </div>
      </fieldset>
      <fieldset>
        <legend className="mb-2 text-[15px] font-medium">{t("prefs.accent")}</legend>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="chip" aria-pressed={!reading.accent_color} onClick={() => setAccent(null)}>
            {t("prefs.default")}
          </button>
          {ACCENTS.filter((accent) => readableAccent(accent, appearance.page)).map((accent) => (
            <button
              key={accent}
              type="button"
              aria-label={accent}
              aria-pressed={reading.accent_color === accent}
              onClick={() => setAccent(accent)}
              style={{ background: accent }}
              className="size-9 rounded-full aria-pressed:outline-2 aria-pressed:outline-offset-2 aria-pressed:outline-ink"
            />
          ))}
        </div>
      </fieldset>
      {rejected !== null && (
        <p role="alert" className="text-sm text-danger">
          {t("prefs.lowContrast", { n: rejected.toFixed(1) })}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
        <p className="text-sm text-muted">{t(signedIn ? "prefs.synced" : "prefs.local")}</p>
        <button
          type="button"
          className="button-quiet"
          onClick={() => {
            setRejected(null);
            reset();
          }}
        >
          {t("prefs.reset")}
        </button>
      </div>
    </div>
  );
}
