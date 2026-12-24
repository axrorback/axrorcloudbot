import DOMPurify from "dompurify";

export type Highlight = (code: string, language: string) => string | null;

interface ContentOptions {
  /** Label of the copy button on code blocks. Leave out for protected articles. */
  copyLabel?: string;
  watchLabel: string;
  highlight?: Highlight | null;
}

/** The player address for a video link, or null when the host is not supported. */
export function embedUrl(raw: string): string | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  const host = url.hostname.replace(/^(www|m)\./, "");
  const parts = url.pathname.split("/").filter(Boolean);
  if (host === "youtu.be" || host === "youtube.com" || host === "youtube-nocookie.com") {
    const id = host === "youtu.be" ? parts[0] : (url.searchParams.get("v") ?? parts[1]);
    return id && /^[\w-]{6,20}$/.test(id) ? `https://www.youtube-nocookie.com/embed/${id}` : null;
  }
  if (host === "vimeo.com" || host === "player.vimeo.com") {
    const id = parts.find((part) => /^\d+$/.test(part));
    return id ? `https://player.vimeo.com/video/${id}?dnt=1` : null;
  }
  return null;
}

/**
 * Turns stored article HTML into what the reader shows. The server already
 * sanitized it; sanitizing again here means a server mistake is not a script injection.
 */
export function prepareContent(html: string, { copyLabel, watchLabel, highlight }: ContentOptions): string {
  const body = DOMPurify.sanitize(html, {
    ADD_TAGS: ["oembed"],
    ADD_ATTR: ["url", "target"],
    FORBID_TAGS: ["style", "form", "input", "button", "textarea", "select"],
    RETURN_DOM: true,
  }) as HTMLElement;
  const document = body.ownerDocument;

  for (const embed of body.querySelectorAll("oembed")) {
    const url = embed.getAttribute("url") ?? "";
    const player = embedUrl(url);
    if (player) {
      const frame = document.createElement("iframe");
      frame.className = "embed";
      frame.src = player;
      frame.title = watchLabel;
      frame.loading = "lazy";
      frame.allow = "fullscreen; picture-in-picture; encrypted-media";
      frame.setAttribute("allowfullscreen", "");
      frame.setAttribute("sandbox", "allow-scripts allow-same-origin allow-presentation allow-popups");
      embed.replaceWith(frame);
    } else if (/^https?:\/\//.test(url)) {
      const link = document.createElement("a");
      link.href = url;
      link.textContent = watchLabel;
      embed.replaceWith(link);
    } else {
      embed.remove();
    }
  }

  for (const code of body.querySelectorAll("pre > code")) {
    const language = /language-([\w+#-]+)/.exec(code.className)?.[1] ?? "plaintext";
    const colored = highlight?.(code.textContent, language);
    if (colored) code.innerHTML = colored;
    const pre = code.parentElement!;
    pre.tabIndex = 0; // keyboard users can scroll wide code
    if (copyLabel) {
      const block = document.createElement("div");
      block.className = "code-block";
      const button = document.createElement("button");
      button.type = "button";
      button.className = "code-copy";
      button.textContent = copyLabel;
      pre.replaceWith(block);
      block.append(pre, button);
    }
  }

  for (const image of body.querySelectorAll("img")) {
    image.loading = "lazy";
    image.decoding = "async";
    image.draggable = false;
  }
  return body.innerHTML;
}

export const sanitizeRich = (html: string) => DOMPurify.sanitize(html);
