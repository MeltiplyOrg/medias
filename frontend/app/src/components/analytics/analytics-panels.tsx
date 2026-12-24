import { useMemo } from "react";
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
import { useThrottled } from "./use-throttled";
import { PlatformEngagementChart } from "./platform-engagement-chart";
import type {
  AnalyticsDashboard,
  AnalyticsMetric,
  AnalyticsPostRow,
  AnalyticsSummary,
} from "@/types";

const READOUT_INTERVAL = 150;

function PacedMetricCards({ period, ...props }: React.ComponentProps<typeof MetricCards>) {
  const paced = useThrottled(period, READOUT_INTERVAL);
  return <MetricCards {...props} period={period && paced} />;
}

function PerformanceSection({
  totals,
  dashboard,
  followers,
  aside,
}: {
  totals: AnalyticsSummary["totals"];
  dashboard: AnalyticsDashboard | undefined;
  followers: ReturnType<typeof followerSummary>;
  aside: React.ReactNode;
}) {
  const chart = usePerformance(dashboard, followers !== undefined);
  const trends = useMemo(
    () => (dashboard ? { ...cohortTrends(dashboard), followers: followers?.trend } : {}),
    [dashboard, followers?.trend],
  );
  return (
    <>
      <PacedMetricCards
        totals={totals}
        trends={trends}
        followers={followers}
        toggles={dashboard ? chart.toggles : undefined}
        period={chart.period}
      />
      {dashboard && (
        <div className="grid gap-3 xl:grid-cols-3">
          <div className="min-w-0 xl:col-span-2">
            <PerformanceChart chart={chart} />
          </div>
          {aside}
        </div>
      )}
    </>
  );
}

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
  return (
    <>
      <PerformanceSection
        totals={summary.totals}
        dashboard={dashboard}
        followers={followers}
        aside={dashboard && <BestTimes dashboard={dashboard} />}
      />
      {dashboard && (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          <EngagementGauge dashboard={dashboard} />
          <PlatformShare dashboard={dashboard} />
          <FormatShare dashboard={dashboard} />
          <TopPostsList posts={posts} metric={metric} onViewAll={onViewAll} />
        </div>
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
