import { useEffect } from "react";

export function useTitle(title?: string) {
  useEffect(() => {
    document.title = title ? `${title} | Axror Cloud` : "Axror Cloud";
  }, [title]);
}
