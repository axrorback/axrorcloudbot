import type { ReactNode } from "react";
import { openExternal, webApp } from "@/lib/telegram";

export function ExternalLink({ href, className, children }: { href: string; className?: string; children: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={className}
      onClick={(event) => {
        if (!webApp() || !/^https?:/.test(href)) return;
        event.preventDefault();
        openExternal(href);
      }}
    >
      {children}
    </a>
  );
}
