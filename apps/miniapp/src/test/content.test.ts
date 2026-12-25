import { describe, expect, it } from "vitest";
import { readerAppearance } from "@/features/reader/appearance";
import { contrast } from "@/lib/color";
import { embedUrl, prepareContent } from "@/lib/content";
import { formatDate, formatMonth, formatPrice } from "@/lib/format";
import { highlight } from "@/lib/highlight";
import { messages } from "@/i18n/messages";
import { DEFAULTS } from "@/stores/preferences";

const options = { watchLabel: "Watch", copyLabel: "Copy" };

describe("article content", () => {
  it("removes scripts even if the server let them through", () => {
    const html = prepareContent('<p onclick="x()">a</p><script>x()</script><img src=x onerror=x()><a href="javascript:x()">b</a>', options);
    expect(html).not.toMatch(/script|onclick|onerror/i);
  });

  it("plays known videos in a sandboxed frame and drops other hosts", () => {
    const html = prepareContent(
      '<figure class="media"><oembed url="https://youtu.be/dQw4w9WgXcQ"></oembed></figure><figure class="media"><oembed url="https://evil.example/x"></oembed></figure>',
      options,
    );
    expect(html).toContain('src="https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ"');
    expect(html).toContain("sandbox=");
    expect(html).toContain('<a href="https://evil.example/x">Watch</a>');
    expect(html.match(/<iframe/g)).toHaveLength(1);
  });

  it.each([
    ["https://www.youtube.com/watch?v=dQw4w9WgXcQ", "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ"],
    ["https://vimeo.com/12345", "https://player.vimeo.com/video/12345?dnt=1"],
    ["https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ", null],
    ["not a url", null],
  ])("resolves %s", (url, player) => expect(embedUrl(url)).toBe(player));

  it("highlights code, escapes it, and offers copying only when allowed", () => {
    const source = '<pre><code class="language-go">package main // &lt;b&gt;</code></pre>';
    const open = prepareContent(source, { ...options, highlight });
    expect(open).toContain("hljs-keyword");
    expect(open).not.toContain("<b>");
    expect(open).toContain("code-copy");
    expect(prepareContent(source, { watchLabel: "" })).not.toContain("code-copy");
  });
});

describe("reader appearance", () => {
  it("knows contrast", () => {
    expect(contrast("#000000", "#ffffff")).toBeCloseTo(21);
    expect(contrast("#777777", "#ffffff")).toBeCloseTo(4.48, 1);
  });

  it("ignores unreadable colors and follows readable ones", () => {
    const bad = readerAppearance({ ...DEFAULTS, background_color: "#ffffff", text_color: "#eeeeee" }, "light");
    expect(bad.style).not.toHaveProperty("--page");
    const night = readerAppearance({ ...DEFAULTS, background_color: "#000000", text_color: "#d0d0d0", accent_color: "#101010" }, "light");
    expect(night.theme).toBe("dark");
    expect(night.style).toMatchObject({ "--page": "#000000" });
    expect(night.style).not.toHaveProperty("--accent");
  });
});

it("has the same placeholders in both languages", () => {
  const holes = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort();
  for (const key of Object.keys(messages.uz) as (keyof typeof messages.uz)[]) {
    expect(holes(messages.en[key]), key).toEqual(holes(messages.uz[key]));
  }
});

it("formats dates and prices without relying on browser locale data", () => {
  expect(formatDate("2026-12-24T12:00:00Z", "uz")).toBe("24-dekabr, 2026");
  expect(formatDate("2026-12-24T12:00:00Z", "en")).toBe("24 December 2026");
  expect(formatMonth("2022-03-01", "uz")).toBe("2022-yil mart");
  expect(formatPrice({ amount: "1249000.00", currency: "UZS" })).toBe("1\u00a0249\u00a0000\u00a0UZS");
  expect(formatPrice({ amount: "9.50", currency: "USD" })).toBe("9.50\u00a0USD");
});
