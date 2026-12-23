import { Schema } from "effect";
import { describe, expect, it } from "vite-plus/test";

import type {
  ActivityLogHistogramResponse,
  ActivityLogListResponse,
  ActivityLogTraceResponse,
} from "@/types";
import { createLogsPreviewService } from "./logs-handlers";
import { LOGS_PREVIEW_ENTRY_IDS, LOGS_PREVIEW_TRACE_IDS } from "./logs-fixtures";

const NOW = Date.parse("2026-01-08T12:00:00.000Z");

function request(path: string): Request {
  return new Request(`http://preview.invalid${path}`);
}

function body<T>(response: { status: number; body?: unknown }): T {
  expect(response.status).toBe(200);
  return response.body as T;
}

describe("logs preview fixtures and service", () => {
  it("ships rich realistic fixtures for API, publishing, media, OAuth, and audit events", () => {
    const service = createLogsPreviewService(NOW, "populated");
    const { entries } = service.fixtures;
    expect(entries.length).toBeGreaterThan(25);
    expect(entries.some((entry) => entry.category === "api_request")).toBe(true);
    expect(
      entries.some((entry) => entry.category === "publishing" && entry.status === "failed"),
    ).toBe(true);
    expect(entries.some((entry) => entry.http_status === 415 && entry.category === "media")).toBe(
      true,
    );
    expect(
      entries.some(
        (entry) => entry.category === "channel" && entry.action === "channel.oauth_connected",
      ),
    ).toBe(true);
    expect(entries.some((entry) => entry.category === "audit")).toBe(true);
    expect(entries.some((entry) => entry.status === "retrying")).toBe(true);
    expect(entries.some((entry) => entry.status === "running")).toBe(true);

    const failedTrace = service.fixtures.traces.get(LOGS_PREVIEW_TRACE_IDS.failedTikTok);
    expect(failedTrace).toHaveLength(4);
    expect(failedTrace?.some((span) => span.status === "failed")).toBe(true);
    expect(failedTrace?.some((span) => span.service === "provider")).toBe(true);
    expect(failedTrace?.some((span) => span.service === "automation")).toBe(true);
    expect(failedTrace?.some((span) => span.attempt === 2)).toBe(true);
  });

  it("lists workspace-wide by default with pagination, newest cursor, and filters", () => {
    const service = createLogsPreviewService(NOW, "populated");
    const response = body<ActivityLogListResponse>(
      service.listResponse(
        request(
          "/api/v1/logs?from=2026-01-07T12:00:00.000Z&to=2026-01-08T12:00:00.000Z&brand_profile_id=all&limit=5",
        ),
      ),
    );
    expect(response.entries).toHaveLength(5);
    expect(response.has_more).toBe(true);
    expect(response.next_cursor).toBeTruthy();
    expect(response.newest_cursor).toContain("|");
    expect(response.retention_days).toBe(90);

    const secondPage = body<ActivityLogListResponse>(
      service.listResponse(
        request(
          `/api/v1/logs?from=2026-01-07T12:00:00.000Z&to=2026-01-08T12:00:00.000Z&brand_profile_id=all&limit=5&cursor=${response.next_cursor}`,
        ),
      ),
    );
    expect(secondPage.entries[0]?.id).not.toBe(response.entries[0]?.id);

    const failed = body<ActivityLogListResponse>(
      service.listResponse(request("/api/v1/logs?status=failed&limit=100&brand_profile_id=all")),
    );
    expect(failed.entries.length).toBeGreaterThan(0);
    expect(failed.entries.every((entry) => entry.status === "failed")).toBe(true);

    const repeatedPlatforms = body<ActivityLogListResponse>(
      service.listResponse(
        request("/api/v1/logs?platform=tiktok&platform=instagram&limit=100&brand_profile_id=all"),
      ),
    );
    expect(repeatedPlatforms.entries.length).toBeGreaterThan(0);
    expect(
      repeatedPlatforms.entries.every(
        (entry) => entry.platform === "tiktok" || entry.platform === "instagram",
      ),
    ).toBe(true);

    const search = body<ActivityLogListResponse>(
      service.listResponse(
        request("/api/v1/logs?q=never%20finished%20processing&limit=100&brand_profile_id=all"),
      ),
    );
    expect(
      search.entries.some((entry) => entry.id === LOGS_PREVIEW_ENTRY_IDS.failedTikTokProvider),
    ).toBe(true);

    const slow = body<ActivityLogListResponse>(
      service.listResponse(
        request("/api/v1/logs?min_duration_ms=1500&limit=100&brand_profile_id=all"),
      ),
    );
    expect(slow.entries.length).toBeGreaterThan(0);
    expect(slow.entries.every((entry) => (entry.duration_ms ?? 0) >= 1_500)).toBe(true);
  });

  it("returns trace waterfall spans ordered from start to finish", () => {
    const service = createLogsPreviewService(NOW, "populated");
    const trace = body<ActivityLogTraceResponse>(
      service.traceResponse(LOGS_PREVIEW_TRACE_IDS.failedTikTok),
    );
    expect(trace.trace_id).toBe(LOGS_PREVIEW_TRACE_IDS.failedTikTok);
    expect(trace.span_count).toBe(4);
    expect(trace.status).toBe("failed");
    expect(trace.total_duration_ms).toBeGreaterThan(2_000);
    expect(trace.spans).toHaveLength(4);
    expect(trace.spans.map((span) => span.occurred_at)).toEqual(
      [...trace.spans.map((span) => span.occurred_at)].sort(),
    );
    expect(new Set(trace.spans.map((span) => span.trace_span_count))).toEqual(new Set([4]));
    expect(service.traceResponse("unknown-trace-id")).toEqual({ status: 404 });
  });

  it("aggregates histogram buckets and summary metrics, using rollup for wide windows", () => {
    const service = createLogsPreviewService(NOW, "populated");
    const window = "from=2026-01-07T12:00:00.000Z&to=2026-01-08T12:00:00.000Z";
    const raw = body<ActivityLogHistogramResponse>(
      service.histogramResponse(
        request(`/api/v1/logs/histogram?${window}&brand_profile_id=all&buckets=24`),
      ),
    );
    expect(raw.source).toBe("raw");
    expect(raw.buckets).toHaveLength(24);
    expect(raw.buckets.reduce((sum, bucket) => sum + bucket.total, 0)).toBe(
      raw.summary.total_events,
    );
    expect(raw.summary.total_events).toBeGreaterThan(0);
    expect(raw.summary.p95_duration_ms).not.toBeNull();
    expect(raw.summary.error_count).toBeLessThanOrEqual(raw.summary.total_events);

    const rollup = body<ActivityLogHistogramResponse>(
      service.histogramResponse(
        request(
          "/api/v1/logs/histogram?from=2025-10-10T12:00:00.000Z&to=2026-01-08T12:00:00.000Z&brand_profile_id=all&buckets=48",
        ),
      ),
    );
    expect(rollup.source).toBe("rollup");
    expect(rollup.summary.p95_duration_ms).toBeNull();
  });

  it("exports NDJSON, CSV, and JSON with attachment headers", () => {
    const service = createLogsPreviewService(NOW, "populated");
    const ndjson = service.exportResponse(
      request("/api/v1/logs/export?format=ndjson&limit=10&brand_profile_id=all"),
    );
    expect(ndjson.status).toBe(200);
    expect(ndjson.contentType).toBe("application/x-ndjson");
    const lines = ndjson.body.trim().split("\n");
    expect(lines).toHaveLength(10);
    const firstLine = Schema.decodeUnknownSync(Schema.Struct({ id: Schema.String }))(
      JSON.parse(lines[0] ?? ""),
    );
    expect(firstLine.id.length).toBeGreaterThan(0);

    const csv = service.exportResponse(
      request("/api/v1/logs/export?format=csv&limit=10&brand_profile_id=all"),
    );
    expect(csv.contentType).toContain("text/csv");
    expect(csv.body.split("\n")[0]).toContain("occurred_at");
    expect(csv.body.trimEnd().split("\n")).toHaveLength(11);

    const json = service.exportResponse(
      request("/api/v1/logs/export?format=json&limit=3&brand_profile_id=all"),
    );
    const exportedJson: unknown = JSON.parse(json.body);
    expect(Array.isArray(exportedJson)).toBe(true);
    expect(exportedJson).toHaveLength(3);

    const empty = createLogsPreviewService(NOW, "empty").exportResponse(
      request("/api/v1/logs/export?format=json&brand_profile_id=all"),
    );
    const emptyExported: unknown = JSON.parse(empty.body);
    expect(emptyExported).toEqual([]);
  });

  it("hides audit rows for editors and blocks viewers like the backend", () => {
    const editor = createLogsPreviewService(NOW, "editor");
    expect(editor.canReadAudit).toBe(false);
    const list = body<ActivityLogListResponse>(
      editor.listResponse(request("/api/v1/logs?limit=100&brand_profile_id=all&category=audit")),
    );
    expect(list.entries.some((entry) => entry.category === "audit")).toBe(false);
    expect(editor.traceResponse(LOGS_PREVIEW_TRACE_IDS.audit)).toEqual({ status: 404 });

    const viewer = createLogsPreviewService(NOW, "viewer");
    expect(viewer.listResponse(request("/api/v1/logs?brand_profile_id=all"))).toEqual({
      status: 403,
    });
    expect(
      viewer.histogramResponse(request("/api/v1/logs/histogram?brand_profile_id=all")),
    ).toEqual({
      status: 403,
    });
    expect(viewer.traceResponse(LOGS_PREVIEW_TRACE_IDS.failedTikTok)).toEqual({ status: 403 });
    expect(viewer.exportResponse(request("/api/v1/logs/export")).status).toBe(403);
  });
});
