import { PLATFORM_IDS } from "@medias/domain";

import type {
  ActivityLogCategory,
  ActivityLogPlatform,
  ActivityLogSource,
  ActivityLogStatus,
} from "@/types";

export const LOG_RANGES = [
  { id: "1h", ms: 3_600_000 },
  { id: "12h", ms: 43_200_000 },
  { id: "24h", ms: 86_400_000 },
  { id: "3d", ms: 259_200_000 },
  { id: "7d", ms: 604_800_000 },
  { id: "30d", ms: 2_592_000_000 },
  { id: "90d", ms: 7_776_000_000 },
] as const;

export type LogRangePreset = (typeof LOG_RANGES)[number]["id"];
export const DEFAULT_LOG_RANGE: LogRangePreset = "7d";
const LOG_RETENTION_MAX_DAYS = 90;
export const MAX_LOG_WINDOW_MS = LOG_RETENTION_MAX_DAYS * 86_400_000;

export const LOG_SORTS = ["occurred_at_desc", "occurred_at_asc", "duration_desc"] as const;
export type LogSort = (typeof LOG_SORTS)[number];
export const DEFAULT_LOG_SORT: LogSort = "occurred_at_desc";

export const LOG_CATEGORIES = [
  "api_request",
  "publishing",
  "media",
  "channel",
  "inbox",
  "analytics",
  "queue",
  "notification",
  "audit",
] as const satisfies readonly ActivityLogCategory[];

export const LOG_STATUSES = [
  "succeeded",
  "failed",
  "retrying",
  "running",
  "pending",
  "skipped",
  "cancelled",
] as const satisfies readonly ActivityLogStatus[];

export const LOG_SOURCES = [
  "web",
  "api_key",
  "automation",
  "webhook",
  "system",
] as const satisfies readonly ActivityLogSource[];

export const LOG_PLATFORMS: readonly ActivityLogPlatform[] = PLATFORM_IDS;
export const LOG_MIN_DURATIONS = [250, 500, 1_000, 3_000] as const;
export const LOG_PAGE_SIZE = 50;
export const LOG_HISTOGRAM_BUCKETS = 48;
export const LOG_EXPORT_LIMIT = 1_000;

type Translate = (message: string) => string;

export function logRangeLabel(range: LogRangePreset, t: Translate): string {
  switch (range) {
    case "1h":
      return t("Last hour");
    case "12h":
      return t("Last 12 hours");
    case "24h":
      return t("Last 24 hours");
    case "3d":
      return t("Last 3 days");
    case "7d":
      return t("Last 7 days");
    case "30d":
      return t("Last 30 days");
    case "90d":
      return t("Last 90 days");
  }
}

export function logCategoryLabel(category: ActivityLogCategory, t: Translate): string {
  switch (category) {
    case "api_request":
      return t("API Request");
    case "publishing":
      return t("Publishing");
    case "media":
      return t("Media");
    case "channel":
      return t("Channel");
    case "inbox":
      return t("Inbox");
    case "analytics":
      return t("Analytics");
    case "queue":
      return t("Queue");
    case "notification":
      return t("Notification");
    case "audit":
      return t("Audit");
  }
}

export function logStatusLabel(status: ActivityLogStatus, t: Translate): string {
  switch (status) {
    case "succeeded":
      return t("OK");
    case "failed":
      return t("Failed");
    case "retrying":
      return t("Retrying");
    case "running":
      return t("Running");
    case "pending":
      return t("Pending");
    case "skipped":
      return t("Skipped");
    case "cancelled":
      return t("Cancelled");
  }
}

export function logSourceLabel(source: ActivityLogSource, t: Translate): string {
  switch (source) {
    case "web":
      return t("Web");
    case "api_key":
      return t("API key");
    case "automation":
      return t("Automation");
    case "webhook":
      return t("Webhook");
    case "system":
      return t("System");
  }
}

export function logServiceLabel(service: string, t: Translate): string {
  switch (service) {
    case "api":
      return t("API");
    case "automation":
      return t("Automation");
    case "workflow":
      return t("Workflow");
    case "provider":
      return t("Provider");
    case "state":
      return t("State");
    default:
      return service;
  }
}

export interface LogFilters {
  q: string;
  range: LogRangePreset;
  from: string | null;
  to: string | null;
  brandProfileId: string | null;
  platformAccountId: string | null;
  platforms: ActivityLogPlatform[];
  categories: ActivityLogCategory[];
  statuses: ActivityLogStatus[];
  httpStatus: string | null;
  route: string | null;
  action: string | null;
  apiKeyId: string | null;
  sources: ActivityLogSource[];
  errorCode: string | null;
  minDurationMs: number | null;
  traceId: string | null;
  sort: LogSort;
}

export interface LogTimeWindow {
  from: string;
  to: string;
  fromMs: number;
  toMs: number;
  zoomed: boolean;
}

export interface ParseLogFilterOptions {
  canReadAudit?: boolean;
}

export function defaultLogFilters(): LogFilters {
  return {
    q: "",
    range: DEFAULT_LOG_RANGE,
    from: null,
    to: null,
    brandProfileId: null,
    platformAccountId: null,
    platforms: [],
    categories: [],
    statuses: [],
    httpStatus: null,
    route: null,
    action: null,
    apiKeyId: null,
    sources: [],
    errorCode: null,
    minDurationMs: null,
    traceId: null,
    sort: DEFAULT_LOG_SORT,
  };
}
