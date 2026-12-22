import { useMemo, useState } from "react";
import { GalleryHorizontal, Image as ImageIcon, Type, Video } from "lucide-react";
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
import { TickBar } from "@medias/ui/tick-gauge";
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
          key: String(row.key),
          label: String(row.label),
          days: [
            ...new Set(
              dashboard.series
                .filter((day) => bucketStart(day.date, grouping) === row.key)
                .map((day) => day.date),
            ),
          ].sort(),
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
  const days = new Map<string, Set<string>>();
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
        days.set(key, (days.get(key) ?? new Set()).add(day));
      }
      previous = followers;
    }
  }
  return {
    platforms: PLATFORMS.filter((platform) => platforms.has(platform)),
    buckets: [...buckets.entries()]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, values]) => ({
        key,
        label: bucketLabel(key, grouping, language),
        days: [...(days.get(key) ?? [])].sort(),
        values,
      })),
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
    .map(([key, bucket]) => {
      const flat: Record<string, number | string> = {};
      flat.key = key;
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
    const value = row[metric];
    if (value > max) max = value;
    if (row.posts >= 2 && value > bestScore) {
      bestScore = value;
      best = row;
    }
  }
  return { max, best };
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

const FORMAT_ICONS = {
  video: Video,
  carousel: GalleryHorizontal,
  image: ImageIcon,
  text: Type,
} as const;

export function ContentFormatBreakdown({ dashboard }: { dashboard: AnalyticsDashboard }) {
  const { t, language } = useI18n();
  const rows = dashboard.formats.filter((row) => row.posts > 0);
  if (rows.length === 0)
    return (
      <EmptyInsight
        title={t("Content format breakdown")}
        message={t("No published posts in this range.")}
      />
    );
  const sorted = [...rows].sort((left, right) => right.avg_engagement - left.avg_engagement);
  const max = Math.max(1, ...sorted.map((row) => row.avg_engagement));
  return (
    <InsightCard
      title={t("Content format breakdown")}
      description={t("Average engagement per post.")}
    >
      <ul className="grid flex-1 gap-2 sm:grid-cols-2">
        {sorted.map((row) => {
          const Icon = FORMAT_ICONS[row.format];
          return (
            <li key={row.format} className="flex flex-col gap-2 rounded-control bg-hover p-3">
              <div className="flex items-center gap-2">
                <Icon className="size-4 shrink-0 text-ink-2" aria-hidden="true" />
                <span className="truncate text-xs font-medium text-ink">
                  {analyticsFormatLabel(row.format, t)}
                </span>
                {row === sorted[0] && (
                  <Badge className="ml-auto text-(length:--font-size-micro)">{t("Best")}</Badge>
                )}
              </div>
              <p className="font-mono text-2xl font-semibold leading-none tabular-nums text-ink">
                {formatAverage(row.avg_engagement, language)}
              </p>
              <TickBar value={row.avg_engagement / max} />
              <p className="text-(length:--font-size-micro) text-ink-3">
                {t("{count} posts", { count: formatAnalyticsInteger(row.posts, language) })}
              </p>
              <dl className="flex flex-wrap gap-x-3 text-(length:--font-size-micro)">
                <div className="flex gap-1">
                  <dt className="text-ink-3">{t("Avg views")}</dt>
                  <dd className="font-mono tabular-nums text-ink">
                    {formatAverage(row.avg_views, language)}
                  </dd>
                </div>
                <div className="flex gap-1">
                  <dt className="text-ink-3">{t("Total engagement")}</dt>
                  <dd className="font-mono tabular-nums text-ink">
                    {formatAnalyticsInteger(row.engagement, language)}
                  </dd>
                </div>
              </dl>
            </li>
          );
        })}
      </ul>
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
  peaks,
  sortKey,
}: {
  row: AnalyticsPlatformBreakdown;
  columns: readonly { key: PlatformSortKey; label: string }[];
  showSaves: boolean;
  showClicks: boolean;
  peaks: ReadonlyMap<PlatformSortKey, number>;
  sortKey: PlatformSortKey;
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
      {columns.map((column) => {
        const awaiting = awaitingSync && CONTENT_METRIC_KEYS.has(column.key);
        const value = Number(row[column.key] ?? 0);
        const peak = peaks.get(column.key) ?? 0;
        const ranked = column.key === sortKey;
        return (
          <TableCell
            key={column.key}
            className="whitespace-nowrap text-right font-mono tabular-nums"
          >
            <span
              className={
                ranked && value > 0 && value === peak ? "font-semibold text-accent-ink" : ""
              }
            >
              {awaiting ? t("Awaiting sync") : formatBreakdownCell(row, column.key, language)}
            </span>
            {!awaiting && ranked && (
              <TickBar
                value={peak > 0 ? value / peak : 0}
                ticks={10}
                className="ml-auto mt-1 h-1.5 w-16"
              />
            )}
          </TableCell>
        );
      })}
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
  const peaks = new Map(
    columns.map((column) => [
      column.key,
      Math.max(0, ...rows.map((row) => Number(row[column.key] ?? 0))),
    ]),
  );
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
                peaks={peaks}
                sortKey={sort.key}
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
