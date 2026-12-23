import { Schema } from "effect";
import { describe, expect, it } from "vite-plus/test";

import type { ActivityLogEntry } from "@/types";
import {
  activeLogFilterCount,
  applyLogFiltersToSearchParams,
  buildActivityLogExportQuery,
  buildActivityLogHistogramQuery,
  buildActivityLogQuery,
  buildEntryCurlCommand,
  buildLogsCurlCommand,
  buildLogsRequestUrl,
  defaultLogFilters,
  formatLogDuration,
  formatLogTimestamp,
  hasAnyLogFilter,
  logEntryCopyJson,
  logEntryStatusPresentation,
  logFiltersToSearchParams,
  parseLogFilters,
  parseLogSearchInput,
  queryString,
  resolveLogTimeWindow,
  sanitizeLogEntryForCopy,
  type LogFilters,
} from "./log-filters";

const PROFILE_ID = "123e4567-e89b-42d3-a456-426614174000";
const CHANNEL_ID = "223e4567-e89b-42d3-a456-426614174000";
const KEY_ID = "323e4567-e89b-42d3-a456-426614174000";
const TRACE_ID = "9a3f6c2e8b1d4f7aa5c0e2d9b7f43160";
const NOW = Date.parse("2026-01-08T00:00:00.000Z");

function configuredFilters(overrides: Partial<LogFilters> = {}): LogFilters {
  return {
    ...defaultLogFilters(),
    brandProfileId: PROFILE_ID,
    platformAccountId: CHANNEL_ID,
    platforms: ["tiktok", "instagram"],
    categories: ["publishing", "media"],
    statuses: ["failed", "retrying"],
    httpStatus: "4xx",
    route: "/api/v1/posts",
    action: "posts.create",
    apiKeyId: KEY_ID,
    sources: ["api_key", "web"],
    errorCode: "provider_error",
    minDurationMs: 500,
    traceId: TRACE_ID,
    ...overrides,
  };
}

function logEntry(overrides: Partial<ActivityLogEntry> = {}): ActivityLogEntry {
  return {
    id: "00000000-0000-4000-8000-000000000001",
    occurred_at: "2026-01-02T03:04:05.000Z",
    trace_id: TRACE_ID,
    request_id: "req-1",
    span_id: "span-1",
    parent_span_id: null,
    category: "api_request",
    action: "posts.create",
    status: "succeeded",
    source: "api_key",
    service: "api",
    http_method: "POST",
    http_status: 201,
    route: "/api/v1/posts",
    platform: "tiktok",
    brand_profile: { id: PROFILE_ID, name: "Acme", color: "#1d4ed8" },
    channel: {
      id: CHANNEL_ID,
      display_name: "Acme Studio",
      username: "acmestudio",
      platform: "tiktok",
    },
    api_key: { id: KEY_ID, name: "Scheduled report" },
    actor: {
      id: "423e4567-e89b-42d3-a456-426614174000",
      email: "a@example.test",
      display_name: "Ada",
    },
    post_id: null,
    distribution_id: null,
    asset_id: null,
    duration_ms: 86,
    attempt: 1,
    error_code: null,
    error_message: null,
    retryable: null,
    summary: "Created post",
    details: {},
    trace_span_count: 1,
    ...overrides,
  };
}

describe("parseLogFilters", () => {
  it("returns clean defaults for an empty query", () => {
    expect(parseLogFilters(new URLSearchParams())).toEqual(defaultLogFilters());
  });

  it("normalizes valid values and drops invalid or unsafe values", () => {
    const params = new URLSearchParams({
      q: "  launch  ",
      range: "30d",
      from: "2026-01-01T00:00:00Z",
      to: "2026-01-02T00:00:00Z",
      brand_profile_id: PROFILE_ID,
      platform_account_id: "not-a-uuid",
      platform: "tiktok,instagram,myspace",
      category: "publishing,audit,media,unknown",
      status: "failed,retrying,nope",
      http_status: "4xx",
      route: "/api/v1/posts",
      action: "posts.create",
      api_key_id: KEY_ID,
      source: "api_key,web",
      error_code: "provider_error",
      min_duration_ms: "500",
      trace_id: TRACE_ID,
      sort: "occurred_at_asc",
    });
    expect(parseLogFilters(params, { canReadAudit: false })).toEqual({
      q: "launch",
      range: "30d",
      from: "2026-01-01T00:00:00.000Z",
      to: "2026-01-02T00:00:00.000Z",
      brandProfileId: PROFILE_ID,
      platformAccountId: null,
      platforms: ["tiktok", "instagram"],
      categories: ["publishing", "media"],
      statuses: ["failed", "retrying"],
      httpStatus: "4xx",
      route: "/api/v1/posts",
      action: "posts.create",
      apiKeyId: KEY_ID,
      sources: ["api_key", "web"],
      errorCode: "provider_error",
      minDurationMs: 500,
      traceId: TRACE_ID,
      sort: "occurred_at_asc",
    });
  });

  it("keeps the audit category only when the actor has audit:read", () => {
    const params = new URLSearchParams({ category: "audit,publishing" });
    expect(parseLogFilters(params, { canReadAudit: true }).categories).toEqual([
      "audit",
      "publishing",
    ]);
    expect(parseLogFilters(params, { canReadAudit: false }).categories).toEqual(["publishing"]);
  });

  it("accepts repeated query values from API requests", () => {
    const params = new URLSearchParams();
    params.append("platform", "tiktok");
    params.append("platform", "instagram");
    params.append("status", "failed");
    params.append("status", "retrying");
    expect(parseLogFilters(params).platforms).toEqual(["tiktok", "instagram"]);
    expect(parseLogFilters(params).statuses).toEqual(["failed", "retrying"]);
  });

  it("rejects invalid zoom windows, statuses, and durations", () => {
    const tooWide = parseLogFilters(
      new URLSearchParams({
        from: "2025-01-01T00:00:00Z",
        to: "2026-01-08T00:00:00Z",
      }),
    );
    expect(tooWide.from).toBeNull();
    expect(tooWide.to).toBeNull();

    const reversed = parseLogFilters(
      new URLSearchParams({
        from: "2026-01-02T00:00:00Z",
        to: "2026-01-01T00:00:00Z",
      }),
    );
    expect(reversed.from).toBeNull();
    expect(reversed.to).toBeNull();

    const invalid = parseLogFilters(
      new URLSearchParams({
        http_status: "999",
        min_duration_ms: "-1",
        trace_id: "short",
        sort: "bogus",
        brand_profile_id: "all",
      }),
    );
    expect(invalid.httpStatus).toBeNull();
    expect(invalid.minDurationMs).toBeNull();
    expect(invalid.traceId).toBeNull();
    expect(invalid.sort).toBe("occurred_at_desc");
    expect(invalid.brandProfileId).toBeNull();
  });
});

describe("filter serialization", () => {
  it("round-trips every active filter through URL query params", () => {
    const filters = configuredFilters({
      q: "launch",
      range: "30d",
      from: "2026-01-01T00:00:00.000Z",
      to: "2026-01-02T00:00:00.000Z",
      sort: "duration_desc",
    });
    const params = logFiltersToSearchParams(filters);
    expect(params.get("platform")).toBe("tiktok,instagram");
    expect(params.get("category")).toBe("publishing,media");
    expect(params.get("status")).toBe("failed,retrying");
    expect(params.get("source")).toBe("api_key,web");
    expect(params.get("min_duration_ms")).toBe("500");
    expect(params.get("sort")).toBe("duration_desc");
    expect(parseLogFilters(params)).toEqual(filters);
  });

  it("omits default values from the URL", () => {
    expect(logFiltersToSearchParams(defaultLogFilters()).toString()).toBe("");
  });

  it("preserves unrelated preview params and removes stale log params", () => {
    const existing = new URLSearchParams(
      "previewScenario=viewer&previewOperation=old&platform=tiktok&bogus=1",
    );
    const params = applyLogFiltersToSearchParams(
      existing,
      configuredFilters({ platforms: ["instagram"] }),
    );
    expect(params.get("previewScenario")).toBe("viewer");
    expect(params.get("previewOperation")).toBe("old");
    expect(params.get("platform")).toBe("instagram");
    expect(params.get("bogus")).toBe("1");
    expect(params.has("brand_profile_id")).toBe(true);
  });
});

describe("filter counts", () => {
  it("counts structured groups and excludes free text and time", () => {
    expect(activeLogFilterCount(defaultLogFilters())).toBe(0);
    const filters = configuredFilters({ q: "hello", range: "30d" });
    expect(activeLogFilterCount(filters)).toBe(13);
    expect(hasAnyLogFilter(defaultLogFilters())).toBe(false);
    expect(hasAnyLogFilter({ ...defaultLogFilters(), q: "hello" })).toBe(true);
  });
});

describe("resolveLogTimeWindow", () => {
  it("computes preset windows from the anchor clock", () => {
    expect(resolveLogTimeWindow(defaultLogFilters(), NOW)).toEqual({
      from: "2026-01-01T00:00:00.000Z",
      to: "2026-01-08T00:00:00.000Z",
      fromMs: NOW - 7 * 86_400_000,
      toMs: NOW,
      zoomed: false,
    });
    expect(resolveLogTimeWindow({ ...defaultLogFilters(), range: "1h" }, NOW).from).toBe(
      "2026-01-07T23:00:00.000Z",
    );
  });

  it("uses an explicit zoomed window when present", () => {
    const zoomed = resolveLogTimeWindow(
      {
        ...defaultLogFilters(),
        from: "2026-01-02T10:00:00.000Z",
        to: "2026-01-02T11:00:00.000Z",
      },
      NOW,
    );
    expect(zoomed).toEqual({
      from: "2026-01-02T10:00:00.000Z",
      to: "2026-01-02T11:00:00.000Z",
      fromMs: Date.parse("2026-01-02T10:00:00.000Z"),
      toMs: Date.parse("2026-01-02T11:00:00.000Z"),
      zoomed: true,
    });
  });
});

describe("API query builders", () => {
  const window = resolveLogTimeWindow(defaultLogFilters(), NOW);

  it("always sends an explicit brand_profile_id=all for the workspace-wide view", () => {
    const query = buildActivityLogQuery(defaultLogFilters(), window);
    expect(query).toEqual({
      from: "2026-01-01T00:00:00.000Z",
      to: "2026-01-08T00:00:00.000Z",
      brand_profile_id: "all",
      sort: "occurred_at_desc",
      limit: 50,
    });
  });

  it("encodes every filter and supports cursor/after overrides", () => {
    const query = buildActivityLogQuery(configuredFilters({ q: "launch" }), window, {
      cursor: "cursor-2",
      after: "newest-2",
      limit: 25,
      sort: "occurred_at_asc",
    });
    expect(query).toEqual({
      from: "2026-01-01T00:00:00.000Z",
      to: "2026-01-08T00:00:00.000Z",
      brand_profile_id: PROFILE_ID,
      q: "launch",
      platform_account_id: CHANNEL_ID,
      platform: ["tiktok", "instagram"],
      category: ["publishing", "media"],
      status: ["failed", "retrying"],
      http_status: "4xx",
      route: "/api/v1/posts",
      action: "posts.create",
      api_key_id: KEY_ID,
      source: ["api_key", "web"],
      error_code: "provider_error",
      min_duration_ms: 500,
      trace_id: TRACE_ID,
      sort: "occurred_at_asc",
      limit: 25,
      cursor: "cursor-2",
      after: "newest-2",
    });
  });

  it("builds histogram and export queries without list-only pagination", () => {
    const filters = configuredFilters({ sort: "duration_desc" });
    const histogram = buildActivityLogHistogramQuery(filters, window, 24);
    expect(histogram).toMatchObject({ buckets: 24, brand_profile_id: PROFILE_ID });
    expect("sort" in histogram).toBe(false);
    expect("limit" in histogram).toBe(false);
    expect("cursor" in histogram).toBe(false);
    expect("after" in histogram).toBe(false);

    const exported = buildActivityLogExportQuery(filters, window, "csv", { limit: 200 });
    expect(exported).toMatchObject({
      format: "csv",
      limit: 200,
      sort: "duration_desc",
      brand_profile_id: PROFILE_ID,
    });
    expect(exported).not.toHaveProperty("after");
  });
});

describe("request helpers", () => {
  it("serializes array query parameters as repeated values", () => {
    expect(
      queryString({
        platform: ["tiktok", "instagram"],
        q: "",
        limit: 50,
        cursor: null,
        sort: undefined,
      }),
    ).toBe("platform=tiktok&platform=instagram&limit=50");
  });

  it("builds a REST URL and cURL command with placeholders, never a token", () => {
    const query = buildActivityLogQuery(
      defaultLogFilters(),
      resolveLogTimeWindow(defaultLogFilters(), NOW),
    );
    const url = buildLogsRequestUrl("https://app.example.test/", "/api/v1/logs", query);
    expect(url).toBe(
      "https://app.example.test/api/v1/logs?from=2026-01-01T00%3A00%3A00.000Z&to=2026-01-08T00%3A00%3A00.000Z&brand_profile_id=all&sort=occurred_at_desc&limit=50",
    );
    const curl = buildLogsCurlCommand(url);
    expect(curl).toContain("Authorization: Bearer <YOUR_API_KEY>");
    expect(curl).toContain("X-Workspace-ID: <YOUR_WORKSPACE_ID>");
    expect(curl).not.toMatch(/mlt_key_|Bearer [A-Za-z0-9]/);
    expect(curl).not.toContain("<YOUR_API_KEY>\n<YOUR_WORKSPACE_ID>");
  });

  it("builds an entry cURL only for API requests", () => {
    expect(buildEntryCurlCommand(logEntry(), "https://app.example.test")).toContain(
      "curl -X 'POST' 'https://app.example.test/api/v1/posts'",
    );
    expect(
      buildEntryCurlCommand(
        logEntry({ category: "publishing", http_method: null, route: null }),
        "https://app.example.test",
      ),
    ).toBeNull();
  });

  it("shell-escapes apostrophes in entry routes and keeps encoded queries quoted", () => {
    const route = "/api/v1/posts'; touch /tmp/pwned; #";
    const curl = buildEntryCurlCommand(logEntry({ route }), "https://app.example.test");
    expect(curl).toContain(
      "curl -X 'POST' 'https://app.example.test/api/v1/posts'\\''; touch /tmp/pwned; #'",
    );
    expect(curl).toContain("'Authorization: Bearer <YOUR_API_KEY>'");
    expect(curl).toContain("'X-Workspace-ID: <YOUR_WORKSPACE_ID>'");

    const modalCurl = buildLogsCurlCommand(
      "https://app.example.test/api/v1/logs?q=%27%3Btouch&sort=occurred_at_desc",
    );
    expect(modalCurl).toContain(
      "'https://app.example.test/api/v1/logs?q=%27%3Btouch&sort=occurred_at_desc'",
    );
    expect(modalCurl).toContain("'Authorization: Bearer <YOUR_API_KEY>'");
  });
});

describe("parseLogSearchInput", () => {
  it("parses inline key:value filters and leaves free text for q", () => {
    const parsed = parseLogSearchInput(
      `status:failed platform:tiktok,instagram category:publishing trace:${TRACE_ID} route:/api/v1/posts action:posts.create error:provider_error http:415 source:api_key launch failure`,
      { canReadAudit: true },
    );
    expect(parsed).toEqual({
      text: "launch failure",
      invalid: [],
      statuses: ["failed"],
      platforms: ["tiktok", "instagram"],
      categories: ["publishing"],
      traceId: TRACE_ID,
      route: "/api/v1/posts",
      action: "posts.create",
      errorCode: "provider_error",
      httpStatus: "415",
      sources: ["api_key"],
    });
  });

  it("rejects audit:read categories without permission and keeps unknown keys as text", () => {
    const parsed = parseLogSearchInput("category:audit foo:bar status:unknown", {
      canReadAudit: false,
    });
    expect(parsed.text).toBe("foo:bar");
    expect(parsed.invalid).toEqual(["category:audit", "status:unknown"]);
    expect(parsed.categories).toBeUndefined();
  });

  it("supports quoted values and named reference tokens", () => {
    const parsed = parseLogSearchInput(
      'brand:"Acme Studio" channel:@alpha.nights key:"Scheduled report" route:"/api/v1/my route"',
    );
    expect(parsed.brand).toBe("Acme Studio");
    expect(parsed.channel).toBe("@alpha.nights");
    expect(parsed.apiKey).toBe("Scheduled report");
    expect(parsed.route).toBe("/api/v1/my route");
    expect(parsed.text).toBe("");
  });

  it("validates each token value", () => {
    const parsed = parseLogSearchInput(
      "status:nope platform:myspace http:9xx trace:short action:bad! error:" + "x".repeat(97),
    );
    expect(parsed.invalid).toHaveLength(6);
    expect(parsed.text).toBe("");
  });
});

describe("formatting and copy safety", () => {
  it.each([
    [17, "17ms"],
    [999, "999ms"],
    [1_700, "1.7s"],
    [2_000, "2s"],
    [61_000, "1m 1s"],
    [119_999, "2m 0s"],
    [119_499, "1m 59s"],
    [null, "—"],
    [undefined, "—"],
  ] as const)("formats %s ms as %s", (value, expected) => {
    expect(formatLogDuration(value)).toBe(expected);
  });

  it("formats timestamps in the workspace timezone", () => {
    expect(formatLogTimestamp("2026-01-02T03:04:05.000Z", "en", "UTC")).toBe("Jan 02 03:04:05");
    expect(formatLogTimestamp("not-a-date", "en", "UTC")).toBe("—");
  });

  it("classifies HTTP codes and semantic statuses for badges and click filters", () => {
    expect(logEntryStatusPresentation(logEntry({ http_status: 415 }))).toEqual({
      kind: "http",
      label: "415",
      tone: "orange",
    });
    expect(logEntryStatusPresentation(logEntry({ http_status: 201 }))).toEqual({
      kind: "http",
      label: "201",
      tone: "green",
    });
    expect(logEntryStatusPresentation(logEntry({ http_status: 302 }))).toEqual({
      kind: "http",
      label: "302",
      tone: "accent",
    });
    expect(logEntryStatusPresentation(logEntry({ http_status: 503 }))).toEqual({
      kind: "http",
      label: "503",
      tone: "red",
    });
    expect(
      logEntryStatusPresentation(
        logEntry({
          category: "publishing",
          status: "failed",
          http_status: null,
          http_method: null,
        }),
      ),
    ).toEqual({ kind: "status", label: "Failed", tone: "red" });
    expect(
      logEntryStatusPresentation(
        logEntry({
          category: "publishing",
          status: "retrying",
          http_status: null,
          http_method: null,
        }),
      ),
    ).toEqual({ kind: "status", label: "Retrying", tone: "orange" });
  });

  it("redacts secret-like keys in copied details without removing entry metadata", () => {
    const entry = logEntry({
      details: {
        access_token: "secret-token",
        nested: { secret: "hidden", keep: 1, authorization: "Bearer x" },
        cookie: "session=abc",
        normal: "visible",
        list: [{ password: "pw", ok: true }],
      },
    });
    const sanitized = sanitizeLogEntryForCopy(entry);
    expect(sanitized.api_key).toEqual(entry.api_key);
    expect(sanitized.details).toEqual({
      access_token: "[redacted]",
      nested: { secret: "[redacted]", keep: 1, authorization: "[redacted]" },
      cookie: "[redacted]",
      normal: "visible",
      list: [{ password: "[redacted]", ok: true }],
    });
    const parsed = Schema.decodeUnknownSync(
      Schema.Struct({ details: Schema.Record(Schema.String, Schema.MutableJson) }),
    )(JSON.parse(logEntryCopyJson(entry)));
    expect(parsed.details.normal).toBe("visible");
    expect(entry.details.access_token).toBe("secret-token");
  });
});
