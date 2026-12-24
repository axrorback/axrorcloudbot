import { Link } from "react-router";
import { Empty } from "@/components/ui";
import { useTitle } from "@/hooks/useTitle";
import { useI18n } from "@/i18n";

export function NotFound() {
  const { t } = useI18n();
  useTitle(t("common.notFound"));
  return (
    <Empty title={t("common.notFound")} hint={t("common.notFoundHint")}>
      <Link to="/" className="button-primary">
        {t("common.goHome")}
      </Link>
    </Empty>
  );
}
