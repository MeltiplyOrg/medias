import { useMemo, useState } from "react";
import { ArrowRight } from "lucide-react";
import { Button } from "@medias/ui/button";
import { Card } from "@medias/ui/card";
import { SegmentedControl } from "@medias/ui/segmented-control";
import { MorphingText } from "@medias/ui/morphing-text";
import { SlotGrid, type Slot } from "@medias/ui/slot-grid";
import { TickBar, TickGauge } from "@medias/ui/tick-gauge";
import { PlatformIcon } from "@/components/primitives/platform-icon";
import { useI18n } from "@/lib/i18n";
import { useChoicePreference } from "@/lib/use-view-preference";
import { platformDisplayName } from "@/lib/platforms";
import {
  bestSlot,
  formatAnalyticsCompact,
  formatAnalyticsDecimal,
  formatAnalyticsInteger,
  analyticsPostTitle,
} from "./analytics-helpers";
import { BarRow, Figure, FigureValue } from "./analytics-figures";
import { useWeekdayLabels } from "./analytics-insights";
import { analyticsFormatLabel, analyticsMetricLabel } from "./analytics-toolbar";
import type { AnalyticsDashboard, AnalyticsMetric, AnalyticsPostRow } from "@/types";

const SLOT_METRICS = ["avg_engagement", "avg_likes", "avg_views"] as const;
const HOURS = Array.from({ length: 24 }, (_, hour) => String(hour).padStart(2, "0"));

function OverviewCard({
  title,
  hint,
  action,
  children,
}: {
  title: string;
  hint?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <Card className="flex min-w-0 flex-col gap-3 p-4">
      <header className="flex min-h-6 flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold leading-tight text-ink">{title}</h3>
          {hint && <p className="mt-1 text-(length:--font-size-micro) text-ink-3">{hint}</p>}
        </div>
        {action}
      </header>
      {children}
    </Card>
  );
}

function Empty({ message }: { message: string }) {
  return <p className="flex flex-1 items-center justify-center text-xs text-ink-3">{message}</p>;
}

function MorphingValue({ value }: { value: string }) {
  const { language } = useI18n();
  return <MorphingText value={value} locale={language} morphDigits accessibleValue={value} />;
}

function useSlotMetric() {
  return useChoicePreference<(typeof SLOT_METRICS)[number]>(
    "best-time-metric",
    SLOT_METRICS,
    "avg_engagement",
  );
}

export function BestTimes({ dashboard }: { dashboard: AnalyticsDashboard }) {
  const { t, language } = useI18n();
  const weekdays = useWeekdayLabels(language);
  const [active, setActive] = useState<Slot | null>(null);
  const [metric, setMetric] = useSlotMetric();
  const cells = new Map(dashboard.best_times.map((row) => [`${row.day_of_week}:${row.hour}`, row]));
  const { best, max } = bestSlot(dashboard.best_times, metric);
  const scale = best?.[metric] ?? max;
  const slotName = (day: number, hour: number) => `${weekdays[day]?.short ?? ""} ${HOURS[hour]}:00`;
  const shown = active ? { day_of_week: active.row, hour: active.column } : best;
  const shownRow = shown ? cells.get(`${shown.day_of_week}:${shown.hour}`) : undefined;
  const headline = shown ? slotName(shown.day_of_week, shown.hour) : t("Not enough data");
  const detail = shownRow
    ? formatAnalyticsDecimal(shownRow[metric], language)
    : t("No measured posts");
  const runnersUp = dashboard.best_times
    .filter((row) => row.posts >= 2 && row !== best)
    .sort((left, right) => right[metric] - left[metric])
    .slice(0, 3);
  return (
    <OverviewCard
      title={t("Best time to post")}
      hint={t("Hours in UTC. Faded: one post.")}
      action={
        <SegmentedControl
          options={SLOT_METRICS}
          value={metric}
          onChange={setMetric}
          label={t("Metric")}
          renderOption={(value) =>
            value === "avg_engagement"
              ? t("Engagement")
              : analyticsMetricLabel(value === "avg_likes" ? "likes" : "views", t)
          }
        />
      }
    >
      {dashboard.best_times.length === 0 ? (
        <Empty message={t("No published posts in this range.")} />
      ) : (
        <>
          <Figure
            aria-live="polite"
            value={<MorphingValue value={headline} />}
            caption={<MorphingValue value={detail} />}
          />
          <SlotGrid
            rowLabels={weekdays.map((day) => day.short)}
            columnLabels={HOURS}
            axisEvery={6}
            intensity={({ row, column }) => {
              const cell = cells.get(`${row}:${column}`);
              return cell && scale > 0 ? Math.min(1, cell[metric] / scale) : null;
            }}
            weak={({ row, column }) => (cells.get(`${row}:${column}`)?.posts ?? 0) < 2}
            highlight={best ? { row: best.day_of_week, column: best.hour } : undefined}
            active={active}
            onActiveChange={setActive}
            label={t("Best time to post")}
            className="min-h-44 flex-1"
          />
          {runnersUp.length > 0 && (
            <p className="flex flex-wrap items-center gap-1 text-(length:--font-size-micro) text-ink-3">
              <span className="mr-1">{t("Next best")}</span>
              {runnersUp.map((row, index) => (
                <span
                  key={index}
                  className="rounded-full bg-hover px-2 py-0.5 font-mono tabular-nums text-ink-2"
                >
                  <MorphingValue value={slotName(row.day_of_week, row.hour)} />
                </span>
              ))}
            </p>
          )}
        </>
      )}
    </OverviewCard>
  );
}

export function EngagementGauge({ dashboard }: { dashboard: AnalyticsDashboard }) {
  const { t, language } = useI18n();
  const rated = dashboard.platforms.filter((row) => row.engagement_rate !== null);
  const views = rated.reduce((sum, row) => sum + row.views, 0);
  const rate =
    views > 0
      ? rated.reduce((sum, row) => sum + (row.engagement_rate ?? 0) * row.views, 0) / views
      : null;
  const percent = useMemo(
    () => new Intl.NumberFormat(language, { style: "percent", maximumFractionDigits: 1 }),
    [language],
  );
  const ceiling = Math.max(0.1, Math.ceil((rate ?? 0) * 20) / 20);
  const parts = (["likes", "comments", "shares"] as const).map((metric) => ({
    metric,
    share: views > 0 ? rated.reduce((sum, row) => sum + row[metric], 0) / views : 0,
  }));
  return (
    <OverviewCard title={t("Engagement rate")} hint={t("Interactions for every view.")}>
      {rate === null ? (
        <Empty message={t("Not tracked")} />
      ) : (
        <div className="flex flex-1 flex-col justify-between gap-3">
          <TickGauge
            value={rate / ceiling}
            label={t("Engagement rate")}
            valueText={percent.format(rate)}
            minLabel={percent.format(0)}
            maxLabel={percent.format(ceiling)}
          >
            <FigureValue>
              <MorphingText value={percent.format(rate)} locale={language} />
            </FigureValue>
          </TickGauge>
          <dl className="grid grid-cols-3 gap-2 text-center">
            {parts.map((part) => (
              <div key={part.metric} className="rounded-control bg-hover px-1 py-1.5">
                <dt className="truncate text-(length:--font-size-micro) text-ink-3">
                  {analyticsMetricLabel(part.metric, t)}
                </dt>
                <dd className="font-mono text-sm font-semibold tabular-nums text-ink">
                  {percent.format(part.share)}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </OverviewCard>
  );
}

export function PlatformShare({ dashboard }: { dashboard: AnalyticsDashboard }) {
  const { t, language } = useI18n();
  const rows = [...dashboard.platforms].sort((left, right) => right.views - left.views);
  const max = Math.max(1, ...rows.map((row) => row.views));
  return (
    <OverviewCard title={t("Views by platform")}>
      {rows.length === 0 ? (
        <Empty message={t("No published posts in this range.")} />
      ) : (
        <ul className="flex flex-1 flex-col justify-between gap-2">
          {rows.map((row) => (
            <BarRow
              as="li"
              key={row.platform}
              leading={
                <>
                  <PlatformIcon provider={row.platform} className="size-4 shrink-0" />
                  <span className="sr-only">{platformDisplayName(row.platform)}</span>
                </>
              }
              value={formatAnalyticsCompact(row.views, language)}
              valueTitle={formatAnalyticsInteger(row.views, language)}
            >
              <TickBar value={row.views / max} />
            </BarRow>
          ))}
        </ul>
      )}
    </OverviewCard>
  );
}

export function FormatShare({ dashboard }: { dashboard: AnalyticsDashboard }) {
  const { t, language } = useI18n();
  const rows = dashboard.formats
    .filter((row) => row.posts > 0)
    .sort((left, right) => right.avg_engagement - left.avg_engagement);
  const max = Math.max(1, ...rows.map((row) => row.avg_engagement));
  return (
    <OverviewCard title={t("What works")} hint={t("Average engagement per post.")}>
      {rows.length === 0 ? (
        <Empty message={t("No published posts in this range.")} />
      ) : (
        <ul className="flex flex-1 flex-col justify-between gap-2">
          {rows.map((row) => (
            <BarRow
              as="li"
              key={row.format}
              leading={
                <span className="w-16 shrink-0 truncate text-xs text-ink-2">
                  {analyticsFormatLabel(row.format, t)}
                </span>
              }
              value={formatAnalyticsCompact(Math.round(row.avg_engagement), language)}
            >
              <TickBar value={row.avg_engagement / max} />
            </BarRow>
          ))}
        </ul>
      )}
    </OverviewCard>
  );
}

export function TopPostsList({
  posts,
  metric,
  onViewAll,
}: {
  posts: readonly AnalyticsPostRow[];
  metric: AnalyticsMetric;
  onViewAll: () => void;
}) {
  const { t, language } = useI18n();
  return (
    <OverviewCard
      title={t("Top posts")}
      hint={t("By {metric}", { metric: analyticsMetricLabel(metric, t) })}
      action={
        <Button type="button" variant="ghost" size="sm" className="gap-1" onClick={onViewAll}>
          {t("View all")}
          <ArrowRight className="size-3.5" />
        </Button>
      }
    >
      {posts.length === 0 ? (
        <Empty message={t("No published posts in this range.")} />
      ) : (
        <ol className="flex flex-1 flex-col justify-between gap-2">
          {posts.slice(0, 4).map((row, index) => (
            <li key={row.post_id} className="flex items-center gap-2.5">
              <span className="w-4 shrink-0 font-mono text-base font-semibold text-ink-3">
                {index + 1}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-xs font-medium text-ink">
                  {analyticsPostTitle(row, t)}
                </span>
                <span className="mt-0.5 flex gap-1">
                  {row.platforms.map((platform) => (
                    <PlatformIcon key={platform} provider={platform} className="size-3" />
                  ))}
                </span>
              </span>
              <span className="shrink-0 font-mono text-xs tabular-nums text-ink">
                {formatAnalyticsCompact(row[metric], language)}
              </span>
            </li>
          ))}
        </ol>
      )}
    </OverviewCard>
  );
}
