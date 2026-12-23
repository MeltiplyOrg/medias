import { useCallback, useMemo, useState } from "react";

import type { SessionScope } from "@/lib/effect";
import type { ActivityLogEntry } from "@/types";
import type { LogFilters, LogSort, LogTimeWindow } from "./log-filters";
import { useLogLiveTail } from "./use-log-live-tail";

function sortByOccurredDesc(entries: ActivityLogEntry[]): ActivityLogEntry[] {
  return [...entries].sort(
    (left, right) => Date.parse(right.occurred_at) - Date.parse(left.occurred_at),
  );
}

function mergeLogEntries(
  baseEntries: readonly ActivityLogEntry[],
  liveEntries: readonly ActivityLogEntry[],
  sort: LogSort,
): ActivityLogEntry[] {
  const seen = new Set<string>();
  const result: ActivityLogEntry[] = [];
  const add = (entry: ActivityLogEntry) => {
    if (seen.has(entry.id)) return;
    seen.add(entry.id);
    result.push(entry);
  };
  if (sort === "occurred_at_asc") {
    baseEntries.forEach(add);
    [...liveEntries].reverse().forEach(add);
  } else if (sort === "duration_desc") {
    baseEntries.forEach(add);
  } else {
    liveEntries.forEach(add);
    baseEntries.forEach(add);
  }
  return result;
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
        for (const entry of incoming) byId.set(entry.id, entry);
        return { baseKey, entries: sortByOccurredDesc([...byId.values()]) };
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
    () => mergeLogEntries(baseEntries, liveEntries, filters.sort),
    [baseEntries, filters.sort, liveEntries],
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
