import { BarChart3 } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { Button } from "@medias/ui/button";
import { Empty, EmptyDescription, EmptyIcon, EmptyTitle } from "@medias/ui/empty";
import { useI18n } from "@/lib/i18n";

export function AnalyticsEmpty({
  title,
  description,
  showChannelsLink = false,
}: {
  title: string;
  description?: string;
  showChannelsLink?: boolean;
}) {
  const { t } = useI18n();
  return (
    <Empty>
      <EmptyIcon>
        <BarChart3 className="size-5" />
      </EmptyIcon>
      <EmptyTitle>{title}</EmptyTitle>
      {description && <EmptyDescription>{description}</EmptyDescription>}
      {showChannelsLink && (
        <Button asChild variant="outline" size="sm" className="mt-4">
          <Link to="/channels">{t("Open Channels")}</Link>
        </Button>
      )}
    </Empty>
  );
}
