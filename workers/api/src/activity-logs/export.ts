import type { DatabaseError } from "@medias/domain";
import { Effect, Predicate } from "effect";

import type { ResolvedActor } from "../actor-types";
import type { CoreApiError } from "../api-errors";
import type { Database } from "../bindings";
import type { ActivityLogEntry } from "../contract/logs";
import { enrichEntry, loadEnrichment } from "./enrichment";
import { cursorFromRow } from "./query";
import { fetchActivityRows } from "./queries";
import type {
  ActivityLogRow,
  LogsKeysetCursor,
  ResolvedLogsExportQuery,
  RunLogsEffect,
} from "./types";

const EXPORT_CHUNK_SIZE = 500;

const CSV_COLUMNS = [
  "id",
  "occurred_at",
  "trace_id",
  "request_id",
  "span_id",
  "parent_span_id",
  "category",
  "action",
  "status",
  "source",
  "service",
  "http_method",
  "http_status",
  "route",
  "platform",
  "brand_profile_id",
  "brand_profile_name",
  "brand_profile_color",
  "channel_id",
  "channel_display_name",
  "channel_username",
  "channel_platform",
  "api_key_id",
  "api_key_name",
  "actor_id",
  "actor_email",
  "actor_display_name",
  "post_id",
  "distribution_id",
  "asset_id",
  "duration_ms",
  "attempt",
  "error_code",
  "error_message",
  "retryable",
  "summary",
  "details",
  "trace_span_count",
] as const;

const CSV_HEADER = CSV_COLUMNS.join(",");
const CSV_FORMULA_PREFIX = /^(?:[\s\uFEFF\u0000-\u001F]*[=+\-@]|[\s\uFEFF\u0000-\u001F]*[\t\r\n])/;
const CSV_QUOTE_PATTERN = /[",\n\r]/;

type CsvCellValue = string | number | boolean | null | undefined | ActivityLogEntry["details"];

export function csvCell(value: CsvCellValue): string {
  if (value === null || value === undefined) return "";
  let text: string;
  if (Predicate.isString(value)) text = value;
  else if (Predicate.isNumber(value) || Predicate.isBoolean(value)) text = String(value);
  else text = JSON.stringify(value) ?? "";
  if (CSV_FORMULA_PREFIX.test(text)) text = `'${text}`;
  if (CSV_QUOTE_PATTERN.test(text)) text = `"${text.replaceAll('"', '""')}"`;
  return text;
}

function csvCoreCells(entry: ActivityLogEntry): CsvCellValue[] {
  return [
    entry.id,
    entry.occurred_at,
    entry.trace_id,
    entry.request_id,
    entry.span_id,
    entry.parent_span_id,
    entry.category,
    entry.action,
    entry.status,
    entry.source,
    entry.service,
    entry.http_method,
    entry.http_status,
    entry.route,
    entry.platform,
  ];
}

function csvBrandCells(entry: ActivityLogEntry): CsvCellValue[] {
  const brand = entry.brand_profile;
  return [brand?.id ?? null, brand?.name ?? null, brand?.color ?? null];
}

function csvChannelCells(entry: ActivityLogEntry): CsvCellValue[] {
  const channel = entry.channel;
  return [
    channel?.id ?? null,
    channel?.display_name ?? null,
    channel?.username ?? null,
    channel?.platform ?? null,
  ];
}

function csvLinkCells(entry: ActivityLogEntry): CsvCellValue[] {
  const apiKey = entry.api_key;
  const actor = entry.actor;
  return [
    apiKey?.id ?? null,
    apiKey?.name ?? null,
    actor?.id ?? null,
    actor?.email ?? null,
    actor?.display_name ?? null,
    entry.post_id,
    entry.distribution_id,
    entry.asset_id,
  ];
}

function csvMetricCells(entry: ActivityLogEntry): CsvCellValue[] {
  return [
    entry.duration_ms,
    entry.attempt,
    entry.error_code,
    entry.error_message,
    entry.retryable,
    entry.summary,
    entry.details,
    entry.trace_span_count,
  ];
}

function csvRow(entry: ActivityLogEntry): string {
  return [
    ...csvCoreCells(entry),
    ...csvBrandCells(entry),
    ...csvChannelCells(entry),
    ...csvLinkCells(entry),
    ...csvMetricCells(entry),
  ]
    .map(csvCell)
    .join(",");
}

function exportContentType(format: ResolvedLogsExportQuery["format"]): string {
  if (format === "csv") return "text/csv; charset=utf-8";
  if (format === "json") return "application/json; charset=utf-8";
  return "application/x-ndjson; charset=utf-8";
}

function exportFilename(format: ResolvedLogsExportQuery["format"], now: Date): string {
  const stamp = now
    .toISOString()
    .replace(/\.\d{3}Z$/, "Z")
    .replaceAll("-", "")
    .replaceAll(":", "");
  return `medias-logs-${stamp}.${format}`;
}

function loadExportChunk(
  actor: ResolvedActor,
  query: ResolvedLogsExportQuery,
  cursor: LogsKeysetCursor | undefined,
  fetchLimit: number,
): Effect.Effect<
  {
    readonly entries: ActivityLogEntry[];
    readonly lastRow: ActivityLogRow | undefined;
  },
  CoreApiError | DatabaseError,
  Database
> {
  return Effect.gen(function* () {
    const rows = yield* fetchActivityRows(actor, query, {
      ...(query.after === undefined ? {} : { after: query.after }),
      ...(cursor === undefined ? {} : { cursor }),
      fetchLimit,
      sort: query.sort,
    });
    if (rows.length === 0) return { entries: [], lastRow: undefined };
    const enrichment = yield* loadEnrichment(actor, rows, query.auditRead);
    return {
      entries: rows.map((row) => enrichEntry(row, enrichment)),
      lastRow: rows.at(-1),
    };
  });
}

interface ExportState {
  cursor: LogsKeysetCursor | undefined;
  remaining: number;
  finished: boolean;
  closed: boolean;
  jsonStarted: boolean;
  csvHeaderWritten: boolean;
  pendingText: string | null;
}

interface ExportContext {
  readonly actor: ResolvedActor;
  readonly query: ResolvedLogsExportQuery;
  readonly run: RunLogsEffect;
  readonly encoder: TextEncoder;
  readonly state: ExportState;
}

function formatExportChunk(
  query: ResolvedLogsExportQuery,
  entries: readonly ActivityLogEntry[],
  state: ExportState,
): string {
  if (query.format === "ndjson") {
    return `${entries.map((entry) => JSON.stringify(entry)).join("\n")}\n`;
  }
  if (query.format === "csv") {
    let text = "";
    if (!state.csvHeaderWritten) {
      text += `${CSV_HEADER}\n`;
      state.csvHeaderWritten = true;
    }
    return `${text}${entries.map(csvRow).join("\n")}\n`;
  }
  const body = entries.map((entry) => JSON.stringify(entry)).join(",");
  const text = state.jsonStarted ? `,${body}` : `[${body}`;
  state.jsonStarted = true;
  return text;
}

function exportTail(query: ResolvedLogsExportQuery, state: ExportState): string {
  if (query.format === "json") return state.jsonStarted ? "]" : "[]";
  if (query.format === "csv" && !state.csvHeaderWritten) {
    state.csvHeaderWritten = true;
    return `${CSV_HEADER}\n`;
  }
  return "";
}

function consumeExportChunk(
  context: ExportContext,
  chunk: {
    readonly entries: ActivityLogEntry[];
    readonly lastRow: ActivityLogRow | undefined;
  },
  fetchLimit: number,
): string | null {
  const { query, state } = context;
  if (chunk.entries.length === 0) {
    state.finished = true;
    return null;
  }
  state.remaining -= chunk.entries.length;
  if (chunk.lastRow !== undefined) state.cursor = cursorFromRow(chunk.lastRow, query.sort);
  if (chunk.entries.length < fetchLimit || state.remaining <= 0) state.finished = true;
  return formatExportChunk(query, chunk.entries, state);
}

async function pullExport(
  controller: ReadableStreamDefaultController<Uint8Array>,
  context: ExportContext,
): Promise<void> {
  const { state } = context;
  if (state.closed) return;
  try {
    if (state.pendingText !== null) {
      const text = state.pendingText;
      state.pendingText = null;
      controller.enqueue(context.encoder.encode(text));
      if (!state.finished) return;
    }
    while (!state.finished) {
      if (state.remaining <= 0) {
        state.finished = true;
        break;
      }
      const fetchLimit = Math.min(EXPORT_CHUNK_SIZE, state.remaining);
      const chunk = await context.run(
        loadExportChunk(context.actor, context.query, state.cursor, fetchLimit),
      );
      const text = consumeExportChunk(context, chunk, fetchLimit);
      if (text === null) break;
      controller.enqueue(context.encoder.encode(text));
      if (!state.finished) return;
    }
    const tail = exportTail(context.query, state);
    if (tail.length > 0) controller.enqueue(context.encoder.encode(tail));
    controller.close();
    state.closed = true;
  } catch (cause) {
    state.closed = true;
    controller.error(cause);
  }
}

export function exportLogs(
  actor: ResolvedActor,
  query: ResolvedLogsExportQuery,
  run: RunLogsEffect,
): Effect.Effect<Response, CoreApiError | DatabaseError, Database> {
  return Effect.gen(function* () {
    const state: ExportState = {
      closed: false,
      csvHeaderWritten: false,
      cursor: query.cursor,
      finished: false,
      jsonStarted: false,
      pendingText: null,
      remaining: query.limit,
    };
    const context: ExportContext = {
      actor,
      encoder: new TextEncoder(),
      query,
      run,
      state,
    };
    const firstLimit = Math.min(EXPORT_CHUNK_SIZE, state.remaining);
    const firstChunk = yield* loadExportChunk(actor, query, state.cursor, firstLimit);
    state.pendingText = consumeExportChunk(context, firstChunk, firstLimit);
    const stream = new ReadableStream<Uint8Array>({
      pull: (controller) => pullExport(controller, context),
    });
    return new Response(stream, {
      headers: {
        "Cache-Control": "private, no-store",
        "Content-Disposition": `attachment; filename="${exportFilename(query.format, new Date())}"`,
        "Content-Type": exportContentType(query.format),
      },
      status: 200,
    });
  });
}
