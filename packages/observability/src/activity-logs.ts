import { isSensitiveDiagnosticKey, sanitizeErrorText } from "./sanitize";

export const ACTIVITY_LOG_CATEGORIES = [
  "api_request",
  "publishing",
  "media",
  "channel",
  "inbox",
  "analytics",
  "queue",
  "notification",
  "audit",
] as const;
export type ActivityLogCategory = (typeof ACTIVITY_LOG_CATEGORIES)[number];

export const ACTIVITY_LOG_STATUSES = [
  "succeeded",
  "failed",
  "running",
  "pending",
  "skipped",
  "retrying",
  "cancelled",
] as const;
export type ActivityLogStatus = (typeof ACTIVITY_LOG_STATUSES)[number];

export const ACTIVITY_LOG_SOURCES = ["web", "api_key", "automation", "webhook", "system"] as const;
export type ActivityLogSource = (typeof ACTIVITY_LOG_SOURCES)[number];

export const ACTIVITY_LOG_SERVICES = [
  "api",
  "automation",
  "workflow",
  "provider",
  "state",
] as const;
export type ActivityLogService = (typeof ACTIVITY_LOG_SERVICES)[number];

export const ACTIVITY_LOG_HTTP_METHODS = [
  "GET",
  "HEAD",
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
  "OPTIONS",
] as const;
export type ActivityLogHttpMethod = (typeof ACTIVITY_LOG_HTTP_METHODS)[number];

export type ActivityLogPlatform = "facebook" | "instagram" | "threads" | "tiktok" | "youtube";

export type ActivityLogDetailValue =
  | string
  | number
  | boolean
  | null
  | readonly ActivityLogDetailValue[]
  | ActivityLogDetails;

export interface ActivityLogDetails {
  readonly [key: string]: ActivityLogDetailValue | undefined;
}

export interface ActivityLogInput {
  orgId: string;
  occurredAt?: string | Date | null;
  traceId: string;
  requestId?: string | null;
  spanId?: string | null;
  parentSpanId?: string | null;
  category: ActivityLogCategory;
  action: string;
  status: ActivityLogStatus;
  source: ActivityLogSource;
  service?: ActivityLogService;
  httpMethod?: ActivityLogHttpMethod | null;
  httpStatus?: number | null;
  route?: string | null;
  platform?: ActivityLogPlatform | null;
  brandProfileId?: string | null;
  platformAccountId?: string | null;
  apiKeyId?: string | null;
  actorUserId?: string | null;
  postId?: string | null;
  distributionId?: string | null;
  assetId?: string | null;
  durationMs?: number | null;
  attempt?: number | null;
  errorCode?: string | null;
  errorMessage?: string | null;
  retryable?: boolean | null;
  summary?: string | null;
  details?: ActivityLogDetails;
}

export interface SanitizedActivityLogEntry {
  readonly orgId: string;
  readonly occurredAt: string | null;
  readonly traceId: string;
  readonly requestId: string | null;
  readonly spanId: string | null;
  readonly parentSpanId: string | null;
  readonly category: ActivityLogCategory;
  readonly action: string;
  readonly status: ActivityLogStatus;
  readonly source: ActivityLogSource;
  readonly service: ActivityLogService;
  readonly httpMethod: ActivityLogHttpMethod | null;
  readonly httpStatus: number | null;
  readonly route: string | null;
  readonly platform: ActivityLogPlatform | null;
  readonly brandProfileId: string | null;
  readonly platformAccountId: string | null;
  readonly apiKeyId: string | null;
  readonly actorUserId: string | null;
  readonly postId: string | null;
  readonly distributionId: string | null;
  readonly assetId: string | null;
  readonly durationMs: number | null;
  readonly attempt: number;
  readonly errorCode: string | null;
  readonly errorMessage: string | null;
  readonly retryable: boolean | null;
  readonly summary: string | null;
  readonly details: ActivityLogDetails;
}

const categorySet: ReadonlySet<string> = new Set(ACTIVITY_LOG_CATEGORIES);
const statusSet: ReadonlySet<string> = new Set(ACTIVITY_LOG_STATUSES);
const sourceSet: ReadonlySet<string> = new Set(ACTIVITY_LOG_SOURCES);
const serviceSet: ReadonlySet<string> = new Set(ACTIVITY_LOG_SERVICES);
const httpMethodSet: ReadonlySet<string> = new Set(ACTIVITY_LOG_HTTP_METHODS);
const controlPattern = /[\u0000-\u001f\u007f-\u009f]/g;
const nulPattern = /\u0000/g;
const traceNoisePattern = /[\s\u0000-\u001f\u007f-\u009f]/g;
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const maxDetailDepth = 6;
const maxDetailEntries = 50;
const maxDetailString = 2_048;
const maxDetailsBytes = 2_048;
const detailMarkers = {
  circular: "[Circular]",
  truncated: "[Truncated]",
  redacted: "[REDACTED]",
  markerKey: "…",
  detailsTruncated: "details truncated",
  keysTruncated: "additional keys truncated",
} as const;
const textEncoder = new TextEncoder();

function truncate(value: string, max: number): string {
  if (value.length <= max) return value;
  if (max <= 1) return value.slice(0, max);
  return `${value.slice(0, max - 1)}…`;
}

function cleanText(value: string, max: number): string {
  const withoutControls = value.replace(controlPattern, " ");
  const redacted = sanitizeErrorText(withoutControls, max);
  return truncate(redacted.replace(controlPattern, " ").trim(), max).trim();
}

function optionalText(value: string | null | undefined, max: number): string | null {
  if (value === null || value === undefined) return null;
  const cleaned = cleanText(value, max);
  return cleaned === "" ? null : cleaned;
}

function requireEnum<T extends string>(value: T, allowed: ReadonlySet<string>, field: string): T {
  if (!allowed.has(value)) throw new TypeError(`invalid activity log ${field}`);
  return value;
}

function optionalEnum<T extends string>(
  value: T | null | undefined,
  allowed: ReadonlySet<string>,
  field: string,
): T | null {
  if (value === null || value === undefined) return null;
  return requireEnum(value, allowed, field);
}

function requireUuid(value: string): string {
  if (!uuidPattern.test(value)) throw new TypeError("invalid activity log org id");
  return value;
}

function optionalUuid(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  return uuidPattern.test(value) ? value : null;
}

function isActivityLogPlatform(value: string): value is ActivityLogPlatform {
  switch (value) {
    case "facebook":
    case "instagram":
    case "threads":
    case "tiktok":
    case "youtube":
      return true;
    default:
      return false;
  }
}

function normalizePlatform(
  value: ActivityLogPlatform | null | undefined,
): ActivityLogPlatform | null {
  if (value === null || value === undefined) return null;
  if (!isActivityLogPlatform(value)) throw new TypeError("invalid activity log platform");
  return value;
}

function normalizeOccurredAt(value: string | Date | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}

function normalizeInteger(
  value: number | null | undefined,
  minimum: number,
  maximum: number,
  fallback: number | null,
): number | null {
  if (value === null || value === undefined || !Number.isFinite(value)) return fallback;
  return Math.min(maximum, Math.max(minimum, Math.trunc(value)));
}

function normalizeHttpStatus(value: number | null | undefined): number | null {
  if (value === null || value === undefined || !Number.isFinite(value)) return null;
  const status = Math.trunc(value);
  return status >= 100 && status <= 599 ? status : null;
}

function normalizeTraceId(value: string): string {
  const cleaned = value.replace(traceNoisePattern, "");
  if (cleaned.length >= 8) return truncate(cleaned, 128);
  return truncate(cleaned.padEnd(8, "0"), 128);
}

function isDetailString(value: ActivityLogDetailValue): value is string {
  return typeof value === "string";
}

function isDetailNumber(value: ActivityLogDetailValue): value is number {
  return typeof value === "number";
}

function isDetailBoolean(value: ActivityLogDetailValue): value is boolean {
  return typeof value === "boolean";
}

function isDetailArray(value: ActivityLogDetailValue): value is readonly ActivityLogDetailValue[] {
  return Array.isArray(value);
}

function sanitizeDetailString(value: string): string {
  return truncate(
    sanitizeErrorText(value.replace(nulPattern, ""), maxDetailString),
    maxDetailString,
  );
}

function sanitizeDetailKey(key: string): string {
  const cleaned = truncate(key.replace(controlPattern, "").replace(nulPattern, ""), 128);
  return cleaned === "" ? "key" : cleaned;
}

function sanitizeDetailObject(
  value: ActivityLogDetails,
  depth: number,
  seen: Set<object>,
): ActivityLogDetails {
  const output: { [key: string]: ActivityLogDetailValue } = {};
  seen.add(value);
  try {
    let count = 0;
    for (const [rawKey, rawValue] of Object.entries(value)) {
      if (count >= maxDetailEntries) {
        output[detailMarkers.markerKey] = detailMarkers.keysTruncated;
        break;
      }
      count += 1;
      if (rawValue === undefined) continue;
      output[sanitizeDetailKey(rawKey)] = isSensitiveDiagnosticKey(rawKey)
        ? detailMarkers.redacted
        : sanitizeDetailValue(rawValue, depth - 1, seen);
    }
  } finally {
    seen.delete(value);
  }
  return output;
}

function sanitizeDetailValue(
  value: ActivityLogDetailValue,
  depth: number,
  seen: Set<object>,
): ActivityLogDetailValue {
  if (value === null) return null;
  if (isDetailString(value)) return sanitizeDetailString(value);
  if (isDetailNumber(value)) return Number.isFinite(value) ? value : null;
  if (isDetailBoolean(value)) return value;
  if (isDetailArray(value)) {
    if (depth <= 0) return detailMarkers.truncated;
    if (seen.has(value)) return detailMarkers.circular;
    seen.add(value);
    try {
      const items = value
        .slice(0, maxDetailEntries)
        .map((item) => sanitizeDetailValue(item, depth - 1, seen));
      if (value.length > maxDetailEntries) {
        items.push(`[+${value.length - maxDetailEntries} items]`);
      }
      return items;
    } finally {
      seen.delete(value);
    }
  }
  if (depth <= 0) return detailMarkers.truncated;
  if (seen.has(value)) return detailMarkers.circular;
  return sanitizeDetailObject(value, depth, seen);
}

function jsonStringBytes(value: string): number {
  return textEncoder.encode(JSON.stringify(value)).length;
}

export function activityLogDetailsBytes(value: ActivityLogDetailValue): number {
  if (value === null) return 4;
  if (isDetailString(value)) return jsonStringBytes(value);
  if (isDetailBoolean(value)) return value ? 4 : 5;
  if (isDetailNumber(value)) return String(value).length;
  if (isDetailArray(value)) {
    let total = 2 + Math.max(0, value.length - 1) * 2;
    for (const item of value) total += activityLogDetailsBytes(item);
    return total;
  }
  const entries = Object.entries(value).filter(([, item]) => item !== undefined);
  let total = 2 + Math.max(0, entries.length - 1) * 2;
  for (const [key, item] of entries) {
    if (item !== undefined) total += jsonStringBytes(key) + 2 + activityLogDetailsBytes(item);
  }
  return total;
}

function capDetailsBytes(details: ActivityLogDetails): ActivityLogDetails {
  if (activityLogDetailsBytes(details) <= maxDetailsBytes) return details;
  const keys = Object.keys(details).filter((key) => details[key] !== undefined);
  const markerEntry: readonly [string, ActivityLogDetailValue] = [
    detailMarkers.markerKey,
    detailMarkers.detailsTruncated,
  ];
  for (let count = keys.length - 1; count >= 0; count -= 1) {
    const entries: Array<readonly [string, ActivityLogDetailValue]> = [markerEntry];
    for (const key of keys.slice(0, count)) {
      const value = details[key];
      if (value !== undefined) entries.push([key, value]);
    }
    const candidate = Object.fromEntries(entries);
    if (activityLogDetailsBytes(candidate) <= maxDetailsBytes) return candidate;
  }
  return { [detailMarkers.markerKey]: detailMarkers.detailsTruncated };
}

export function sanitizeActivityLogInput(
  input: ActivityLogInput,
  defaults: { readonly service?: ActivityLogService } = {},
): SanitizedActivityLogEntry {
  const service = input.service ?? defaults.service;
  if (service === undefined) throw new TypeError("activity log service is required");
  return {
    orgId: requireUuid(input.orgId),
    occurredAt: normalizeOccurredAt(input.occurredAt),
    traceId: normalizeTraceId(input.traceId),
    requestId: optionalText(input.requestId, 128),
    spanId: optionalText(input.spanId, 64),
    parentSpanId: optionalText(input.parentSpanId, 64),
    category: requireEnum(input.category, categorySet, "category"),
    action: optionalText(input.action, 100) ?? "unknown",
    status: requireEnum(input.status, statusSet, "status"),
    source: requireEnum(input.source, sourceSet, "source"),
    service: requireEnum(service, serviceSet, "service"),
    httpMethod: optionalEnum(input.httpMethod, httpMethodSet, "http method"),
    httpStatus: normalizeHttpStatus(input.httpStatus),
    route: optionalText(input.route, 160),
    platform: normalizePlatform(input.platform),
    brandProfileId: optionalUuid(input.brandProfileId),
    platformAccountId: optionalUuid(input.platformAccountId),
    apiKeyId: optionalUuid(input.apiKeyId),
    actorUserId: optionalUuid(input.actorUserId),
    postId: optionalUuid(input.postId),
    distributionId: optionalUuid(input.distributionId),
    assetId: optionalUuid(input.assetId),
    durationMs: normalizeInteger(input.durationMs, 0, 2_147_483_647, null),
    attempt: normalizeInteger(input.attempt, 1, 32_767, 1) ?? 1,
    errorCode: optionalText(input.errorCode, 96),
    errorMessage: optionalText(input.errorMessage, 512),
    retryable: input.retryable ?? null,
    summary: optionalText(input.summary, 240),
    details: capDetailsBytes(sanitizeActivityLogDetails(input.details)),
  };
}

function sanitizeActivityLogDetails(details: ActivityLogDetails | undefined): ActivityLogDetails {
  return sanitizeDetailObject(details ?? {}, maxDetailDepth, new Set<object>());
}
