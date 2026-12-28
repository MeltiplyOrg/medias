import { Schema } from "effect";

import { previewObjectSchema, type PreviewResponse } from "@/preview/contract-types";
import type { ActivityLogEntry } from "@/types";
import { createLogsFixtures, type LogsFixtures } from "./logs-fixtures";
import { buildLogsExportResponse, type LogsExportResponse } from "./logs-preview-export";
import {
  buildHistogramPayload,
  filterVisibleEntries,
  iso,
  newestToken,
  parseClampedInt,
  parseNewestToken,
  sortEntries,
} from "./logs-preview-query";

function toPreviewBody<T extends object>(value: T): PreviewResponse["body"] {
  return Schema.decodeUnknownSync(previewObjectSchema)(value);
}

interface PreviewContext {
  fixtures: LogsFixtures;
  now: number;
  canReadLogs: boolean;
  canReadAudit: boolean;
}

function applyAfterCursor(
  sorted: ActivityLogEntry[],
  after: { time: number; id: string } | null,
): ActivityLogEntry[] {
  if (!after) return sorted;
  return sorted.filter((entry) => {
    const entryTime = Date.parse(entry.occurred_at);
    return entryTime > after.time || (entryTime === after.time && entry.id > after.id);
  });
}

function listResponse(request: Request, context: PreviewContext): PreviewResponse {
  if (!context.canReadLogs) return { status: 403 };
  const { entries, filters, search } = filterVisibleEntries(
    context.fixtures,
    request,
    context.now,
    context.canReadAudit,
  );
  const sorted = sortEntries(entries, filters.sort);
  const newest = sortEntries(entries, "occurred_at_desc")[0] ?? null;
  const afterRaw = search.get("after");
  const afterFiltered = applyAfterCursor(sorted, parseNewestToken(afterRaw));
  const limit = parseClampedInt(search.get("limit"), 50, 1, 100);
  const cursor = parseClampedInt(search.get("cursor"), 0, 0, Number.MAX_SAFE_INTEGER);
  const page = afterFiltered.slice(cursor, cursor + limit);
  const hasMore = cursor + limit < afterFiltered.length;
  return {
    status: 200,
    body: toPreviewBody({
      entries: page,
      next_cursor: hasMore ? String(cursor + limit) : null,
      has_more: hasMore,
      newest_cursor: newest ? newestToken(newest) : afterRaw,
      retention_days: 90,
    }),
  };
}

function histogramResponse(request: Request, context: PreviewContext): PreviewResponse {
  if (!context.canReadLogs) return { status: 403 };
  const { entries, filters, search, window } = filterVisibleEntries(
    context.fixtures,
    request,
    context.now,
    context.canReadAudit,
  );
  const bucketCount = parseClampedInt(search.get("buckets"), 48, 12, 96);
  return {
    status: 200,
    body: toPreviewBody(buildHistogramPayload(entries, filters, window, bucketCount)),
  };
}

function visibleTraceSpans(
  allSpans: ActivityLogEntry[] | undefined,
  canReadAudit: boolean,
): ActivityLogEntry[] {
  if (!allSpans) return [];
  return allSpans
    .filter((span) => canReadAudit || span.category !== "audit")
    .map((span) => ({ ...span }));
}

function traceStatus(spans: ActivityLogEntry[]): string {
  if (spans.some((span) => span.status === "failed")) return "failed";
  if (spans.some((span) => span.status === "retrying")) return "retrying";
  if (spans.some((span) => span.status === "running")) return "running";
  return "succeeded";
}

function traceResponse(traceId: string, context: PreviewContext): PreviewResponse {
  if (!context.canReadLogs) return { status: 403 };
  const spans = visibleTraceSpans(context.fixtures.traces.get(traceId), context.canReadAudit);
  const ordered = sortEntries(spans, "occurred_at_asc");
  const firstSpan = ordered[0];
  if (!firstSpan) return { status: 404 };
  const startedAt = Date.parse(firstSpan.occurred_at);
  const finishedAt = Math.max(
    ...ordered.map((span) => Date.parse(span.occurred_at) + (span.duration_ms ?? 0)),
  );
  for (const span of ordered) span.trace_span_count = ordered.length;
  return {
    status: 200,
    body: toPreviewBody({
      trace_id: traceId,
      started_at: firstSpan.occurred_at,
      finished_at: iso(finishedAt),
      total_duration_ms: Math.max(0, Math.round(finishedAt - startedAt)),
      span_count: ordered.length,
      status: traceStatus(ordered),
      truncated: false,
      spans: ordered,
    }),
  };
}

export type LogsPreviewService = {
  canReadLogs: boolean;
  canReadAudit: boolean;
  fixtures: LogsFixtures;
  listResponse: (request: Request) => PreviewResponse;
  histogramResponse: (request: Request) => PreviewResponse;
  traceResponse: (traceId: string) => PreviewResponse;
  exportResponse: (request: Request) => LogsExportResponse;
};

export function createLogsPreviewService(
  now: number,
  scenario: string | undefined,
): LogsPreviewService {
  const fixtures = createLogsFixtures(now);
  const canReadLogs = scenario !== "viewer";
  const context: PreviewContext = {
    fixtures,
    now,
    canReadLogs,
    canReadAudit: scenario !== "editor" && scenario !== "viewer",
  };
  return {
    canReadLogs,
    canReadAudit: context.canReadAudit,
    fixtures,
    listResponse: (request) => listResponse(request, context),
    histogramResponse: (request) => histogramResponse(request, context),
    traceResponse: (traceId) => traceResponse(traceId, context),
    exportResponse: (request) =>
      buildLogsExportResponse({
        fixtures,
        request,
        now,
        scenario,
        canReadAudit: context.canReadAudit,
        canReadLogs,
      }),
  };
}
