import { useEffect, type RefObject } from "react";
import type { Protection } from "@/api/types";

const editable = (target: EventTarget | null) =>
  target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));

/**
 * Makes casual copying of a protected article harder. This is a deterrent, not
 * security: anyone who can read a text can reproduce it. The real access rules
 * are on the server. Browser tools, zoom, scrolling keys and screen readers keep working.
 */
export function useProtection(area: RefObject<HTMLElement | null>, rules: Protection | null, onBlocked: () => void) {
  useEffect(() => {
    const element = area.current;
    if (!element || !rules) return;
    const listeners = new AbortController();
    const { signal } = listeners;
    const stop = (event: Event) => {
      event.preventDefault();
      onBlocked();
    };
    const selectionInside = () => {
      const selection = document.getSelection();
      return !!selection?.rangeCount && !selection.isCollapsed && selection.getRangeAt(0).intersectsNode(element);
    };

    if (rules.block_selection) {
      element.addEventListener("copy", stop, { signal });
      element.addEventListener("cut", stop, { signal });
      element.addEventListener("dragstart", (event) => event.preventDefault(), { signal });
    }
    if (rules.block_context_menu) element.addEventListener("contextmenu", stop, { signal });
    if (rules.block_shortcuts) {
      document.addEventListener(
        "keydown",
        (event) => {
          if (!(event.metaKey || event.ctrlKey) || event.shiftKey || event.altKey || editable(event.target)) return;
          // `code` names the physical key, so the rule also works with a Cyrillic layout.
          const key = event.key.toLowerCase();
          if (key === "a" || event.code === "KeyA") stop(event);
          else if ((key === "c" || event.code === "KeyC") && selectionInside()) stop(event);
        },
        { signal },
      );
    }
    return () => listeners.abort();
  }, [area, rules, onBlocked]);
}
