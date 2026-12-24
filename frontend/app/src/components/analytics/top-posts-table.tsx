import { Badge } from "@medias/ui/badge";
import { Button } from "@medias/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@medias/ui/card";
import { Empty, EmptyDescription } from "@medias/ui/empty";
import { Table, SortableTableHead, TableHead } from "@medias/ui/table";
import { TickBar } from "@medias/ui/tick-gauge";
import { cn } from "@medias/ui/utils";
import { PostArt } from "@/components/posts/calendar-post-card";
import type { PostRow } from "@/components/posts/types";
import { PlatformIcon } from "@/components/primitives/platform-icon";
import { platformDisplayName } from "@/lib/platforms";
import { useI18n } from "@/lib/i18n";
import {
  ANALYTICS_METRICS,
  analyticsRowMetricState,
  formatAnalyticsInteger,
  formatAnalyticsRelativeTime,
  formatAnalyticsTimestamp,
  analyticsPostTitle,
} from "./analytics-helpers";
import { analyticsMetricLabel } from "./analytics-toolbar";
import {
  CardCell,
  CardGlideRow,
  CardLabel,
  CardSortSelect,
  CardTableBody,
  CardTableHeader,
} from "./card-table";
import type { AnalyticsMetric, AnalyticsPostRow } from "@/types";

interface TopPostsTableProps {
  posts: readonly AnalyticsPostRow[];
  media: ReadonlyMap<string, PostRow>;
  metric: AnalyticsMetric;
  start: number;
  peak: number;
  onMetricChange: (metric: AnalyticsMetric) => void;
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
      <CardCell
        colSpan={ANALYTICS_METRICS.length}
        className="text-right text-xs text-ink-3 @max-4xl:col-span-12"
      >
        {state === "unsupported" ? t("Not supported") : t("Awaiting sync")}
      </CardCell>
    );
  }
  return ANALYTICS_METRICS.map((key) => (
    <CardCell
      key={key}
      className={cn(
        "whitespace-nowrap text-right font-mono tabular-nums @max-4xl:col-span-6 @max-4xl:@xs:col-span-3",
        key === metric && row[key] > 0 && row[key] === peak && "font-semibold text-accent-ink",
      )}
    >
      <CardLabel>{analyticsMetricLabel(key, t)}</CardLabel>
      {formatAnalyticsInteger(row[key], language)}
    </CardCell>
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
    <CardGlideRow
      order={`${metric}:${rank}`}
      className={cn(post && "cursor-pointer")}
      onClick={post && (() => onInspect(row.post_id))}
    >
      <CardCell className="font-mono text-ink-3 @max-4xl:col-span-1">{rank + 1}</CardCell>
      <CardCell className="@max-4xl:col-span-11">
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
            <Destinations row={row} />
            <TickBar
              value={measured && peak > 0 ? row[metric] / peak : 0}
              ticks={16}
              className="h-1.5 w-28"
            />
          </span>
        </span>
      </CardCell>
      <CardCell className="whitespace-nowrap text-xs text-ink-3 @max-4xl:col-span-11 @max-4xl:col-start-2">
        <time
          dateTime={row.published_at}
          title={formatAnalyticsTimestamp(row.published_at, language)}
        >
          {formatAnalyticsRelativeTime(row.published_at, language)}
        </time>
      </CardCell>
      <MetricCells row={row} metric={metric} peak={peak} />
    </CardGlideRow>
  );
}

export function TopPostsTable({
  posts,
  media,
  metric,
  start,
  peak,
  onMetricChange,
  onInspect,
}: TopPostsTableProps): React.ReactElement {
  const { t } = useI18n();
  return (
    <Card className="@container">
      <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 space-y-0 p-4 pb-0">
        <CardTitle className="text-sm">{t("Top posts")}</CardTitle>
        {posts.length > 0 && (
          <CardSortSelect
            value={metric}
            options={ANALYTICS_METRICS.map((key) => ({
              value: key,
              label: analyticsMetricLabel(key, t),
            }))}
            onChange={onMetricChange}
          />
        )}
      </CardHeader>
      <CardContent className="p-0 pt-2">
        {posts.length === 0 ? (
          <Empty className="min-h-40">
            <EmptyDescription>{t("No published posts in this range.")}</EmptyDescription>
          </Empty>
        ) : (
          <div>
            <Table variant="directory" className="@max-4xl:block">
              <colgroup className="@max-4xl:hidden">
                <col className="w-14" />
                <col />
                <col className="w-32" />
                {ANALYTICS_METRICS.map((key) => (
                  <col key={key} className="w-28" />
                ))}
              </colgroup>
              <CardTableHeader>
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
              </CardTableHeader>
              <CardTableBody>
                {posts.map((row, rank) => (
                  <PostLine
                    key={row.post_id}
                    row={row}
                    post={media.get(row.post_id)}
                    rank={start + rank}
                    metric={metric}
                    peak={peak}
                    onInspect={onInspect}
                  />
                ))}
              </CardTableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
