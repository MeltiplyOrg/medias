import { useEffect, useMemo, useState } from "react";
import { fromDate, parseDate, toCalendarDate } from "@internationalized/date";
import { toPostRow } from "@/components/posts/post-row";
import { useWorkspace } from "@/context/workspace.context";
import { useSessionScope } from "@/hooks/use-session-scope";
import { useQueuePosts } from "@/lib/queries";
import type { PublishingQueue } from "@/types";
import { sentLineup, upcomingLineup } from "./queue-lineup-model";

export type LineupView = "upcoming" | "sent";

const LINEUP_PAGE_DAYS = 14;

export function useQueueClock(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const refresh = () => setNow(new Date());
    const timer = window.setInterval(refresh, 30_000);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);
  return now;
}

function useReservations(queue: PublishingQueue, from: string, to: string) {
  const { integrations } = useWorkspace();
  const query = useQueuePosts(useSessionScope(), {
    queue_id: queue.id,
    brand_profile_id: queue.brand_profile_id,
    queue_assigned_from: from,
    queue_assigned_before: to,
  });
  const { hasNextPage, isFetching, isFetchNextPageError, fetchNextPage } = query;
  useEffect(() => {
    if (hasNextPage && !isFetching && !isFetchNextPageError) void fetchNextPage();
  }, [hasNextPage, isFetching, isFetchNextPageError, fetchNextPage]);
  const posts = useMemo(() => query.data?.pages.flatMap((page) => page.posts) ?? [], [query.data]);
  const rows = useMemo(() => {
    const byId = new Map(integrations.map((integration) => [integration.id, integration]));
    return posts.flatMap((post) =>
      post.queue_membership
        ? [{ ...toPostRow(post, byId), date: post.queue_membership.assigned_at }]
        : [],
    );
  }, [posts, integrations]);
  return {
    posts,
    rows,
    loading: query.isPending || (hasNextPage && !isFetchNextPageError),
    updating: query.isPlaceholderData,
    error: query.error,
    refetch: query.refetch,
  };
}

export function useQueueLineup(queue: PublishingQueue, view: LineupView, pages: number, now: Date) {
  const todayKey = toCalendarDate(fromDate(now, queue.timezone)).toString();
  const range = useMemo(() => {
    const today = parseDate(todayKey);
    const span = pages * LINEUP_PAGE_DAYS;
    const [first, end] =
      view === "upcoming"
        ? [today, today.add({ days: span })]
        : [today.subtract({ days: span }), today.add({ days: 1 })];
    return {
      today,
      span,
      from: first.toDate(queue.timezone).toISOString(),
      to: end.toDate(queue.timezone).toISOString(),
    };
  }, [todayKey, pages, view, queue.timezone]);
  const reservations = useReservations(queue, range.from, range.to);
  const { rows } = reservations;
  const days = useMemo(
    () =>
      view === "upcoming"
        ? upcomingLineup({ queue, rows, start: range.today, count: range.span, now })
        : sentLineup(rows, queue.timezone, now),
    [view, queue, rows, range, now],
  );
  return { ...reservations, days, todayKey };
}
