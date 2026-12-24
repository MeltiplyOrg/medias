import {
  ACTIVITY_LOG_CATEGORIES,
  ACTIVITY_LOG_HTTP_METHODS,
  ACTIVITY_LOG_SERVICES,
  ACTIVITY_LOG_SOURCES,
  ACTIVITY_LOG_STATUSES,
} from "@medias/observability";
import { isPlatform, isoDateTime, PLATFORM_IDS, type DatabaseError } from "@medias/domain";
import { Effect, Predicate } from "effect";
import { z } from "zod";

import type { ResolvedActor } from "../actor-types";
import type { Database } from "../bindings";
import { BrandProfileColor } from "../contract/brand-profiles";
import type { ActivityLogEntry } from "../contract/logs";
import { withSystemTransactionEffect } from "../database";
import {
  EMPTY_ENRICHMENT,
  type ActivityLogRow,
  type Enrichment,
  type EnrichmentRow,
} from "./types";

function tolerantRecord<Value extends z.ZodType>(value: Value) {
  return z
    .record(z.string(), value.nullable().catch(null))
    .catch({})
    .transform((entries) =>
      Object.fromEntries(
        Object.entries(entries).flatMap(([id, entry]): [string, z.output<Value>][] =>
          entry === null ? [] : [[id, entry]],
        ),
      ),
    );
}

const brandProfileMapSchema = tolerantRecord(
  z.object({ color: BrandProfileColor, id: z.string(), name: z.string() }),
);
const channelMapSchema = tolerantRecord(
  z.object({
    display_name: z.string().nullable().optional(),
    id: z.string(),
    platform: z.enum(PLATFORM_IDS),
    username: z.string().nullable().optional(),
  }),
);
const apiKeyMapSchema = tolerantRecord(z.object({ id: z.string(), name: z.string() }));
const actorMapSchema = tolerantRecord(
  z.object({
    display_name: z.string().nullable().optional(),
    email: z.string(),
    id: z.string(),
  }),
);
const traceCountMapSchema = tolerantRecord(z.number());
const detailsSchema = z.record(z.string(), z.json());
const categorySchema = z.enum(ACTIVITY_LOG_CATEGORIES);
const statusSchema = z.enum(ACTIVITY_LOG_STATUSES);
const sourceSchema = z.enum(ACTIVITY_LOG_SOURCES);
const serviceSchema = z.enum(ACTIVITY_LOG_SERVICES);
const httpMethodSchema = z.enum(ACTIVITY_LOG_HTTP_METHODS);

function parseEnum<Schema extends z.ZodType<string>>(
  schema: Schema,
  value: string,
  field: string,
): z.output<Schema> {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new TypeError(`invalid activity log ${field}`);
  return parsed.data;
}

function uniqueStrings(values: readonly (string | null | undefined)[]): string[] {
  return [...new Set(values.filter((value): value is string => Predicate.isString(value)))];
}

function parseBrandProfiles(row: EnrichmentRow): Enrichment["brandProfiles"] {
  const entries = brandProfileMapSchema.parse(row.brand_profiles);
  return new Map(
    Object.entries(entries).map(([id, entry]) => [
      id,
      { color: entry.color, id: entry.id, name: entry.name },
    ]),
  );
}

function parseChannels(row: EnrichmentRow): Enrichment["channels"] {
  const entries = channelMapSchema.parse(row.channels);
  return new Map(
    Object.entries(entries).map(([id, entry]) => [
      id,
      {
        display_name: entry.display_name ?? null,
        id: entry.id,
        platform: entry.platform,
        username: entry.username ?? null,
      },
    ]),
  );
}

function parseApiKeys(row: EnrichmentRow): Enrichment["apiKeys"] {
  const entries = apiKeyMapSchema.parse(row.api_keys);
  return new Map(
    Object.entries(entries).map(([id, entry]) => [id, { id: entry.id, name: entry.name }]),
  );
}

function parseActors(row: EnrichmentRow): Enrichment["actors"] {
  const entries = actorMapSchema.parse(row.actors);
  return new Map(
    Object.entries(entries).map(([id, entry]) => [
      id,
      { display_name: entry.display_name ?? null, email: entry.email, id: entry.id },
    ]),
  );
}

function parseTraceCounts(row: EnrichmentRow): Enrichment["traceCounts"] {
  const entries = traceCountMapSchema.parse(row.trace_counts);
  return new Map(Object.entries(entries).map(([id, count]) => [id, Math.trunc(count)] as const));
}

function parseEnrichment(row: EnrichmentRow | undefined): Enrichment {
  if (!row) return EMPTY_ENRICHMENT;
  return {
    actors: parseActors(row),
    apiKeys: parseApiKeys(row),
    brandProfiles: parseBrandProfiles(row),
    channels: parseChannels(row),
    traceCounts: parseTraceCounts(row),
  };
}

function enrichmentSql(auditRead: boolean): string {
  const auditClause = auditRead ? "" : "AND category <> 'audit'";
  return `SELECT
    COALESCE((SELECT jsonb_object_agg(bp.id::text, jsonb_build_object('id', bp.id::text, 'name', bp.name, 'color', bp.color))
      FROM brand_profiles bp
      WHERE bp.org_id = $1 AND bp.id = ANY($2::uuid[])), '{}'::jsonb) AS brand_profiles,
    COALESCE((SELECT jsonb_object_agg(pa.id::text, jsonb_build_object('id', pa.id::text, 'display_name', pa.display_name, 'username', pa.username, 'platform', pa.platform))
      FROM platform_accounts pa
      WHERE pa.org_id = $1 AND pa.id = ANY($3::uuid[])), '{}'::jsonb) AS channels,
    COALESCE((SELECT jsonb_object_agg(k.id::text, jsonb_build_object('id', k.id::text, 'name', k.name))
      FROM member_api_keys k
      WHERE k.org_id = $1 AND k.id = ANY($4::uuid[])), '{}'::jsonb) AS api_keys,
    COALESCE((SELECT jsonb_object_agg(u.id::text, jsonb_build_object('id', u.id::text, 'email', u.email, 'display_name', u.display_name))
      FROM users u
      JOIN org_members m ON m.user_id = u.id AND m.org_id = $1::uuid
      WHERE u.id = ANY($5::uuid[])), '{}'::jsonb) AS actors,
    COALESCE((SELECT jsonb_object_agg(t.trace_id, t.span_count)
      FROM (SELECT trace_id, count(*)::int AS span_count
            FROM activity_logs
            WHERE org_id = $1 AND trace_id = ANY($6::text[]) ${auditClause}
            GROUP BY trace_id) t), '{}'::jsonb) AS trace_counts`;
}

export function loadEnrichment(
  actor: ResolvedActor,
  rows: readonly ActivityLogRow[],
  auditRead: boolean,
): Effect.Effect<Enrichment, DatabaseError, Database> {
  if (rows.length === 0) return Effect.succeed(EMPTY_ENRICHMENT);
  const brandIds = uniqueStrings(rows.map((row) => row.brand_profile_id));
  const channelIds = uniqueStrings(rows.map((row) => row.platform_account_id));
  const apiKeyIds = uniqueStrings(rows.map((row) => row.api_key_id));
  const actorIds = uniqueStrings(rows.map((row) => row.actor_user_id));
  const traceIds = uniqueStrings(rows.map((row) => row.trace_id));
  return withSystemTransactionEffect((client) =>
    client
      .query<EnrichmentRow>(enrichmentSql(auditRead), [
        actor.workspace.id,
        brandIds,
        channelIds,
        apiKeyIds,
        actorIds,
        traceIds,
      ])
      .pipe(Effect.map((result) => parseEnrichment(result.rows[0]))),
  );
}

export function enrichEntry(row: ActivityLogRow, enrichment: Enrichment): ActivityLogEntry {
  const details = detailsSchema.safeParse(row.details);
  return {
    action: row.action,
    actor: row.actor_user_id ? (enrichment.actors.get(row.actor_user_id) ?? null) : null,
    api_key: row.api_key_id ? (enrichment.apiKeys.get(row.api_key_id) ?? null) : null,
    asset_id: row.asset_id,
    attempt: Number(row.attempt),
    brand_profile: row.brand_profile_id
      ? (enrichment.brandProfiles.get(row.brand_profile_id) ?? null)
      : null,
    category: parseEnum(categorySchema, row.category, "category"),
    channel: row.platform_account_id
      ? (enrichment.channels.get(row.platform_account_id) ?? null)
      : null,
    details: details.success ? details.data : {},
    distribution_id: row.distribution_id,
    duration_ms: row.duration_ms === null ? null : Number(row.duration_ms),
    error_code: row.error_code,
    error_message: row.error_message,
    http_method:
      row.http_method === null ? null : parseEnum(httpMethodSchema, row.http_method, "http_method"),
    http_status: row.http_status === null ? null : Number(row.http_status),
    id: row.id,
    occurred_at: isoDateTime(row.occurred_at),
    parent_span_id: row.parent_span_id,
    platform: row.platform !== null && isPlatform(row.platform) ? row.platform : null,
    post_id: row.post_id,
    request_id: row.request_id,
    retryable: row.retryable,
    route: row.route,
    service: parseEnum(serviceSchema, row.service, "service"),
    source: parseEnum(sourceSchema, row.source, "source"),
    span_id: row.span_id,
    status: parseEnum(statusSchema, row.status, "status"),
    summary: row.summary,
    trace_id: row.trace_id,
    trace_span_count: enrichment.traceCounts.get(row.trace_id) ?? 0,
  };
}
