import type { CSSProperties } from "react";
import type { ReadingPreferences } from "@/api/types";
import { contrast } from "@/lib/color";
import { readableColors } from "@/stores/preferences";

const FONTS: Record<ReadingPreferences["font_family"], string> = {
  serif: "var(--font-serif)",
  sans: "var(--font-sans)",
  mono: "var(--font-mono)",
  system: "system-ui, sans-serif",
};

const PAGE = { light: "#f5f7f6", dark: "#101413" };

export const isDark = (color: string) => contrast(color, "#ffffff") > contrast(color, "#000000");

/** Large and underlined elements need 3:1 against the page (WCAG 1.4.11). */
export const readableAccent = (accent: string, page: string) => contrast(accent, page) >= 3;

/** Turns reading settings into the theme and CSS variables of the reader. */
export function readerAppearance(reading: ReadingPreferences, theme: "light" | "dark") {
  const { background_color: background, text_color: text, accent_color: accent } = reading;
  const custom = background && text && readableColors(reading) ? { background, text } : null;
  const effectiveTheme = custom ? (isDark(custom.background) ? "dark" : "light") : theme;
  const page = custom?.background ?? PAGE[effectiveTheme];

  const variables: Record<string, string | number> = {
    "--reader-font": FONTS[reading.font_family],
    "--reader-size": reading.font_size,
    "--reader-leading": reading.line_height,
    "--reader-gap": reading.paragraph_spacing,
    "--reader-width": reading.content_width,
    "--reader-align": reading.text_align,
  };
  if (custom) {
    const mix = (share: number) => `color-mix(in srgb, ${custom.text} ${share}%, ${custom.background})`;
    Object.assign(variables, {
      "--page": custom.background,
      "--ink": custom.text,
      "--muted": mix(82),
      "--line": mix(18),
      "--code": mix(6),
      "--surface": mix(4),
      "--tint": mix(10),
    });
  }
  if (accent && readableAccent(accent, page)) {
    variables["--accent"] = accent;
    variables["--on-accent"] = isDark(accent) ? "#ffffff" : "#000000";
  }
  return { theme: effectiveTheme, page, style: variables as CSSProperties } as const;
}
