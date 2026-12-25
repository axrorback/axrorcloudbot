import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { useNavigate } from "react-router";
import type { ArticleDetail } from "@/api/types";
import { useProtection } from "@/hooks/useProtection";
import { useI18n } from "@/i18n";
import { prepareContent } from "@/lib/content";
import { openExternal } from "@/lib/telegram";
import { useSession } from "@/stores/session";
import { useToast } from "@/stores/toast";
import { createProgressSaver, useReadingProgress } from "./progress";
import { Watermark } from "./Watermark";

function ProgressBar({ article, area }: { article: ArticleDetail; area: React.RefObject<HTMLElement | null> }) {
  const percent = useReadingProgress(area);
  const signedIn = useSession((state) => state.status === "member");
  // Where the person had stopped before this visit. Later saves must not restart the saver.
  const [start] = useState(article.progress);
  const saver = useMemo(
    () => (signedIn ? createProgressSaver(article.id, start) : null),
    [signedIn, article.id, start],
  );
  useEffect(() => saver?.report(percent), [saver, percent]);
  useEffect(() => {
    if (!saver) return;
    const hidden = () => document.visibilityState === "hidden" && saver.flush();
    document.addEventListener("visibilitychange", hidden);
    return () => {
      document.removeEventListener("visibilitychange", hidden);
      saver.flush();
    };
  }, [saver]);
  return (
    <div className="no-print fixed inset-x-0 top-0 z-40 h-1" aria-hidden>
      <div className="h-full origin-left bg-accent" style={{ transform: `scaleX(${percent / 100})` }} />
    </div>
  );
}

export function ArticleBody({ article }: { article: ArticleDetail }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const showToast = useToast((state) => state.show);
  const area = useRef<HTMLDivElement>(null);
  const { protection } = article;

  const hasCode = article.content_html.includes("<pre");
  const { data: highlighter } = useQuery({
    queryKey: ["highlighter"],
    queryFn: () => import("@/lib/highlight"),
    enabled: hasCode,
    staleTime: Infinity,
  });
  const html = useMemo(
    () =>
      prepareContent(article.content_html, {
        copyLabel: protection ? undefined : t("article.copy"),
        watchLabel: t("article.watch"),
        highlight: highlighter?.highlight,
      }),
    [article.content_html, protection, highlighter, t],
  );
  const content = useMemo(() => ({ __html: html }), [html]);

  const explain = useCallback(() => showToast(t("article.protected")), [showToast, t]);
  useProtection(area, protection, explain);

  function onClick(event: MouseEvent) {
    const target = event.target as HTMLElement;
    const copy = target.closest(".code-copy");
    if (copy) {
      const code = copy.parentElement?.querySelector("code")?.textContent ?? "";
      navigator.clipboard?.writeText(code).then(
        () => showToast(t("article.copied")),
        () => undefined,
      );
      return;
    }
    const href = target.closest("a")?.getAttribute("href");
    if (!href || href.startsWith("#") || event.metaKey || event.ctrlKey || event.shiftKey) return;
    if (href.startsWith("/") && !href.startsWith("/api/")) {
      event.preventDefault();
      void navigate(href);
    } else if (/^https?:/.test(href)) {
      event.preventDefault();
      openExternal(href);
    }
  }

  return (
    <div className="relative">
      <ProgressBar article={article} area={area} />
      <div
        ref={area}
        className="reader"
        data-no-select={protection?.block_selection || undefined}
        onClick={onClick}
        dangerouslySetInnerHTML={content}
      />
      {protection?.watermark && <Watermark {...protection.watermark} />}
    </div>
  );
}
