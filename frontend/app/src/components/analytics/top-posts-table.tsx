import { Badge } from "@medias/ui/badge";
import { Button } from "@medias/ui/button";
import { Empty, EmptyDescription } from "@medias/ui/empty";
import { Card } from "@medias/ui/card";
import { MorphingText } from "@medias/ui/morphing-text";
import { SegmentedControl } from "@medias/ui/segmented-control";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@medias/ui/table";
import { TickBar } from "@medias/ui/tick-gauge";
import { cn } from "@medias/ui/utils";
import { PlatformIcon } from "@/components/primitives/platform-icon";
import { platformDisplayName } from "@/lib/platforms";
import { useI18n } from "@/lib/i18n";
import {
  ANALYTICS_METRICS,
  ANALYTICS_MAX_LIMIT,
  analyticsRowMetricState,
  formatAnalyticsInteger,
  formatAnalyticsRelativeTime,
  formatAnalyticsTimestamp,
} from "./analytics-helpers";
import { analyticsMetricLabel } from "./analytics-toolbar";
import { METRIC_ICONS } from "./metric-icons";
import type { AnalyticsMetric, AnalyticsPostRow } from "@/types";

interface TopPostsTableProps {
  posts: readonly AnalyticsPostRow[];
  metric: AnalyticsMetric;
  limit: number;
  hasMore: boolean;
  loadingMore: boolean;
  onMetricChange: (metric: AnalyticsMetric) => void;
  onLoadMore: () => void;
}

function PostIdentity({ row }: { row: AnalyticsPostRow }) {
  const { t } = useI18n();
  const title = row.title.trim();
  const excerpt = row.excerpt.trim();
  return (
    <div className="min-w-0">
      <div className="truncate font-medium text-ink">{title || excerpt || t("Untitled post")}</div>
      {title && excerpt && <div className="mt-0.5 truncate text-xs text-ink-3">{excerpt}</div>}
    </div>
  );
}

function PlatformSummary({ row }: { row: AnalyticsPostRow }) {
  const { t, language } = useI18n();
  const partial = analyticsRowMetricState(row) === "partial";
  const unsupported = row.unsupported_platforms.map(platformDisplayName).join(", ");
  const awaitingSync = row.destination_count - row.synced_destination_count;
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-1">
      <span className="sr-only">{row.platforms.map(platformDisplayName).join(", ")}. </span>
      {row.platforms.map((platform) => (
        <PlatformIcon key={platform} provider={platform} className="size-3.5" />
      ))}
      <span className="text-xs text-ink-3">
        {t("{count} destinations", {
          count: formatAnalyticsInteger(row.destination_count, language),
        })}
      </span>
      {partial && (
        <Badge
          variant="outline"
          className="px-1.5 py-0 text-(length:--font-size-micro)"
          title={unsupported}
        >
          {t("Partial")}
          <span className="sr-only">{` — ${unsupported}`}</span>
        </Badge>
      )}
      {awaitingSync > 0 && (
        <Badge variant="outline" className="px-1.5 py-0 text-(length:--font-size-micro)">
          {t("Awaiting sync")} {formatAnalyticsInteger(awaitingSync, language)}/
          {formatAnalyticsInteger(row.destination_count, language)}
        </Badge>
      )}
    </div>
  );
}

function MetricValue({ row, metric }: { row: AnalyticsPostRow; metric: AnalyticsMetric }) {
  const { t, language } = useI18n();
  const state = analyticsRowMetricState(row);
  if (state === "unsupported") return <span className="text-ink-3">{t("Not supported")}</span>;
  if (state === "awaiting-sync") return <span className="text-ink-3">{t("Awaiting sync")}</span>;
  return (
    <span className="font-mono tabular-nums">{formatAnalyticsInteger(row[metric], language)}</span>
  );
}

const PODIUM = 3;
function MetricName({ metric }: { metric: AnalyticsMetric }) {
  const { t } = useI18n();
  const Icon = METRIC_ICONS[metric];
  return (
    <span className="inline-flex items-center gap-1">
      <Icon className="size-3.5" aria-hidden="true" />
      {analyticsMetricLabel(metric, t)}
    </span>
  );
}

function Published({ row }: { row: AnalyticsPostRow }) {
  const { language } = useI18n();
  return (
    <time
      dateTime={row.published_at}
      title={formatAnalyticsTimestamp(row.published_at, language)}
      className="whitespace-nowrap text-xs text-ink-3"
    >
      {formatAnalyticsRelativeTime(row.published_at, language)}
    </time>
  );
}

function PodiumCard({
  row,
  rank,
  metric,
  peak,
}: {
  row: AnalyticsPostRow;
  rank: number;
  metric: AnalyticsMetric;
  peak: number;
}) {
  const { language } = useI18n();
  const state = analyticsRowMetricState(row);
  const measured = state !== "unsupported" && state !== "awaiting-sync";
  return (
    <li className="min-w-0">
      <Card className="flex h-full flex-col gap-3 p-4">
        <div className="flex items-center justify-between gap-2">
          <span
            className={cn(
              "grid size-7 place-items-center rounded-full font-mono text-sm font-semibold",
              rank === 0 ? "bg-accent text-ink-inverse" : "bg-accent-tint text-accent-ink",
            )}
          >
            {rank + 1}
          </span>
          <Published row={row} />
        </div>
        <PostIdentity row={row} />
        <p className="mt-auto flex items-baseline gap-2">
          <span className="font-mono text-3xl font-semibold leading-none tabular-nums text-ink">
            {measured ? (
              <MorphingText value={row[metric]} locale={language} />
            ) : (
              <MetricValue row={row} metric={metric} />
            )}
          </span>
          <span className="text-xs text-ink-3">
            <MetricName metric={metric} />
          </span>
        </p>
        <TickBar value={measured && peak > 0 ? row[metric] / peak : 0} />
        <dl className="grid grid-cols-3 gap-2">
          {ANALYTICS_METRICS.filter((key) => key !== metric).map((key) => (
            <div key={key} className="rounded-control bg-hover px-2 py-1.5">
              <dt className="truncate text-(length:--font-size-micro) text-ink-3">
                <MetricName metric={key} />
              </dt>
              <dd className="text-sm text-ink">
                <MetricValue row={row} metric={key} />
              </dd>
            </div>
          ))}
        </dl>
        <PlatformSummary row={row} />
      </Card>
    </li>
  );
}

export function TopPostsTable({
  posts,
  metric,
  limit,
  hasMore,
  loadingMore,
  onMetricChange,
  onLoadMore,
}: TopPostsTableProps): React.ReactElement {
  const { t } = useI18n();
  const canLoadMore = hasMore && limit < ANALYTICS_MAX_LIMIT;
  const peak = Math.max(0, ...posts.map((row) => row[metric]));
  const rest = posts.slice(PODIUM);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-ink">{t("Top posts")}</h2>
        <SegmentedControl
          options={ANALYTICS_METRICS}
          value={metric}
          onChange={(value) => onMetricChange(value)}
          label={t("Metric")}
          renderOption={(value) => analyticsMetricLabel(value, t)}
        />
      </div>
      {posts.length === 0 ? (
        <Empty className="min-h-40">
          <EmptyDescription>{t("No published posts in this range.")}</EmptyDescription>
        </Empty>
      ) : (
        <>
          <ol className="grid gap-3 lg:grid-cols-3">
            {posts.slice(0, PODIUM).map((row, rank) => (
              <PodiumCard key={row.post_id} row={row} rank={rank} metric={metric} peak={peak} />
            ))}
          </ol>
          {rest.length > 0 && (
            <Card>
              <div className="hidden overflow-x-auto lg:block">
                <Table className="min-w-[900px]">
                  <colgroup>
                    <col className="w-[5%]" />
                    <col className="w-[31%]" />
                    <col className="w-[15%]" />
                    <col className="w-[9%]" />
                    <col className="w-[10%]" />
                    <col className="w-[10%]" />
                    <col className="w-[10%]" />
                    <col className="w-[10%]" />
                  </colgroup>
                  <TableHeader>
                    <TableRow>
                      <TableHead>#</TableHead>
                      <TableHead className="whitespace-nowrap">{t("Post")}</TableHead>
                      <TableHead className="whitespace-nowrap">{t("Platforms")}</TableHead>
                      <TableHead className="whitespace-nowrap">{t("Published")}</TableHead>
                      {ANALYTICS_METRICS.map((key) => (
                        <TableHead
                          key={key}
                          aria-sort={key === metric ? "descending" : undefined}
                          className="whitespace-nowrap text-right"
                        >
                          <MetricName metric={key} />
                        </TableHead>
                      ))}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rest.map((row, index) => (
                      <TableRow key={row.post_id}>
                        <TableCell className="font-mono text-ink-3">{index + PODIUM + 1}</TableCell>
                        <TableCell>
                          <PostIdentity row={row} />
                        </TableCell>
                        <TableCell>
                          <PlatformSummary row={row} />
                        </TableCell>
                        <TableCell>
                          <Published row={row} />
                        </TableCell>
                        {ANALYTICS_METRICS.map((key) => (
                          <TableCell key={key} className="whitespace-nowrap text-right">
                            <MetricValue row={row} metric={key} />
                            {key === metric && (
                              <TickBar
                                value={peak > 0 ? row[key] / peak : 0}
                                ticks={10}
                                className="ml-auto mt-1 h-1.5 w-16"
                              />
                            )}
                          </TableCell>
                        ))}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <ol className="divide-y divide-line lg:hidden" start={PODIUM + 1}>
                {rest.map((row) => (
                  <li key={row.post_id} className="flex flex-col gap-2 px-4 py-3">
                    <PostIdentity row={row} />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <PlatformSummary row={row} />
                      <Published row={row} />
                    </div>
                    <dl className="grid grid-cols-2 gap-x-4 gap-y-1">
                      {ANALYTICS_METRICS.map((key) => (
                        <div key={key} className="flex items-baseline justify-between gap-2">
                          <dt className="text-xs text-ink-3">
                            <MetricName metric={key} />
                          </dt>
                          <dd className="text-sm text-ink">
                            <MetricValue row={row} metric={key} />
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </li>
                ))}
              </ol>
            </Card>
          )}
        </>
      )}
      {canLoadMore && (
        <div className="flex justify-center pb-1">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onLoadMore}
            disabled={loadingMore}
            aria-busy={loadingMore}
          >
            {loadingMore ? t("Loading…") : t("Load more")}
          </Button>
        </div>
      )}
    </div>
  );
}
