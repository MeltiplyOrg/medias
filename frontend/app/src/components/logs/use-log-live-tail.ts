import { useEffect, useRef } from "react";
import { Effect } from "effect";

import { ApiClientService, runFrontendEffect, type SessionScope } from "@/lib/effect";
import type { ActivityLogEntry, ActivityLogListResponse } from "@/types";
import {
  buildActivityLogQuery,
  resolveLogTimeWindow,
  type LogFilters,
  type LogTimeWindow,
} from "./log-filters";

export const LOG_LIVE_POLL_MS = 5_000;
export const LOG_LIVE_IDLE_MS = 600_000;

export interface UseLogLiveTailOptions {
  enabled: boolean;
  scope: SessionScope;
  filters: LogFilters;
  window: LogTimeWindow;
  baseKey: string;
  initialCursor: string | null;
  isVisible?: () => boolean;
  onEntries: (entries: ActivityLogEntry[]) => void;
  onIdlePause: () => void;
}

function defaultVisibility(): boolean {
  return document.visibilityState === "visible";
}

function buildPollWindow(filters: LogFilters, window: LogTimeWindow): LogTimeWindow {
  return filters.from && filters.to ? window : resolveLogTimeWindow(filters, Date.now());
}

async function fetchLivePage(
  options: UseLogLiveTailOptions,
  cursor: string | null,
  signal: AbortSignal,
): Promise<ActivityLogListResponse | null> {
  const isVisible = options.isVisible ?? defaultVisibility;
  if (!isVisible()) return null;
  const query = buildActivityLogQuery(
    { ...options.filters, sort: "occurred_at_desc" },
    buildPollWindow(options.filters, options.window),
    cursor ? { after: cursor } : {},
  );
  return runFrontendEffect(
    options.scope,
    Effect.flatMap(ApiClientService, (api) => api.listActivityLogs(query)),
    { signal },
  );
}

function useLatestOptions(options: UseLogLiveTailOptions) {
  const latest = useRef(options);
  useEffect(() => {
    latest.current = options;
  });
  return latest;
}

function useLiveTailCursor(
  baseKey: string,
  initialCursor: string | null,
  latest: { current: UseLogLiveTailOptions },
) {
  const cursorRef = useRef<string | null>(initialCursor);
  const baseKeyRef = useRef(baseKey);
  const polledRef = useRef(false);
  useEffect(() => {
    if (baseKeyRef.current === baseKey) return;
    baseKeyRef.current = baseKey;
    cursorRef.current = latest.current.initialCursor;
    polledRef.current = false;
  }, [baseKey, latest]);
  useEffect(() => {
    if (baseKeyRef.current === baseKey && !polledRef.current && initialCursor !== null) {
      cursorRef.current = initialCursor;
    }
  }, [baseKey, initialCursor]);
  return { cursorRef, polledRef };
}

function useLiveTailTimer(
  enabled: boolean,
  baseKey: string,
  latest: { current: UseLogLiveTailOptions },
  cursorRef: { current: string | null },
  polledRef: { current: boolean },
  pollEpochRef: { current: number },
): void {
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    let inFlight = false;
    const controller = new AbortController();
    let idleTimer: number | undefined;

    const pauseForIdle = () => {
      if (!cancelled) latest.current.onIdlePause();
    };
    const resetIdle = () => {
      window.clearTimeout(idleTimer);
      idleTimer = window.setTimeout(pauseForIdle, LOG_LIVE_IDLE_MS);
    };
    const poll = async () => {
      if (cancelled || inFlight) return;
      const current = latest.current;
      if (!current.enabled || current.baseKey !== baseKey) return;
      const pollEpoch = pollEpochRef.current + 1;
      pollEpochRef.current = pollEpoch;
      inFlight = true;
      try {
        const page = await fetchLivePage(current, cursorRef.current, controller.signal);
        if (cancelled || !page) return;
        const latestOptions = latest.current;
        if (
          pollEpoch !== pollEpochRef.current ||
          latestOptions.baseKey !== baseKey ||
          !latestOptions.enabled
        ) {
          return;
        }
        polledRef.current = true;
        if (page.entries.length > 0) latestOptions.onEntries(page.entries);
        if (page.newest_cursor) cursorRef.current = page.newest_cursor;
      } catch {
        // A transient tail failure retries on the next tick.
      } finally {
        inFlight = false;
      }
    };

    const interval = window.setInterval(() => {
      void poll();
    }, LOG_LIVE_POLL_MS);
    resetIdle();
    window.addEventListener("pointerdown", resetIdle, true);
    window.addEventListener("keydown", resetIdle, true);

    return () => {
      cancelled = true;
      pollEpochRef.current += 1;
      controller.abort();
      window.clearInterval(interval);
      window.clearTimeout(idleTimer);
      window.removeEventListener("pointerdown", resetIdle, true);
      window.removeEventListener("keydown", resetIdle, true);
    };
  }, [baseKey, cursorRef, enabled, latest, pollEpochRef, polledRef]);
}

export function useLogLiveTail(options: UseLogLiveTailOptions): void {
  const { enabled, baseKey, initialCursor } = options;
  const latest = useLatestOptions(options);
  const { cursorRef, polledRef } = useLiveTailCursor(baseKey, initialCursor, latest);
  const pollEpochRef = useRef(0);
  useLiveTailTimer(enabled, baseKey, latest, cursorRef, polledRef, pollEpochRef);
}
