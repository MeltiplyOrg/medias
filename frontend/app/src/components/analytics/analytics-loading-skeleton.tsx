import { Card, CardContent, CardHeader, CardTitle } from "@medias/ui/card";
import { MeasuredSkeleton } from "@medias/ui/measured-skeleton";
import { useI18n } from "@/lib/i18n";
import { MetricCards } from "./metric-cards";

const SAMPLE_CARDS = ["first", "second", "third", "fourth"] as const;
const SAMPLE_TREND = [1, 3, 2, 4];
const SAMPLE_TRENDS = {
  views: SAMPLE_TREND,
  likes: SAMPLE_TREND,
  comments: SAMPLE_TREND,
  shares: SAMPLE_TREND,
  posts: SAMPLE_TREND,
  followers: SAMPLE_TREND,
};

export function AnalyticsLoadingSkeleton() {
  const { t } = useI18n();
  return (
    <MeasuredSkeleton
      label={t("Loading analytics…")}
      sample={
        <div className="flex flex-col gap-3">
          <MetricCards
            followers={{ current: 1024, gain: 8 }}
            trends={SAMPLE_TRENDS}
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
          <div className="grid gap-3 @4xl:grid-cols-3">
            <Card className="h-80 @4xl:col-span-2 @4xl:h-104 2xl:h-88">
              <CardHeader className="p-4">
                <CardTitle>{t("Analytics")}</CardTitle>
              </CardHeader>
              <CardContent className="p-4 pt-0">
                <div className="h-56 rounded-control bg-muted @4xl:h-80 2xl:h-64" />
              </CardContent>
            </Card>
            <Card className="h-96 @4xl:h-104 2xl:h-88">
              <CardHeader className="p-4">
                <CardTitle>{t("Analytics")}</CardTitle>
              </CardHeader>
            </Card>
          </div>
          <div className="grid gap-3 @2xl:grid-cols-2 @4xl:grid-cols-4">
            {SAMPLE_CARDS.map((card) => (
              <Card key={card} className="h-56 @4xl:h-72 2xl:h-76">
                <CardHeader className="p-4">
                  <CardTitle>{t("Analytics")}</CardTitle>
                </CardHeader>
              </Card>
            ))}
          </div>
        </div>
      }
    />
  );
}
