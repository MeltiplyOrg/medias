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
import { useLogsLiveControls, useLogsLiveEntries } from "./use-logs-live";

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

function page(entries: ActivityLogEntry[], newestCursor: string | null): ActivityLogListResponse {
  return {
    entries,
    next_cursor: null,
    has_more: false,
    newest_cursor: newestCursor,
    retention_days: 90,
  };
}

const allEntries = Array.from({ length: 55 }, (_, index) => logEntry(index));
const liveEntry = logEntry(55);

const server = setupServer(
  http.get("http://localhost:8787/api/v1/logs", ({ request }) => {
    const url = new URL(request.url);
    requests.push(url);
    const sort = url.searchParams.get("sort");
    const after = url.searchParams.get("after");
    const limit = url.searchParams.get("limit");
    if (after === "true-newest-cursor") return HttpResponse.json(page([liveEntry], "live-cursor"));
    if (sort === "occurred_at_desc" && limit === "1") {
      const newest = allEntries.at(-1);
      return HttpResponse.json(page(newest ? [newest] : [], newest ? "true-newest-cursor" : null));
    }
    if (sort === "occurred_at_asc") {
      return HttpResponse.json({
        ...page(allEntries.slice(0, 50), "page-zero-cursor"),
        has_more: true,
        next_cursor: "next-page-cursor",
      });
    }
    return HttpResponse.json(page([], null));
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
  const data = useLogsData(scope, filters, timeWindow, true, controls.liveEnabled);
  const live = useLogsLiveEntries({
    scope,
    filters,
    timeWindow,
    baseEntries: data.baseEntries,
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

describe("useLogsLiveEntries ascending baseline", () => {
  it("polls from the true newest cursor when more than 50 ascending logs exist", async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={queryClient}>
        <LiveHarness />
      </QueryClientProvider>,
    );
    await flushRequests();
    await flushRequests();

    const listRequests = requests.filter((url) => url.pathname === "/api/v1/logs");
    expect(listRequests.some((url) => url.searchParams.get("sort") === "occurred_at_asc")).toBe(
      true,
    );
    expect(
      requests.filter(
        (url) =>
          url.searchParams.get("sort") === "occurred_at_desc" &&
          url.searchParams.get("limit") === "1",
      ),
    ).toHaveLength(0);

    fireEvent.click(screen.getByRole("button", { name: "Live" }));
    for (let i = 0; i < 20; i += 1) await flushRequests();

    const baselineRequests = requests.filter(
      (url) =>
        url.pathname === "/api/v1/logs" &&
        url.searchParams.get("sort") === "occurred_at_desc" &&
        url.searchParams.get("limit") === "1",
    );
    expect(baselineRequests).toHaveLength(1);
    expect(requests.filter((url) => url.searchParams.get("after") !== null)).toHaveLength(0);

    await tick(LOG_LIVE_POLL_MS * 2);
    const polls = requests.filter((url) => url.searchParams.get("after") !== null);
    expect(polls.length).toBeGreaterThanOrEqual(1);
    expect(polls[0]?.searchParams.get("after")).toBe("true-newest-cursor");
    expect(polls.some((url) => url.searchParams.get("after") === "page-zero-cursor")).toBe(false);
    expect(polls[0]?.searchParams.get("sort")).toBe("occurred_at_desc");
    expect(polls[0]?.searchParams.get("limit")).toBe("50");
  });
});
