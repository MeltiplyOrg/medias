import type { DatabaseError } from "@medias/domain";
import { Effect } from "effect";

import type { ResolvedActor } from "../actor-types";
import { CoreApiError } from "../api-errors";
import type { Database } from "../bindings";
import type { ActivityLogListResponse, ActivityLogTraceResponse } from "../contract/logs";
import { withTenantTransactionEffect } from "../database";
import { enrichEntry, loadEnrichment } from "./enrichment";
import { exportLogs } from "./export";
import { addClause, createWhere, parameter, RAW_SELECT } from "./filters";
import { histogramLogs } from "./histogram";
import { encodeCursorForRow, encodeTailCursor } from "./query";
import { fetchActivityPage } from "./queries";
import type { ActivityLogRow, LogsApiService, ResolvedLogsListQuery } from "./types";

const MAX_TRACE_SPANS = 200;

interface TraceTiming {
  readonly startedAt: number;
  readonly finishedAt: number;
}

const FIRST_UUID = "00000000-0000-4000-8000-000000000000";

function nextPageCursor(lastRow: ActivityLogRow, query: ResolvedLogsListQuery): string {
  return query.after === undefined
    ? encodeCursorForRow(lastRow, query.sort)
    : encodeTailCursor({ id: lastRow.id, insertedAtRaw: lastRow.inserted_at_raw });
}

function listLogs(
  actor: ResolvedActor,
  query: ResolvedLogsListQuery,
): Effect.Effect<ActivityLogListResponse, CoreApiError | DatabaseError, Database> {
  return Effect.gen(function* () {
    if (query.after !== undefined && query.cursor !== undefined) {
      return yield* Effect.fail(
        new CoreApiError(400, "invalid_request", "cursor and after cannot be combined."),
      );
    }
    const page = yield* fetchActivityPage(actor, query, {
      ...(query.after === undefined ? {} : { after: query.after }),
      ...(query.cursor === undefined ? {} : { cursor: query.cursor }),
      fetchLimit: query.limit + 1,
      sort: query.sort,
    });
    const hasMore = page.rows.length > query.limit;
    const pageRows = hasMore ? page.rows.slice(0, query.limit) : page.rows;
    const enrichment = yield* loadEnrichment(actor, pageRows, query.auditRead);
    const entries = pageRows.map((row) => enrichEntry(row, enrichment));
    const lastRow = pageRows.at(-1);
    return {
      entries,
      has_more: hasMore,
      newest_cursor: encodeTailCursor({ id: FIRST_UUID, insertedAtRaw: page.settledAtRaw }),
      next_cursor: hasMore && lastRow !== undefined ? nextPageCursor(lastRow, query) : null,
      retention_days: query.retentionDays,
    };
  });
}

function traceStatus(counts: {
  readonly failed: number;
  readonly running: number;
  readonly retrying: number;
}): ActivityLogTraceResponse["status"] {
  if (counts.failed > 0) return "failed";
  if (counts.running > 0) return "running";
  if (counts.retrying > 0) return "retrying";
  return "succeeded";
}

function traceFallbackTiming(rows: readonly ActivityLogRow[]): TraceTiming {
  let startedAt = Number.POSITIVE_INFINITY;
  let finishedAt = Number.NEGATIVE_INFINITY;
  for (const row of rows) {
    const occurredAt = new Date(row.occurred_at).getTime();
    if (occurredAt < startedAt) startedAt = occurredAt;
    if (occurredAt > finishedAt) finishedAt = occurredAt;
  }
  return { finishedAt, startedAt };
}

function traceTiming(rows: readonly ActivityLogRow[]): TraceTiming {
  const first = rows[0];
  if (!first) return { finishedAt: 0, startedAt: 0 };
  if (first.trace_started_at == null || first.trace_finished_at == null) {
    return traceFallbackTiming(rows);
  }
  return {
    finishedAt: new Date(first.trace_finished_at).getTime(),
    startedAt: new Date(first.trace_started_at).getTime(),
  };
}

function traceSql(actor: ResolvedActor, traceId: string, auditRead: boolean) {
  const where = createWhere();
  addClause(where, `l.org_id = ${parameter(where, actor.workspace.id)}::uuid`);
  if (!auditRead) addClause(where, "l.category <> 'audit'");
  addClause(where, `l.trace_id = ${parameter(where, traceId)}::text`);
  const sql = `SELECT ${RAW_SELECT},
      (COUNT(*) OVER ())::int AS trace_total_count,
      (COUNT(*) FILTER (WHERE l.status = 'failed') OVER ())::int AS trace_failed_count,
      (COUNT(*) FILTER (WHERE l.status IN ('running', 'pending')) OVER ())::int AS trace_running_count,
      (COUNT(*) FILTER (WHERE l.status = 'retrying') OVER ())::int AS trace_retrying_count,
      MIN(l.occurred_at) OVER () AS trace_started_at,
      MAX(l.occurred_at) OVER () AS trace_finished_at
    FROM activity_logs l
    WHERE ${where.clauses.join(" AND ")}
    ORDER BY l.occurred_at ASC, l.id ASC
    LIMIT ${MAX_TRACE_SPANS}`;
  return { sql, values: where.values };
}

function traceLogs(
  actor: ResolvedActor,
  traceId: string,
  auditRead: boolean,
): Effect.Effect<ActivityLogTraceResponse, CoreApiError | DatabaseError, Database> {
  return Effect.gen(function* () {
    const { sql, values } = traceSql(actor, traceId, auditRead);
    const fetched = yield* withTenantTransactionEffect(actor.claims, (client) =>
      client.query<ActivityLogRow>(sql, values).pipe(Effect.map((result) => result.rows)),
    );
    if (fetched.length === 0) {
      return yield* Effect.fail(new CoreApiError(404, "not_found", "The trace was not found."));
    }
    const first = fetched[0];
    const totalVisible = Number(first?.trace_total_count ?? fetched.length);
    const rows = fetched.slice(0, MAX_TRACE_SPANS);
    const enrichment = yield* loadEnrichment(actor, rows, auditRead);
    const spans = rows.map((row) => enrichEntry(row, enrichment));
    const timing = traceTiming(rows);
    return {
      finished_at: new Date(timing.finishedAt).toISOString(),
      span_count: spans.length,
      spans,
      started_at: new Date(timing.startedAt).toISOString(),
      status: traceStatus({
        failed: Number(first?.trace_failed_count ?? 0),
        retrying: Number(first?.trace_retrying_count ?? 0),
        running: Number(first?.trace_running_count ?? 0),
      }),
      total_duration_ms: Math.max(0, Math.round(timing.finishedAt - timing.startedAt)),
      trace_id: traceId,
      truncated: totalVisible > MAX_TRACE_SPANS,
    };
  });
}

export const defaultLogsService: LogsApiService = {
  export: exportLogs,
  histogram: histogramLogs,
  list: listLogs,
  trace: traceLogs,
};
