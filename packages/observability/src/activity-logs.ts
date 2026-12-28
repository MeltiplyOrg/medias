import { sanitizeErrorText } from "./sanitize";
import { toWellFormed, truncate } from "./bounded-text";
import { sanitizeActivityLogDetails, type ActivityLogDetails } from "./activity-log-details";

export { activityLogDetailsBytes } from "./activity-log-details";
export type { ActivityLogDetailValue, ActivityLogDetails } from "./activity-log-details";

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
const controlPattern = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g;
const traceNoisePattern = /[\s\u0000-\u001f\u007f-\u009f]/g;
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function cleanText(value: string, max: number): string {
  const normalized = toWellFormed(value);
  const withoutControls = normalized.replace(controlPattern, " ");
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
  const cleaned = toWellFormed(value).replace(traceNoisePattern, "");
  if (cleaned === "") return crypto.randomUUID().replaceAll("-", "");
  if (cleaned.length >= 8) return truncate(cleaned, 128);
  return truncate(cleaned.padEnd(8, "0"), 128);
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
    details: sanitizeActivityLogDetails(input.details),
  };
}
