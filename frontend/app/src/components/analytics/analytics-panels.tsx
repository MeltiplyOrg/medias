import { Card, CardContent, CardHeader, CardTitle } from "@medias/ui/card";
import { useI18n } from "@/lib/i18n";
import { ContentFormatBreakdown, PlatformBreakdownTable } from "./analytics-insights";
import {
  BestTimes,
  EngagementGauge,
  FormatShare,
  PlatformShare,
  TopPostsList,
} from "./analytics-overview";
import { cohortTrends, followerSummary } from "./analytics-trends";
import { PerformanceChart, usePerformance } from "./analytics-performance";
import { MetricCards } from "./metric-cards";
import { PlatformEngagementChart } from "./platform-engagement-chart";
import type {
  AnalyticsDashboard,
  AnalyticsMetric,
  AnalyticsPostRow,
  AnalyticsSummary,
} from "@/types";

export function AnalyticsOverviewPanel({
  summary,
  dashboard,
  followers,
  posts,
  metric,
  onViewAll,
}: {
  summary: AnalyticsSummary;
  dashboard: AnalyticsDashboard | undefined;
  followers: ReturnType<typeof followerSummary>;
  posts: AnalyticsPostRow[];
  metric: AnalyticsMetric;
  onViewAll: () => void;
}) {
  const chart = usePerformance(dashboard, followers !== undefined);
  return (
    <>
      <MetricCards
        totals={summary.totals}
        trends={dashboard ? { ...cohortTrends(dashboard), followers: followers?.trend } : {}}
        followers={followers}
        toggles={dashboard ? chart.toggles : undefined}
        period={chart.period}
      />
      {dashboard && (
        <>
          <div className="grid gap-3 xl:grid-cols-3">
            <div className="min-w-0 xl:col-span-2">
              <PerformanceChart chart={chart} />
            </div>
            <BestTimes dashboard={dashboard} />
          </div>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            <EngagementGauge dashboard={dashboard} />
            <PlatformShare dashboard={dashboard} />
            <FormatShare dashboard={dashboard} />
            <TopPostsList posts={posts} metric={metric} onViewAll={onViewAll} />
          </div>
        </>
      )}
    </>
  );
}

export function AnalyticsBreakdownPanel({
  summary,
  dashboard,
  showComparison,
  rangeLabel,
}: {
  summary: AnalyticsSummary;
  dashboard: AnalyticsDashboard;
  showComparison: boolean;
  rangeLabel: string;
}) {
  const { t } = useI18n();
  return (
    <>
      <Card>
        <CardHeader className="p-4 pb-0">
          <CardTitle className="text-sm">{t("Platform breakdown")}</CardTitle>
        </CardHeader>
        <CardContent className="p-0 pt-2">
          <PlatformBreakdownTable dashboard={dashboard} />
        </CardContent>
      </Card>
      <div className="grid gap-3 lg:grid-cols-2">
        {showComparison && (
          <Card className="flex h-full flex-col">
            <CardHeader className="p-4 pb-0">
              <CardTitle className="text-sm">{t("Engagement by platform")}</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-1 flex-col p-4">
              <PlatformEngagementChart
                rows={summary.by_platform}
                rangeLabel={rangeLabel}
                unsupportedPlatforms={summary.unsupported_platforms}
              />
            </CardContent>
          </Card>
        )}
        <ContentFormatBreakdown dashboard={dashboard} />
      </div>
    </>
  );
}
