import type { DatabaseError } from "@medias/domain";
import { Effect } from "effect";

import type { ResolvedActor } from "../actor-types";
import type { Database } from "../bindings";
import { withTenantTransactionEffect } from "../database";
import {
  addAfterPredicate,
  addClause,
  addCursorPredicate,
  addRawFilters,
  addRawTimeRange,
  addRollupFilters,
  createWhere,
  orderByClause,
  parameter,
  RAW_SELECT,
  TAIL_ORDER,
} from "./filters";
import type {
  ActivityLogRow,
  BucketAggregateRow,
  HistogramGrid,
  LogsFilters,
  LogsKeysetCursor,
  LogsTailCursor,
  LogsSort,
  RawSummaryRow,
  SqlParameter,
  WhereState,
} from "./types";

const TAIL_SETTLE_SECONDS = 10;

interface ActivityRowsOptions {
  readonly sort: LogsSort;
  readonly fetchLimit: number;
  readonly cursor?: LogsKeysetCursor;
  readonly after?: LogsTailCursor;
}

function activityRowsQuery(
  actor: ResolvedActor,
  filters: LogsFilters,
  options: ActivityRowsOptions,
  orderBy: string,
) {
  const where = createWhere();
  addRawFilters(where, filters, actor.workspace.id);
  addRawTimeRange(where, filters.from, filters.to);
  addAfterPredicate(where, options.after);
  addCursorPredicate(where, options.sort, options.cursor);
  const sql = `SELECT ${RAW_SELECT}
    FROM activity_logs l
    WHERE ${where.clauses.join(" AND ")}
    ORDER BY ${orderBy}
    LIMIT ${parameter(where, options.fetchLimit)}::int`;
  return { sql, values: where.values };
}

export function fetchActivityRows(
  actor: ResolvedActor,
  filters: LogsFilters,
  options: ActivityRowsOptions,
): Effect.Effect<ActivityLogRow[], DatabaseError, Database> {
  const { sql, values } = activityRowsQuery(actor, filters, options, orderByClause(options.sort));
  return withTenantTransactionEffect(actor.claims, (client) =>
    client.query<ActivityLogRow>(sql, values).pipe(Effect.map((result) => result.rows)),
  );
}

export function fetchActivityPage(
  actor: ResolvedActor,
  filters: LogsFilters,
  options: ActivityRowsOptions,
): Effect.Effect<
  { readonly rows: ActivityLogRow[]; readonly settledAtRaw: string },
  DatabaseError,
  Database
> {
  const orderBy = options.after === undefined ? orderByClause(options.sort) : TAIL_ORDER;
  const { sql, values } = activityRowsQuery(actor, filters, options, orderBy);
  return withTenantTransactionEffect(actor.claims, (client) =>
    Effect.gen(function* () {
      const settled = yield* client.query<{ settled_at_raw: string }>(
        `SELECT to_char(
           (clock_timestamp() - make_interval(secs => $1::int)) AT TIME ZONE 'UTC',
           'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'
         ) AS settled_at_raw`,
        [TAIL_SETTLE_SECONDS],
      );
      const result = yield* client.query<ActivityLogRow>(sql, values);
      return { rows: result.rows, settledAtRaw: settled.rows[0]?.settled_at_raw ?? "" };
    }),
  );
}

function rawBucketIndexExpression(where: WhereState, grid: HistogramGrid): string {
  const gridStart = parameter(where, new Date(grid.gridStartMs));
  const bucketSeconds = parameter(where, grid.bucketSeconds);
  return `floor(extract(epoch from (l.occurred_at - ${gridStart}::timestamptz)) / ${bucketSeconds}::double precision)::int`;
}

function rawBucketSelect(groupExpression: string): string {
  return `
    ${groupExpression} AS bucket_index,
    count(*)::int AS total,
    count(*) FILTER (WHERE l.status = 'succeeded')::int AS succeeded,
    count(*) FILTER (WHERE l.status = 'failed')::int AS failed,
    count(*) FILTER (WHERE l.status NOT IN ('succeeded', 'failed'))::int AS other,
    count(*) FILTER (WHERE l.status = 'failed')::int AS error_count,
    coalesce(sum(l.duration_ms), 0)::bigint AS duration_sum_ms,
    count(l.duration_ms)::int AS duration_count,
    max(l.duration_ms)::int AS max_duration_ms
  `;
}

export function queryRawBuckets(
  actor: ResolvedActor,
  filters: LogsFilters,
  grid: HistogramGrid,
  ranges: readonly { readonly fromMs: number; readonly toMs: number }[],
): Effect.Effect<BucketAggregateRow[], DatabaseError, Database> {
  const where = createWhere();
  addRawFilters(where, filters, actor.workspace.id);
  const rangeClauses = ranges.map((range) => {
    const from = parameter(where, new Date(range.fromMs));
    const to = parameter(where, new Date(range.toMs));
    return `(l.occurred_at >= ${from}::timestamptz AND l.occurred_at < ${to}::timestamptz)`;
  });
  if (rangeClauses.length > 0) addClause(where, `(${rangeClauses.join(" OR ")})`);
  const groupExpression = rawBucketIndexExpression(where, grid);
  const sql = `SELECT ${rawBucketSelect(groupExpression)}
    FROM activity_logs l
    WHERE ${where.clauses.join(" AND ")}
    GROUP BY 1`;
  return withTenantTransactionEffect(actor.claims, (client) =>
    client.query<BucketAggregateRow>(sql, where.values).pipe(Effect.map((result) => result.rows)),
  );
}

function emptySummaryRow(): RawSummaryRow {
  return {
    duration_count: 0,
    duration_sum_ms: 0,
    error_count: 0,
    max_duration_ms: null,
    p95_duration_ms: null,
    total_events: 0,
  };
}

interface RawHistogramSqlRow extends Record<string, unknown> {
  bucket_index: number | null;
  total: number | null;
  succeeded: number | null;
  failed: number | null;
  other: number | null;
  bucket_error_count: number | null;
  duration_sum_ms: number | string | null;
  duration_count: number | null;
  max_duration_ms: number | null;
  summary_total_events: number;
  summary_error_count: number;
  summary_duration_sum_ms: number | string | null;
  summary_duration_count: number;
  summary_max_duration_ms: number | null;
  summary_p95_duration_ms: number | string | null;
}

function rawHistogramSql(where: WhereState, grid: HistogramGrid): string {
  const groupExpression = rawBucketIndexExpression(where, grid);
  return `WITH filtered AS (
    SELECT l.status, l.duration_ms, ${groupExpression} AS bucket_index
    FROM activity_logs l
    WHERE ${where.clauses.join(" AND ")}
  ),
  bucket_rows AS (
    SELECT bucket_index,
      count(*)::int AS total,
      count(*) FILTER (WHERE status = 'succeeded')::int AS succeeded,
      count(*) FILTER (WHERE status = 'failed')::int AS failed,
      count(*) FILTER (WHERE status NOT IN ('succeeded', 'failed'))::int AS other,
      count(*) FILTER (WHERE status = 'failed')::int AS bucket_error_count,
      coalesce(sum(duration_ms), 0)::bigint AS duration_sum_ms,
      count(duration_ms)::int AS duration_count,
      max(duration_ms)::int AS max_duration_ms
    FROM filtered
    GROUP BY bucket_index
  ),
  summary AS (
    SELECT
      count(*)::int AS summary_total_events,
      count(*) FILTER (WHERE status = 'failed')::int AS summary_error_count,
      coalesce(sum(duration_ms), 0)::bigint AS summary_duration_sum_ms,
      count(duration_ms)::int AS summary_duration_count,
      max(duration_ms)::int AS summary_max_duration_ms,
      percentile_cont(0.95) WITHIN GROUP (ORDER BY duration_ms) AS summary_p95_duration_ms
    FROM filtered
  )
  SELECT
    b.bucket_index, b.total, b.succeeded, b.failed, b.other, b.bucket_error_count,
    b.duration_sum_ms, b.duration_count, b.max_duration_ms,
    s.summary_total_events, s.summary_error_count, s.summary_duration_sum_ms,
    s.summary_duration_count, s.summary_max_duration_ms, s.summary_p95_duration_ms
  FROM summary s
  LEFT JOIN bucket_rows b ON true`;
}

interface RawHistogramResult {
  readonly buckets: BucketAggregateRow[];
  readonly summary: RawSummaryRow;
}

interface RawHistogramQuery {
  readonly sql: string;
  readonly values: readonly SqlParameter[];
}

function rawHistogramResult(rows: readonly RawHistogramSqlRow[]): RawHistogramResult {
  const first = rows[0];
  const summary: RawSummaryRow =
    first === undefined
      ? emptySummaryRow()
      : {
          duration_count: first.summary_duration_count,
          duration_sum_ms: first.summary_duration_sum_ms,
          error_count: first.summary_error_count,
          max_duration_ms: first.summary_max_duration_ms,
          p95_duration_ms: first.summary_p95_duration_ms,
          total_events: first.summary_total_events,
        };
  const buckets: BucketAggregateRow[] = rows.flatMap((row) =>
    row.bucket_index === null
      ? []
      : [
          {
            bucket_index: row.bucket_index,
            duration_count: Number(row.duration_count ?? 0),
            duration_sum_ms: row.duration_sum_ms,
            error_count: Number(row.bucket_error_count ?? 0),
            failed: Number(row.failed ?? 0),
            max_duration_ms: row.max_duration_ms,
            other: Number(row.other ?? 0),
            succeeded: Number(row.succeeded ?? 0),
            total: Number(row.total ?? 0),
          },
        ],
  );
  return { buckets, summary };
}

export function buildRawHistogramQuery(
  filters: LogsFilters,
  organizationId: string,
  grid: HistogramGrid,
): RawHistogramQuery {
  const where = createWhere();
  addRawFilters(where, filters, organizationId);
  addRawTimeRange(where, filters.from, filters.to);
  return { sql: rawHistogramSql(where, grid), values: where.values };
}

export function queryRawHistogram(
  actor: ResolvedActor,
  filters: LogsFilters,
  grid: HistogramGrid,
): Effect.Effect<RawHistogramResult, DatabaseError, Database> {
  const { sql, values } = buildRawHistogramQuery(filters, actor.workspace.id, grid);
  return withTenantTransactionEffect(actor.claims, (client) =>
    client
      .query<RawHistogramSqlRow>(sql, values)
      .pipe(Effect.map((result) => rawHistogramResult(result.rows))),
  );
}

export function queryRollupBuckets(
  actor: ResolvedActor,
  filters: LogsFilters,
  grid: HistogramGrid,
  fullFromMs: number,
  fullToMs: number,
): Effect.Effect<BucketAggregateRow[], DatabaseError, Database> {
  const where = createWhere();
  addRollupFilters(where, filters, actor.workspace.id);
  const fullFrom = parameter(where, new Date(fullFromMs));
  const fullTo = parameter(where, new Date(fullToMs));
  addClause(
    where,
    `r.bucket_hour >= ${fullFrom}::timestamptz AND r.bucket_hour < ${fullTo}::timestamptz`,
  );
  const gridStart = parameter(where, new Date(grid.gridStartMs));
  const bucketSeconds = parameter(where, grid.bucketSeconds);
  const groupExpression = `floor(extract(epoch from (r.bucket_hour - ${gridStart}::timestamptz)) / ${bucketSeconds}::double precision)::int`;
  const sql = `SELECT
    ${groupExpression} AS bucket_index,
    coalesce(sum(r.event_count), 0)::int AS total,
    coalesce(sum(CASE WHEN r.status = 'succeeded' THEN r.event_count ELSE 0 END), 0)::int AS succeeded,
    coalesce(sum(CASE WHEN r.status = 'failed' THEN r.event_count ELSE 0 END), 0)::int AS failed,
    coalesce(sum(CASE WHEN r.status NOT IN ('succeeded', 'failed') THEN r.event_count ELSE 0 END), 0)::int AS other,
    coalesce(sum(r.error_count), 0)::int AS error_count,
    coalesce(sum(r.duration_sum_ms), 0)::bigint AS duration_sum_ms,
    coalesce(sum(r.duration_count), 0)::int AS duration_count,
    max(r.duration_max_ms)::int AS max_duration_ms
    FROM activity_log_rollups_hourly r
    WHERE ${where.clauses.join(" AND ")}
    GROUP BY 1`;
  return withTenantTransactionEffect(actor.claims, (client) =>
    client.query<BucketAggregateRow>(sql, where.values).pipe(Effect.map((result) => result.rows)),
  );
}
