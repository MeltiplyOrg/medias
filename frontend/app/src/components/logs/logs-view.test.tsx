// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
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

import { AppAuthProvider } from "@/components/auth/auth-provider";
import { WorkspaceProvider } from "@/context/workspace.context";
import { I18nProvider } from "@/lib/i18n";
import { renderTestRoutes } from "@/test/router";
import type {
  ActivityLogEntry,
  ActivityLogHistogramResponse,
  ActivityLogTraceResponse,
} from "@/types";
import { LogsView } from "./logs-view";

type TestRole = "admin" | "editor" | "viewer";
let currentRole: TestRole = "admin";
let authLoaded = false;
let execCommandCalls: () => number;

function required<T>(value: T | undefined | null, label: string): T {
  if (value === undefined || value === null) throw new Error(`Missing ${label}`);
  return value;
}

const PROFILE_ID = "c0000000-0000-4000-8000-000000000001";
const CHANNEL_ID = "e0000000-0000-4000-8000-000000000002";
const KEY_ID = "7677371e-8b58-4d80-b8b6-e3fc11225f2b";
const FAILED_TRACE_ID = "9a3f6c2e8b1d4f7aa5c0e2d9b7f43160";
const MEDIA_TRACE_ID = "7b2d9f4a1c3e4f5aa6b7c8d9e0f1a2b3";
const POST_ID = "48000000-0000-4000-8000-000000000002";
const DISTRIBUTION_ID = "f8000000-0000-4000-8000-000000000101";
const ASSET_ID = "d7000000-0000-4000-8000-000000000001";

const server = setupServer();
const requests: URL[] = [];
let traceRequestHeaders: Headers | null = null;

function makeEntry(
  id: string,
  occurredAtMs: number,
  overrides: Partial<ActivityLogEntry> & {
    category: ActivityLogEntry["category"];
    action: string;
  },
): ActivityLogEntry {
  return {
    id,
    occurred_at: new Date(occurredAtMs).toISOString(),
    trace_id: FAILED_TRACE_ID,
    request_id: null,
    span_id: null,
    parent_span_id: null,
    status: "succeeded",
    source: "automation",
    service: "provider",
    http_method: null,
    http_status: null,
    route: null,
    platform: "tiktok",
    brand_profile: { id: PROFILE_ID, name: "Acme", color: "#1d4ed8" },
    channel: {
      id: CHANNEL_ID,
      display_name: "Acme Studio",
      username: "acmestudio",
      platform: "tiktok",
    },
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
    summary: null,
    details: {},
    trace_span_count: 1,
    ...overrides,
  };
}

function fixtures() {
  const now = Date.now();
  const failedProvider = makeEntry("log-1", now - 2 * 60_000, {
    trace_id: FAILED_TRACE_ID,
    span_id: "span-provider",
    category: "publishing",
    action: "provider.publish",
    status: "failed",
    service: "provider",
    platform: "tiktok",
    post_id: POST_ID,
    distribution_id: DISTRIBUTION_ID,
    asset_id: ASSET_ID,
    duration_ms: 1_840,
    attempt: 2,
    error_code: "provider_upload_timeout",
    error_message: "TikTok rejected the upload: processing timed out.",
    retryable: true,
    summary: "TikTok rejected the video upload",
    request_id: "req-1",
    details: {
      provider: "tiktok",
      nested: { secret_token: "top-secret-value", keep: 1 },
      attempt: 2,
    },
    trace_span_count: 4,
  });
  const instagramSuccess = makeEntry("log-2", now - 10 * 60_000, {
    trace_id: "trace-success-0002",
    span_id: "span-ig",
    category: "api_request",
    action: "posts.create",
    status: "succeeded",
    source: "api_key",
    service: "api",
    http_method: "POST",
    http_status: 201,
    route: "/api/v1/posts",
    platform: "instagram",
    channel: {
      id: CHANNEL_ID,
      display_name: "Acme Studio",
      username: "acmestudio",
      platform: "instagram",
    },
    api_key: { id: KEY_ID, name: "Scheduled report" },
    post_id: POST_ID,
    duration_ms: 74,
    summary: "Created a post",
    request_id: "req-2",
    details: { attachment_count: 1 },
  });
  const mediaRejected = makeEntry("log-3", now - 20 * 60_000, {
    trace_id: MEDIA_TRACE_ID,
    span_id: "span-media",
    category: "media",
    action: "asset.inspect",
    status: "failed",
    source: "web",
    service: "api",
    http_method: "POST",
    http_status: 415,
    route: "/api/v1/asset-upload-sessions/{session_id}/complete",
    platform: "instagram",
    brand_profile: { id: PROFILE_ID, name: "Acme", color: "#1d4ed8" },
    channel: {
      id: CHANNEL_ID,
      display_name: "Acme Studio",
      username: "acmestudio",
      platform: "instagram",
    },
    actor: { id: "user-1", email: "alpha@example.test", display_name: "Alpha" },
    asset_id: ASSET_ID,
    duration_ms: 132,
    error_code: "unsupported_media_type",
    error_message: "image/webp is not accepted.",
    retryable: false,
    summary: "Rejected WebP image",
    details: { mime_type: "image/webp" },
    trace_span_count: 2,
  });

  const failedSpans: ActivityLogEntry[] = [
    {
      ...instagramSuccess,
      id: "trace-span-api",
      trace_id: FAILED_TRACE_ID,
      occurred_at: new Date(now - 2 * 60_000 - 2_400).toISOString(),
      category: "api_request",
      action: "posts.schedule",
      http_method: "POST",
      http_status: 202,
      route: "/api/v1/posts/{post_id}/schedule",
      service: "api",
      duration_ms: 86,
      trace_span_count: 4,
    },
    {
      ...failedProvider,
      id: "trace-span-automation",
      occurred_at: new Date(now - 2 * 60_000 - 2_200).toISOString(),
      action: "distribution.publish",
      status: "succeeded",
      service: "automation",
      duration_ms: 420,
      error_code: null,
      error_message: null,
      retryable: null,
      trace_span_count: 4,
    },
    { ...failedProvider, id: "trace-span-provider", trace_span_count: 4 },
    {
      ...failedProvider,
      id: "trace-span-notification",
      occurred_at: new Date(now - 2 * 60_000 - 10).toISOString(),
      category: "notification",
      action: "notification.failed_publish",
      status: "succeeded",
      service: "workflow",
      duration_ms: 55,
      error_code: null,
      error_message: null,
      retryable: null,
      trace_span_count: 4,
    },
  ];
  const failedTrace: ActivityLogTraceResponse = {
    trace_id: FAILED_TRACE_ID,
    started_at: failedSpans[0].occurred_at,
    finished_at: new Date(now - 2 * 60_000).toISOString(),
    total_duration_ms: 2_400,
    span_count: 4,
    status: "failed",
    truncated: false,
    spans: failedSpans,
  };

  const hour = 3_600_000;
  const anchor = Math.floor(now / hour) * hour;
  const buckets = [
    {
      start: new Date(anchor - 2 * hour).toISOString(),
      end: new Date(anchor - hour).toISOString(),
      total: 1,
      succeeded: 1,
      failed: 0,
      other: 0,
    },
    {
      start: new Date(anchor - hour).toISOString(),
      end: new Date(anchor).toISOString(),
      total: 2,
      succeeded: 1,
      failed: 1,
      other: 0,
    },
    {
      start: new Date(anchor).toISOString(),
      end: new Date(anchor + hour).toISOString(),
      total: 0,
      succeeded: 0,
      failed: 0,
      other: 0,
    },
  ];
  const histogram: ActivityLogHistogramResponse = {
    from: new Date(anchor - 2 * hour).toISOString(),
    to: new Date(anchor + hour).toISOString(),
    bucket_seconds: 3_600,
    source: "raw",
    summary: {
      total_events: 3,
      error_count: 2,
      error_rate: 2 / 3,
      avg_duration_ms: 590,
      max_duration_ms: 1_840,
      p95_duration_ms: 1_840,
    },
    buckets,
  };
  return {
    now,
    failedProvider,
    instagramSuccess,
    mediaRejected,
    failedTrace,
    histogram,
    buckets,
  };
}

function installDefaultHandlers(options: { empty?: boolean } = {}) {
  const data = fixtures();
  server.use(
    http.get("http://localhost:8787/api/auth/get-session", () => {
      authLoaded = true;
      return HttpResponse.json({
        session: {
          expiresAt: "2099-01-01T00:00:00.000Z",
          id: "session-1",
          token: "session-token",
          userId: "auth-user-1",
        },
        user: {
          email: "alpha@example.test",
          emailVerified: true,
          id: "auth-user-1",
          image: null,
          name: "Alpha Creator",
        },
      });
    }),
    http.get("http://localhost:8787/api/v1/users/me", () =>
      HttpResponse.json({
        active_organization: {
          id: "ws-1",
          name: "Acme Studio",
          role: currentRole,
          slug: "acme-studio",
        },
        avatar_url: null,
        created_at: "2026-01-01T00:00:00.000Z",
        display_name: "Alpha Creator",
        email: "alpha@example.test",
        id: "user-1",
        is_installation_owner: false,
        updated_at: "2026-01-01T00:00:00.000Z",
      }),
    ),
    http.get("http://localhost:8787/api/v1/workspaces", () =>
      HttpResponse.json({
        workspaces: [
          {
            created_at: "2026-01-01T00:00:00.000Z",
            id: "ws-1",
            is_personal: false,
            name: "Acme Studio",
            role: currentRole,
            slug: "acme-studio",
            updated_at: "2026-01-01T00:00:00.000Z",
          },
        ],
      }),
    ),
    http.get("http://localhost:8787/api/v1/brand-profiles", () =>
      HttpResponse.json({
        profiles: [
          {
            color: "#1d4ed8",
            created_at: "2026-01-01T00:00:00.000Z",
            deleted_at: null,
            description: null,
            id: PROFILE_ID,
            name: "Acme",
            org_id: "ws-1",
            purge_at: null,
            updated_at: "2026-01-01T00:00:00.000Z",
          },
        ],
      }),
    ),
    http.get("http://localhost:8787/api/v1/platforms", () =>
      HttpResponse.json({
        accounts: [
          {
            brand_profile_id: PROFILE_ID,
            capabilities: { publish: true },
            connection_status: "connected",
            display_name: "Acme Studio",
            id: CHANNEL_ID,
            org_id: "ws-1",
            platform: "tiktok",
            platform_user_id: "tt-1",
            username: "acmestudio",
          },
        ],
      }),
    ),
    http.get("http://localhost:8787/api/v1/logs/histogram", ({ request }) => {
      requests.push(new URL(request.url));
      return HttpResponse.json(
        options.empty
          ? {
              ...data.histogram,
              summary: {
                total_events: 0,
                error_count: 0,
                error_rate: 0,
                avg_duration_ms: 0,
                max_duration_ms: 0,
                p95_duration_ms: null,
              },
              buckets: data.histogram.buckets.map((bucket) => ({
                ...bucket,
                total: 0,
                succeeded: 0,
                failed: 0,
                other: 0,
              })),
            }
          : data.histogram,
      );
    }),
    http.get("http://localhost:8787/api/v1/logs", ({ request }) => {
      const url = new URL(request.url);
      requests.push(url);
      if (options.empty) {
        return HttpResponse.json({
          entries: [],
          next_cursor: null,
          has_more: false,
          newest_cursor: null,
          retention_days: 90,
        });
      }
      const after = url.searchParams.get("after");
      if (after === "newest-1") {
        const liveEntry = makeEntry("log-live", Date.now(), {
          trace_id: "trace-live-0003",
          category: "publishing",
          action: "provider.publish",
          status: "succeeded",
          service: "provider",
          platform: "threads",
          duration_ms: 320,
          summary: "Live tail event",
        });
        return HttpResponse.json({
          entries: [liveEntry],
          next_cursor: null,
          has_more: false,
          newest_cursor: "newest-2",
          retention_days: 90,
        });
      }
      if (url.searchParams.get("cursor") === "cursor-2") {
        return HttpResponse.json({
          entries: [data.mediaRejected],
          next_cursor: null,
          has_more: false,
          newest_cursor: "newest-1",
          retention_days: 90,
        });
      }
      return HttpResponse.json({
        entries: [data.failedProvider, data.instagramSuccess],
        next_cursor: "cursor-2",
        has_more: true,
        newest_cursor: "newest-1",
        retention_days: 90,
      });
    }),
    http.get("http://localhost:8787/api/v1/logs/traces/:traceId", ({ request, params }) => {
      requests.push(new URL(request.url));
      traceRequestHeaders = request.headers;
      if (params.traceId === FAILED_TRACE_ID) return HttpResponse.json(data.failedTrace);
      return HttpResponse.json(
        {
          error: {
            code: "not_found",
            message: "The trace was not found.",
            request_id: "trace-404",
            retryable: false,
            details: [],
          },
        },
        { status: 404 },
      );
    }),
    http.get("http://localhost:8787/api/v1/logs/export", ({ request }) => {
      const url = new URL(request.url);
      requests.push(url);
      const format = url.searchParams.get("format") ?? "ndjson";
      const body =
        format === "csv"
          ? "id,occurred_at,action\nlog-1,2026-01-01,provider.publish\n"
          : JSON.stringify([data.failedProvider]);
      return new HttpResponse(body, {
        status: 200,
        headers: {
          "Content-Type": format === "csv" ? "text/csv; charset=utf-8" : "application/x-ndjson",
          "Content-Disposition": `attachment; filename="medias-logs.${format}"`,
        },
      });
    }),
    http.get("http://localhost:8787/api/v1/api-keys", ({ request }) => {
      requests.push(new URL(request.url));
      return HttpResponse.json({
        items: [
          {
            id: KEY_ID,
            name: "Scheduled report",
            permissions: ["logs:read"],
            effective_permissions: ["logs:read"],
            created_at: new Date().toISOString(),
            expires_at: new Date(Date.now() + 86_400_000).toISOString(),
            revoked_at: null,
            state: "active",
          },
        ],
        has_more: false,
        grantable_permissions: ["logs:read"],
      });
    }),
  );
  return data;
}

async function renderLogs(initialEntry = "/logs") {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  function Screen() {
    return (
      <QueryClientProvider client={queryClient}>
        <I18nProvider>
          <AppAuthProvider>
            <WorkspaceProvider>
              <LogsView />
            </WorkspaceProvider>
          </AppAuthProvider>
        </I18nProvider>
      </QueryClientProvider>
    );
  }
  const rendered = await renderTestRoutes([{ path: "/logs", component: Screen }], [initialEntry]);
  return { ...rendered, queryClient };
}

function locationSearch(router: { state: { location: { searchStr: string } } }) {
  return new URLSearchParams(router.state.location.searchStr);
}

async function openFilters() {
  fireEvent.click(screen.getByRole("button", { name: /^Filter( ?\d+)?$/ }));
  return screen.findByRole("dialog", { name: "Filter" });
}

async function check(dialog: HTMLElement, field: string, option: string) {
  fireEvent.click(within(dialog).getByRole("button", { name: field }));
  const item = await screen.findByRole("menuitemcheckbox", { name: option });
  fireEvent.click(item);
  fireEvent.keyDown(item, { key: "Escape" });
  await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
}

function requestsTo(path: string, prefix = false) {
  const target = `/api/v1${path}`;
  return requests.filter((url) =>
    prefix ? url.pathname.startsWith(`${target}/`) : url.pathname === target,
  );
}

beforeAll(() => {
  server.listen({ onUnhandledFrame: "error" });
});

beforeEach(() => {
  requests.length = 0;
  traceRequestHeaders = null;
  currentRole = "admin";
  authLoaded = false;
  const execCommandSpy = vi.spyOn(document, "execCommand");
  execCommandCalls = () => execCommandSpy.mock.calls.length;
  installDefaultHandlers();
});

afterEach(() => {
  cleanup();
  server.resetHandlers();
  vi.restoreAllMocks();
  window.localStorage.clear();
  document.cookie = "medias-consent=; Path=/; Max-Age=0";
});

afterAll(() => {
  server.close();
});

describe("LogsView", () => {
  it("renders the summary, histogram, dense table, and requests the workspace-wide default view", async () => {
    await renderLogs();

    expect(await screen.findByText("3 events")).toBeInTheDocument();
    expect(screen.getByText("2 errors (66.7%)")).toBeInTheDocument();
    expect(screen.getByText("Avg 590ms")).toBeInTheDocument();
    expect(screen.getByText("p95 1.8s")).toBeInTheDocument();

    expect(await screen.findByRole("button", { name: /provider\.publish/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /POST \/api\/v1\/posts/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sort by time" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: /Status/ })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: /Brand & Channel/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open trace with 4 spans" })).toBeInTheDocument();
    expect(screen.getByText("Showing 2 logs")).toBeInTheDocument();

    const firstList = requestsTo("/logs")[0];
    expect(firstList).toBeDefined();
    expect(firstList.searchParams.get("brand_profile_id")).toBe("all");
    expect(firstList.searchParams.get("limit")).toBe("50");
    expect(firstList.searchParams.get("from")).not.toBeNull();
    expect(firstList.searchParams.get("to")).not.toBeNull();
    const firstHistogram = requestsTo("/logs/histogram")[0];
    expect(firstHistogram.searchParams.get("brand_profile_id")).toBe("all");
    expect(firstHistogram.searchParams.get("buckets")).toBe("48");
  });

  it("gates the logs page for viewers who lack logs:read without calling the API", async () => {
    currentRole = "viewer";
    await renderLogs();
    await waitFor(() => expect(authLoaded).toBe(true));

    expect(await screen.findByText("You do not have permission to view logs")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Ask a workspace admin to grant the logs:read permission for this workspace.",
      ),
    ).toBeInTheDocument();
    expect(requestsTo("/logs")).toHaveLength(0);
    expect(requestsTo("/logs/histogram")).toHaveLength(0);
    expect(requestsTo("/api-keys")).toHaveLength(0);
  });

  it("hides the Audit category and sanitizes audit URLs without audit:read", async () => {
    currentRole = "editor";
    const { router } = await renderLogs("/logs?category=audit,publishing");
    await screen.findByText("3 events");

    const firstList = requestsTo("/logs")[0];
    expect(firstList.searchParams.getAll("category")).toEqual(["publishing"]);

    const dialog = await openFilters();
    fireEvent.click(within(dialog).getByRole("button", { name: "Category" }));
    expect(await screen.findByRole("menuitemcheckbox", { name: "Publishing" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    expect(screen.queryByRole("menuitemcheckbox", { name: "Audit" })).not.toBeInTheDocument();
    await waitFor(() => expect(locationSearch(router).get("category")).toBe("publishing"));
    expect(locationSearch(router).toString()).toBe("category=publishing");
  });

  it("keeps an admin's audit filter while the workspace is still loading", async () => {
    const { router } = await renderLogs("/logs?category=audit");
    expect(screen.queryByText("You do not have permission to view logs")).not.toBeInTheDocument();

    await screen.findByText("3 events");

    expect(locationSearch(router).toString()).toBe("category=audit");
    expect(requestsTo("/logs")[0].searchParams.getAll("category")).toEqual(["audit"]);
  });

  it("removes audit-only filters from the URL for editors", async () => {
    currentRole = "editor";
    const { router } = await renderLogs("/logs?category=audit");
    await screen.findByText("3 events");
    await waitFor(() => expect(locationSearch(router).toString()).toBe(""));
  });

  it("applies tokenized search filters, syncs the URL, and removes them through pills", async () => {
    const { router } = await renderLogs();
    await screen.findByRole("button", { name: /provider\.publish/ });

    const search = screen.getByRole("textbox", { name: "Search logs" });
    fireEvent.change(search, {
      target: { value: "status:failed platform:tiktok route:/api/v1/posts launch" },
    });
    fireEvent.keyDown(search, { key: "Enter" });

    await waitFor(() => expect(locationSearch(router).get("status")).toBe("failed"));
    const searchParams = locationSearch(router);
    expect(searchParams.get("platform")).toBe("tiktok");
    expect(searchParams.get("route")).toBe("/api/v1/posts");
    expect(searchParams.get("q")).toBe("launch");

    expect(await screen.findByText("status:failed")).toBeInTheDocument();
    expect(screen.getByText("platform:tiktok")).toBeInTheDocument();
    expect(screen.getByText("route:/api/v1/posts")).toBeInTheDocument();

    await waitFor(() => {
      const last = required(requestsTo("/logs").at(-1), "list request");
      expect(last.searchParams.get("status")).toBe("failed");
      expect(last.searchParams.getAll("platform")).toEqual(["tiktok"]);
      expect(last.searchParams.get("route")).toBe("/api/v1/posts");
      expect(last.searchParams.get("q")).toBe("launch");
    });

    fireEvent.click(screen.getByRole("button", { name: "Remove filter status:failed" }));
    await waitFor(() => expect(locationSearch(router).get("status")).toBeNull());
    expect(screen.queryByText("status:failed")).not.toBeInTheDocument();
    expect(screen.getByText("platform:tiktok")).toBeInTheDocument();
  });

  it("supports the comprehensive filter popover, active count, and reset", async () => {
    const { router } = await renderLogs();
    await screen.findByRole("button", { name: /provider\.publish/ });

    const dialog = await openFilters();
    fireEvent.click(within(dialog).getByRole("combobox", { name: "All Brand Profiles" }));
    fireEvent.click(await screen.findByRole("option", { name: "Acme" }));
    await check(dialog, "Category", "Publishing");
    await check(dialog, "Status", "Failed");
    fireEvent.click(within(dialog).getByRole("combobox", { name: "Minimum Duration" }));
    fireEvent.click(await screen.findByRole("option", { name: "≥ 500 ms" }));

    await waitFor(() => expect(locationSearch(router).get("brand_profile_id")).toBe(PROFILE_ID));
    const next = locationSearch(router);
    expect(next.get("category")).toBe("publishing");
    expect(next.get("status")).toBe("failed");
    expect(next.get("min_duration_ms")).toBe("500");
    expect(screen.getByText("brand:Acme")).toBeInTheDocument();
    expect(screen.getByText("category:publishing")).toBeInTheDocument();

    await waitFor(() => {
      const last = required(requestsTo("/logs").at(-1), "list request");
      expect(last.searchParams.get("brand_profile_id")).toBe(PROFILE_ID);
      expect(last.searchParams.getAll("category")).toEqual(["publishing"]);
      expect(last.searchParams.get("min_duration_ms")).toBe("500");
    });

    fireEvent.click(within(dialog).getByRole("button", { name: "Reset" }));
    await waitFor(() => expect(locationSearch(router).toString()).toBe(""));
    expect(screen.queryByText("brand:Acme")).not.toBeInTheDocument();
  });

  it("zooms into a chart bucket, shows the custom window pill, and resets zoom", async () => {
    const data = installDefaultHandlers();
    const { router } = await renderLogs();
    await screen.findByText("3 events");

    const points = document.querySelectorAll<HTMLElement>("[data-point]");
    expect(points).toHaveLength(3);
    fireEvent.click(points[0]);

    await waitFor(() => expect(locationSearch(router).get("from")).toBe(data.buckets[0].start));
    expect(locationSearch(router).get("to")).toBe(data.buckets[0].end);
    expect(await screen.findByRole("button", { name: "Reset zoom" })).toBeInTheDocument();

    await waitFor(() => {
      const last = required(requestsTo("/logs").at(-1), "list request");
      expect(last.searchParams.get("from")).toBe(data.buckets[0].start);
      expect(last.searchParams.get("to")).toBe(data.buckets[0].end);
    });

    fireEvent.click(screen.getByRole("button", { name: "Reset zoom" }));
    await waitFor(() => expect(locationSearch(router).get("from")).toBeNull());
    expect(locationSearch(router).get("to")).toBeNull();
    expect(screen.queryByRole("button", { name: "Reset zoom" })).not.toBeInTheDocument();
  });

  it("filters by failed status from the clickable error count and supports sorting", async () => {
    const { router } = await renderLogs();
    await screen.findByText("3 events");

    fireEvent.click(screen.getByRole("button", { name: "Show failed events only" }));
    await waitFor(() => expect(locationSearch(router).get("status")).toBe("failed"));
    expect(screen.getByText("status:failed")).toBeInTheDocument();

    fireEvent.click(await screen.findByRole("button", { name: "Sort by time" }));
    await waitFor(() => expect(locationSearch(router).get("sort")).toBe("occurred_at_asc"));
    fireEvent.click(await screen.findByRole("button", { name: "Sort by duration" }));
    await waitFor(() => expect(locationSearch(router).get("sort")).toBe("duration_desc"));
    expect(screen.getByRole("button", { name: "Live" })).toBeDisabled();
  });

  it("opens a row detail drawer with error callout, copy actions, and lazy trace waterfall", async () => {
    const { router } = await renderLogs();
    await screen.findByRole("button", { name: /provider\.publish/ });

    fireEvent.click(screen.getByRole("button", { name: /provider\.publish/ }));
    const dialog = await screen.findByRole("dialog", { name: /provider\.publish/ });
    expect(within(dialog).getByRole("alert")).toHaveTextContent("provider_upload_timeout");
    expect(within(dialog).getByRole("alert")).toHaveTextContent(
      "TikTok rejected the upload: processing timed out.",
    );
    expect(within(dialog).getByRole("alert")).toHaveTextContent("Retryable: Yes");
    expect(within(dialog).getByText("Acme")).toBeInTheDocument();
    expect(within(dialog).getByText("@acmestudio")).toBeInTheDocument();
    expect(within(dialog).getByText("req-1")).toBeInTheDocument();
    expect(within(dialog).getByRole("link", { name: /48000000-000/ })).toHaveAttribute(
      "href",
      `/posts?editPostId=${POST_ID}`,
    );
    expect(within(dialog).getByText("provider")).toBeInTheDocument();

    expect(requestsTo("/logs/traces", true).length).toBe(0);

    fireEvent.click(within(dialog).getByRole("button", { name: "Copy all details" }));
    await waitFor(() => expect(execCommandCalls()).toBeGreaterThan(0));
    expect(within(dialog).getByRole("button", { name: "Copy all details" })).toHaveTextContent(
      "Copied",
    );
    fireEvent.keyDown(dialog, { key: "j" });
    expect(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Copy all details" }),
    ).not.toHaveTextContent("Copied");
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "k" });

    expect(within(dialog).queryByRole("button", { name: "Copy as cURL" })).not.toBeInTheDocument();
    fireEvent.click(
      required(within(dialog).getAllByRole("button", { name: "Close" }).at(-1), "close button"),
    );
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: /provider\.publish/ })).not.toBeInTheDocument(),
    );

    fireEvent.click(screen.getByRole("button", { name: /POST \/api\/v1\/posts/ }));
    const apiDialog = await screen.findByRole("dialog", { name: /POST \/api\/v1\/posts/ });
    const beforeApiCopy = execCommandCalls();
    fireEvent.click(within(apiDialog).getByRole("button", { name: "Copy as cURL" }));
    await waitFor(() => expect(execCommandCalls()).toBeGreaterThan(beforeApiCopy));
    fireEvent.click(
      required(within(apiDialog).getAllByRole("button", { name: "Close" }).at(-1), "close button"),
    );
    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", { name: /POST \/api\/v1\/posts/ }),
      ).not.toBeInTheDocument(),
    );

    fireEvent.click(screen.getByRole("button", { name: /provider\.publish/ }));
    const reopened = await screen.findByRole("dialog", { name: /provider\.publish/ });
    fireEvent.click(within(reopened).getByRole("tab", { name: /Trace/ }));
    expect(
      await within(reopened).findByRole("list", { name: "Trace waterfall" }),
    ).toBeInTheDocument();
    expect(await screen.findByText(/Trace 9a3f6c2e8b1d/)).toBeInTheDocument();
    expect(requestsTo("/logs/traces", true)).toHaveLength(1);
    expect(requestsTo("/logs/traces", true)[0].pathname).toContain(FAILED_TRACE_ID);
    expect(traceRequestHeaders?.get("X-Brand-Profile-ID")).toBeNull();

    const spans = within(
      within(reopened).getByRole("list", { name: "Trace waterfall" }),
    ).getAllByRole("listitem");
    expect(spans).toHaveLength(4);
    const apiSpan = within(spans[0]).getByRole("button");
    fireEvent.click(apiSpan);
    expect(apiSpan).toHaveAttribute("aria-pressed", "true");
    expect(within(reopened).getByRole("region", { name: "Selected span" })).toHaveTextContent(
      "POST /api/v1/posts/{post_id}/schedule",
    );

    fireEvent.click(within(reopened).getByRole("button", { name: "Filter by Trace ID" }));
    await waitFor(() => expect(locationSearch(router).get("trace_id")).toBe(FAILED_TRACE_ID));
    expect(screen.queryByRole("dialog", { name: /provider\.publish/ })).not.toBeInTheDocument();
  });

  it("opens the trace tab immediately from a trace pill and steps rows with j/k", async () => {
    const { router } = await renderLogs();
    await screen.findByRole("button", { name: /provider\.publish/ });

    fireEvent.click(screen.getByRole("button", { name: "Open trace with 4 spans" }));
    const dialog = await screen.findByRole("dialog", { name: /provider\.publish/ });
    expect(await within(dialog).findByRole("tab", { name: /Trace/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(
      await within(dialog).findByRole("list", { name: "Trace waterfall" }),
    ).toBeInTheDocument();

    fireEvent.keyDown(window, { key: "j" });
    await waitFor(() =>
      expect(screen.getByRole("dialog", { name: /POST \/api\/v1\/posts/ })).toBeInTheDocument(),
    );
    fireEvent.keyDown(window, { key: "k" });
    await waitFor(() =>
      expect(screen.getByRole("dialog", { name: /provider\.publish/ })).toBeInTheDocument(),
    );
    void router;
  });

  it("loads more pages with keyset pagination and shows the footer count", async () => {
    await renderLogs();
    expect(await screen.findByText("Showing 2 logs")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Load more" }));
    expect(await screen.findByText("Rejected WebP image")).toBeInTheDocument();
    expect(screen.getByText("All 3 logs loaded")).toBeInTheDocument();
    const paged = requestsTo("/logs").find((url) => url.searchParams.get("cursor") === "cursor-2");
    expect(paged).toBeDefined();
  });

  it("shows the API modal with placeholder credentials and copies the REST URL", async () => {
    await renderLogs();
    await screen.findByRole("button", { name: /provider\.publish/ });
    fireEvent.click(screen.getByRole("button", { name: "Export logs" }));
    fireEvent.click(await screen.findByRole("button", { name: "Logs API" }));
    const dialog = await screen.findByRole("dialog", { name: "Logs API" });
    expect(dialog).toHaveTextContent("GET /api/v1/logs?");
    expect(dialog).toHaveTextContent("brand_profile_id=all");
    expect(dialog).toHaveTextContent("<YOUR_API_KEY>");
    expect(dialog).toHaveTextContent("<YOUR_WORKSPACE_ID>");
    expect(dialog).not.toHaveTextContent("mlt_key_");

    const beforeUrlCopy = execCommandCalls();
    fireEvent.click(within(dialog).getByRole("button", { name: "Copy REST URL" }));
    await waitFor(() => expect(execCommandCalls()).toBeGreaterThan(beforeUrlCopy));

    fireEvent.click(
      required(within(dialog).getAllByRole("button", { name: "Close" }).at(-1), "close button"),
    );
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Logs API" })).not.toBeInTheDocument(),
    );
  });

  it("exports CSV through the export endpoint and downloads the blob", async () => {
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click");
    await renderLogs();
    await screen.findByRole("button", { name: /provider\.publish/ });

    fireEvent.click(screen.getByRole("button", { name: "Export logs" }));
    fireEvent.click(await screen.findByRole("button", { name: "Export as CSV" }));

    await waitFor(() => expect(requestsTo("/logs/export")).toHaveLength(1));
    const exported = requestsTo("/logs/export")[0];
    expect(exported.searchParams.get("format")).toBe("csv");
    expect(exported.searchParams.get("limit")).toBe("1000");
    expect(exported.searchParams.get("brand_profile_id")).toBe("all");
    await waitFor(() => expect(clickSpy).toHaveBeenCalled());
  });

  it("refreshes both list and histogram on demand", async () => {
    await renderLogs();
    await screen.findByRole("button", { name: /provider\.publish/ });
    const beforeList = requestsTo("/logs").length;
    const beforeHistogram = requestsTo("/logs/histogram").length;

    fireEvent.click(screen.getByRole("button", { name: "Refresh" }));

    await waitFor(() => expect(requestsTo("/logs").length).toBeGreaterThan(beforeList));
    await waitFor(() =>
      expect(requestsTo("/logs/histogram").length).toBeGreaterThan(beforeHistogram),
    );
  });

  it("renders the empty state and resets filters from it", async () => {
    installDefaultHandlers({ empty: true });
    const { router } = await renderLogs("/logs?q=missing");
    expect(await screen.findByText("No logs match these filters")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reset filters" }));
    await waitFor(() => expect(locationSearch(router).toString()).toBe(""));
  });

  it("toggles Live, auto-disables it for duration sorting, and renders paused/empty states safely", async () => {
    await renderLogs();
    await screen.findByRole("button", { name: /provider\.publish/ });
    const live = screen.getByRole("button", { name: "Live" });
    expect(live).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(live);
    expect(screen.getByRole("button", { name: "Live" })).toHaveAttribute("aria-pressed", "true");
    cleanup();

    await renderLogs("/logs?sort=duration_desc");
    await screen.findByRole("button", { name: /provider\.publish/ });
    expect(screen.getByRole("button", { name: "Live" })).toBeDisabled();
  });
});
