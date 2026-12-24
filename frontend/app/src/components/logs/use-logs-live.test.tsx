// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Button } from "@medias/ui/button";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { http, HttpResponse } from "msw/http";
import { setupServer } from "msw/node";
import { useMemo } from "react";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";

import type { ActivityLogEntry, ActivityLogListResponse } from "@/types";
import { defaultLogFilters, resolveLogTimeWindow, type LogFilters } from "./log-filters";
import { LOG_LIVE_POLL_MS } from "./use-log-live-tail";
import { useLogsData } from "./use-logs-data";
import { mergeLogEntries, useLogsLiveControls, useLogsLiveEntries } from "./use-logs-live";

const scope = { isSignedIn: true, workspaceId: "ws-1", brandProfileId: null };
const NOW_MS = Date.parse("2026-01-08T00:00:00.000Z");
const START_MS = Date.parse("2026-01-08T00:00:00.000Z");
const requests: URL[] = [];

function logEntry(index: number): ActivityLogEntry {
  return {
    id: `log-${index}`,
    occurred_at: new Date(START_MS + index * 60_000).toISOString(),
    trace_id: `trace-${index}`,
    request_id: null,
    span_id: null,
    parent_span_id: null,
    category: "publishing",
    action: "provider.publish",
    status: "succeeded",
    source: "automation",
    service: "provider",
    http_method: null,
    http_status: null,
    route: null,
    platform: "threads",
    brand_profile: null,
    channel: null,
    api_key: null,
    actor: null,
    post_id: null,
    distribution_id: null,
    asset_id: null,
    duration_ms: 100,
    attempt: 1,
    error_code: null,
    error_message: null,
    retryable: null,
    summary: `Log ${index}`,
    details: {},
    trace_span_count: 1,
  };
}

function page(entries: ActivityLogEntry[], newestCursor: string): ActivityLogListResponse {
  return {
    entries,
    next_cursor: null,
    has_more: false,
    newest_cursor: newestCursor,
    retention_days: 90,
  };
}

const allEntries = Array.from({ length: 55 }, (_, index) => logEntry(index));

const server = setupServer(
  http.get("http://localhost:8787/api/v1/logs", ({ request }) => {
    const url = new URL(request.url);
    requests.push(url);
    const sort = url.searchParams.get("sort");
    if (sort === "occurred_at_asc") {
      return HttpResponse.json({
        ...page(allEntries.slice(0, 50), "page-zero-cursor"),
        has_more: true,
        next_cursor: "next-page-cursor",
      });
    }
    return HttpResponse.json(page([], "page-zero-cursor"));
  }),
  http.get("http://localhost:8787/api/v1/logs/histogram", () =>
    HttpResponse.json({
      buckets: [],
      summary: {
        total_events: 55,
        error_count: 0,
        error_rate: 0,
        avg_duration_ms: 100,
        max_duration_ms: 100,
        p95_duration_ms: 100,
      },
      retention_days: 90,
    }),
  ),
  http.get("http://localhost:8787/api/v1/api-keys", () =>
    HttpResponse.json({
      items: [],
      has_more: false,
      grantable_permissions: ["logs:read"],
    }),
  ),
);

function LiveHarness() {
  const filters = useMemo<LogFilters>(
    () => ({ ...defaultLogFilters(), sort: "occurred_at_asc" }),
    [],
  );
  const timeWindow = useMemo(() => resolveLogTimeWindow(filters, NOW_MS), [filters]);
  const controls = useLogsLiveControls();
  const data = useLogsData(scope, filters, timeWindow, true);
  const live = useLogsLiveEntries({
    scope,
    filters,
    timeWindow,
    baseEntries: data.baseEntries,
    hasMore: data.logsQuery.hasNextPage === true,
    newestCursor: data.newestCursor,
    liveBaselineReady: data.liveBaselineReady,
    baseKey: data.baseKey,
    canReadLogs: true,
    controls,
  });
  return (
    <Button type="button" onClick={live.toggleLive}>
      Live
    </Button>
  );
}

async function flushRequests() {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0);
  });
}

async function tick(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

beforeAll(() => {
  server.listen({ onUnhandledFrame: "error" });
});

beforeEach(() => {
  requests.length = 0;
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-01-08T00:00:00.000Z"));
});

afterEach(() => {
  cleanup();
  server.resetHandlers();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

afterAll(() => {
  server.close();
});

describe("useLogsLiveEntries ascending sort", () => {
  it("tails from the settled cursor of the loaded page without a second baseline query", async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={queryClient}>
        <LiveHarness />
      </QueryClientProvider>,
    );
    await flushRequests();
    await flushRequests();

    fireEvent.click(screen.getByRole("button", { name: "Live" }));
    for (let i = 0; i < 20; i += 1) await flushRequests();
    await tick(LOG_LIVE_POLL_MS);

    const lists = requests.filter((url) => url.pathname === "/api/v1/logs");
    expect(lists.filter((url) => url.searchParams.get("limit") === "1")).toHaveLength(0);
    const polls = lists.filter((url) => url.searchParams.get("after") !== null);
    expect(polls[0]?.searchParams.get("after")).toBe("page-zero-cursor");
    expect(polls[0]?.searchParams.get("sort")).toBe("occurred_at_desc");
    expect(polls[0]?.searchParams.get("limit")).toBe("50");
  });
});

describe("mergeLogEntries", () => {
  const ids = (entries: ActivityLogEntry[]) => entries.map((entry) => entry.id);

  it("places a late entry by the time it happened", () => {
    const merged = mergeLogEntries(
      [logEntry(3), logEntry(1)],
      [logEntry(2)],
      "occurred_at_desc",
      false,
    );

    expect(ids(merged)).toEqual(["log-3", "log-2", "log-1"]);
  });

  it("holds back entries that belong to a page not loaded yet", () => {
    const merged = mergeLogEntries(
      [logEntry(1), logEntry(2)],
      [logEntry(9), logEntry(0)],
      "occurred_at_asc",
      true,
    );

    expect(ids(merged)).toEqual(["log-0", "log-1", "log-2"]);
  });

  it("does not show an older late entry beneath unloaded rows", () => {
    const merged = mergeLogEntries(
      [logEntry(5), logEntry(4)],
      [logEntry(6), logEntry(1)],
      "occurred_at_desc",
      true,
    );

    expect(ids(merged)).toEqual(["log-6", "log-5", "log-4"]);
  });
});
