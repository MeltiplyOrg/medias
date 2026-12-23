import type { DatabaseError } from "@medias/domain";
import { Effect } from "effect";

import type { ResolvedActor } from "../actor-types";
import type { Database } from "../bindings";
import type { ActivityLogHistogramResponse } from "../contract/logs";
import { hasFineGrainedFilter } from "./filters";
import { queryRawBuckets, queryRawHistogram, queryRollupBuckets } from "./queries";
import type {
  AccumulatedBucket,
  BucketAggregateRow,
  HistogramGrid,
  RawSummaryRow,
  ResolvedLogsHistogramQuery,
} from "./types";

const HOUR_MS = 60 * 60 * 1_000;

function isLongHistogramGrid(spanMs: number, buckets: number): boolean {
  const spanSeconds = spanMs / 1000;
  return spanSeconds >= 48 * 3600 && spanSeconds / buckets >= 3600;
}

function histogramGrid(fromMs: number, toMs: number, buckets: number): HistogramGrid {
  const spanMs = toMs - fromMs;
  const spanSeconds = spanMs / 1000;
  if (isLongHistogramGrid(spanMs, buckets)) {
    const gridStartMs = Math.floor(fromMs / HOUR_MS) * HOUR_MS;
    let bucketSeconds = Math.ceil(spanSeconds / buckets / 3600) * 3600;
    let count = Math.ceil((toMs - gridStartMs) / (bucketSeconds * 1000));
    while (count > buckets) {
      bucketSeconds += 3600;
      count = Math.ceil((toMs - gridStartMs) / (bucketSeconds * 1000));
    }
    return { bucketSeconds, count, gridStartMs };
  }
  const bucketSeconds = Math.max(1, Math.ceil(spanSeconds / buckets));
  const count = Math.max(1, Math.ceil(spanMs / (bucketSeconds * 1000)));
  return { bucketSeconds, count, gridStartMs: fromMs };
}

function createAccumulatedBuckets(
  grid: HistogramGrid,
  fromMs: number,
  toMs: number,
): AccumulatedBucket[] {
  const buckets: AccumulatedBucket[] = [];
  const bucketMs = grid.bucketSeconds * 1000;
  for (let index = 0; index < grid.count; index += 1) {
    const rawStart = grid.gridStartMs + index * bucketMs;
    const rawEnd = rawStart + bucketMs;
    buckets.push({
      durationCount: 0,
      durationSum: 0,
      endMs: index === grid.count - 1 ? Math.min(rawEnd, toMs) : rawEnd,
      errorCount: 0,
      failed: 0,
      maxDuration: null,
      other: 0,
      startMs: index === 0 ? Math.max(rawStart, fromMs) : rawStart,
      succeeded: 0,
      total: 0,
    });
  }
  return buckets;
}

function applyBucketRow(bucket: AccumulatedBucket, row: BucketAggregateRow): void {
  bucket.total += Number(row.total);
  bucket.succeeded += Number(row.succeeded);
  bucket.failed += Number(row.failed);
  bucket.other += Number(row.other);
  bucket.errorCount += Number(row.error_count);
  bucket.durationSum += Number(row.duration_sum_ms ?? 0);
  bucket.durationCount += Number(row.duration_count);
  if (row.max_duration_ms !== null && row.max_duration_ms !== undefined) {
    const max = Number(row.max_duration_ms);
    if (bucket.maxDuration === null || max > bucket.maxDuration) bucket.maxDuration = max;
  }
}

function applyBucketRows(
  buckets: readonly AccumulatedBucket[],
  rows: readonly BucketAggregateRow[],
) {
  for (const row of rows) {
    const bucket = buckets[row.bucket_index];
    if (bucket) applyBucketRow(bucket, row);
  }
}

function bucketViews(buckets: readonly AccumulatedBucket[]) {
  return buckets.map((bucket) => ({
    end: new Date(bucket.endMs).toISOString(),
    failed: bucket.failed,
    other: bucket.other,
    start: new Date(bucket.startMs).toISOString(),
    succeeded: bucket.succeeded,
    total: bucket.total,
  }));
}

function summarizeBuckets(
  buckets: readonly AccumulatedBucket[],
  p95DurationMs: number | null,
): ActivityLogHistogramResponse["summary"] {
  let totalEvents = 0;
  let errorCount = 0;
  let durationSum = 0;
  let durationCount = 0;
  let maxDuration = 0;
  for (const bucket of buckets) {
    totalEvents += bucket.total;
    errorCount += bucket.errorCount;
    durationSum += bucket.durationSum;
    durationCount += bucket.durationCount;
    if (bucket.maxDuration !== null && bucket.maxDuration > maxDuration) {
      maxDuration = bucket.maxDuration;
    }
  }
  return {
    avg_duration_ms: durationCount > 0 ? durationSum / durationCount : 0,
    error_count: errorCount,
    error_rate: totalEvents > 0 ? errorCount / totalEvents : 0,
    max_duration_ms: maxDuration,
    p95_duration_ms: p95DurationMs,
    total_events: totalEvents,
  };
}

function p95Of(row: RawSummaryRow): number | null {
  if (row.p95_duration_ms === null || row.p95_duration_ms === undefined) return null;
  const value = Number(row.p95_duration_ms);
  return Number.isFinite(value) ? value : null;
}

function rawSummary(row: RawSummaryRow): ActivityLogHistogramResponse["summary"] {
  const durationCount = Number(row.duration_count);
  const totalEvents = Number(row.total_events);
  const errorCount = Number(row.error_count);
  return {
    avg_duration_ms: durationCount > 0 ? Number(row.duration_sum_ms ?? 0) / durationCount : 0,
    error_count: errorCount,
    error_rate: totalEvents > 0 ? errorCount / totalEvents : 0,
    max_duration_ms:
      row.max_duration_ms === null || row.max_duration_ms === undefined
        ? 0
        : Number(row.max_duration_ms),
    p95_duration_ms: p95Of(row),
    total_events: totalEvents,
  };
}

function histogramResponse(
  query: ResolvedLogsHistogramQuery,
  grid: HistogramGrid,
  buckets: readonly AccumulatedBucket[],
  source: "rollup" | "raw",
  summary: ActivityLogHistogramResponse["summary"],
): ActivityLogHistogramResponse {
  return {
    bucket_seconds: grid.bucketSeconds,
    buckets: bucketViews(buckets),
    from: query.from.toISOString(),
    source,
    summary,
    to: query.to.toISOString(),
  };
}

function edgeRanges(
  fromMs: number,
  toMs: number,
  fullFromMs: number,
  fullToMs: number,
): { fromMs: number; toMs: number }[] {
  const ranges: { fromMs: number; toMs: number }[] = [];
  if (fromMs < fullFromMs) {
    const end = Math.min(toMs, fullFromMs);
    if (end > fromMs) ranges.push({ fromMs, toMs: end });
  }
  if (toMs > fullToMs) {
    const start = Math.max(fromMs, fullToMs);
    if (toMs > start) ranges.push({ fromMs: start, toMs });
  }
  return ranges;
}

function rollupHistogram(
  actor: ResolvedActor,
  query: ResolvedLogsHistogramQuery,
  grid: HistogramGrid,
  buckets: AccumulatedBucket[],
): Effect.Effect<ActivityLogHistogramResponse, DatabaseError, Database> {
  return Effect.gen(function* () {
    const fromMs = query.from.getTime();
    const toMs = query.to.getTime();
    const fullFromMs =
      fromMs % HOUR_MS === 0 ? fromMs : Math.floor(fromMs / HOUR_MS) * HOUR_MS + HOUR_MS;
    const fullToMs = toMs % HOUR_MS === 0 ? toMs : Math.floor(toMs / HOUR_MS) * HOUR_MS;
    const rollupRows =
      fullToMs > fullFromMs
        ? yield* queryRollupBuckets(actor, query, grid, fullFromMs, fullToMs)
        : [];
    const edges = edgeRanges(fromMs, toMs, fullFromMs, fullToMs);
    const edgeRows = edges.length > 0 ? yield* queryRawBuckets(actor, query, grid, edges) : [];
    applyBucketRows(buckets, [...rollupRows, ...edgeRows]);
    return histogramResponse(query, grid, buckets, "rollup", summarizeBuckets(buckets, null));
  });
}

function rawHistogram(
  actor: ResolvedActor,
  query: ResolvedLogsHistogramQuery,
  grid: HistogramGrid,
  buckets: AccumulatedBucket[],
): Effect.Effect<ActivityLogHistogramResponse, DatabaseError, Database> {
  return Effect.gen(function* () {
    const result = yield* queryRawHistogram(actor, query, grid);
    applyBucketRows(buckets, result.buckets);
    return histogramResponse(query, grid, buckets, "raw", rawSummary(result.summary));
  });
}

function emptyHistogram(query: ResolvedLogsHistogramQuery): ActivityLogHistogramResponse {
  return {
    bucket_seconds: 1,
    buckets: [],
    from: query.from.toISOString(),
    source: "raw",
    summary: {
      avg_duration_ms: 0,
      error_count: 0,
      error_rate: 0,
      max_duration_ms: 0,
      p95_duration_ms: null,
      total_events: 0,
    },
    to: query.to.toISOString(),
  };
}

export function histogramLogs(
  actor: ResolvedActor,
  query: ResolvedLogsHistogramQuery,
): Effect.Effect<ActivityLogHistogramResponse, DatabaseError, Database> {
  return Effect.gen(function* () {
    const fromMs = query.from.getTime();
    const toMs = query.to.getTime();
    const spanMs = toMs - fromMs;
    if (spanMs <= 0) return emptyHistogram(query);
    const grid = histogramGrid(fromMs, toMs, query.buckets);
    const buckets = createAccumulatedBuckets(grid, fromMs, toMs);
    const useRollup = !hasFineGrainedFilter(query) && isLongHistogramGrid(spanMs, query.buckets);
    if (useRollup) return yield* rollupHistogram(actor, query, grid, buckets);
    return yield* rawHistogram(actor, query, grid, buckets);
  });
}
