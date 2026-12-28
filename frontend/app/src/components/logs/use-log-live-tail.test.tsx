// @vitest-environment jsdom

import { act, cleanup, fireEvent, renderHook } from "@testing-library/react";
import { http, HttpResponse } from "msw/http";
import { setupServer } from "msw/node";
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
import { defaultLogFilters, resolveLogTimeWindow } from "./log-filters";
import { LOG_LIVE_IDLE_MS, LOG_LIVE_POLL_MS, useLogLiveTail } from "./use-log-live-tail";

function liveEntry(id: string, occurredAt = new Date().toISOString()): ActivityLogEntry {
  return {
    id,
    occurred_at: occurredAt,
    trace_id: "trace-live-0001",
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
    summary: "Live event",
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

const scope = { isSignedIn: true, workspaceId: "ws-1", brandProfileId: null };
const requests: URL[] = [];
let responseFor: (url: URL) => ActivityLogListResponse = () => page([], "settled");

const server = setupServer(
  http.get("http://localhost:8787/api/v1/logs", ({ request }) => {
    const url = new URL(request.url);
    requests.push(url);
    return HttpResponse.json(responseFor(url));
  }),
);

function setup(overrides: Partial<Parameters<typeof useLogLiveTail>[0]> = {}) {
  const onEntries = vi.fn();
  const onIdlePause = vi.fn();
  const filters = defaultLogFilters();
  const props: Parameters<typeof useLogLiveTail>[0] = {
    enabled: true,
    scope,
    filters,
    window: resolveLogTimeWindow(filters, Date.now()),
    baseKey: "base-1",
    initialCursor: "cursor-1",
    onEntries,
    onIdlePause,
    ...overrides,
  };
  const view = renderHook(
    (current: Parameters<typeof useLogLiveTail>[0]) => useLogLiveTail(current),
    { initialProps: props },
  );
  return { ...view, onEntries, onIdlePause, props };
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
  responseFor = () => page([], "settled");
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

describe("useLogLiveTail", () => {
  it("polls every 5 seconds only while visible and advances the after cursor", async () => {
    let visible = true;
    const first = liveEntry("live-1", "2026-01-08T00:00:04.000Z");
    const second = liveEntry("live-2", "2026-01-08T00:00:09.000Z");
    responseFor = (url) => {
      const after = url.searchParams.get("after");
      if (after === "cursor-1") return page([first], "cursor-2");
      if (after === "cursor-2") return page([second], "cursor-3");
      return page([], "cursor-3");
    };
    const { onEntries, onIdlePause } = setup({ isVisible: () => visible });

    await tick(LOG_LIVE_POLL_MS - 1);
    expect(requests).toHaveLength(0);

    await tick(1);
    expect(requests).toHaveLength(1);
    expect(requests[0].searchParams.get("brand_profile_id")).toBe("all");
    expect(requests[0].searchParams.get("after")).toBe("cursor-1");
    expect(requests[0].searchParams.get("sort")).toBe("occurred_at_desc");
    expect(requests[0].searchParams.get("limit")).toBe("50");
    expect(onEntries).toHaveBeenCalledWith([first]);

    await tick(LOG_LIVE_POLL_MS);
    expect(requests).toHaveLength(2);
    expect(requests[1].searchParams.get("after")).toBe("cursor-2");
    expect(onEntries).toHaveBeenCalledWith([second]);

    visible = false;
    await tick(LOG_LIVE_POLL_MS * 2);
    expect(requests).toHaveLength(2);

    visible = true;
    await tick(LOG_LIVE_POLL_MS);
    expect(requests).toHaveLength(3);
    expect(requests[2].searchParams.get("after")).toBe("cursor-3");
    expect(onIdlePause).not.toHaveBeenCalled();
  });

  it("auto-pauses after 10 minutes of inactivity and resets the idle timer on interaction", async () => {
    const { onIdlePause } = setup({ isVisible: () => false });

    await tick(LOG_LIVE_IDLE_MS - 10_000);
    expect(onIdlePause).not.toHaveBeenCalled();

    fireEvent.pointerDown(window);
    await tick(LOG_LIVE_IDLE_MS - 10_000);
    expect(onIdlePause).not.toHaveBeenCalled();

    await tick(10_000);
    expect(onIdlePause).toHaveBeenCalledTimes(1);
  });

  it("does not poll while disabled and cleans up timers on unmount", async () => {
    const { rerender, unmount, props } = setup({ enabled: false });
    await tick(LOG_LIVE_POLL_MS * 3);
    expect(requests).toHaveLength(0);

    rerender({ ...props, enabled: true });
    await tick(LOG_LIVE_POLL_MS);
    expect(requests).toHaveLength(1);

    unmount();
    await tick(LOG_LIVE_POLL_MS * 3);
    expect(requests).toHaveLength(1);
  });

  it("uses the newest cursor only until the first poll and resets for a new base query", async () => {
    responseFor = () => page([], "server-cursor");
    const { rerender, props } = setup({ initialCursor: "cursor-1" });

    rerender({ ...props, initialCursor: "cursor-2" });
    await tick(LOG_LIVE_POLL_MS);
    expect(requests[0].searchParams.get("after")).toBe("cursor-2");

    rerender({ ...props, initialCursor: "cursor-2" });
    await tick(LOG_LIVE_POLL_MS);
    expect(requests[1].searchParams.get("after")).toBe("server-cursor");

    rerender({ ...props, baseKey: "base-2", initialCursor: "cursor-9" });
    await tick(LOG_LIVE_POLL_MS);
    expect(requests[2].searchParams.get("after")).toBe("cursor-9");
  });

  it("ignores an in-flight poll from a previous baseKey after filters change", async () => {
    const staleEntry = liveEntry("stale-a", "2026-01-08T00:00:06.000Z");
    const freshEntry = liveEntry("fresh-b", "2026-01-08T00:00:11.000Z");
    let resolveOld: (value: ActivityLogListResponse) => void = () => {};
    const oldResponse = new Promise<ActivityLogListResponse>((resolve) => {
      resolveOld = resolve;
    });
    server.use(
      http.get("http://localhost:8787/api/v1/logs", async ({ request }) => {
        const url = new URL(request.url);
        requests.push(url);
        const after = url.searchParams.get("after");
        if (after === "cursor-1") return HttpResponse.json(await oldResponse);
        if (after === "cursor-2") return HttpResponse.json(page([freshEntry], "cursor-3"));
        return HttpResponse.json(page([], "cursor-3"));
      }),
    );
    const { rerender, props, onEntries } = setup({
      isVisible: () => true,
      baseKey: "base-1",
      initialCursor: "cursor-1",
    });

    await tick(LOG_LIVE_POLL_MS);
    expect(requests).toHaveLength(1);
    expect(requests[0].searchParams.get("after")).toBe("cursor-1");

    rerender({ ...props, baseKey: "base-2", initialCursor: "cursor-2" });
    await tick(LOG_LIVE_POLL_MS);
    expect(requests).toHaveLength(2);
    expect(requests[1].searchParams.get("after")).toBe("cursor-2");
    expect(onEntries).toHaveBeenCalledWith([freshEntry]);

    await act(async () => {
      resolveOld(page([staleEntry], "cursor-stale"));
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(onEntries).toHaveBeenCalledTimes(1);
    expect(onEntries).not.toHaveBeenCalledWith([staleEntry]);

    await tick(LOG_LIVE_POLL_MS);
    expect(requests).toHaveLength(3);
    expect(requests[2].searchParams.get("after")).toBe("cursor-3");
  });

  it("drains a burst before resting on the settled cursor", async () => {
    const older = liveEntry("live-older", "2026-01-08T00:00:01.000Z");
    const newer = liveEntry("live-newer", "2026-01-08T00:00:02.000Z");
    responseFor = (url) => {
      const after = url.searchParams.get("after");
      if (after === "cursor-1") {
        return { ...page([older], "settled"), has_more: true, next_cursor: "drain-1" };
      }
      if (after === "drain-1") return page([newer], "settled");
      return page([], "settled");
    };
    const { onEntries } = setup();

    await tick(LOG_LIVE_POLL_MS);
    expect(requests.map((url) => url.searchParams.get("after"))).toEqual(["cursor-1", "drain-1"]);
    expect(onEntries.mock.calls).toEqual([[[older]], [[newer]]]);

    await tick(LOG_LIVE_POLL_MS);
    expect(requests.at(-1)?.searchParams.get("after")).toBe("settled");
  });

  it("resumes a capped drain where it stopped", async () => {
    responseFor = (url) => {
      const step = Number(url.searchParams.get("after")?.replace("cursor-", ""));
      return { ...page([], "settled"), has_more: true, next_cursor: `cursor-${step + 1}` };
    };
    setup();

    await tick(LOG_LIVE_POLL_MS);
    const firstTick = requests.length;
    expect(firstTick).toBeGreaterThan(1);
    expect(firstTick).toBeLessThanOrEqual(10);

    await tick(LOG_LIVE_POLL_MS);
    expect(requests[firstTick]?.searchParams.get("after")).toBe(`cursor-${firstTick + 1}`);
  });

  it("leaves the upper bound to the server for a relative window", async () => {
    setup();

    await tick(LOG_LIVE_POLL_MS);

    expect(requests[0].searchParams.get("from")).not.toBeNull();
    expect(requests[0].searchParams.get("to")).toBeNull();
  });

  it("keeps the longest relative window inside the server limit", async () => {
    const filters = { ...defaultLogFilters(), range: "90d" as const };
    setup({ filters, window: resolveLogTimeWindow(filters, Date.now()) });

    await tick(LOG_LIVE_POLL_MS);

    const from = Date.parse(requests[0].searchParams.get("from") ?? "");
    expect(Date.now() - from).toBeLessThan(90 * 86_400_000);
  });
});
