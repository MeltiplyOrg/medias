import { useMemo, useState } from "react";
import { PLATFORM_IDS } from "@medias/domain";
import { Badge } from "@medias/ui/badge";
import { Empty, EmptyDescription } from "@medias/ui/empty";
import { SegmentedControl } from "@medias/ui/segmented-control";
import { Card, CardContent, CardHeader, CardTitle } from "@medias/ui/card";
import {
  SortableTableHead,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@medias/ui/table";
import { PeriodChart } from "./analytics-period-chart";
import { PlatformIcon } from "@/components/primitives/platform-icon";
import { platformDisplayName } from "@/lib/platforms";
import { useI18n } from "@/lib/i18n";
import type { Language } from "@/lib/i18n";
import { formatAnalyticsDecimal, formatAnalyticsInteger } from "./analytics-helpers";
import { analyticsFormatLabel, analyticsMetricLabel } from "./analytics-toolbar";
import type {
  AnalyticsBestTime,
  AnalyticsDashboard,
  AnalyticsDaySeries,
  AnalyticsMetric,
  AnalyticsPlatformBreakdown,
  Platform,
} from "@/types";

const GROUPINGS = ["day", "week", "month"] as const;

type Grouping = (typeof GROUPINGS)[number];

const PLATFORMS: readonly Platform[] = [...PLATFORM_IDS].sort();

function InsightCard({
  action,
  children,
  description,
  title,
}: {
  action?: React.ReactNode;
  children: React.ReactNode;
  description?: string;
  title: string;
}) {
  return (
    <Card className="flex h-full flex-col">
      <CardHeader className="flex-row items-start justify-between gap-2 space-y-0 p-4 pb-0">
        <div className="flex min-w-0 flex-col gap-1">
          <CardTitle className="text-sm">{title}</CardTitle>
          {description && <p className="text-xs text-ink-3">{description}</p>}
        </div>
        {action}
      </CardHeader>
      <CardContent className="flex flex-1 flex-col p-4">{children}</CardContent>
    </Card>
  );
}

function EmptyInsight({
  message,
  title,
  description,
}: {
  message: string;
  title?: string;
  description?: string;
}) {
  const body = (
    <Empty className="min-h-40 p-6">
      <EmptyDescription>{message}</EmptyDescription>
    </Empty>
  );
  return title ? (
    <InsightCard title={title} description={description}>
      {body}
    </InsightCard>
  ) : (
    body
  );
}

const BUCKET_MONTH_FORMATS = new Map<Language, Intl.DateTimeFormat>();
const BUCKET_DAY_FORMATS = new Map<Language, Intl.DateTimeFormat>();
const WEEKDAY_SHORT_FORMATS = new Map<Language, Intl.DateTimeFormat>();
const WEEKDAY_NARROW_FORMATS = new Map<Language, Intl.DateTimeFormat>();

function cachedDateFormat(
  cache: Map<Language, Intl.DateTimeFormat>,
  language: Language,
  options: Intl.DateTimeFormatOptions,
): Intl.DateTimeFormat {
  let formatter = cache.get(language);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(language, options);
    cache.set(language, formatter);
  }
  return formatter;
}

export function formatAverage(value: number, language: Language): string {
  return formatAnalyticsDecimal(value, language);
}

function bucketStart(date: string, grouping: Grouping): string {
  const value = new Date(`${date}T00:00:00Z`);
  if (grouping === "month") {
    return new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), 1))
      .toISOString()
      .slice(0, 10);
  }
  if (grouping === "week") {
    const day = value.getUTCDay();
    const offset = day === 0 ? -6 : 1 - day;
    value.setUTCDate(value.getUTCDate() + offset);
    return value.toISOString().slice(0, 10);
  }
  return date;
}

function bucketLabel(date: string, grouping: Grouping, language: Language): string {
  const value = new Date(`${date}T00:00:00Z`);
  if (grouping === "month") {
    return cachedDateFormat(BUCKET_MONTH_FORMATS, language, {
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    }).format(value);
  }
  return cachedDateFormat(BUCKET_DAY_FORMATS, language, {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(value);
}

function groupingLabel(grouping: Grouping, t: (message: string) => string): string {
  return t(grouping === "day" ? "Day" : grouping === "week" ? "Week" : "Month");
}

function GroupingControl({
  grouping,
  onChange,
}: {
  grouping: Grouping;
  onChange: (grouping: Grouping) => void;
}) {
  const { t } = useI18n();
  return (
    <SegmentedControl
      options={GROUPINGS}
      value={grouping}
      onChange={onChange}
      label={t("Group by")}
      renderOption={(value) => groupingLabel(value, t)}
    />
  );
}

function platformRows(dashboard: AnalyticsDashboard) {
  return dashboard.platforms.filter((row) => PLATFORMS.includes(row.platform));
}

function ScreenReaderSeriesTable({
  caption,
  rowHeader,
  columns,
  rows,
  formatCell,
}: {
  caption: string;
  rowHeader: string;
  columns: readonly { key: string; label: string }[];
  rows: readonly Record<string, number | string | null>[];
  formatCell: (row: Record<string, number | string | null>, columnKey: string) => string;
}) {
  return (
    <div className="sr-only">
      <table>
        <caption>{caption}</caption>
        <thead>
          <tr>
            <th scope="col">{rowHeader}</th>
            {columns.map((column) => (
              <th key={column.key} scope="col">
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={String(row.label)}>
              <th scope="row">{row.label}</th>
              {columns.map((column) => (
                <td key={column.key}>{formatCell(row, column.key)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function CohortChart({
  dashboard,
  measure,
}: {
  dashboard: AnalyticsDashboard;
  measure: AnalyticsMetric | "posts";
}) {
  const { t, language } = useI18n();
  const [grouping, setGrouping] = useState<Grouping>("week");
  const platforms = PLATFORMS.filter((platform) =>
    dashboard.series.some((row) => row.platform === platform && row[measure] > 0),
  );
  const seriesKey = (platform: Platform) =>
    measure === "posts" ? platform : `${platform}_${measure}`;
  const title =
    measure === "posts"
      ? t("Posts over time")
      : t("{metric} by publish date", { metric: analyticsMetricLabel(measure, t) });
  const buckets = useMemo(
    () => groupSeries(dashboard.series, grouping, language),
    [dashboard.series, grouping, language],
  );

  if (buckets.length === 0)
    return <EmptyInsight title={title} message={t("No published posts in this range.")} />;
  return (
    <InsightCard
      title={title}
      action={<GroupingControl grouping={grouping} onChange={setGrouping} />}
    >
      <PeriodChart
        label={title}
        platforms={platforms}
        buckets={buckets.map((row) => ({
          key: String(row.label),
          label: String(row.label),
          values: Object.fromEntries(
            platforms.map((platform) => [platform, Number(row[seriesKey(platform)] ?? 0)]),
          ),
        }))}
      />
      <ScreenReaderSeriesTable
        caption={title}
        rowHeader={t("Date")}
        columns={platforms.map((platform) => ({
          key: seriesKey(platform),
          label: platformDisplayName(platform),
        }))}
        rows={buckets}
        formatCell={(row, key) => formatAnalyticsInteger(Number(row[key] ?? 0), language)}
      />
    </InsightCard>
  );
}

function followerGains(dashboard: AnalyticsDashboard, grouping: Grouping, language: Language) {
  const startDay = dashboard.range.start.slice(0, 10);
  const endDay = dashboard.range.end.slice(0, 10);
  const buckets = new Map<string, Partial<Record<Platform, number>>>();
  const platforms = new Set<Platform>();
  for (const account of dashboard.followers) {
    if (!PLATFORMS.includes(account.platform)) continue;
    const byDay = new Map(
      account.points.map((point) => [point.captured_at.slice(0, 10), point.followers]),
    );
    const points = [...byDay.entries()]
      .filter(([day]) => day >= startDay && day <= endDay)
      .sort(([left], [right]) => left.localeCompare(right));
    let previous: number | undefined;
    for (const [day, followers] of points) {
      platforms.add(account.platform);
      if (previous !== undefined) {
        const key = bucketStart(day, grouping);
        const values = buckets.get(key) ?? {};
        values[account.platform] = (values[account.platform] ?? 0) + followers - previous;
        buckets.set(key, values);
      }
      previous = followers;
    }
  }
  return {
    platforms: PLATFORMS.filter((platform) => platforms.has(platform)),
    buckets: [...buckets.entries()]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, values]) => ({ key, label: bucketLabel(key, grouping, language), values })),
  };
}

function groupSeries(
  series: readonly AnalyticsDaySeries[],
  grouping: Grouping,
  language: Language,
) {
  type PlatformTotals = {
    comments: number;
    likes: number;
    posts: number;
    shares: number;
    views: number;
  };
  const map = new Map<string, { label: string } & Partial<Record<Platform, PlatformTotals>>>();
  for (const row of series) {
    const key = bucketStart(row.date, grouping);
    const bucket = map.get(key) ?? { label: bucketLabel(key, grouping, language) };
    const platform = bucket[row.platform] ?? {
      comments: 0,
      likes: 0,
      posts: 0,
      shares: 0,
      views: 0,
    };
    bucket[row.platform] = {
      comments: platform.comments + row.comments,
      likes: platform.likes + row.likes,
      posts: platform.posts + row.posts,
      shares: platform.shares + row.shares,
      views: platform.views + row.views,
    };
    map.set(key, bucket);
  }
  return [...map.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([, bucket]) => {
      const flat: Record<string, number | string> = {};
      flat.label = bucket.label;
      for (const platform of PLATFORMS) {
        const value = bucket[platform] ?? { comments: 0, likes: 0, posts: 0, shares: 0, views: 0 };
        flat[platform] = value.posts;
        flat[`${platform}_likes`] = value.likes;
        flat[`${platform}_comments`] = value.comments;
        flat[`${platform}_shares`] = value.shares;
        flat[`${platform}_views`] = value.views;
      }
      return flat;
    });
}

const WEEKDAYS = [0, 1, 2, 3, 4, 5, 6] as const;
const HEAT_METRICS = ["avg_engagement", "avg_likes", "avg_views"] as const;

type HeatMetric = (typeof HEAT_METRICS)[number];
const HOURS = Array.from({ length: 24 }, (_, index) => index);

function bestTimeValue(
  row: AnalyticsBestTime,
  metric: "avg_engagement" | "avg_likes" | "avg_views",
) {
  return row[metric];
}

function BestTimeHeatmapGrid({
  cells,
  metric,
  max,
  weekdayLabels,
}: {
  cells: ReadonlyMap<string, AnalyticsBestTime>;
  metric: HeatMetric;
  max: number;
  weekdayLabels: readonly { short: string; narrow: string }[];
}) {
  const { t, language } = useI18n();
  const weekdayLabel = (day: number) => weekdayLabels[day]?.short ?? "";
  const weekdayNarrowLabel = (day: number) => weekdayLabels[day]?.narrow ?? "";
  return (
    <>
      <div data-best-time-heatmap="" className="min-w-0 overflow-x-auto">
        <div
          aria-hidden="true"
          className="mx-auto grid w-full min-w-0 grid-cols-[18px_repeat(24,minmax(0,1fr))] gap-x-0.5 gap-y-1 sm:min-w-[640px] sm:max-w-[1100px] sm:grid-cols-[40px_repeat(24,minmax(16px,1fr))] sm:gap-1"
        >
          <span />
          {HOURS.map((hour) => (
            <span
              key={hour}
              className="text-center text-(length:--font-size-micro) leading-none text-ink-3 sm:text-[10px]"
            >
              <span className="sm:hidden">{hour % 6 === 0 ? hour : ""}</span>
              <span className="hidden sm:inline">{hour % 3 === 0 ? hour : ""}</span>
            </span>
          ))}
          {WEEKDAYS.map((day) => (
            <div key={day} className="contents">
              <span className="text-(length:--font-size-micro) leading-none text-ink-3">
                <span className="sm:hidden">{weekdayNarrowLabel(day)}</span>
                <span className="hidden sm:inline">{weekdayLabel(day)}</span>
              </span>
              {HOURS.map((hour) => {
                const cell = cells.get(`${day}:${hour}`);
                const value = cell ? bestTimeValue(cell, metric) : 0;
                const intensity = max > 0 ? value / max : 0;
                const opacityClass =
                  intensity === 0
                    ? "opacity-15"
                    : intensity < 0.25
                      ? "opacity-30"
                      : intensity < 0.5
                        ? "opacity-50"
                        : intensity < 0.75
                          ? "opacity-75"
                          : "opacity-100";
                return (
                  <span
                    key={`${day}-${hour}`}
                    title={
                      cell
                        ? t("{day} {hour}:00 · {posts} posts · {value} average", {
                            day: weekdayLabel(day),
                            hour: String(hour).padStart(2, "0"),
                            posts: formatAnalyticsInteger(cell.posts, language),
                            value: formatAverage(value, language),
                          })
                        : t("No measured posts")
                    }
                    className="aspect-square rounded-xs border border-line/60 bg-surface"
                  >
                    {cell && (
                      <span
                        className={`block size-full rounded-xs bg-accent transition-opacity duration-300 ease-in-out ${opacityClass}`}
                        aria-hidden="true"
                      />
                    )}
                  </span>
                );
              })}
            </div>
          ))}
        </div>
      </div>
      <ul className="sr-only">
        {[...cells.values()]
          .sort((left, right) => left.day_of_week - right.day_of_week || left.hour - right.hour)
          .map((cell) => (
            <li key={`${cell.day_of_week}:${cell.hour}`}>
              {t("{day} {hour}:00 · {posts} posts · {value} average", {
                day: weekdayLabel(cell.day_of_week),
                hour: String(cell.hour).padStart(2, "0"),
                posts: formatAnalyticsInteger(cell.posts, language),
                value: formatAverage(bestTimeValue(cell, metric), language),
              })}
            </li>
          ))}
      </ul>
    </>
  );
}

export function useWeekdayLabels(language: Language) {
  return useMemo(() => {
    const shortFmt = cachedDateFormat(WEEKDAY_SHORT_FORMATS, language, {
      weekday: "short",
      timeZone: "UTC",
    });
    const narrowFmt = cachedDateFormat(WEEKDAY_NARROW_FORMATS, language, {
      weekday: "narrow",
      timeZone: "UTC",
    });
    return WEEKDAYS.map((day) => {
      const refDate = new Date(Date.UTC(2026, 0, 4 + day));
      return { short: shortFmt.format(refDate), narrow: narrowFmt.format(refDate) };
    });
  }, [language]);
}

export function bestSlot(
  rows: readonly AnalyticsBestTime[],
  metric: HeatMetric,
): { max: number; best: AnalyticsBestTime | undefined } {
  let max = 0;
  let best: AnalyticsBestTime | undefined;
  let bestScore = -Infinity;
  for (const row of rows) {
    const value = bestTimeValue(row, metric);
    if (value > max) max = value;
    if (row.posts >= 2 && value > bestScore) {
      bestScore = value;
      best = row;
    }
  }
  return { max, best };
}

export function BestTimeHeatmap({ dashboard }: { dashboard: AnalyticsDashboard }) {
  const { t, language } = useI18n();
  const [metric, setMetric] = useState<HeatMetric>("avg_engagement");
  const cells = useMemo(
    () => new Map(dashboard.best_times.map((row) => [`${row.day_of_week}:${row.hour}`, row])),
    [dashboard.best_times],
  );
  const { max, best } = useMemo(
    () => bestSlot(dashboard.best_times, metric),
    [dashboard.best_times, metric],
  );
  const weekdayLabels = useWeekdayLabels(language);
  if (dashboard.best_times.length === 0) {
    return (
      <EmptyInsight
        title={t("Best time to post")}
        description={t("Average performance by publication weekday and hour (UTC).")}
        message={t("No published posts in this range.")}
      />
    );
  }
  return (
    <InsightCard
      title={t("Best time to post")}
      description={t("Average performance by publication weekday and hour (UTC).")}
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <SegmentedControl
          options={HEAT_METRICS}
          value={metric}
          onChange={setMetric}
          label={t("Metric")}
          renderOption={(value) =>
            value === "avg_engagement"
              ? t("Engagement")
              : analyticsMetricLabel(value === "avg_likes" ? "likes" : "views", t)
          }
        />
        <p className="text-xs text-ink-3">
          {best
            ? t("Best slot: {day} {hour}:00 · {value} average · {posts} posts", {
                day: weekdayLabels[best.day_of_week]?.short ?? "",
                hour: String(best.hour).padStart(2, "0"),
                value: formatAverage(bestTimeValue(best, metric), language),
                posts: formatAnalyticsInteger(best.posts, language),
              })
            : t("Not enough measured posts to recommend a time.")}
        </p>
      </div>
      <BestTimeHeatmapGrid cells={cells} metric={metric} max={max} weekdayLabels={weekdayLabels} />
    </InsightCard>
  );
}

export function buildFollowerSeries(dashboard: AnalyticsDashboard, language: Language) {
  const accountsByPlatform = new Map<
    Platform,
    { index: number; last: number | undefined; points: readonly [string, number][] }[]
  >();
  for (const account of dashboard.followers) {
    if (!PLATFORMS.includes(account.platform) || account.points.length === 0) continue;
    const byDay = new Map(
      account.points.map((point) => [point.captured_at.slice(0, 10), point.followers]),
    );
    const points = [...byDay.entries()].sort(([left], [right]) => left.localeCompare(right));
    const list = accountsByPlatform.get(account.platform) ?? [];
    list.push({ index: 0, last: undefined, points });
    accountsByPlatform.set(account.platform, list);
  }
  const startDay = dashboard.range.start.slice(0, 10);
  const endDay = dashboard.range.end.slice(0, 10);
  const dates = [
    ...new Set(
      [...accountsByPlatform.values()].flatMap((accounts) =>
        accounts.flatMap((account) => account.points.map(([day]) => day)),
      ),
    ),
  ]
    .filter((date) => date >= startDay && date <= endDay)
    .sort();
  const formatter = cachedDateFormat(BUCKET_DAY_FORMATS, language, {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
  const data = dates.map((date) => {
    const row: Record<string, number | string> = {};
    row.label = formatter.format(new Date(`${date}T00:00:00Z`));
    for (const [platform, accounts] of accountsByPlatform) {
      let total = 0;
      let measured = false;
      for (const account of accounts) {
        while (account.index < account.points.length && account.points[account.index][0] <= date) {
          account.last = account.points[account.index][1];
          account.index += 1;
        }
        if (account.last !== undefined) {
          total += account.last;
          measured = true;
        }
      }
      if (measured) row[platform] = total;
    }
    return row;
  });
  return { data, followerPlatforms: [...accountsByPlatform.keys()] };
}

export function FollowerEvolutionChart({ dashboard }: { dashboard: AnalyticsDashboard }) {
  const { t, language } = useI18n();
  const [grouping, setGrouping] = useState<Grouping>("week");
  const { buckets, platforms } = useMemo(
    () => followerGains(dashboard, grouping, language),
    [dashboard, grouping, language],
  );
  if (platforms.length === 0) {
    return (
      <EmptyInsight
        title={t("Follower evolution")}
        message={t("Follower history is not available yet.")}
      />
    );
  }
  const comparableRows = platformRows(dashboard).filter((row) => row.followers !== null);
  const current = comparableRows.reduce((sum, row) => sum + (row.followers ?? 0), 0);
  const gainComplete = comparableRows.every((row) => row.follower_gain !== null);
  const gain = comparableRows.reduce((sum, row) => sum + (row.follower_gain ?? 0), 0);
  const net = gainComplete
    ? `${gain >= 0 ? "+" : ""}${formatAnalyticsInteger(gain, language)}`
    : "—";
  const caption = t("{gain} in this range", { gain: net });
  return (
    <InsightCard
      title={t("Follower evolution")}
      action={<GroupingControl grouping={grouping} onChange={setGrouping} />}
    >
      <PeriodChart
        signed
        label={t("Follower evolution")}
        platforms={platforms}
        buckets={buckets}
        headline={{
          value: current,
          caption: gainComplete ? caption : `${caption} (${t("Not tracked")})`,
        }}
      />
      <ScreenReaderSeriesTable
        caption={t("Follower evolution")}
        rowHeader={t("Date")}
        columns={platforms.map((platform) => ({
          key: platform,
          label: platformDisplayName(platform),
        }))}
        rows={buckets.map((bucket) => ({ label: bucket.label, ...bucket.values }))}
        formatCell={(row, key) =>
          row[key] === undefined ? "—" : formatAnalyticsInteger(Number(row[key]), language)
        }
      />
    </InsightCard>
  );
}

export function ContentFormatBreakdown({ dashboard }: { dashboard: AnalyticsDashboard }) {
  const { t, language } = useI18n();
  const rows = dashboard.formats.filter((row) => row.posts > 0);
  if (rows.length === 0)
    return (
      <EmptyInsight
        title={t("Content format breakdown")}
        description={t("Posts, per-post averages, and totals stay separate.")}
        message={t("No published posts in this range.")}
      />
    );
  const sorted = [...rows].sort((left, right) => right.avg_engagement - left.avg_engagement);
  const max = Math.max(1, ...sorted.map((row) => row.avg_engagement));
  return (
    <InsightCard
      title={t("Content format breakdown")}
      description={t("Posts, per-post averages, and totals stay separate.")}
    >
      <ul className="flex flex-1 flex-col gap-4">
        {sorted.map((row) => (
          <li key={row.format} className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <Badge variant="outline" className="justify-center text-(length:--font-size-micro)">
                  {analyticsFormatLabel(row.format, t)}
                </Badge>
                <span className="truncate text-xs text-ink-2">
                  {t("{count} posts", { count: formatAnalyticsInteger(row.posts, language) })}
                </span>
              </div>
              {row === sorted[0] && (
                <Badge className="text-(length:--font-size-micro)">{t("Best")}</Badge>
              )}
            </div>
            <dl className="grid grid-cols-3 gap-2 text-xs">
              <div>
                <dt className="text-ink-3">{t("Avg engagement")}</dt>
                <dd className="font-mono tabular-nums text-ink">
                  {formatAverage(row.avg_engagement, language)}
                </dd>
              </div>
              <div>
                <dt className="text-ink-3">{t("Avg views")}</dt>
                <dd className="font-mono tabular-nums text-ink">
                  {formatAverage(row.avg_views, language)}
                </dd>
              </div>
              <div>
                <dt className="text-ink-3">{t("Total engagement")}</dt>
                <dd className="font-mono tabular-nums text-ink">
                  {formatAnalyticsInteger(row.engagement, language)}
                </dd>
              </div>
            </dl>
            <div className="h-1.5 overflow-hidden rounded-full bg-line">
              <div
                className="h-full rounded-full bg-accent w-(--bar-width)"
                style={{
                  "--bar-width": `${Math.max(2, (row.avg_engagement / max) * 100)}%`,
                }}
              />
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-(length:--font-size-micro) text-ink-3">
        {t("Bars compare average engagement per post.")}
      </p>
      <p className="mt-1 text-(length:--font-size-micro) text-ink-3">
        {t("Formats are derived from each published Distribution's frozen attachments.")}
      </p>
    </InsightCard>
  );
}

type PlatformSortKey =
  | "posts"
  | "views"
  | "likes"
  | "comments"
  | "shares"
  | "reach"
  | "impressions"
  | "engagement_rate"
  | "followers"
  | "follower_gain";

const CONTENT_METRIC_KEYS: ReadonlySet<PlatformSortKey> = new Set([
  "views",
  "likes",
  "comments",
  "shares",
  "reach",
  "impressions",
  "engagement_rate",
]);

function formatBreakdownCell(
  row: AnalyticsPlatformBreakdown,
  key: PlatformSortKey,
  language: Language,
) {
  const raw = row[key];
  if (raw === null) return "—";
  if (key === "engagement_rate") return `${(Number(raw) * 100).toFixed(1)}%`;
  if (key === "follower_gain")
    return `${Number(raw) >= 0 ? "+" : ""}${formatAnalyticsInteger(Number(raw), language)}`;
  return formatAnalyticsInteger(Number(raw), language);
}

function PlatformBreakdownRow({
  row,
  columns,
  showSaves,
  showClicks,
}: {
  row: AnalyticsPlatformBreakdown;
  columns: readonly { key: PlatformSortKey; label: string }[];
  showSaves: boolean;
  showClicks: boolean;
}) {
  const { t, language } = useI18n();
  const awaitingSync = row.last_synced_at === null;
  return (
    <TableRow>
      <TableCell>
        <span className="flex items-center gap-2">
          <PlatformIcon provider={row.platform} className="size-4" />
          {platformDisplayName(row.platform)}
        </span>
      </TableCell>
      {columns.map((column) => (
        <TableCell key={column.key} className="whitespace-nowrap text-right font-mono tabular-nums">
          {awaitingSync && CONTENT_METRIC_KEYS.has(column.key)
            ? t("Awaiting sync")
            : formatBreakdownCell(row, column.key, language)}
        </TableCell>
      ))}
      {showSaves && (
        <TableCell className="whitespace-nowrap text-right font-mono tabular-nums">
          {awaitingSync
            ? t("Awaiting sync")
            : row.saves === null
              ? t("Not tracked")
              : formatAnalyticsInteger(row.saves, language)}
        </TableCell>
      )}
      {showClicks && (
        <TableCell className="whitespace-nowrap text-right font-mono tabular-nums">
          {awaitingSync
            ? t("Awaiting sync")
            : row.clicks === null
              ? t("Not tracked")
              : formatAnalyticsInteger(row.clicks, language)}
        </TableCell>
      )}
    </TableRow>
  );
}

export function PlatformBreakdownTable({ dashboard }: { dashboard: AnalyticsDashboard }) {
  const { t } = useI18n();
  const [sort, setSort] = useState<{ key: PlatformSortKey; direction: "asc" | "desc" }>({
    direction: "desc",
    key: "views",
  });
  const rows = platformRows(dashboard);
  if (rows.length === 0) return <EmptyInsight message={t("No published posts in this range.")} />;
  const sorted = [...rows].sort((left, right) => {
    const leftValue = left[sort.key] ?? -1;
    const rightValue = right[sort.key] ?? -1;
    return (Number(leftValue) - Number(rightValue)) * (sort.direction === "asc" ? 1 : -1);
  });
  const columns: readonly { key: PlatformSortKey; label: string }[] = [
    { key: "posts", label: t("Posts") },
    { key: "views", label: t("Views") },
    { key: "likes", label: t("Likes") },
    { key: "comments", label: t("Comments") },
    { key: "shares", label: t("Shares") },
    { key: "reach", label: t("Reach") },
    { key: "impressions", label: t("Impressions") },
    { key: "engagement_rate", label: t("Engagement rate") },
    { key: "followers", label: t("Followers") },
    { key: "follower_gain", label: t("Follower gain") },
  ];
  const showSaves = sorted.some((row) => row.saves !== null);
  const showClicks = sorted.some((row) => row.clicks !== null);
  const untracked = [
    dashboard.unavailable_metrics.includes("saves") ? t("Saves") : null,
    dashboard.unavailable_metrics.includes("clicks") ? t("Clicks") : null,
  ].filter((value): value is string => value !== null);
  const sortBy = (key: PlatformSortKey) =>
    setSort((current) => ({
      direction: current.key === key && current.direction === "desc" ? "asc" : "desc",
      key,
    }));
  return (
    <div>
      <div className="overflow-x-auto">
        <Table className="min-w-[1080px] table-auto">
          <TableHeader>
            <TableRow>
              <TableHead className="whitespace-nowrap">{t("Platform")}</TableHead>
              {columns.map((column) => (
                <SortableTableHead
                  key={column.key}
                  align="right"
                  sorted={
                    sort.key === column.key
                      ? sort.direction === "asc"
                        ? "ascending"
                        : "descending"
                      : false
                  }
                  aria-label={t("Sort by {metric}", { metric: column.label })}
                  onSort={() => sortBy(column.key)}
                >
                  {column.label}
                </SortableTableHead>
              ))}
              {showSaves && (
                <TableHead className="whitespace-nowrap text-right">{t("Saves")}</TableHead>
              )}
              {showClicks && (
                <TableHead className="whitespace-nowrap text-right">{t("Clicks")}</TableHead>
              )}
            </TableRow>
          </TableHeader>
          <TableBody>
            {sorted.map((row) => (
              <PlatformBreakdownRow
                key={row.platform}
                row={row}
                columns={columns}
                showSaves={showSaves}
                showClicks={showClicks}
              />
            ))}
          </TableBody>
        </Table>
      </div>
      {untracked.length > 0 && (
        <p className="px-4 pb-3 pt-2 text-(length:--font-size-micro) text-ink-3">
          {t("Not tracked by the connected providers: {metrics}.", {
            metrics: untracked.join(", "),
          })}
        </p>
      )}
    </div>
  );
}
