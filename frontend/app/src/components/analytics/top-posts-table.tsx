import { Badge } from "@medias/ui/badge";
import { Button } from "@medias/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@medias/ui/card";
import { Empty, EmptyDescription } from "@medias/ui/empty";
import {
  GlideTableRow,
  SortableTableHead,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@medias/ui/table";
import { TickBar } from "@medias/ui/tick-gauge";
import { cn } from "@medias/ui/utils";
import { PostArt } from "@/components/posts/calendar-post-card";
import type { PostRow } from "@/components/posts/types";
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
  analyticsPostTitle,
} from "./analytics-helpers";
import { analyticsMetricLabel } from "./analytics-toolbar";
import type { AnalyticsMetric, AnalyticsPostRow } from "@/types";

interface TopPostsTableProps {
  posts: readonly AnalyticsPostRow[];
  media: ReadonlyMap<string, PostRow>;
  metric: AnalyticsMetric;
  limit: number;
  hasMore: boolean;
  loadingMore: boolean;
  onMetricChange: (metric: AnalyticsMetric) => void;
  onLoadMore: () => void;
  onInspect: (postId: string) => void;
}

function Destinations({ row }: { row: AnalyticsPostRow }) {
  const { t, language } = useI18n();
  const state = analyticsRowMetricState(row);
  const unsupported = row.unsupported_platforms.map(platformDisplayName).join(", ");
  const awaitingSync = row.destination_count - row.synced_destination_count;
  const count = formatAnalyticsInteger(row.destination_count, language);
  return (
    <span className="flex min-w-0 items-center gap-1">
      <span className="sr-only">
        {row.platforms.map(platformDisplayName).join(", ")}. {t("Destinations: {count}", { count })}
      </span>
      {row.platforms.map((platform) => (
        <PlatformIcon key={platform} provider={platform} className="size-3.5 shrink-0" />
      ))}
      {row.destination_count > row.platforms.length && (
        <span aria-hidden="true" className="text-xs text-ink-3">
          {count}
        </span>
      )}
      {state === "partial" && (
        <Badge
          variant="outline"
          className="px-1.5 py-0 text-(length:--font-size-micro)"
          title={unsupported}
        >
          {t("Partial")}
          <span className="sr-only">{` — ${unsupported}`}</span>
        </Badge>
      )}
      {awaitingSync > 0 && state !== "awaiting-sync" && (
        <Badge variant="outline" className="px-1.5 py-0 text-(length:--font-size-micro)">
          {t("Awaiting sync")} {formatAnalyticsInteger(awaitingSync, language)}/{count}
        </Badge>
      )}
    </span>
  );
}

function MetricCells({
  row,
  metric,
  peak,
}: {
  row: AnalyticsPostRow;
  metric: AnalyticsMetric;
  peak: number;
}) {
  const { t, language } = useI18n();
  const state = analyticsRowMetricState(row);
  if (state === "unsupported" || state === "awaiting-sync") {
    return (
      <TableCell colSpan={ANALYTICS_METRICS.length} className="text-right text-xs text-ink-3">
        {state === "unsupported" ? t("Not supported") : t("Awaiting sync")}
      </TableCell>
    );
  }
  return ANALYTICS_METRICS.map((key) => (
    <TableCell
      key={key}
      className={cn(
        "whitespace-nowrap text-right font-mono tabular-nums",
        key === metric && row[key] > 0 && row[key] === peak && "font-semibold text-accent-ink",
      )}
    >
      {formatAnalyticsInteger(row[key], language)}
    </TableCell>
  ));
}

function PostLine({
  row,
  post,
  rank,
  metric,
  peak,
  onInspect,
}: {
  row: AnalyticsPostRow;
  post: PostRow | undefined;
  rank: number;
  metric: AnalyticsMetric;
  peak: number;
  onInspect: (postId: string) => void;
}) {
  const { t, language } = useI18n();
  const state = analyticsRowMetricState(row);
  const measured = state !== "unsupported" && state !== "awaiting-sync";
  return (
    <GlideTableRow
      order={`${metric}:${rank}`}
      className={post && "cursor-pointer"}
      onClick={post && (() => onInspect(row.post_id))}
    >
      <TableCell className="font-mono text-ink-3">{rank + 1}</TableCell>
      <TableCell>
        <span className="flex min-w-0 items-center gap-3">
          {post ? (
            <PostArt row={post} className="size-12 shrink-0 overflow-hidden rounded-control" />
          ) : (
            <span className="size-12 shrink-0 rounded-control bg-inset" />
          )}
          <span className="flex min-w-0 flex-col items-start gap-1">
            <Button
              variant="bare"
              disabled={!post}
              onClick={(event) => {
                event.stopPropagation();
                onInspect(row.post_id);
              }}
              className="h-auto max-w-full justify-start p-0 text-left font-medium text-ink disabled:opacity-100"
            >
              <span className="truncate">{analyticsPostTitle(row, t)}</span>
            </Button>
            <span className="flex min-w-0 items-center gap-2">
              <Destinations row={row} />
              {measured && (
                <span className="whitespace-nowrap font-mono text-xs tabular-nums text-ink sm:hidden">
                  {formatAnalyticsInteger(row[metric], language)}{" "}
                  <span className="font-sans text-ink-3">{analyticsMetricLabel(metric, t)}</span>
                </span>
              )}
            </span>
            <TickBar
              value={measured && peak > 0 ? row[metric] / peak : 0}
              ticks={16}
              className="h-1.5 w-28"
            />
          </span>
        </span>
      </TableCell>
      <TableCell className="whitespace-nowrap text-xs text-ink-3">
        <time
          dateTime={row.published_at}
          title={formatAnalyticsTimestamp(row.published_at, language)}
        >
          {formatAnalyticsRelativeTime(row.published_at, language)}
        </time>
      </TableCell>
      <MetricCells row={row} metric={metric} peak={peak} />
    </GlideTableRow>
  );
}

export function TopPostsTable({
  posts,
  media,
  metric,
  limit,
  hasMore,
  loadingMore,
  onMetricChange,
  onLoadMore,
  onInspect,
}: TopPostsTableProps): React.ReactElement {
  const { t } = useI18n();
  const canLoadMore = hasMore && limit < ANALYTICS_MAX_LIMIT;
  const peak = Math.max(0, ...posts.map((row) => row[metric]));
  return (
    <div className="flex flex-col gap-3">
      <Card>
        <CardHeader className="p-4 pb-0">
          <CardTitle className="text-sm">{t("Top posts")}</CardTitle>
        </CardHeader>
        <CardContent className="p-0 pt-2">
          {posts.length === 0 ? (
            <Empty className="min-h-40">
              <EmptyDescription>{t("No published posts in this range.")}</EmptyDescription>
            </Empty>
          ) : (
            <div className="overflow-x-auto">
              <Table variant="directory" className="min-w-[920px]">
                <colgroup>
                  <col className="w-14" />
                  <col />
                  <col className="w-32" />
                  {ANALYTICS_METRICS.map((key) => (
                    <col key={key} className="w-28" />
                  ))}
                </colgroup>
                <TableHeader>
                  <TableRow>
                    <TableHead>#</TableHead>
                    <TableHead>{t("Post")}</TableHead>
                    <TableHead>{t("Published")}</TableHead>
                    {ANALYTICS_METRICS.map((key) => (
                      <SortableTableHead
                        key={key}
                        align="right"
                        sorted={key === metric ? "descending" : false}
                        aria-label={t("Sort by {metric}", {
                          metric: analyticsMetricLabel(key, t),
                        })}
                        onSort={() => onMetricChange(key)}
                      >
                        {analyticsMetricLabel(key, t)}
                      </SortableTableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {posts.map((row, rank) => (
                    <PostLine
                      key={row.post_id}
                      row={row}
                      post={media.get(row.post_id)}
                      rank={rank}
                      metric={metric}
                      peak={peak}
                      onInspect={onInspect}
                    />
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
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
