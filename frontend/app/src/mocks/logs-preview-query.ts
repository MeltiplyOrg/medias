import type { LogFilters } from "@/components/logs/log-filters";
import { parseLogFilters } from "@/components/logs/log-filters";
import type { ActivityLogEntry, ActivityLogBucket } from "@/types";
import type { LogsFixtures } from "./logs-fixtures";

const DAY_MS = 86_400_000;
const MAX_WINDOW_MS = 90 * DAY_MS;

export function iso(ms: number): string {
  return new Date(ms).toISOString();
}

function parseIso(value: string | null): number | null {
  if (!value) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function parseClampedInt(
  value: string | null,
  fallback: number,
  min: number,
  max: number,
): number {
  if (value === null) return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

function resolveWindow(search: URLSearchParams, now: number) {
  const rawTo = parseIso(search.get("to"));
  const rawFrom = parseIso(search.get("from"));
  const days = parseClampedInt(search.get("days"), 7, 1, 90);
  const toMs = rawTo ?? now;
  const fromMs = rawFrom ?? toMs - days * DAY_MS;
  if (fromMs >= toMs) return { fromMs: toMs - 7 * DAY_MS, toMs };
  if (toMs - fromMs > MAX_WINDOW_MS) return { fromMs: toMs - MAX_WINDOW_MS, toMs };
  return { fromMs, toMs };
}

function matchesTime(entry: ActivityLogEntry, window: { fromMs: number; toMs: number }) {
  const occurred = Date.parse(entry.occurred_at);
  return occurred >= window.fromMs && occurred < window.toMs;
}

function matchesAudit(entry: ActivityLogEntry, canReadAudit: boolean) {
  return canReadAudit || entry.category !== "audit";
}

function matchesCategory(entry: ActivityLogEntry, filters: LogFilters) {
  return filters.categories.length === 0 || filters.categories.includes(entry.category);
}

function matchesStatus(entry: ActivityLogEntry, filters: LogFilters) {
  return filters.statuses.length === 0 || filters.statuses.includes(entry.status);
}

function matchesPlatform(entry: ActivityLogEntry, filters: LogFilters) {
  if (filters.platforms.length === 0) return true;
  return entry.platform !== null && filters.platforms.includes(entry.platform);
}

function matchesHttp(entry: ActivityLogEntry, filters: LogFilters) {
  if (!filters.httpStatus) return true;
  if (entry.http_status === null) return false;
  if (filters.httpStatus.endsWith("xx")) {
    return Math.floor(entry.http_status / 100) === Number(filters.httpStatus[0]);
  }
  return entry.http_status === Number(filters.httpStatus);
}

function matchesReferences(entry: ActivityLogEntry, filters: LogFilters) {
  const brandMatches =
    !filters.brandProfileId || entry.brand_profile?.id === filters.brandProfileId;
  const channelMatches =
    !filters.platformAccountId || entry.channel?.id === filters.platformAccountId;
  const keyMatches = !filters.apiKeyId || entry.api_key?.id === filters.apiKeyId;
  return brandMatches && channelMatches && keyMatches;
}

function matchesScope(entry: ActivityLogEntry, filters: LogFilters) {
  const sourceMatches = filters.sources.length === 0 || filters.sources.includes(entry.source);
  const routeMatches = !filters.route || Boolean(entry.route?.startsWith(filters.route));
  const actionMatches = !filters.action || entry.action.startsWith(filters.action);
  const errorMatches = !filters.errorCode || entry.error_code === filters.errorCode;
  const durationMatches =
    filters.minDurationMs === null ||
    (entry.duration_ms !== null && entry.duration_ms >= filters.minDurationMs);
  return (
    matchesReferences(entry, filters) &&
    sourceMatches &&
    routeMatches &&
    actionMatches &&
    errorMatches &&
    durationMatches
  );
}

function matchesSearch(entry: ActivityLogEntry, query: string) {
  if (!query) return true;
  const haystack = [
    entry.action,
    entry.route ?? "",
    entry.summary ?? "",
    entry.error_code ?? "",
    entry.error_message ?? "",
    entry.trace_id,
    entry.request_id ?? "",
  ]
    .join(" ")
    .toLowerCase();
  return haystack.includes(query.toLowerCase());
}

function matchesIdentifiers(entry: ActivityLogEntry, filters: LogFilters, search: URLSearchParams) {
  const traceMatches = !filters.traceId || entry.trace_id === filters.traceId;
  const requestMatches = !search.get("request_id") || entry.request_id === search.get("request_id");
  const postMatches = !search.get("post_id") || entry.post_id === search.get("post_id");
  const distributionMatches =
    !search.get("distribution_id") || entry.distribution_id === search.get("distribution_id");
  const assetMatches = !search.get("asset_id") || entry.asset_id === search.get("asset_id");
  const hasError = search.get("has_error");
  const errorMatches =
    hasError === null ||
    (hasError === "true" ? entry.status === "failed" : entry.status !== "failed");
  return (
    traceMatches &&
    requestMatches &&
    postMatches &&
    distributionMatches &&
    assetMatches &&
    errorMatches
  );
}

export function sortEntries(
  entries: ActivityLogEntry[],
  sort: LogFilters["sort"],
): ActivityLogEntry[] {
  return [...entries].sort((left, right) => {
    if (sort === "duration_desc") {
      const difference = (right.duration_ms ?? -1) - (left.duration_ms ?? -1);
      if (difference !== 0) return difference;
    }
    const timeDifference =
      sort === "occurred_at_asc"
        ? Date.parse(left.occurred_at) - Date.parse(right.occurred_at)
        : Date.parse(right.occurred_at) - Date.parse(left.occurred_at);
    return timeDifference !== 0 ? timeDifference : left.id.localeCompare(right.id);
  });
}

export function newestToken(entry: ActivityLogEntry): string {
  return `${entry.occurred_at}|${entry.id}`;
}

export function parseNewestToken(token: string | null): { time: number; id: string } | null {
  if (!token) return null;
  const separator = token.lastIndexOf("|");
  if (separator <= 0) return null;
  const time = Date.parse(token.slice(0, separator));
  return Number.isFinite(time) ? { time, id: token.slice(separator + 1) } : null;
}

function percentile95(durations: number[]): number | null {
  if (durations.length === 0) return null;
  const sorted = [...durations].sort((left, right) => left - right);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(0.95 * sorted.length) - 1));
  return sorted[index] ?? null;
}

export function filterVisibleEntries(
  fixtures: LogsFixtures,
  request: Request,
  now: number,
  canReadAudit: boolean,
) {
  const url = new URL(request.url);
  const search = url.searchParams;
  const filters = parseLogFilters(search, { canReadAudit });
  const window = resolveWindow(search, now);
  const entries = fixtures.entries.filter(
    (entry) =>
      matchesTime(entry, window) &&
      matchesAudit(entry, canReadAudit) &&
      matchesCategory(entry, filters) &&
      matchesStatus(entry, filters) &&
      matchesPlatform(entry, filters) &&
      matchesHttp(entry, filters) &&
      matchesScope(entry, filters) &&
      matchesIdentifiers(entry, filters, search) &&
      matchesSearch(entry, filters.q),
  );
  return { entries, filters, search, window };
}

function createEmptyBuckets(fromMs: number, toMs: number, count: number) {
  const spanMs = toMs - fromMs;
  return Array.from({ length: count }, (_, index) => ({
    start: iso(fromMs + (spanMs * index) / count),
    end: iso(fromMs + (spanMs * (index + 1)) / count),
    total: 0,
    succeeded: 0,
    failed: 0,
    other: 0,
  }));
}

function addEntryToBucket(
  buckets: ActivityLogBucket[],
  entry: ActivityLogEntry,
  fromMs: number,
  spanMs: number,
) {
  const occurred = Date.parse(entry.occurred_at);
  const index = Math.min(
    buckets.length - 1,
    Math.max(0, Math.floor(((occurred - fromMs) / spanMs) * buckets.length)),
  );
  const bucket = buckets[index];
  if (!bucket) return;
  bucket.total += 1;
  if (entry.status === "failed") bucket.failed += 1;
  else if (entry.status === "succeeded") bucket.succeeded += 1;
  else bucket.other += 1;
}

function isFineGrained(filters: LogFilters): boolean {
  const checks = [
    filters.q !== "",
    filters.platforms.length > 0,
    filters.categories.length > 0,
    filters.statuses.length > 0,
    filters.sources.length > 0,
    filters.httpStatus !== null,
    filters.route !== null,
    filters.action !== null,
    filters.apiKeyId !== null,
    filters.errorCode !== null,
    filters.minDurationMs !== null,
    filters.platformAccountId !== null,
    filters.traceId !== null,
  ];
  return checks.some(Boolean);
}

export function buildHistogramPayload(
  entries: ActivityLogEntry[],
  filters: LogFilters,
  window: { fromMs: number; toMs: number },
  bucketCount: number,
) {
  const spanMs = window.toMs - window.fromMs;
  const buckets = createEmptyBuckets(window.fromMs, window.toMs, bucketCount);
  for (const entry of entries) addEntryToBucket(buckets, entry, window.fromMs, spanMs);
  const durations: number[] = [];
  for (const entry of entries) {
    if (entry.duration_ms !== null) durations.push(entry.duration_ms);
  }
  const errorCount = entries.filter((entry) => entry.status === "failed").length;
  const source = spanMs > 7 * DAY_MS && !isFineGrained(filters) ? "rollup" : "raw";
  return {
    from: iso(window.fromMs),
    to: iso(window.toMs),
    bucket_seconds: Math.max(1, Math.round(spanMs / bucketCount / 1000)),
    source,
    summary: {
      total_events: entries.length,
      error_count: errorCount,
      error_rate: entries.length === 0 ? 0 : errorCount / entries.length,
      avg_duration_ms:
        durations.length === 0
          ? 0
          : durations.reduce((sum, value) => sum + value, 0) / durations.length,
      max_duration_ms: durations.length === 0 ? 0 : Math.max(...durations),
      p95_duration_ms: source === "rollup" ? null : percentile95(durations),
    },
    buckets,
  };
}
