import type {
  FlowLedgerClient,
  FlowLedgerEnvironment,
  FlowLedgerTransactionRunner,
} from "./flow-ledger";
import type {
  ActivityLogInput,
  ActivityLogService,
  SanitizedActivityLogEntry,
} from "./activity-logs";
import { sanitizeActivityLogInput } from "./activity-logs";
import { log } from "./log";
import { errorDiagnostic } from "./sanitize";

export type ActivityLogClient = FlowLedgerClient;
export type ActivityLogTransactionRunner = FlowLedgerTransactionRunner;
export type ActivityLogEnvironment = FlowLedgerEnvironment;

export interface ActivityLogWriter {
  writeBatch(entries: readonly ActivityLogInput[]): Promise<void>;
}

export interface ActivityLogWriterOptions {
  readonly env: ActivityLogEnvironment;
  readonly runTransaction: ActivityLogTransactionRunner;
  readonly service: ActivityLogService;
}

export interface ActivityLogBuffer {
  enqueue(entry: ActivityLogInput): void;
  flush(): Promise<void>;
}

export interface ActivityLogBufferOptions {
  readonly writer: ActivityLogWriter;
  readonly maxPending?: number;
}

const maxWriteBatchSize = 100;
const defaultMaxPending = 256;

type BatchParam = string | number | boolean | null;
type BatchValues = readonly (readonly BatchParam[])[];

const activityLogBatchSql = `
WITH input AS (
  SELECT *
  FROM UNNEST(
    $1::uuid[], $2::timestamptz[], $3::text[], $4::text[], $5::text[], $6::text[],
    $7::text[], $8::text[], $9::text[], $10::text[], $11::text[], $12::text[],
    $13::int[], $14::text[], $15::text[], $16::uuid[], $17::uuid[], $18::uuid[],
    $19::uuid[], $20::uuid[], $21::uuid[], $22::uuid[], $23::int[], $24::int[],
    $25::text[], $26::text[], $27::boolean[], $28::text[], $29::text[]
  ) AS t(
    org_id, occurred_at, trace_id, request_id, span_id, parent_span_id,
    category, action, status, source, service, http_method,
    http_status, route, platform, brand_profile_id, platform_account_id, api_key_id,
    actor_user_id, post_id, distribution_id, asset_id, duration_ms, attempt,
    error_code, error_message, retryable, summary, details
  )
), inserted AS (
  INSERT INTO activity_logs (
    org_id, occurred_at, trace_id, request_id, span_id, parent_span_id,
    category, action, status, source, service, http_method,
    http_status, route, platform, brand_profile_id, platform_account_id, api_key_id,
    actor_user_id, post_id, distribution_id, asset_id, duration_ms, attempt,
    error_code, error_message, retryable, summary, details
  )
  SELECT
    org_id, COALESCE(occurred_at, now()), trace_id, request_id, span_id, parent_span_id,
    category, action, status, source, service, http_method,
    http_status::smallint, route, platform, brand_profile_id, platform_account_id, api_key_id,
    actor_user_id, post_id, distribution_id, asset_id, duration_ms, attempt::smallint,
    error_code, error_message, retryable, summary, details::jsonb
  FROM input
  RETURNING
    org_id, occurred_at, category, status, platform, brand_profile_id, duration_ms
), rollups AS (
  SELECT
    org_id,
    (date_trunc('hour', occurred_at AT TIME ZONE 'UTC') AT TIME ZONE 'UTC') AS bucket_hour,
    category,
    status,
    COALESCE(platform, '') AS platform_key,
    COALESCE(brand_profile_id::text, '') AS brand_profile_key,
    COUNT(*)::int AS event_count,
    (COUNT(*) FILTER (WHERE status = 'failed'))::int AS error_count,
    COALESCE(SUM(duration_ms), 0)::bigint AS duration_sum_ms,
    COUNT(duration_ms)::int AS duration_count,
    MAX(duration_ms)::int AS duration_max_ms
  FROM inserted
  GROUP BY
    org_id,
    (date_trunc('hour', occurred_at AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'),
    category,
    status,
    COALESCE(platform, ''),
    COALESCE(brand_profile_id::text, '')
)
INSERT INTO activity_log_rollups_hourly (
  org_id, bucket_hour, category, status, platform_key, brand_profile_key,
  event_count, error_count, duration_sum_ms, duration_count, duration_max_ms
)
SELECT
  org_id, bucket_hour, category, status, platform_key, brand_profile_key,
  event_count, error_count, duration_sum_ms, duration_count, duration_max_ms
FROM rollups
ON CONFLICT (org_id, bucket_hour, category, status, platform_key, brand_profile_key)
DO UPDATE SET
  event_count = activity_log_rollups_hourly.event_count + EXCLUDED.event_count,
  error_count = activity_log_rollups_hourly.error_count + EXCLUDED.error_count,
  duration_sum_ms = activity_log_rollups_hourly.duration_sum_ms + EXCLUDED.duration_sum_ms,
  duration_count = activity_log_rollups_hourly.duration_count + EXCLUDED.duration_count,
  duration_max_ms = GREATEST(
    activity_log_rollups_hourly.duration_max_ms,
    EXCLUDED.duration_max_ms
  )
`;

function column<T extends BatchParam>(
  entries: readonly SanitizedActivityLogEntry[],
  pick: (entry: SanitizedActivityLogEntry) => T,
): T[] {
  return entries.map(pick);
}

function buildBatchValues(entries: readonly SanitizedActivityLogEntry[]): BatchValues {
  return [
    column(entries, (entry) => entry.orgId),
    column(entries, (entry) => entry.occurredAt),
    column(entries, (entry) => entry.traceId),
    column(entries, (entry) => entry.requestId),
    column(entries, (entry) => entry.spanId),
    column(entries, (entry) => entry.parentSpanId),
    column(entries, (entry) => entry.category),
    column(entries, (entry) => entry.action),
    column(entries, (entry) => entry.status),
    column(entries, (entry) => entry.source),
    column(entries, (entry) => entry.service),
    column(entries, (entry) => entry.httpMethod),
    column(entries, (entry) => entry.httpStatus),
    column(entries, (entry) => entry.route),
    column(entries, (entry) => entry.platform),
    column(entries, (entry) => entry.brandProfileId),
    column(entries, (entry) => entry.platformAccountId),
    column(entries, (entry) => entry.apiKeyId),
    column(entries, (entry) => entry.actorUserId),
    column(entries, (entry) => entry.postId),
    column(entries, (entry) => entry.distributionId),
    column(entries, (entry) => entry.assetId),
    column(entries, (entry) => entry.durationMs),
    column(entries, (entry) => entry.attempt),
    column(entries, (entry) => entry.errorCode),
    column(entries, (entry) => entry.errorMessage),
    column(entries, (entry) => entry.retryable),
    column(entries, (entry) => entry.summary),
    column(entries, (entry) => JSON.stringify(entry.details)),
  ];
}

export function createActivityLogWriter(options: ActivityLogWriterOptions): ActivityLogWriter {
  const { env, runTransaction, service } = options;
  return {
    async writeBatch(entries) {
      if (entries.length === 0) return;
      try {
        const sanitized = entries.map((entry) => sanitizeActivityLogInput(entry, { service }));
        for (let start = 0; start < sanitized.length; start += maxWriteBatchSize) {
          const chunk = sanitized.slice(start, start + maxWriteBatchSize);
          await runTransaction((client) =>
            client.query(activityLogBatchSql, buildBatchValues(chunk)),
          );
        }
      } catch (cause) {
        log(
          "error",
          {
            environment: env.ENVIRONMENT ?? "unknown",
            service,
            trace_id: "activity-logs",
            version: env.VERSION ?? "unknown",
          },
          {
            error_code: "activity_log_write_failed",
            event: "activity_log_write_failed",
            outcome: "internal_error",
            retry_class: "none",
            ...errorDiagnostic(cause),
          },
        );
      }
    },
  };
}

function isProtectedEntry(entry: ActivityLogInput): boolean {
  return entry.status === "failed" || entry.category === "publishing";
}

function findEvictionIndex(pending: readonly ActivityLogInput[]): number {
  const apiRequest = pending.findIndex(
    (entry) => !isProtectedEntry(entry) && entry.category === "api_request",
  );
  if (apiRequest >= 0) return apiRequest;
  return pending.findIndex((entry) => !isProtectedEntry(entry));
}

export function createActivityLogBuffer(options: ActivityLogBufferOptions): ActivityLogBuffer {
  const { writer, maxPending = defaultMaxPending } = options;
  if (!Number.isInteger(maxPending) || maxPending < 1) {
    throw new RangeError("activity log buffer maxPending must be a positive integer");
  }
  let pending: ActivityLogInput[] = [];
  return {
    enqueue(entry) {
      if (pending.length >= maxPending) {
        const index = findEvictionIndex(pending);
        if (index >= 0) pending.splice(index, 1);
        else if (!isProtectedEntry(entry)) return;
      }
      pending.push(entry);
    },
    async flush() {
      while (pending.length > 0) {
        const batch = pending;
        pending = [];
        await writer.writeBatch(batch);
      }
    },
  };
}
