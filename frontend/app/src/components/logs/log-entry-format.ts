import { Schema } from "effect";

import type { ActivityLogEntry, ActivityLogStatus, ActivityLogTraceResponse } from "@/types";

export type LogTone = "green" | "red" | "orange" | "accent" | "neutral";

export interface LogStatusPresentation {
  kind: "http" | "status";
  label: string;
  tone: LogTone;
}

type Translate = (message: string) => string;

export function logStatusPresentationLabel(
  presentation: LogStatusPresentation,
  t: Translate,
): string {
  if (presentation.kind === "http") return presentation.label;
  switch (presentation.label) {
    case "OK":
      return t("OK");
    case "Failed":
      return t("Failed");
    case "Retrying":
      return t("Retrying");
    case "Running":
      return t("Running");
    case "Pending":
      return t("Pending");
    case "Skipped":
      return t("Skipped");
    case "Cancelled":
      return t("Cancelled");
    default:
      return presentation.label;
  }
}

export function formatLogDuration(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return "—";
  if (ms < 1_000) return `${Math.round(ms)}ms`;
  if (ms < 60_000) return `${(ms / 1_000).toFixed(1).replace(/\.0$/, "")}s`;
  const totalSeconds = Math.round(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}m ${seconds}s`;
}

const timestampFormatterCache = new Map<string, Intl.DateTimeFormat>();

export function formatLogTimestamp(value: string, language: string, timeZone: string): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "—";
  const cacheKey = `${language}\0${timeZone}`;
  let formatter = timestampFormatterCache.get(cacheKey);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(language, {
      day: "2-digit",
      hour: "2-digit",
      hourCycle: "h23",
      minute: "2-digit",
      month: "short",
      second: "2-digit",
      timeZone,
    });
    timestampFormatterCache.set(cacheKey, formatter);
  }
  const parts = formatter.formatToParts(parsed);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((entry) => entry.type === type)?.value ?? "";
  return `${part("month")} ${part("day")} ${part("hour")}:${part("minute")}:${part("second")}`;
}

export function formatLogClockTime(value: string, language: string, timeZone: string): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "—";
  return new Intl.DateTimeFormat(language, {
    hour: "2-digit",
    hourCycle: "h23",
    minute: "2-digit",
    timeZone,
  }).format(parsed);
}

function httpStatusTone(status: number): LogTone {
  if (status < 300) return "green";
  if (status < 400) return "accent";
  if (status < 500) return "orange";
  return "red";
}

export function logStatusTone(status: ActivityLogStatus): LogTone {
  switch (status) {
    case "succeeded":
      return "green";
    case "failed":
      return "red";
    case "retrying":
      return "orange";
    case "running":
      return "accent";
    case "pending":
    case "skipped":
    case "cancelled":
      return "neutral";
  }
}

export function logTraceTone(status: ActivityLogTraceResponse["status"]): LogTone {
  if (status === "succeeded") return "green";
  if (status === "failed") return "red";
  if (status === "retrying") return "orange";
  return "accent";
}

function logStatusKey(status: ActivityLogStatus): string {
  switch (status) {
    case "succeeded":
      return "OK";
    case "failed":
      return "Failed";
    case "retrying":
      return "Retrying";
    case "running":
      return "Running";
    case "pending":
      return "Pending";
    case "skipped":
      return "Skipped";
    case "cancelled":
      return "Cancelled";
  }
}

export function logEntryStatusPresentation(entry: ActivityLogEntry): LogStatusPresentation {
  if (entry.http_status !== null && (entry.category === "api_request" || entry.http_method)) {
    return {
      kind: "http",
      label: String(entry.http_status),
      tone: httpStatusTone(entry.http_status),
    };
  }
  return {
    kind: "status",
    label: logStatusKey(entry.status),
    tone: logStatusTone(entry.status),
  };
}

export function logEntryTitle(entry: ActivityLogEntry): string {
  if (entry.http_method && entry.route) return `${entry.http_method} ${entry.route}`;
  if (entry.route) return entry.route;
  return entry.action;
}

export function shortId(value: string, length = 8): string {
  return value.length <= length ? value : `${value.slice(0, length)}…`;
}

const SECRET_DETAIL_KEY_PATTERN =
  /token|secret|password|passwd|authorization|api[_-]?key|credential|cookie/i;
const logDetailsSchema = Schema.Record(Schema.String, Schema.MutableJson);

type JsonObject = Schema.MutableJsonObject;

function redactJson(value: Schema.MutableJson): Schema.MutableJson {
  if (Array.isArray(value)) return value.map((item) => redactJson(item));
  if (Schema.is(logDetailsSchema)(value)) {
    return Object.fromEntries(
      Object.entries(value).map(([key, child]) => [
        key,
        SECRET_DETAIL_KEY_PATTERN.test(key) ? "[redacted]" : redactJson(child),
      ]),
    );
  }
  return value;
}

function sanitizeDetails(details: ActivityLogEntry["details"]): ActivityLogEntry["details"] {
  const decoded: JsonObject = Schema.decodeUnknownSync(logDetailsSchema)(details);
  const redacted = redactJson(decoded);
  return Schema.is(logDetailsSchema)(redacted) ? redacted : {};
}

export function sanitizeLogEntryForCopy(entry: ActivityLogEntry): ActivityLogEntry {
  return { ...entry, details: sanitizeDetails(entry.details) };
}

export function logEntryCopyJson(entry: ActivityLogEntry): string {
  return JSON.stringify(sanitizeLogEntryForCopy(entry), null, 2);
}
