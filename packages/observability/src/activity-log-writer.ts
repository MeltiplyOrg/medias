import { Predicate } from "effect";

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
const maxCauseDepth = 5;
const rolledBackStatePattern = /^(?:22|23)[0-9A-Z]{3}$|^40(?:001|P01)$/;
const defaultMaxPending = 256;

type BatchParam = string | number | boolean | null;
export type ActivityLogBatchValues = readonly (readonly BatchParam[])[];
export interface ActivityLogBatchStatement {
  readonly text: string;
  readonly values: ActivityLogBatchValues;
}

const activityLogBatchSql = `
WITH raw_input AS (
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
), input AS (
  SELECT
    r.org_id,
    r.occurred_at,
    r.trace_id,
    r.request_id,
    r.span_id,
    r.parent_span_id,
    r.category,
    r.action,
    r.status,
    r.source,
    r.service,
    r.http_method,
    r.http_status,
    r.route,
    r.platform,
    CASE WHEN brand.id IS NOT NULL THEN r.brand_profile_id ELSE NULL END
      AS brand_profile_id,
    CASE WHEN account.id IS NOT NULL THEN r.platform_account_id ELSE NULL END
      AS platform_account_id,
    CASE WHEN api_key.id IS NOT NULL THEN r.api_key_id ELSE NULL END
      AS api_key_id,
    CASE WHEN actor.id IS NOT NULL THEN r.actor_user_id ELSE NULL END
      AS actor_user_id,
    r.post_id,
    r.distribution_id,
    r.asset_id,
    r.duration_ms,
    r.attempt,
    r.error_code,
    r.error_message,
    r.retryable,
    r.summary,
    r.details
  FROM raw_input AS r
  LEFT JOIN brand_profiles AS brand
    ON brand.id = r.brand_profile_id AND brand.org_id = r.org_id
  LEFT JOIN platform_accounts AS account
    ON account.id = r.platform_account_id AND account.org_id = r.org_id
  LEFT JOIN member_api_keys AS api_key
    ON api_key.id = r.api_key_id AND api_key.org_id = r.org_id
  LEFT JOIN users AS actor
    ON actor.id = r.actor_user_id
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
ORDER BY org_id, bucket_hour, category, status, platform_key, brand_profile_key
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

function buildBatchValues(entries: readonly SanitizedActivityLogEntry[]): ActivityLogBatchValues {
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

function logActivityLogWriteFailure(
  env: ActivityLogEnvironment,
  service: ActivityLogService,
  cause: unknown,
): void {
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

function isProvenRollback(cause: unknown): boolean {
  let current = cause;
  for (let depth = 0; depth < maxCauseDepth; depth += 1) {
    if (Predicate.hasProperty(current, "code") && Predicate.isString(current.code)) {
      if (rolledBackStatePattern.test(current.code)) return true;
    }
    if (!Predicate.hasProperty(current, "cause")) return false;
    current = current.cause;
  }
  return false;
}

/**
 * Best-effort, at-most-once activity log writer. Invalid entries are skipped individually and
 * each sanitized chunk runs in one transaction. A chunk is split into per-row transactions only
 * when its SQLSTATE proves it rolled back; after an ambiguous failure it is dropped rather than
 * written twice. Write failures are logged, not thrown.
 */
export function buildActivityLogBatchStatement(
  entries: readonly ActivityLogInput[],
  defaults: { readonly service?: ActivityLogService } = {},
): ActivityLogBatchStatement {
  const sanitized = entries.map((entry) => sanitizeActivityLogInput(entry, defaults));
  return { text: activityLogBatchSql, values: buildBatchValues(sanitized) };
}

export function createActivityLogWriter(options: ActivityLogWriterOptions): ActivityLogWriter {
  const { env, runTransaction, service } = options;
  const writeRows = (entries: readonly SanitizedActivityLogEntry[]) =>
    runTransaction((client) => client.query(activityLogBatchSql, buildBatchValues(entries)));
  return {
    async writeBatch(entries) {
      if (entries.length === 0) return;
      const sanitized: SanitizedActivityLogEntry[] = [];
      for (const entry of entries) {
        try {
          sanitized.push(sanitizeActivityLogInput(entry, { service }));
        } catch (cause) {
          logActivityLogWriteFailure(env, service, cause);
        }
      }
      for (let start = 0; start < sanitized.length; start += maxWriteBatchSize) {
        const chunk = sanitized.slice(start, start + maxWriteBatchSize);
        try {
          await writeRows(chunk);
        } catch (chunkCause) {
          if (!isProvenRollback(chunkCause)) {
            logActivityLogWriteFailure(env, service, chunkCause);
            continue;
          }
          for (const row of chunk) {
            try {
              await writeRows([row]);
            } catch (cause) {
              logActivityLogWriteFailure(env, service, cause);
            }
          }
        }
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

function logProtectedEviction(): void {
  log(
    "warn",
    {
      environment: "unknown",
      service: "observability",
      trace_id: "activity-logs",
      version: "unknown",
    },
    {
      event: "activity_log_buffer_evicted",
      outcome: "dropped",
      reason: "all_pending_protected",
      retry_class: "none",
    },
  );
}

function enforcePendingCap(pending: ActivityLogInput[], maxPending: number): void {
  while (pending.length > maxPending) {
    const index = findEvictionIndex(pending);
    if (index >= 0) {
      pending.splice(index, 1);
    } else {
      pending.shift();
      logProtectedEviction();
    }
  }
}

/**
 * Bounded micro-batch buffer. `pending.length` never exceeds `maxPending`: non-protected
 * `api_request` entries are evicted first, then any non-protected entry, and only when every
 * queued entry is protected does the oldest protected entry get evicted with a warning.
 * Entries are restored to the front of the queue (within the same cap) when the writer rejects.
 */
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
        if (index >= 0) {
          pending.splice(index, 1);
        } else if (!isProtectedEntry(entry)) {
          return;
        } else {
          pending.shift();
          logProtectedEviction();
        }
      }
      pending.push(entry);
    },
    async flush() {
      while (pending.length > 0) {
        const batch = pending;
        pending = [];
        try {
          await writer.writeBatch(batch);
        } catch (cause) {
          const restored = [...batch, ...pending];
          enforcePendingCap(restored, maxPending);
          pending = restored;
          throw cause;
        }
      }
    },
  };
}
