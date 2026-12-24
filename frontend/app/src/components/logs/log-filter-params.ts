import type {
  ActivityLogEntry,
  ActivityLogExportFormat,
  ActivityLogExportQueryParams,
  ActivityLogHistogramQueryParams,
  ActivityLogQueryParams,
} from "@/types";
import {
  DEFAULT_LOG_RANGE,
  DEFAULT_LOG_SORT,
  LOG_CATEGORIES,
  LOG_EXPORT_LIMIT,
  LOG_HISTOGRAM_BUCKETS,
  LOG_PAGE_SIZE,
  LOG_PLATFORMS,
  LOG_RANGES,
  LOG_SORTS,
  LOG_SOURCES,
  LOG_STATUSES,
  MAX_LOG_WINDOW_MS,
  type LogFilters,
  type LogRangePreset,
  type LogSort,
  type LogTimeWindow,
  type ParseLogFilterOptions,
} from "./log-filter-types";

const LOG_URL_KEYS = [
  "q",
  "range",
  "from",
  "to",
  "brand_profile_id",
  "platform_account_id",
  "platform",
  "category",
  "status",
  "http_status",
  "route",
  "action",
  "api_key_id",
  "source",
  "error_code",
  "min_duration_ms",
  "trace_id",
  "sort",
] as const;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const HTTP_STATUS_PATTERN = /^(?:[1-5]\d{2}|[2-5]xx)$/;
const TRACE_ID_PATTERN = /^\S{8,128}$/;

export function isLogRangePreset(value: string | null | undefined): value is LogRangePreset {
  return LOG_RANGES.some((range) => range.id === value);
}

function isLogSort(value: string | null | undefined): value is LogSort {
  return LOG_SORTS.some((sort) => sort === value);
}

function isUuid(value: string): boolean {
  return UUID_PATTERN.test(value);
}

function normalizeIso(value: string | null): string | null {
  const trimmed = value?.trim();
  if (!trimmed) return null;
  const parsed = Date.parse(trimmed);
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : null;
}

function textParam(value: string | null, maxLength: number): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed.slice(0, maxLength) : null;
}

function listParam(params: URLSearchParams, name: string): string[] {
  return params.getAll(name);
}

export function commaList<T extends string>(values: readonly string[], allowed: readonly T[]): T[] {
  const allowedSet = new Set<string>(allowed);
  const seen = new Set<string>();
  const result: T[] = [];
  for (const raw of values) {
    for (const part of raw.split(",")) {
      const token = part.trim();
      if (!token || !allowedSet.has(token) || seen.has(token)) continue;
      const matched = allowed.find((value) => value === token);
      if (!matched) continue;
      seen.add(matched);
      result.push(matched);
    }
  }
  return result;
}

function parseUuidOrNull(value: string | null): string | null {
  const trimmed = value?.trim();
  return trimmed && isUuid(trimmed) ? trimmed : null;
}

export function isTraceId(value: string): boolean {
  if (!TRACE_ID_PATTERN.test(value)) return false;
  for (const character of value) {
    const code = character.codePointAt(0) ?? 0;
    if (code <= 0x1f || code === 0x7f) return false;
  }
  return true;
}

function parseTimeParams(params: URLSearchParams) {
  const rangeValue = params.get("range");
  const range = isLogRangePreset(rangeValue) ? rangeValue : DEFAULT_LOG_RANGE;
  const rawFrom = normalizeIso(params.get("from"));
  const rawTo = normalizeIso(params.get("to"));
  if (rawFrom === null || rawTo === null) return { range, from: null, to: null };
  const span = Date.parse(rawTo) - Date.parse(rawFrom);
  if (span <= 0 || span > MAX_LOG_WINDOW_MS) return { range, from: null, to: null };
  return { range, from: rawFrom, to: rawTo };
}

function parseListFilters(params: URLSearchParams, canReadAudit: boolean) {
  return {
    platforms: commaList(listParam(params, "platform"), LOG_PLATFORMS),
    categories: commaList(listParam(params, "category"), LOG_CATEGORIES).filter(
      (category) => canReadAudit || category !== "audit",
    ),
    statuses: commaList(listParam(params, "status"), LOG_STATUSES),
    sources: commaList(listParam(params, "source"), LOG_SOURCES),
  };
}

function parseHttpStatus(params: URLSearchParams): string | null {
  const raw = params.get("http_status")?.trim();
  return raw && HTTP_STATUS_PATTERN.test(raw) ? raw : null;
}

function parseTraceId(params: URLSearchParams): string | null {
  const raw = params.get("trace_id")?.trim();
  return raw && isTraceId(raw) ? raw : null;
}

function parseMinDuration(params: URLSearchParams): number | null {
  const raw = params.get("min_duration_ms")?.trim();
  if (!raw || !/^\d+$/.test(raw)) return null;
  const parsed = Number(raw);
  return parsed >= 0 && parsed <= 2_147_483_647 ? parsed : null;
}

function parseScalarFilters(params: URLSearchParams) {
  const brandRaw = params.get("brand_profile_id")?.trim();
  const sortRaw = params.get("sort");
  return {
    q: textParam(params.get("q"), 100) ?? "",
    brandProfileId: brandRaw && brandRaw !== "all" && isUuid(brandRaw) ? brandRaw : null,
    platformAccountId: parseUuidOrNull(params.get("platform_account_id")),
    apiKeyId: parseUuidOrNull(params.get("api_key_id")),
    httpStatus: parseHttpStatus(params),
    route: textParam(params.get("route"), 160),
    action: textParam(params.get("action"), 100),
    errorCode: textParam(params.get("error_code"), 96),
    minDurationMs: parseMinDuration(params),
    traceId: parseTraceId(params),
    sort: isLogSort(sortRaw) ? sortRaw : DEFAULT_LOG_SORT,
  };
}

export function parseLogFilters(
  params: URLSearchParams,
  options: ParseLogFilterOptions = {},
): LogFilters {
  const canReadAudit = options.canReadAudit !== false;
  return {
    ...parseScalarFilters(params),
    ...parseListFilters(params, canReadAudit),
    ...parseTimeParams(params),
  };
}

function logFilterEntries(filters: LogFilters): [string, string][] {
  const entries: [string, string][] = [];
  const push = (key: string, value: string | number | null | undefined) => {
    if (value !== null && value !== undefined && value !== "") entries.push([key, String(value)]);
  };
  push("q", filters.q);
  if (filters.range !== DEFAULT_LOG_RANGE) push("range", filters.range);
  if (filters.from && filters.to) {
    push("from", filters.from);
    push("to", filters.to);
  }
  push("brand_profile_id", filters.brandProfileId);
  push("platform_account_id", filters.platformAccountId);
  if (filters.platforms.length > 0) push("platform", filters.platforms.join(","));
  if (filters.categories.length > 0) push("category", filters.categories.join(","));
  if (filters.statuses.length > 0) push("status", filters.statuses.join(","));
  push("http_status", filters.httpStatus);
  push("route", filters.route);
  push("action", filters.action);
  push("api_key_id", filters.apiKeyId);
  if (filters.sources.length > 0) push("source", filters.sources.join(","));
  push("error_code", filters.errorCode);
  push("min_duration_ms", filters.minDurationMs);
  push("trace_id", filters.traceId);
  if (filters.sort !== DEFAULT_LOG_SORT) push("sort", filters.sort);
  return entries;
}

export function logFiltersToSearchParams(filters: LogFilters): URLSearchParams {
  const params = new URLSearchParams();
  for (const [key, value] of logFilterEntries(filters)) params.set(key, value);
  return params;
}

export function applyLogFiltersToSearchParams(
  existing: URLSearchParams,
  filters: LogFilters,
): URLSearchParams {
  const params = new URLSearchParams(existing);
  for (const key of LOG_URL_KEYS) params.delete(key);
  for (const [key, value] of logFilterEntries(filters)) params.set(key, value);
  return params;
}

export function activeLogFilterCount(filters: LogFilters): number {
  return [
    filters.brandProfileId !== null,
    filters.platformAccountId !== null,
    filters.platforms.length > 0,
    filters.categories.length > 0,
    filters.statuses.length > 0,
    filters.httpStatus !== null,
    filters.route !== null,
    filters.action !== null,
    filters.apiKeyId !== null,
    filters.sources.length > 0,
    filters.errorCode !== null,
    filters.minDurationMs !== null,
    filters.traceId !== null,
  ].filter(Boolean).length;
}

export function hasAnyLogFilter(filters: LogFilters): boolean {
  return (
    filters.q.length > 0 ||
    activeLogFilterCount(filters) > 0 ||
    (filters.from !== null && filters.to !== null)
  );
}

export function resolveLogTimeWindow(filters: LogFilters, nowMs: number): LogTimeWindow {
  if (filters.from && filters.to) {
    const fromMs = Date.parse(filters.from);
    const toMs = Date.parse(filters.to);
    if (Number.isFinite(fromMs) && Number.isFinite(toMs) && fromMs < toMs) {
      return { from: filters.from, to: filters.to, fromMs, toMs, zoomed: true };
    }
  }
  const preset = LOG_RANGES.find((range) => range.id === filters.range) ?? LOG_RANGES[4];
  const fromMs = nowMs - preset.ms;
  return {
    from: new Date(fromMs).toISOString(),
    to: new Date(nowMs).toISOString(),
    fromMs,
    toMs: nowMs,
    zoomed: false,
  };
}

function filterQueryFields(filters: LogFilters, window: LogTimeWindow) {
  return {
    from: window.from,
    to: window.to,
    brand_profile_id: filters.brandProfileId ?? "all",
    ...(filters.q ? { q: filters.q } : {}),
    ...(filters.platformAccountId ? { platform_account_id: filters.platformAccountId } : {}),
    ...(filters.platforms.length > 0 ? { platform: [...filters.platforms] } : {}),
    ...(filters.categories.length > 0 ? { category: [...filters.categories] } : {}),
    ...(filters.statuses.length > 0 ? { status: [...filters.statuses] } : {}),
    ...(filters.httpStatus ? { http_status: filters.httpStatus } : {}),
    ...(filters.route ? { route: filters.route } : {}),
    ...(filters.action ? { action: filters.action } : {}),
    ...(filters.apiKeyId ? { api_key_id: filters.apiKeyId } : {}),
    ...(filters.sources.length > 0 ? { source: [...filters.sources] } : {}),
    ...(filters.errorCode ? { error_code: filters.errorCode } : {}),
    ...(filters.minDurationMs !== null ? { min_duration_ms: filters.minDurationMs } : {}),
    ...(filters.traceId ? { trace_id: filters.traceId } : {}),
  };
}

export function buildActivityLogQuery(
  filters: LogFilters,
  window: LogTimeWindow,
  options: {
    cursor?: string | null;
    after?: string | null;
    limit?: number;
    sort?: LogSort;
  } = {},
): ActivityLogQueryParams {
  return {
    ...filterQueryFields(filters, window),
    sort: options.sort ?? filters.sort,
    limit: options.limit ?? LOG_PAGE_SIZE,
    ...(options.cursor ? { cursor: options.cursor } : {}),
    ...(options.after ? { after: options.after } : {}),
  };
}

export function buildActivityLogHistogramQuery(
  filters: LogFilters,
  window: LogTimeWindow,
  buckets = LOG_HISTOGRAM_BUCKETS,
): ActivityLogHistogramQueryParams {
  return { ...filterQueryFields(filters, window), buckets };
}

export function buildActivityLogExportQuery(
  filters: LogFilters,
  window: LogTimeWindow,
  format: ActivityLogExportFormat,
  options: { limit?: number } = {},
): ActivityLogExportQueryParams {
  return {
    ...filterQueryFields(filters, window),
    sort: filters.sort,
    format,
    limit: options.limit ?? LOG_EXPORT_LIMIT,
  };
}

export function queryString(query: object): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === "") continue;
    if (Array.isArray(value)) {
      for (const item of value) {
        if (item !== undefined && item !== null && item !== "") params.append(key, String(item));
      }
      continue;
    }
    params.set(key, String(value));
  }
  return params.toString();
}

export function buildLogsRequestUrl(origin: string, path: string, query: object): string {
  const search = queryString(query);
  const base = origin.replace(/\/+$/, "");
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return `${base}${normalizedPath}${search ? `?${search}` : ""}`;
}

function shellQuote(value: string): string {
  return `'${value.replaceAll("'", "'\\''")}'`;
}

export function buildLogsCurlCommand(url: string): string {
  return [
    `curl -X ${shellQuote("GET")} ${shellQuote(url)}`,
    `  -H ${shellQuote("Authorization: Bearer <YOUR_API_KEY>")}`,
    `  -H ${shellQuote("X-Workspace-ID: <YOUR_WORKSPACE_ID>")}`,
  ].join(" \\\n");
}

export function buildEntryCurlCommand(entry: ActivityLogEntry, origin: string): string | null {
  if (entry.category !== "api_request" || !entry.http_method || !entry.route) return null;
  const base = origin.replace(/\/+$/, "");
  const route = entry.route.startsWith("/") ? entry.route : `/${entry.route}`;
  return buildLogsCurlCommand(`${base}${route}`).replace(
    `curl -X ${shellQuote("GET")}`,
    `curl -X ${shellQuote(entry.http_method)}`,
  );
}
