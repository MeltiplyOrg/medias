import { Button } from "@medias/ui/button";
import { useI18n } from "@/lib/i18n";

export function Pager({
  label,
  page,
  hasPrevious,
  hasNext,
  busy,
  loading,
  onPrevious,
  onNext,
}: {
  label: string;
  page: number;
  hasPrevious: boolean;
  hasNext: boolean;
  busy: boolean;
  loading?: boolean;
  onPrevious: () => void;
  onNext: () => void;
}) {
  const { t } = useI18n();
  return (
    <nav aria-label={label} className="flex flex-wrap items-center justify-center gap-2">
      <Button variant="outline" size="sm" disabled={!hasPrevious || busy} onClick={onPrevious}>
        {t("Previous page")}
      </Button>
      <span className="text-xs tabular-nums text-ink-3" aria-live="polite">
        {t("Page {page}", { page })}
      </span>
      <Button variant="outline" size="sm" disabled={!hasNext || busy} onClick={onNext}>
        {loading ? t("Loading…") : t("Next page")}
      </Button>
    </nav>
  );
}
