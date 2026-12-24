import { useMemo } from "react";
import { Button } from "@medias/ui/button";
import { Card } from "@medias/ui/card";
import { MeasuredSkeleton } from "@medias/ui/measured-skeleton";
import { useSessionScope } from "@/hooks/use-session-scope";
import { usePostAnalyticsHistory } from "@/lib/queries";
import { useI18n } from "@/lib/i18n";
import type { PostAnalyticsSummary } from "./posts-helpers";
import { postAnalyticsLabelMap } from "./post-view-options";
import { PostTimelineSample } from "./post-analytics-sample";
import { postAnalyticsHistory } from "./post-analytics-history";
import { MeasurementTable, PostTimeline } from "./post-timeline";

const ENGAGEMENT = ["likes", "comments", "shares"] as const;
const EXPOSURE = ["views", "reach", "impressions"] as const;

export function PostAnalyticsSection({ analytics }: { analytics: PostAnalyticsSummary }) {
  const { t } = useI18n();
  const scope = useSessionScope();
  const history = usePostAnalyticsHistory(
    scope,
    analytics.visible ? analytics.channels.map((channel) => channel.id) : [],
  );
  const data = useMemo(
    () => postAnalyticsHistory(history.data?.flatMap((item) => item.snapshots) ?? []),
    [history.data],
  );
  const labels = postAnalyticsLabelMap(t);
  if (!analytics.visible) return null;
  const tracked = (key: (typeof ENGAGEMENT | typeof EXPOSURE)[number]) =>
    !analytics.untracked.includes(key);
  const engagement = ENGAGEMENT.filter(tracked);
  const exposure = EXPOSURE.filter(tracked);
  const charted = data.length > 1 ? [...exposure, ...engagement] : [];
  return (
    <Card className="shrink-0 p-4">
      <h3 className="mb-2 text-(length:--font-size-ui) font-semibold">{t("Analytics")}</h3>
      {analytics.awaiting ? (
        <p className="text-(length:--font-size-ui) text-ink-2">
          {t("Metrics appear after the first provider sync.")}
        </p>
      ) : (
        <div
          aria-busy={history.isPlaceholderData}
          inert={history.isPlaceholderData}
          className="transition-opacity aria-busy:opacity-60 aria-busy:delay-150"
        >
          <PostTimeline metrics={analytics.metrics} data={data} charted={charted} />
          <div className="mt-3 empty:mt-0">
            {history.isPending ? (
              <MeasuredSkeleton label={t("Loading…")} sample={<PostTimelineSample />} />
            ) : history.isError ? (
              <div className="text-xs text-ink-2" role="alert">
                <p>{t("Analytics could not be loaded")}</p>
                <Button variant="outline" size="sm" onClick={() => void history.refetch()}>
                  {t("Retry")}
                </Button>
              </div>
            ) : (
              <>
                <MeasurementTable
                  title={t("Engagement over time")}
                  data={data}
                  series={engagement}
                />
                <MeasurementTable
                  title={t("Reach & impressions over time")}
                  data={data}
                  series={exposure}
                />
              </>
            )}
          </div>
          <p className="mt-2 text-(length:--font-size-micro) text-ink-3">
            {t(
              "Cumulative stored measurements, not live activity. Reach is not deduplicated across channels.",
            )}
          </p>
          {history.data?.some((item) => item.snapshots.length === 500) && (
            <p className="mt-1 text-(length:--font-size-micro) text-ink-3">
              {t("Showing the first 500 stored measurements per channel.")}
            </p>
          )}
          {analytics.untracked.length > 0 && (
            <p className="mt-1 text-(length:--font-size-micro) text-ink-3">
              {t("Not tracked by the connected providers: {metrics}.", {
                metrics: analytics.untracked.map((id) => labels.get(id) ?? id).join(", "),
              })}
            </p>
          )}
        </div>
      )}
    </Card>
  );
}
