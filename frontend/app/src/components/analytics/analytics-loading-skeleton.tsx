import { Card, CardContent, CardHeader, CardTitle } from "@medias/ui/card";
import { MeasuredSkeleton } from "@medias/ui/measured-skeleton";
import { useI18n } from "@/lib/i18n";
import { MetricCards } from "./metric-cards";

const SAMPLE_CARDS = ["first", "second", "third", "fourth"] as const;

export function AnalyticsLoadingSkeleton() {
  const { t } = useI18n();
  return (
    <MeasuredSkeleton
      label={t("Loading analytics…")}
      sample={
        <>
          <p className="text-xs tabular-nums text-ink-3">{t("Not synced yet")}</p>
          <MetricCards
            totals={{
              views: 2048,
              likes: 128,
              comments: 24,
              shares: 12,
              post_count: 8,
              watch_time_sec: 0,
              reach: 1024,
              impressions: 2048,
            }}
          />
          <div className="grid gap-3 xl:grid-cols-3">
            <Card className="h-80 xl:col-span-2">
              <CardHeader className="p-4">
                <CardTitle>{t("Analytics")}</CardTitle>
              </CardHeader>
              <CardContent className="p-4 pt-0">
                <div className="h-56 rounded-control bg-muted" />
              </CardContent>
            </Card>
            <Card className="h-80">
              <CardHeader className="p-4">
                <CardTitle>{t("Analytics")}</CardTitle>
              </CardHeader>
            </Card>
          </div>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            {SAMPLE_CARDS.map((card) => (
              <Card key={card} className="h-56">
                <CardHeader className="p-4">
                  <CardTitle>{t("Analytics")}</CardTitle>
                </CardHeader>
              </Card>
            ))}
          </div>
        </>
      }
    />
  );
}
