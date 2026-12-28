import { canReadAudit } from "../authorization";
import type { ApiWorkerEnvironment } from "../bindings";
import { isUuid } from "@medias/domain";
import type { Context } from "hono";
import { z } from "zod";

import { CoreApiError } from "../api-errors";
import type { ResolvedActor } from "../actor-types";
import { isRfc3339 } from "../contract/fields";
import type {
  ActivityLogRow,
  LogsKeysetCursor,
  LogsTailCursor,
  LogsRetentionEnv,
  LogsSort,
  ResolvableLogsQuery,
  ResolvedLogsQuery,
  ResolvedTimeWindow,
} from "./types";

const DAY_MS = 24 * 60 * 60 * 1_000;
const MAX_WINDOW_MS = 90 * DAY_MS;
const DEFAULT_RETENTION_DAYS = 90;
const MIN_RETENTION_DAYS = 7;
const MAX_RETENTION_DAYS = 90;
const cursorPayloadPattern = /^[A-Za-z0-9_-]+$/;
const canonicalTimestampPattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/;

function isCanonicalTimestamp(value: string): boolean {
  if (!canonicalTimestampPattern.test(value)) return false;
  if (Number(value.slice(0, 4)) < 1) return false;
  return isRfc3339(value);
}

const positionCursorPayload = z.strictObject({
  v: z.literal(1),
  k: z.literal("position"),
  t: z.string().refine(isCanonicalTimestamp),
  id: z.string().refine(isUuid),
});

const durationCursorPayload = z.strictObject({
  v: z.literal(1),
  k: z.literal("duration"),
  t: z.string().refine(isCanonicalTimestamp),
  id: z.string().refine(isUuid),
  d: z.int().min(0).max(2_147_483_647).nullable(),
});

const tailCursorPayload = z.strictObject({
  v: z.literal(1),
  k: z.literal("tail"),
  t: z.string().refine(isCanonicalTimestamp),
  id: z.string().refine(isUuid),
});

const cursorPayloadSchema = z.discriminatedUnion("k", [
  positionCursorPayload,
  durationCursorPayload,
  tailCursorPayload,
]);
type CursorPayload = z.output<typeof cursorPayloadSchema>;

function invalidCursor(message: string): CoreApiError {
  return new CoreApiError(400, "invalid_request", message);
}

function decodeCursorPayload(raw: string, message: string): CursorPayload {
  if (raw.length === 0 || raw.length > 1024 || !cursorPayloadPattern.test(raw)) {
    throw invalidCursor(message);
  }
  let parsed: unknown;
  try {
    const padding = "=".repeat((4 - (raw.length % 4)) % 4);
    const binary = atob(raw.replaceAll("-", "+").replaceAll("_", "/") + padding);
    const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
    parsed = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw invalidCursor(message);
  }
  const result = cursorPayloadSchema.safeParse(parsed);
  if (!result.success) throw invalidCursor(message);
  return result.data;
}

function encodeCursorPayload(payload: CursorPayload): string {
  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

function decodeKeysetCursor(raw: string, sort: LogsSort): LogsKeysetCursor {
  const payload = decodeCursorPayload(raw, "The pagination cursor is invalid.");
  if (sort === "duration_desc") {
    if (payload.k !== "duration") throw invalidCursor("The pagination cursor is invalid.");
    return {
      durationMs: payload.d,
      id: payload.id,
      kind: "duration",
      occurredAtRaw: payload.t,
    };
  }
  if (payload.k !== "position") throw invalidCursor("The pagination cursor is invalid.");
  return { id: payload.id, kind: "position", occurredAtRaw: payload.t };
}

function decodeTailCursor(raw: string): LogsTailCursor {
  const payload = decodeCursorPayload(raw, "The after cursor is invalid.");
  if (payload.k !== "tail") throw invalidCursor("The after cursor is invalid.");
  return { id: payload.id, insertedAtRaw: payload.t };
}

export function cursorFromRow(row: ActivityLogRow, sort: LogsSort): LogsKeysetCursor {
  if (sort === "duration_desc") {
    return {
      durationMs: row.duration_ms,
      id: row.id,
      kind: "duration",
      occurredAtRaw: row.occurred_at_raw,
    };
  }
  return { id: row.id, kind: "position", occurredAtRaw: row.occurred_at_raw };
}

function encodeLogsCursor(cursor: LogsKeysetCursor): string {
  if (cursor.kind === "duration") {
    return encodeCursorPayload({
      v: 1,
      k: "duration",
      t: cursor.occurredAtRaw,
      id: cursor.id,
      d: cursor.durationMs,
    });
  }
  return encodeCursorPayload({ v: 1, k: "position", t: cursor.occurredAtRaw, id: cursor.id });
}

export function encodeTailCursor(cursor: LogsTailCursor): string {
  return encodeCursorPayload({ v: 1, k: "tail", t: cursor.insertedAtRaw, id: cursor.id });
}

export function encodeCursorForRow(row: ActivityLogRow, sort: LogsSort): string {
  return encodeLogsCursor(cursorFromRow(row, sort));
}

function activityLogRetentionDays(env: LogsRetentionEnv): number {
  const rawValue = env.ACTIVITY_LOG_RETENTION_DAYS;
  if (rawValue === undefined) return DEFAULT_RETENTION_DAYS;
  const raw = rawValue.trim();
  if (!raw) return DEFAULT_RETENTION_DAYS;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return DEFAULT_RETENTION_DAYS;
  return Math.min(MAX_RETENTION_DAYS, Math.max(MIN_RETENTION_DAYS, Math.trunc(parsed)));
}

function resolveBrandProfileId(
  c: Context<ApiWorkerEnvironment>,
  explicit: string | undefined,
): string | undefined {
  if (explicit !== undefined) {
    if (explicit === "all") return undefined;
    if (!isUuid(explicit)) {
      throw new CoreApiError(
        400,
        "invalid_request",
        "brand_profile_id must be a valid UUID or all.",
      );
    }
    return explicit.toLowerCase();
  }
  const header = c.req.header("X-Brand-Profile-ID")?.trim();
  if (!header || header.toLowerCase() === "all") return undefined;
  if (!isUuid(header)) {
    throw new CoreApiError(
      400,
      "invalid_request",
      "X-Brand-Profile-ID must be a valid UUID or all.",
    );
  }
  return header.toLowerCase();
}

function resolveTimeWindow(
  input: { readonly from?: string; readonly to?: string; readonly days: number },
  nowMs: number,
): ResolvedTimeWindow {
  const parsedFrom = input.from === undefined ? undefined : Date.parse(input.from);
  const parsedTo = input.to === undefined ? undefined : Date.parse(input.to);
  if (parsedFrom !== undefined && !Number.isFinite(parsedFrom)) {
    throw new CoreApiError(400, "invalid_request", "from must be an RFC3339 timestamp.");
  }
  if (parsedTo !== undefined && !Number.isFinite(parsedTo)) {
    throw new CoreApiError(400, "invalid_request", "to must be an RFC3339 timestamp.");
  }
  const lookback = input.days * DAY_MS;
  let fromMs: number;
  let toMs: number;
  if (parsedFrom !== undefined && parsedTo !== undefined) {
    fromMs = parsedFrom;
    toMs = parsedTo;
  } else if (parsedFrom !== undefined) {
    fromMs = parsedFrom;
    toMs = nowMs;
  } else if (parsedTo !== undefined) {
    fromMs = parsedTo - lookback;
    toMs = parsedTo;
  } else {
    fromMs = nowMs - lookback;
    toMs = nowMs;
  }
  if (toMs < fromMs) {
    throw new CoreApiError(400, "invalid_range", "to must be at or after from.");
  }
  if (toMs - fromMs > MAX_WINDOW_MS) {
    throw new CoreApiError(400, "invalid_range", "The requested range cannot exceed 90 days.");
  }
  return { from: new Date(fromMs), to: new Date(toMs) };
}

export function resolveLogsQuery<Query extends ResolvableLogsQuery>(
  c: Context<ApiWorkerEnvironment>,
  query: Query,
  actor: ResolvedActor,
  nowMs: number,
): ResolvedLogsQuery<Query> {
  const {
    from: rawFrom,
    to: rawTo,
    days,
    brand_profile_id: rawBrandProfileId,
    cursor: rawCursor,
    after: rawAfter,
    ...rest
  } = query;
  const window = resolveTimeWindow(
    {
      ...(rawFrom === undefined ? {} : { from: rawFrom }),
      ...(rawTo === undefined ? {} : { to: rawTo }),
      days,
    },
    nowMs,
  );
  const brandProfileId = resolveBrandProfileId(c, rawBrandProfileId);
  const sortValue: unknown = "sort" in query ? query.sort : undefined;
  const sort: LogsSort | undefined =
    sortValue === "occurred_at_desc" ||
    sortValue === "occurred_at_asc" ||
    sortValue === "duration_desc"
      ? sortValue
      : undefined;
  const cursor =
    rawCursor === undefined ? undefined : decodeKeysetCursor(rawCursor, sort ?? "occurred_at_desc");
  const after = rawAfter === undefined ? undefined : decodeTailCursor(rawAfter);
  return {
    ...rest,
    auditRead: canReadAudit(actor),
    ...(brandProfileId === undefined ? {} : { brandProfileId }),
    ...(cursor === undefined ? {} : { cursor }),
    ...(after === undefined ? {} : { after }),
    from: window.from,
    retentionDays: activityLogRetentionDays(c.env),
    to: window.to,
  };
}
