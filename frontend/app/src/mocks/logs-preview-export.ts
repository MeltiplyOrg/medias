import type { ActivityLogEntry, ActivityLogExportFormat } from "@/types";
import type { LogsFixtures } from "./logs-fixtures";
import { filterVisibleEntries, parseClampedInt, sortEntries } from "./logs-preview-query";

const CSV_COLUMNS = [
  "id",
  "occurred_at",
  "category",
  "action",
  "status",
  "source",
  "service",
  "http_method",
  "http_status",
  "route",
  "platform",
  "brand_profile",
  "channel",
  "api_key",
  "actor",
  "post_id",
  "distribution_id",
  "asset_id",
  "duration_ms",
  "attempt",
  "error_code",
  "error_message",
  "retryable",
  "summary",
  "trace_id",
  "request_id",
] as const;

function csvCell(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) return "";
  const raw = String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return /[",\n\r]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

function csvRow(entry: ActivityLogEntry): string {
  return [
    entry.id,
    entry.occurred_at,
    entry.category,
    entry.action,
    entry.status,
    entry.source,
    entry.service,
    entry.http_method,
    entry.http_status,
    entry.route,
    entry.platform,
    entry.brand_profile?.name,
    entry.channel?.username ?? entry.channel?.display_name,
    entry.api_key?.name,
    entry.actor?.email,
    entry.post_id,
    entry.distribution_id,
    entry.asset_id,
    entry.duration_ms,
    entry.attempt,
    entry.error_code,
    entry.error_message,
    entry.retryable,
    entry.summary,
    entry.trace_id,
    entry.request_id,
  ]
    .map(csvCell)
    .join(",");
}

function exportCsv(entries: ActivityLogEntry[]): string {
  return `${[CSV_COLUMNS.join(","), ...entries.map(csvRow)].join("\n")}\n`;
}

function parseExportFormat(value: string | null): ActivityLogExportFormat {
  return value === "csv" || value === "json" ? value : "ndjson";
}

function exportBody(entries: ActivityLogEntry[], format: ActivityLogExportFormat): string {
  if (format === "csv") return exportCsv(entries);
  if (format === "json") return JSON.stringify(entries, null, 2);
  const lines = entries.map((entry) => JSON.stringify(entry));
  return `${lines.join("\n")}${entries.length > 0 ? "\n" : ""}`;
}

function contentTypeFor(format: ActivityLogExportFormat): string {
  return FORMAT_CONTENT_TYPES[format];
}

const FORMAT_CONTENT_TYPES: Record<ActivityLogExportFormat, string> = {
  csv: "text/csv; charset=utf-8",
  json: "application/json",
  ndjson: "application/x-ndjson",
};

export interface LogsExportResponse {
  status: number;
  body: string;
  contentType: string;
  filename: string;
}

function forbiddenExport(): LogsExportResponse {
  return {
    status: 403,
    body: JSON.stringify({ error: { code: "forbidden", message: "Forbidden" } }),
    contentType: "application/json",
    filename: "error.json",
  };
}

export function buildLogsExportResponse(options: {
  fixtures: LogsFixtures;
  request: Request;
  now: number;
  scenario: string | undefined;
  canReadAudit: boolean;
  canReadLogs: boolean;
}): LogsExportResponse {
  if (!options.canReadLogs) return forbiddenExport();
  const search = new URL(options.request.url).searchParams;
  const visible = filterVisibleEntries(
    options.fixtures,
    options.request,
    options.now,
    options.canReadAudit,
  );
  const entries =
    options.scenario === "empty" ? [] : sortEntries(visible.entries, visible.filters.sort);
  const limit = parseClampedInt(search.get("limit"), 1_000, 1, 5_000);
  const limited = entries.slice(0, limit);
  const format = parseExportFormat(search.get("format"));
  return {
    status: 200,
    body: exportBody(limited, format),
    contentType: contentTypeFor(format),
    filename: `medias-logs.${format}`,
  };
}
