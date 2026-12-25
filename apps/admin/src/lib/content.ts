import DOMPurify from "dompurify";

/** The player address for a video link, or null when the host is not supported. */
export function embedUrl(raw: string): string | null {
  const youtube = /^https:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([\w-]{6,20})/.exec(raw);
  if (youtube) return `https://www.youtube-nocookie.com/embed/${youtube[1]}`;
  const vimeo = /^https:\/\/(?:player\.)?vimeo\.com\/(?:video\/)?(\d+)/.exec(raw);
  return vimeo ? `https://player.vimeo.com/video/${vimeo[1]}?dnt=1` : null;
}

/** Article HTML for the preview, with videos turned into players. */
export function renderContent(html: string): string {
  const body = DOMPurify.sanitize(html, { ADD_TAGS: ["oembed"], ADD_ATTR: ["url"], RETURN_DOM: true }) as HTMLElement;
  for (const embed of body.querySelectorAll("oembed")) {
    const player = embedUrl(embed.getAttribute("url") ?? "");
    if (!player) continue;
    const frame = body.ownerDocument.createElement("iframe");
    frame.src = player;
    frame.title = "Video";
    frame.setAttribute("sandbox", "allow-scripts allow-same-origin allow-presentation");
    embed.replaceWith(frame);
  }
  return body.innerHTML;
}
