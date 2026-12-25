import { useEffect, useState, type RefObject } from "react";
import { saveProgress } from "@/api/queries";

/** How much of the element has scrolled past the bottom of the window, in percent. */
export function percentRead(element: HTMLElement): number {
  const { top, height } = element.getBoundingClientRect();
  if (height <= 0) return 0;
  return Math.round(Math.min(1, Math.max(0, (window.innerHeight - top) / height)) * 100);
}

export function useReadingProgress(area: RefObject<HTMLElement | null>): number {
  const [percent, setPercent] = useState(0);
  useEffect(() => {
    let frame = 0;
    const measure = () => {
      frame = 0;
      if (area.current) setPercent(percentRead(area.current));
    };
    const schedule = () => {
      frame ||= requestAnimationFrame(measure);
    };
    schedule();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, [area]);
  return percent;
}

/** Saves the furthest point reached in this visit, at most every few seconds. */
export function createProgressSaver(articleId: string, start: number, delay = 2500) {
  let reached = start;
  let saved = start;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const flush = () => {
    clearTimeout(timer);
    timer = undefined;
    if (reached === saved) return;
    saved = reached;
    // Progress is a convenience; a lost update is replaced by the next one.
    saveProgress(articleId, reached).catch(() => undefined);
  };
  return {
    report(percent: number) {
      if (percent <= reached) return;
      reached = percent;
      timer ??= setTimeout(flush, delay);
    },
    flush,
  };
}
