import type { DatabaseError } from "@medias/domain";
import type { Effect } from "effect";

import type { ResolvedActor } from "../actor-types";
import type { CoreApiError } from "../api-errors";
import type { Database } from "../bindings";
import type {
  ActivityLogEntry,
  ActivityLogHistogramResponse,
  ActivityLogListResponse,
  ActivityLogTraceResponse,
} from "../contract/logs";
import type { exportQuery, histogramQuery, listQuery } from "../contract/logs-query";
import type { z } from "zod";

type ActivityLogListQuery = z.output<typeof listQuery>;
type ActivityLogHistogramQuery = z.output<typeof histogramQuery>;
type ActivityLogExportQuery = z.output<typeof exportQuery>;

export type LogsSort = "occurred_at_desc" | "occurred_at_asc" | "duration_desc";

export interface LogsFilters {
  readonly from: Date;
  readonly to: Date;
  readonly auditRead: boolean;
  readonly retentionDays: number;
  readonly brandProfileId?: string;
  readonly category?: readonly string[];
  readonly exclude_category?: readonly string[];
  readonly status?: readonly string[];
  readonly exclude_status?: readonly string[];
  readonly platform?: readonly string[];
  readonly exclude_platform?: readonly string[];
  readonly platform_account_id?: string;
  readonly api_key_id?: string;
  readonly source?: readonly string[];
  readonly service?: readonly string[];
  readonly http_method?: string;
  readonly http_status?: string;
  readonly route?: string;
  readonly action?: string;
  readonly error_code?: string;
  readonly has_error?: boolean;
  readonly trace_id?: string;
  readonly request_id?: string;
  readonly post_id?: string;
  readonly distribution_id?: string;
  readonly asset_id?: string;
  readonly min_duration_ms?: number;
  readonly q?: string;
}

export type ResolvableLogsQuery = {
  readonly from?: string;
  readonly to?: string;
  readonly days: number;
  readonly brand_profile_id?: string;
  readonly cursor?: string;
  readonly after?: string;
};

export type ResolvedLogsQuery<Query extends ResolvableLogsQuery> = Omit<
  Query,
  "from" | "to" | "brand_profile_id" | "days" | "cursor" | "after"
> & {
  readonly from: Date;
  readonly to: Date;
  readonly brandProfileId?: string;
  readonly auditRead: boolean;
  readonly retentionDays: number;
  readonly cursor?: LogsKeysetCursor;
  readonly after?: LogsTailCursor;
};

export type LogsKeysetCursor =
  | { readonly kind: "position"; readonly occurredAtRaw: string; readonly id: string }
  | {
      readonly kind: "duration";
      readonly occurredAtRaw: string;
      readonly id: string;
      readonly durationMs: number | null;
    };

export interface LogsTailCursor {
  readonly insertedAtRaw: string;
  readonly id: string;
}

export type ResolvedLogsListQuery = ResolvedLogsQuery<ActivityLogListQuery>;
export type ResolvedLogsHistogramQuery = ResolvedLogsQuery<ActivityLogHistogramQuery>;
export type ResolvedLogsExportQuery = ResolvedLogsQuery<ActivityLogExportQuery>;

export type RunLogsEffect = <A, E>(effect: Effect.Effect<A, E, Database>) => Promise<A>;

export interface LogsApiService {
  readonly list: (
    actor: ResolvedActor,
    query: ResolvedLogsListQuery,
  ) => Effect.Effect<ActivityLogListResponse, CoreApiError | DatabaseError, Database>;
  readonly histogram: (
    actor: ResolvedActor,
    query: ResolvedLogsHistogramQuery,
  ) => Effect.Effect<ActivityLogHistogramResponse, CoreApiError | DatabaseError, Database>;
  readonly trace: (
    actor: ResolvedActor,
    traceId: string,
    auditRead: boolean,
  ) => Effect.Effect<ActivityLogTraceResponse, CoreApiError | DatabaseError, Database>;
  readonly export: (
    actor: ResolvedActor,
    query: ResolvedLogsExportQuery,
    run: RunLogsEffect,
  ) => Effect.Effect<Response, CoreApiError | DatabaseError, Database>;
}

export type SqlParameter = string | number | Date | readonly string[] | null;

export interface WhereState {
  readonly clauses: string[];
  readonly values: SqlParameter[];
}

export interface ActivityLogRow extends Record<string, unknown> {
  id: string;
  occurred_at: Date | string;
  occurred_at_raw: string;
  inserted_at_raw: string;
  trace_id: string;
  request_id: string | null;
  span_id: string | null;
  parent_span_id: string | null;
  category: string;
  action: string;
  status: string;
  source: string;
  service: string;
  http_method: string | null;
  http_status: number | null;
  route: string | null;
  platform: string | null;
  brand_profile_id: string | null;
  platform_account_id: string | null;
  api_key_id: string | null;
  actor_user_id: string | null;
  post_id: string | null;
  distribution_id: string | null;
  asset_id: string | null;
  duration_ms: number | null;
  attempt: number;
  error_code: string | null;
  error_message: string | null;
  retryable: boolean | null;
  summary: string | null;
  details: unknown;
  trace_total_count?: number | string | null;
  trace_failed_count?: number | string | null;
  trace_running_count?: number | string | null;
  trace_retrying_count?: number | string | null;
  trace_started_at?: Date | string | null;
  trace_finished_at?: Date | string | null;
}

export interface EnrichmentRow extends Record<string, unknown> {
  brand_profiles: unknown;
  channels: unknown;
  api_keys: unknown;
  actors: unknown;
  trace_counts: unknown;
}

export interface Enrichment {
  readonly brandProfiles: ReadonlyMap<string, NonNullable<ActivityLogEntry["brand_profile"]>>;
  readonly channels: ReadonlyMap<string, NonNullable<ActivityLogEntry["channel"]>>;
  readonly apiKeys: ReadonlyMap<string, NonNullable<ActivityLogEntry["api_key"]>>;
  readonly actors: ReadonlyMap<string, NonNullable<ActivityLogEntry["actor"]>>;
  readonly traceCounts: ReadonlyMap<string, number>;
}

export const EMPTY_ENRICHMENT: Enrichment = {
  actors: new Map(),
  apiKeys: new Map(),
  brandProfiles: new Map(),
  channels: new Map(),
  traceCounts: new Map(),
};

export interface BucketAggregateRow extends Record<string, unknown> {
  bucket_index: number;
  total: number;
  succeeded: number;
  failed: number;
  other: number;
  error_count: number;
  duration_sum_ms: number | string | null;
  duration_count: number;
  max_duration_ms: number | null;
}

export interface RawSummaryRow extends Record<string, unknown> {
  total_events: number;
  error_count: number;
  duration_sum_ms: number | string | null;
  duration_count: number;
  max_duration_ms: number | null;
  p95_duration_ms: number | string | null;
}

export interface HistogramGrid {
  readonly gridStartMs: number;
  readonly bucketSeconds: number;
  readonly count: number;
}

export interface AccumulatedBucket {
  readonly startMs: number;
  readonly endMs: number;
  total: number;
  succeeded: number;
  failed: number;
  other: number;
  errorCount: number;
  durationSum: number;
  durationCount: number;
  maxDuration: number | null;
}

export interface LogsRetentionEnv {
  readonly ACTIVITY_LOG_RETENTION_DAYS?: string;
  readonly ENVIRONMENT?: string;
}

export interface ResolvedTimeWindow {
  readonly from: Date;
  readonly to: Date;
}
