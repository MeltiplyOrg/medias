import { Card } from "@medias/ui/card";
import { useI18n } from "@/lib/i18n";
import type { PostAnalyticsSummary } from "./posts-helpers";
import { postAnalyticsColumns } from "./post-view-options";
import { PostMetrics } from "./post-timeline";

export function PostTimelineSample() {
  return (
    <Card className="min-w-0 p-4">
      <div className="h-40" skullet-block="" />
    </Card>
  );
}

export function PostAnalyticsSectionSample({
  awaiting,
  metricIds,
  untrackedIds,
}: {
  awaiting: boolean;
  metricIds: readonly PostAnalyticsSummary["untracked"][number][];
  untrackedIds: PostAnalyticsSummary["untracked"];
}) {
  const { t } = useI18n();
  const labels = new Map(postAnalyticsColumns(t).map((column) => [column.id, column.name]));
  return (
    <section className="shrink-0">
      <h3 className="mb-2 text-(length:--font-size-ui) font-semibold">{t("Analytics")}</h3>
      {awaiting ? (
        <p className="text-(length:--font-size-ui)">
          {t("Metrics appear after the first provider sync.")}
        </p>
      ) : (
        <>
          <PostMetrics metrics={metricIds.map((id) => ({ id, value: 0 }))} />
          <div className="mt-3">
            <PostTimelineSample />
          </div>
          <p className="mt-2 text-(length:--font-size-micro)">
            {t(
              "Cumulative stored measurements, not live activity. Reach is not deduplicated across channels.",
            )}
          </p>
          {untrackedIds.length > 0 && (
            <p className="mt-1 text-(length:--font-size-micro)">
              {t("Not tracked by the connected providers: {metrics}.", {
                metrics: untrackedIds.map((id) => labels.get(id) ?? id).join(", "),
              })}
            </p>
          )}
        </>
      )}
    </section>
  );
}
