import type { LucideIcon } from "lucide-react";
import { Button } from "@medias/ui/button";
import { Empty, EmptyIcon, EmptyTitle } from "@medias/ui/empty";
import { useI18n } from "@/lib/i18n";

export function PostsEmpty({
  icon: Icon,
  filtered,
  onClearFilters,
}: {
  icon: LucideIcon;
  filtered: boolean;
  onClearFilters: () => void;
}) {
  const { t } = useI18n();
  return (
    <Empty className="m-auto border-0">
      <EmptyIcon>
        <Icon className="size-5" aria-hidden="true" />
      </EmptyIcon>
      <EmptyTitle>{filtered ? t("No posts match filters") : t("No posts yet")}</EmptyTitle>
      {filtered && (
        <Button variant="link" onClick={onClearFilters}>
          {t("Clear filters")}
        </Button>
      )}
    </Empty>
  );
}
