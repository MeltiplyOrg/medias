import { useCallback, useMemo, useState } from "react";

import type { SessionScope } from "@/lib/effect";
import type { ActivityLogEntry } from "@/types";
import type { LogFilters, LogSort, LogTimeWindow } from "./log-filters";
import { useLogLiveTail } from "./use-log-live-tail";

export function mergeLogEntries(
  baseEntries: readonly ActivityLogEntry[],
  liveEntries: readonly ActivityLogEntry[],
  sort: LogSort,
  hasMore: boolean,
): ActivityLogEntry[] {
  if (sort === "duration_desc") return [...baseEntries];
  const direction = sort === "occurred_at_asc" ? 1 : -1;
  const position = (entry: ActivityLogEntry) => Date.parse(entry.occurred_at) * direction;
  const loaded = new Set(baseEntries.map((entry) => entry.id));
  const loadedThrough = hasMore
    ? baseEntries.reduce((edge, entry) => Math.max(edge, position(entry)), -Infinity)
    : Infinity;
  const fresh = liveEntries.filter(
    (entry) => !loaded.has(entry.id) && position(entry) <= loadedThrough,
  );
  return [...fresh, ...baseEntries].toSorted((left, right) => position(left) - position(right));
}

export function useLogsLiveControls() {
  const [liveEnabled, setLiveEnabled] = useState(false);
  const [livePaused, setLivePaused] = useState(false);
  const toggleLive = useCallback(() => {
    setLivePaused(false);
    setLiveEnabled((value) => !value);
  }, []);
  return useMemo(
    () => ({ liveEnabled, livePaused, setLiveEnabled, setLivePaused, toggleLive }),
    [liveEnabled, livePaused, toggleLive],
  );
}

type LogsLiveControls = ReturnType<typeof useLogsLiveControls>;

export interface LogsLiveInput {
  scope: SessionScope;
  filters: LogFilters;
  timeWindow: LogTimeWindow;
  baseEntries: readonly ActivityLogEntry[];
  hasMore: boolean;
  newestCursor: string | null;
  liveBaselineReady: boolean;
  baseKey: string;
  canReadLogs: boolean;
  controls: LogsLiveControls;
}

export function useLogsLiveEntries(input: LogsLiveInput) {
  const {
    scope,
    filters,
    timeWindow,
    baseEntries,
    hasMore,
    newestCursor,
    liveBaselineReady,
    baseKey,
    canReadLogs,
    controls,
  } = input;
  const { liveEnabled, livePaused, setLiveEnabled, setLivePaused, toggleLive } = controls;
  const [liveState, setLiveState] = useState<{
    baseKey: string;
    entries: ActivityLogEntry[];
  } | null>(null);
  const durationSorted = filters.sort === "duration_desc";
  const liveEntries = useMemo(
    () => (liveState?.baseKey === baseKey ? liveState.entries : []),
    [baseKey, liveState],
  );
  const handleEntries = useCallback(
    (incoming: ActivityLogEntry[]) => {
      setLiveState((previous) => {
        const base = previous?.baseKey === baseKey ? previous.entries : [];
        const byId = new Map(base.map((entry) => [entry.id, entry]));
        const known = byId.size;
        for (const entry of incoming) byId.set(entry.id, entry);
        if (previous?.baseKey === baseKey && byId.size === known) return previous;
        return { baseKey, entries: [...byId.values()] };
      });
    },
    [baseKey],
  );
  const handleIdlePause = useCallback(() => {
    setLiveEnabled(false);
    setLivePaused(true);
  }, [setLiveEnabled, setLivePaused]);
  useLogLiveTail({
    enabled: liveEnabled && canReadLogs && !durationSorted && liveBaselineReady,
    scope,
    filters,
    window: timeWindow,
    baseKey,
    initialCursor: newestCursor,
    onEntries: handleEntries,
    onIdlePause: handleIdlePause,
  });
  const mergedEntries = useMemo(
    () => mergeLogEntries(baseEntries, liveEntries, filters.sort, hasMore),
    [baseEntries, filters.sort, hasMore, liveEntries],
  );
  return {
    liveEnabled: liveEnabled && !durationSorted,
    livePaused,
    liveEntries,
    entries: mergedEntries,
    setLivePaused,
    setLiveEnabled,
    toggleLive,
  };
}
