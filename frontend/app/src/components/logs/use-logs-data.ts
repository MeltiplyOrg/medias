import { useCallback, useMemo, useState } from "react";

import type { SessionScope } from "@/lib/effect";
import { useActivityLogHistogram, useActivityLogs, useLogApiKeys } from "@/lib/queries";
import type { ActivityLogEntry } from "@/types";
import {
  buildActivityLogHistogramQuery,
  buildActivityLogQuery,
  resolveLogTimeWindow,
  type LogFilters,
  type LogTimeWindow,
} from "./log-filters";

function windowBaseKey(
  workspaceId: string | null,
  brandProfileId: string | null,
  filters: LogFilters,
  timeWindow: LogTimeWindow,
): string {
  return JSON.stringify([workspaceId, brandProfileId, timeWindow.from, timeWindow.to, filters]);
}

export function useLogTimeWindow(filters: LogFilters) {
  const [clock, setClock] = useState(() => Date.now());
  const timeWindow = useMemo(() => resolveLogTimeWindow(filters, clock), [clock, filters]);
  const refreshWindow = useCallback(() => {
    const now = Date.now();
    const customWindow = filters.from !== null && filters.to !== null;
    const sameClock = now === clock;
    setClock(now);
    return customWindow || sameClock;
  }, [clock, filters.from, filters.to]);
  return { timeWindow, refreshWindow };
}

function useLiveBaseline(
  scope: SessionScope,
  filters: LogFilters,
  timeWindow: LogTimeWindow,
  enabled: boolean,
) {
  const ascending = filters.sort === "occurred_at_asc";
  const params = useMemo(
    () => buildActivityLogQuery(filters, timeWindow, { sort: "occurred_at_desc", limit: 1 }),
    [filters, timeWindow],
  );
  const query = useActivityLogs(scope, params, enabled && ascending);
  return {
    ascending,
    cursor: query.data?.pages[0]?.newest_cursor ?? null,
    ready: !ascending || query.isSuccess,
  };
}

export function useLogsData(
  scope: SessionScope,
  filters: LogFilters,
  timeWindow: LogTimeWindow,
  canReadLogs: boolean,
  liveEnabled = false,
) {
  const listParams = useMemo(
    () => buildActivityLogQuery(filters, timeWindow),
    [filters, timeWindow],
  );
  const histogramParams = useMemo(
    () => buildActivityLogHistogramQuery(filters, timeWindow),
    [filters, timeWindow],
  );
  const logsQuery = useActivityLogs(scope, listParams, canReadLogs);
  const histogramQuery = useActivityLogHistogram(scope, histogramParams, canReadLogs);
  const apiKeysQuery = useLogApiKeys(scope, canReadLogs);
  const baseline = useLiveBaseline(scope, filters, timeWindow, canReadLogs && liveEnabled);
  const baseEntries = useMemo<ActivityLogEntry[]>(
    () => logsQuery.data?.pages.flatMap((page) => page.entries) ?? [],
    [logsQuery.data],
  );
  const pageCursor = logsQuery.data?.pages[0]?.newest_cursor ?? null;
  const newestCursor = baseline.ascending ? baseline.cursor : pageCursor;
  const baseKey = useMemo(
    () => windowBaseKey(scope.workspaceId, scope.brandProfileId, filters, timeWindow),
    [filters, scope.brandProfileId, scope.workspaceId, timeWindow],
  );
  const apiKeys = useMemo(() => apiKeysQuery.data ?? [], [apiKeysQuery.data]);
  return {
    logsQuery,
    histogramQuery,
    apiKeysQuery,
    apiKeys,
    baseEntries,
    newestCursor,
    liveBaselineReady: baseline.ready,
    baseKey,
  };
}
