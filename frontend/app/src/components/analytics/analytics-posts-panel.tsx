import { useMemo, useState } from "react";
import { errorMessage } from "@medias/domain";
import { LoadError } from "@/components/layout/load-error";
import { Pager } from "@/components/layout/pager";
import { OpenPostButton } from "@/components/posts/open-post-button";
import { usePostDetailSurface } from "@/components/posts/post-detail-surface";
import { toPostRow } from "@/components/posts/post-row";
import { PostsDrawer } from "@/components/posts/posts-drawer";
import { useSessionScope } from "@/hooks/use-session-scope";
import { useI18n } from "@/lib/i18n";
import { useAnalyticsPosts, usePlatforms, usePostsById } from "@/lib/queries";
import type { AnalyticsMetric, AnalyticsPostRow } from "@/types";
import { ANALYTICS_PAGE_SIZE } from "./analytics-helpers";
import { TopPostsTable } from "./top-posts-table";
import { useRowsThatFit } from "./use-rows-that-fit";

type Filters = Omit<Parameters<typeof useAnalyticsPosts>[1], "limit" | "offset" | "metric">;

function usePostPage(filters: Filters, metric: AnalyticsMetric) {
  const scope = useSessionScope();
  const [fitRef, size] = useRowsThatFit(ANALYTICS_PAGE_SIZE);
  const key = JSON.stringify([filters, metric, scope.brandProfileId]);
  const [position, setPosition] = useState({ key, first: 0 });
  const index = position.key === key ? Math.floor(position.first / size) : 0;
  const query = useAnalyticsPosts(scope, {
    ...filters,
    metric,
    limit: size,
    offset: index * size,
  });
  const turnTo = (next: number) => setPosition({ key, first: next * size });
  return { fitRef, size, index, query, turnTo };
}

export function AnalyticsPostsPanel({
  filters,
  leaders,
  metric,
  onMetricChange,
}: {
  filters: Filters;
  leaders: readonly AnalyticsPostRow[];
  metric: AnalyticsMetric;
  onMetricChange: (metric: AnalyticsMetric) => void;
}) {
  const { t } = useI18n();
  const scope = useSessionScope();
  const { fitRef, size, index, query, turnTo } = usePostPage(filters, metric);
  const rows = useMemo(() => query.data?.posts.slice(0, size) ?? [], [query.data, size]);
  const accounts = usePlatforms(scope).data;
  const posts = usePostsById(
    scope,
    rows.map((row) => row.post_id),
  );
  const media = useMemo(() => {
    const integrationById = new Map((accounts ?? []).map((account) => [account.id, account]));
    return new Map(posts.map((post) => [post.id, toPostRow(post, integrationById)]));
  }, [accounts, posts]);
  const [inspectedId, setInspectedId] = useState<string | null>(null);
  const detail = usePostDetailSurface({
    post: inspectedId === null ? null : (media.get(inspectedId) ?? null),
    canMutate: false,
    canDelete: false,
    onClose: () => setInspectedId(null),
    extraActions: inspectedId !== null && <OpenPostButton postId={inspectedId} />,
  });
  const more = query.data?.has_more ?? false;
  return (
    <div ref={fitRef} className="flex flex-col gap-3">
      {query.error ? (
        <LoadError
          message={errorMessage(query.error, t("We could not load analytics."))}
          onRetry={() => void query.refetch()}
        />
      ) : (
        <div
          aria-busy={query.isPlaceholderData}
          inert={query.isPlaceholderData}
          className="transition-opacity aria-busy:opacity-60 aria-busy:delay-300"
        >
          <TopPostsTable
            posts={rows}
            media={media}
            metric={metric}
            start={query.data?.offset ?? 0}
            peak={Math.max(0, ...[...leaders, ...rows].map((row) => row[metric]))}
            onMetricChange={onMetricChange}
            onInspect={setInspectedId}
          />
        </div>
      )}
      <div className="min-h-8">
        {(index > 0 || more) && (
          <Pager
            label={t("Top posts")}
            page={index + 1}
            hasPrevious={index > 0}
            hasNext={more}
            busy={query.isPlaceholderData}
            onPrevious={() => turnTo(index - 1)}
            onNext={() => turnTo(index + 1)}
          />
        )}
      </div>
      <PostsDrawer detail={detail} composer={null} />
    </div>
  );
}
