import { z } from "zod";

import { BrandProfileColor } from "./brand-profiles";
import {
  ActivityLogCategory,
  ActivityLogHttpMethod,
  ActivityLogPlatform,
  ActivityLogService,
  ActivityLogSource,
  ActivityLogStatus,
  exportQuery,
  exportQueryComponents,
  histogramQuery,
  histogramQueryComponents,
  listQuery,
  listQueryComponents,
  MULTI_VALUE_FILTERS,
  requestHeaders,
  traceParams,
} from "./logs-query";
import { defineQuery, noInput, type RouteFamily } from "./operation";
import { Platform } from "./platforms";

const ActivityLogBrandProfile = z
  .strictObject({
    id: z.string().meta({ format: "uuid" }),
    name: z.string(),
    color: BrandProfileColor,
  })
  .meta({ id: "ActivityLogBrandProfile" });

const ActivityLogChannel = z
  .strictObject({
    id: z.string().meta({ format: "uuid" }),
    display_name: z.string().nullable(),
    username: z.string().nullable(),
    platform: Platform,
  })
  .meta({ id: "ActivityLogChannel" });

const ActivityLogApiKey = z
  .strictObject({
    id: z.string().meta({ format: "uuid" }),
    name: z.string(),
  })
  .meta({ id: "ActivityLogApiKey" });

const ActivityLogActor = z
  .strictObject({
    id: z.string().meta({ format: "uuid" }),
    email: z.string().meta({ format: "email" }),
    display_name: z.string().nullable(),
  })
  .meta({ id: "ActivityLogActor" });

const ActivityLogEntry = z
  .strictObject({
    id: z.string().meta({ format: "uuid" }),
    occurred_at: z.string().meta({ format: "date-time" }),
    trace_id: z.string(),
    request_id: z.string().nullable(),
    span_id: z.string().nullable(),
    parent_span_id: z.string().nullable(),
    category: ActivityLogCategory,
    action: z.string(),
    status: ActivityLogStatus,
    source: ActivityLogSource,
    service: ActivityLogService,
    http_method: ActivityLogHttpMethod.nullable(),
    http_status: z.int().min(100).max(599).nullable(),
    route: z.string().nullable(),
    platform: ActivityLogPlatform.nullable(),
    brand_profile: ActivityLogBrandProfile.nullable(),
    channel: ActivityLogChannel.nullable(),
    api_key: ActivityLogApiKey.nullable(),
    actor: ActivityLogActor.nullable(),
    post_id: z.string().meta({ format: "uuid" }).nullable(),
    distribution_id: z.string().meta({ format: "uuid" }).nullable(),
    asset_id: z.string().meta({ format: "uuid" }).nullable(),
    duration_ms: z.int().min(0).nullable(),
    attempt: z.int().min(1),
    error_code: z.string().nullable(),
    error_message: z.string().nullable(),
    retryable: z.boolean().nullable(),
    summary: z.string().nullable(),
    details: z.record(z.string(), z.unknown()),
    trace_span_count: z.int().min(0),
  })
  .meta({ id: "ActivityLogEntry" });

const ActivityLogListResponse = z
  .strictObject({
    entries: z.array(ActivityLogEntry),
    next_cursor: z.string().nullable(),
    has_more: z.boolean(),
    newest_cursor: z.string(),
    retention_days: z.int().min(7).max(90),
  })
  .meta({ id: "ActivityLogListResponse" });

const ActivityLogSummary = z
  .strictObject({
    total_events: z.int().min(0),
    error_count: z.int().min(0),
    error_rate: z.number().min(0).max(1),
    avg_duration_ms: z.number().min(0),
    max_duration_ms: z.int().min(0),
    p95_duration_ms: z.number().min(0).nullable(),
  })
  .meta({ id: "ActivityLogSummary" });

const ActivityLogBucket = z
  .strictObject({
    start: z.string().meta({ format: "date-time" }),
    end: z.string().meta({ format: "date-time" }),
    total: z.int().min(0),
    succeeded: z.int().min(0),
    failed: z.int().min(0),
    other: z.int().min(0),
  })
  .meta({ id: "ActivityLogBucket" });

const ActivityLogHistogramResponse = z
  .strictObject({
    from: z.string().meta({ format: "date-time" }),
    to: z.string().meta({ format: "date-time" }),
    bucket_seconds: z.int().min(1),
    source: z.enum(["rollup", "raw"]),
    summary: ActivityLogSummary,
    buckets: z.array(ActivityLogBucket),
  })
  .meta({ id: "ActivityLogHistogramResponse" });

const ActivityLogTraceStatus = z
  .enum(["succeeded", "failed", "running", "retrying"], {
    error: "status is invalid.",
  })
  .meta({ id: "ActivityLogTraceStatus" });

const ActivityLogTraceResponse = z
  .strictObject({
    trace_id: z.string(),
    started_at: z.string().meta({ format: "date-time" }),
    finished_at: z.string().meta({ format: "date-time" }),
    total_duration_ms: z.int().min(0),
    span_count: z.int().min(0),
    status: ActivityLogTraceStatus,
    truncated: z.boolean(),
    spans: z.array(ActivityLogEntry),
  })
  .meta({ id: "ActivityLogTraceResponse" });

export type ActivityLogEntry = z.output<typeof ActivityLogEntry>;
export type ActivityLogListResponse = z.output<typeof ActivityLogListResponse>;
export type ActivityLogHistogramResponse = z.output<typeof ActivityLogHistogramResponse>;
export type ActivityLogTraceResponse = z.output<typeof ActivityLogTraceResponse>;

export const listActivityLogs = defineQuery({
  method: "get",
  path: "/logs",
  operationId: "listActivityLogs",
  summary: "List workspace activity logs with keyset pagination",
  description:
    "Returns enriched Activity Log entries for the active workspace in stable\nkeyset order without deep OFFSET scans. Requires `logs:read`. Audit rows are\nincluded only when the caller also has `audit:read`; other callers never see\n`category=audit` even when explicitly requested. `from` is inclusive, `to`\nis exclusive, and the window cannot exceed 90 days.\nTo tail new entries, pass `newest_cursor` as `after`. Results then come in\ninsertion order, `next_cursor` continues the same tail as `after`, and recent\nentries can be delivered again, so de-duplicate them by `id`.\n",
  params: noInput,
  query: listQuery,
  queryComponents: listQueryComponents,
  multiValueQuery: MULTI_VALUE_FILTERS,
  requestHeaders,
  status: 200,
  success: {
    description: "Activity log entries with enrichment and keyset cursors.",
    schema: ActivityLogListResponse,
  },
  errors: [400, 401, 403],
  noStore: "private",
});

export const getActivityLogHistogram = defineQuery({
  method: "get",
  path: "/logs/histogram",
  operationId: "getActivityLogHistogram",
  summary: "Aggregate activity logs into an adaptive histogram",
  description:
    "Builds time-bucketed counts and duration summaries for the same filters\nas the list endpoint. Long windows with rollup-compatible filters aggregate\nfrom hourly rollups (`source=rollup`); short windows, zoomed sub-hour\nbuckets, or fine-grained filters read raw rows (`source=raw`). p95 duration\nis computed on the raw path and null on the rollup path. Requires `logs:read`\nand hides audit rows without `audit:read`.\n",
  params: noInput,
  query: histogramQuery,
  queryComponents: histogramQueryComponents,
  multiValueQuery: MULTI_VALUE_FILTERS,
  requestHeaders,
  status: 200,
  success: {
    description: "Histogram buckets, summary metrics, and the chosen source.",
    schema: ActivityLogHistogramResponse,
  },
  errors: [400, 401, 403],
  noStore: "private",
});

export const getActivityLogTrace = defineQuery({
  method: "get",
  path: "/logs/traces/{traceId}",
  operationId: "getActivityLogTrace",
  summary: "Read the ordered distributed trace waterfall for a trace id",
  description:
    "Returns up to 200 visible spans for the trace in `occurred_at` order with\nthe same enrichment as the list endpoint. Returns 404 when no visible span\nexists in the active workspace. Requires `logs:read`; audit spans are only\nincluded with `audit:read`.\n",
  params: traceParams,
  query: noInput,
  status: 200,
  success: {
    description: "Ordered trace spans and derived trace status and timing.",
    schema: ActivityLogTraceResponse,
  },
  errors: [400, 401, 403, 404],
  noStore: "private",
});

export const exportActivityLogs = defineQuery({
  method: "get",
  path: "/logs/export",
  operationId: "exportActivityLogs",
  summary: "Stream activity log entries as a bounded download",
  description:
    "Streams filtered entries in keyset chunks as an attachment in `ndjson`\n(default), `csv`, or `json` format. Sets `Content-Disposition: attachment`,\n`Cache-Control: private, no-store`, and protects CSV cells from spreadsheet\nformula prefixes. Requires `logs:read`; export is blocked during operator\nimpersonation and hides audit rows without `audit:read`.\n",
  params: noInput,
  query: exportQuery,
  queryComponents: exportQueryComponents,
  multiValueQuery: MULTI_VALUE_FILTERS,
  requestHeaders,
  responseHeaders: {
    "Cache-Control": { type: "string", const: "private, no-store" },
    "Content-Disposition": { type: "string" },
  },
  status: 200,
  success: {
    description: "Streamed activity log export attachment in the requested format.",
    schema: z.array(ActivityLogEntry),
    content: {
      "application/json": z.array(ActivityLogEntry),
      "application/x-ndjson": ActivityLogEntry,
      "text/csv": z.string(),
    },
  },
  errors: [400, 401, 403],
  noStore: "private",
});

export const logRoutes: RouteFamily = {
  tag: "Logs",
  prefix: "/logs",
  pathParameters: { traceId: "LogsTracePathId" },
  operations: [listActivityLogs, getActivityLogHistogram, getActivityLogTrace, exportActivityLogs],
};
