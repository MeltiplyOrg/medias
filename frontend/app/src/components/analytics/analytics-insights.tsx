import { useMemo } from "react";
import { GalleryHorizontal, Image as ImageIcon, Type, Video } from "lucide-react";
import { PLATFORM_IDS } from "@medias/domain";
import { Badge } from "@medias/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@medias/ui/card";
import { Table, SortableTableHead, TableHead } from "@medias/ui/table";
import { TickBar } from "@medias/ui/tick-gauge";
import { cn } from "@medias/ui/utils";
import { BUCKET_DAY_FORMATS, cachedDateFormat } from "./analytics-buckets";
import {
  CardCell,
  CardGlideRow,
  CardLabel,
  CardSortSelect,
  CardTableBody,
  CardTableHeader,
} from "./card-table";
import { EmptyInsight, InsightCard } from "./analytics-insight-card";
import { PlatformIcon } from "@/components/primitives/platform-icon";
import { platformDisplayName } from "@/lib/platforms";
import { useI18n } from "@/lib/i18n";
import { useChoicePreference } from "@/lib/use-view-preference";
import type { Language } from "@/lib/i18n";
import { formatAnalyticsDecimal, formatAnalyticsInteger } from "./analytics-helpers";
import { analyticsFormatLabel } from "./analytics-toolbar";
import type { AnalyticsDashboard, AnalyticsPlatformBreakdown, Platform } from "@/types";

const PLATFORMS: readonly Platform[] = [...PLATFORM_IDS].sort((left, right) =>
  left.localeCompare(right),
);

function platformRows(dashboard: AnalyticsDashboard) {
  return dashboard.platforms.filter((row) => PLATFORMS.includes(row.platform));
}

const WEEKDAY_SHORT_FORMATS = new Map<Language, Intl.DateTimeFormat>();
const WEEKDAY_NARROW_FORMATS = new Map<Language, Intl.DateTimeFormat>();
const WEEKDAYS = [0, 1, 2, 3, 4, 5, 6] as const;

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
      <div className="@container flex flex-1 flex-col">
        <ul className="grid flex-1 gap-2 @md:grid-cols-2">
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
                  {formatAnalyticsDecimal(row.avg_engagement, language)}
                </p>
                <TickBar value={row.avg_engagement / max} />
                <p className="text-(length:--font-size-micro) text-ink-3">
                  {t("{count} posts", { count: formatAnalyticsInteger(row.posts, language) })}
                </p>
                <dl className="flex flex-wrap gap-x-3 text-(length:--font-size-micro)">
                  <div className="flex gap-1">
                    <dt className="text-ink-3">{t("Avg views")}</dt>
                    <dd className="font-mono tabular-nums text-ink">
                      {formatAnalyticsDecimal(row.avg_views, language)}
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
      </div>
    </InsightCard>
  );
}

const PLATFORM_SORT_KEYS = [
  "posts",
  "views",
  "likes",
  "comments",
  "shares",
  "reach",
  "impressions",
  "engagement_rate",
  "followers",
  "follower_gain",
] as const;

type PlatformSortKey = (typeof PLATFORM_SORT_KEYS)[number];

const PLATFORM_COLUMN_WIDTHS: Record<PlatformSortKey, string> = {
  posts: "w-[7%]",
  views: "w-[8%]",
  likes: "w-[7%]",
  comments: "w-[10%]",
  shares: "w-[7.5%]",
  reach: "w-[8%]",
  impressions: "w-[10.5%]",
  engagement_rate: "w-[11%]",
  followers: "w-[9%]",
  follower_gain: "w-[9%]",
};

const PLATFORM_SORTS = PLATFORM_SORT_KEYS.flatMap((key) => [
  `${key}-asc` as const,
  `${key}-desc` as const,
]);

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
  order,
}: {
  row: AnalyticsPlatformBreakdown;
  columns: readonly { key: PlatformSortKey; label: string }[];
  showSaves: boolean;
  showClicks: boolean;
  peaks: ReadonlyMap<PlatformSortKey, number>;
  sortKey: PlatformSortKey;
  order: string;
}) {
  const { t, language } = useI18n();
  const awaitingSync = row.last_synced_at === null;
  const sortedPeak = peaks.get(sortKey) ?? 0;
  const pending = (
    <span className="whitespace-normal font-sans text-xs text-ink-3">{t("Awaiting sync")}</span>
  );
  return (
    <CardGlideRow order={order}>
      <CardCell className="@max-4xl:col-span-12">
        <span className="flex items-center gap-2">
          <PlatformIcon provider={row.platform} className="size-4" />
          <span className="truncate">{platformDisplayName(row.platform)}</span>
        </span>
        <TickBar
          value={sortedPeak > 0 ? Number(row[sortKey] ?? 0) / sortedPeak : 0}
          ticks={16}
          className="mt-1 h-1.5 w-full max-w-28"
        />
      </CardCell>
      {columns.map((column) => {
        const awaiting = awaitingSync && CONTENT_METRIC_KEYS.has(column.key);
        const value = Number(row[column.key] ?? 0);
        const peak = peaks.get(column.key) ?? 0;
        const ranked = column.key === sortKey;
        return (
          <CardCell
            key={column.key}
            className={cn(
              "whitespace-nowrap text-right font-mono tabular-nums @max-4xl:col-span-4",
              ranked && value > 0 && value === peak && "font-semibold text-accent-ink",
            )}
          >
            <CardLabel>{column.label}</CardLabel>
            {awaiting ? pending : formatBreakdownCell(row, column.key, language)}
          </CardCell>
        );
      })}
      {showSaves && (
        <CardCell className="whitespace-nowrap text-right font-mono tabular-nums @max-4xl:col-span-4">
          <CardLabel>{t("Saves")}</CardLabel>
          {awaitingSync
            ? pending
            : row.saves === null
              ? t("Not tracked")
              : formatAnalyticsInteger(row.saves, language)}
        </CardCell>
      )}
      {showClicks && (
        <CardCell className="whitespace-nowrap text-right font-mono tabular-nums @max-4xl:col-span-4">
          <CardLabel>{t("Clicks")}</CardLabel>
          {awaitingSync
            ? pending
            : row.clicks === null
              ? t("Not tracked")
              : formatAnalyticsInteger(row.clicks, language)}
        </CardCell>
      )}
    </CardGlideRow>
  );
}

export function PlatformBreakdownTable({ dashboard }: { dashboard: AnalyticsDashboard }) {
  const { t } = useI18n();
  const [sortChoice, setSort] = useChoicePreference("platform-sort", PLATFORM_SORTS, "views-desc");
  const sort = {
    key: PLATFORM_SORT_KEYS.find((key) => sortChoice.startsWith(`${key}-`)) ?? "views",
    direction: sortChoice.endsWith("-asc") ? ("asc" as const) : ("desc" as const),
  };
  const rows = platformRows(dashboard);
  if (rows.length === 0)
    return (
      <EmptyInsight
        title={t("Platform breakdown")}
        message={t("No published posts in this range.")}
      />
    );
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
    setSort(sort.key === key && sort.direction === "desc" ? `${key}-asc` : `${key}-desc`);
  return (
    <Card className="@container">
      <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 space-y-0 p-4 pb-0">
        <CardTitle className="text-sm">{t("Platform breakdown")}</CardTitle>
        <CardSortSelect
          value={sort.key}
          options={columns.map((column) => ({ value: column.key, label: column.label }))}
          onChange={(key) => setSort(`${key}-desc`)}
        />
      </CardHeader>
      <CardContent className="p-0 pt-2">
        <Table className="@max-4xl:block">
          <colgroup className="@max-4xl:hidden">
            <col className="w-[13%]" />
            {columns.map((column) => (
              <col key={column.key} className={PLATFORM_COLUMN_WIDTHS[column.key]} />
            ))}
            {showSaves && <col className="w-[7%]" />}
            {showClicks && <col className="w-[7%]" />}
          </colgroup>
          <CardTableHeader>
            <TableHead className="h-10">{t("Platform")}</TableHead>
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
                className="h-10"
                buttonClassName="h-auto min-h-6 max-w-full whitespace-normal text-right leading-tight"
              >
                <span className="min-w-0 hyphens-auto wrap-anywhere">{column.label}</span>
              </SortableTableHead>
            ))}
            {showSaves && <TableHead className="h-10 text-right">{t("Saves")}</TableHead>}
            {showClicks && <TableHead className="h-10 text-right">{t("Clicks")}</TableHead>}
          </CardTableHeader>
          <CardTableBody>
            {sorted.map((row) => (
              <PlatformBreakdownRow
                key={row.platform}
                row={row}
                columns={columns}
                showSaves={showSaves}
                showClicks={showClicks}
                peaks={peaks}
                sortKey={sort.key}
                order={sortChoice}
              />
            ))}
          </CardTableBody>
        </Table>
        {untracked.length > 0 && (
          <p className="px-4 pb-3 pt-2 text-(length:--font-size-micro) text-ink-3">
            {t("Not tracked by the connected providers: {metrics}.", {
              metrics: untracked.join(", "),
            })}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
