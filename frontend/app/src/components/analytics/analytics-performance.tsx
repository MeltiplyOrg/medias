import { memo, useMemo, useState } from "react";
import { LineChart, SeriesSwatch } from "@medias/ui/line-chart";
import { SegmentedControl } from "@medias/ui/segmented-control";
import { cn } from "@medias/ui/utils";
import { useI18n } from "@/lib/i18n";
import { useChoicePreference } from "@/lib/use-view-preference";
import type { AnalyticsDashboard } from "@/types";
import {
  GROUPINGS,
  MEASURES,
  performanceBuckets,
  type Grouping,
  type PerformanceBucket,
} from "./analytics-buckets";
import { formatAnalyticsCompact, formatAnalyticsInteger } from "./analytics-helpers";
import { EmptyInsight, InsightCard, ScreenReaderSeriesTable } from "./analytics-insight-card";
import type { Measure } from "./metric-cards";
import { METRIC_ICONS, METRIC_STYLES, METRIC_TONES } from "./metric-icons";
import { useSeriesToggles, type SeriesToggles } from "./use-series-toggles";

const PUBLISHED_MEASURES = MEASURES.filter((measure) => measure !== "followers");

export function usePerformance(dashboard: AnalyticsDashboard | undefined, followers: boolean) {
  const { language } = useI18n();
  const [grouping, setGrouping] = useChoicePreference<Grouping>(
    "analytics-grouping",
    GROUPINGS,
    "week",
  );
  const [active, setActive] = useState<number | null>(null);
  const toggles = useSeriesToggles<Measure>(
    "analytics-hidden-lines",
    followers ? MEASURES : PUBLISHED_MEASURES,
  );
  const buckets = useMemo(
    () => (dashboard ? performanceBuckets(dashboard, grouping, language) : []),
    [dashboard, grouping, language],
  );
  return {
    buckets,
    grouping,
    active,
    setActive,
    toggles,
    period: active === null ? undefined : buckets[active]?.values,
    setGrouping: (next: Grouping) => {
      setActive(null);
      setGrouping(next);
    },
  };
}

function useMeasureLabels(): Record<Measure, string> {
  const { t } = useI18n();
  return {
    views: t("Views"),
    likes: t("Likes"),
    comments: t("Comments"),
    shares: t("Shares"),
    posts: t("Published destinations"),
    followers: t("New followers"),
  };
}

function ownPeakShare(values: readonly number[]): number[] {
  const peak = Math.max(...values.map(Math.abs)) || 1;
  return values.map((value) => value / peak);
}

function PointReadout({
  bucket,
  toggles,
}: {
  bucket: PerformanceBucket;
  toggles: SeriesToggles<Measure>;
}) {
  const { language } = useI18n();
  return (
    <div
      aria-hidden="true"
      className="flex flex-col gap-1.5 pb-3 sm:hidden max-lg:landscape:pointer-coarse:flex"
    >
      <p className="text-(length:--font-size-micro) tabular-nums text-ink-3">{bucket.label}</p>
      <div className="grid grid-cols-3 gap-x-3 gap-y-1.5">
        {toggles.charted.map((measure) => {
          const Icon = METRIC_ICONS[measure];
          const style = METRIC_STYLES[measure];
          const on = !toggles.hidden.has(measure);
          const value = bucket.values[measure];
          return (
            <span key={measure} className={cn("flex flex-col gap-1", !on && "opacity-55")}>
              <span className="flex items-center gap-1.5 font-mono text-xs tabular-nums text-ink">
                <Icon className={cn("size-3.5", on && METRIC_TONES[style.tone])} />
                {measure === "followers" && value > 0 ? "+" : ""}
                {formatAnalyticsCompact(value, language)}
              </span>
              <SeriesSwatch {...style} on={on} />
            </span>
          );
        })}
      </div>
    </div>
  );
}

const PerformanceTable = memo(function PerformanceTable({
  buckets,
  charted,
}: {
  buckets: readonly PerformanceBucket[];
  charted: readonly Measure[];
}) {
  const { t, language } = useI18n();
  const labels = useMeasureLabels();
  return (
    <ScreenReaderSeriesTable
      caption={t("Performance over time")}
      rowHeader={t("Date")}
      columns={charted.map((measure) => ({ key: measure, label: labels[measure] }))}
      rows={buckets.map((item) => ({ label: item.label, ...item.values }))}
      formatCell={(row, key) => formatAnalyticsInteger(Number(row[key]), language)}
    />
  );
});

function usePerformanceSeries(
  buckets: readonly PerformanceBucket[],
  { charted, hidden }: SeriesToggles<Measure>,
) {
  return useMemo(
    () =>
      charted.map((measure) => {
        const off = hidden.has(measure);
        return {
          id: measure,
          ...METRIC_STYLES[measure],
          hidden: off,
          values: ownPeakShare(buckets.map((item) => (off ? 0 : item.values[measure]))),
        };
      }),
    [buckets, charted, hidden],
  );
}

export function PerformanceChart({ chart }: { chart: ReturnType<typeof usePerformance> }) {
  const { t } = useI18n();
  const { buckets, grouping, active, toggles } = chart;
  const series = usePerformanceSeries(buckets, toggles);
  const title = t("Performance over time");
  const marked = buckets[active ?? buckets.length - 1] ?? buckets.at(-1);
  if (!marked)
    return <EmptyInsight title={title} message={t("No published posts in this range.")} />;
  return (
    <InsightCard
      title={title}
      action={
        <SegmentedControl
          options={GROUPINGS}
          value={grouping}
          onChange={chart.setGrouping}
          label={t("Group by")}
          renderOption={(value) =>
            value === "day" ? t("Day") : value === "week" ? t("Week") : t("Month")
          }
        />
      }
    >
      <PointReadout bucket={marked} toggles={toggles} />
      <LineChart
        label={title}
        active={active}
        onActiveChange={chart.setActive}
        ceilingNote={t("Each line to its own peak")}
        focus={toggles.focus}
        className="min-h-56 flex-1"
        points={buckets}
        series={series}
      />
      <PerformanceTable buckets={buckets} charted={toggles.charted} />
    </InsightCard>
  );
}
