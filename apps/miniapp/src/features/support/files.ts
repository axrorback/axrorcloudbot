import { MAX_ATTACHMENTS } from "@/api/types";
import type { Translate } from "@/i18n";
import { config } from "@/lib/config";

export const ACCEPT = ".png,.jpg,.jpeg,.webp,.gif,.pdf,.txt,.log,.md,.json,.zip";

/** The first problem with a selection, or null. The server repeats these checks. */
export function fileProblem(files: File[], t: Translate): string | null {
  if (files.length > MAX_ATTACHMENTS) return t("support.tooMany");
  const big = files.find((file) => file.size > config.attachment_max_mb * 1024 * 1024);
  return big ? t("support.tooBig", { name: big.name, n: config.attachment_max_mb }) : null;
}
