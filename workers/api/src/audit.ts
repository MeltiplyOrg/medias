import { Cause, Effect, Exit, Option } from "effect";
import type { EffectTransactionClient } from "@medias/database";
import { isUuid, RequestContext, type DatabaseError } from "@medias/domain";
import { buildActivityLogBatchStatement, errorDiagnostic, log } from "@medias/observability";

import type { ResolvedActor } from "./actor-types";
import { withSystemTransactionEffect } from "./database";
import { sha256Hex } from "./crypto";
import { Database } from "./bindings";

interface AuditActor {
  apiKeyId?: string;
  displayName: string | null;
  email: string;
  impersonatedBy: string | null;
  userId: string;
}

interface WorkspaceAuditEntry {
  action: string;
  actor: AuditActor;
  after?: unknown;
  before?: unknown;
  orgId: string;
  requestId: string;
  targetBrandProfileId?: string;
  targetId: string;
  targetPlatform?: string;
  targetPlatformAccountId?: string;
  targetType: string;
}

function validAuditIdentifier(value: string | undefined): string | undefined {
  return value !== undefined && isUuid(value) ? value : undefined;
}

function auditMirrorEntry(entry: WorkspaceAuditEntry, traceId: string) {
  const brandProfileId =
    entry.targetType === "brand_profile"
      ? validAuditIdentifier(entry.targetId)
      : validAuditIdentifier(entry.targetBrandProfileId);
  const platformAccountId =
    validAuditIdentifier(entry.targetPlatformAccountId) ??
    (entry.targetType === "channel" ? validAuditIdentifier(entry.targetId) : undefined);
  return {
    orgId: entry.orgId,
    occurredAt: new Date().toISOString(),
    traceId,
    requestId: entry.requestId,
    category: "audit" as const,
    action: entry.action,
    status: "succeeded" as const,
    source: entry.actor.apiKeyId === undefined ? ("web" as const) : ("api_key" as const),
    service: "api" as const,
    actorUserId: entry.actor.userId,
    ...(entry.actor.apiKeyId === undefined ? {} : { apiKeyId: entry.actor.apiKeyId }),
    ...(brandProfileId ? { brandProfileId } : {}),
    ...(platformAccountId ? { platformAccountId } : {}),
    details: {
      target_type: entry.targetType,
      target_id: entry.targetId,
      impersonated: entry.actor.impersonatedBy !== null,
      ...(brandProfileId ? { target_brand_profile_id: brandProfileId } : {}),
      ...(platformAccountId ? { target_platform_account_id: platformAccountId } : {}),
      ...(entry.targetPlatform ? { target_platform: entry.targetPlatform } : {}),
    },
  };
}

function logActivityLogMirrorFailure(traceId: string, cause: unknown): void {
  log(
    "warn",
    {
      environment: "unknown",
      service: "api",
      trace_id: traceId,
      version: "unknown",
    },
    {
      ...errorDiagnostic(cause),
      error_code: "activity_log_mirror_failed",
      event: "activity_log_mirror_failed",
      outcome: "skipped",
      retry_class: "none",
    },
  );
}

function mirrorAuditActivityLogEffect(
  client: EffectTransactionClient,
  entry: WorkspaceAuditEntry,
  traceId: string,
): Effect.Effect<void, DatabaseError> {
  const statement = buildActivityLogBatchStatement([auditMirrorEntry(entry, traceId)], {
    service: "api",
  });
  return Effect.gen(function* () {
    yield* client.query("SAVEPOINT activity_log_mirror");
    const mirrorExit = yield* Effect.exit(client.query(statement.text, statement.values));
    if (Exit.isSuccess(mirrorExit)) {
      yield* client.query("RELEASE SAVEPOINT activity_log_mirror");
      return;
    }
    yield* client.query("ROLLBACK TO SAVEPOINT activity_log_mirror");
    yield* client.query("RELEASE SAVEPOINT activity_log_mirror");
    logActivityLogMirrorFailure(traceId, Cause.squash(mirrorExit.cause));
  });
}

export function recordWorkspaceAuditEffect(
  client: EffectTransactionClient,
  entry: WorkspaceAuditEntry,
): Effect.Effect<void, DatabaseError> {
  return Effect.gen(function* () {
    yield* client.query(
      `INSERT INTO workspace_audit_entries (
         org_id, actor_user_id, actor_email, actor_display_name, impersonated_by,
         action, target_type, target_id, before_state, after_state, request_id
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10::jsonb, $11)`,
      [
        entry.orgId,
        entry.actor.userId,
        entry.actor.email,
        entry.actor.displayName,
        entry.actor.impersonatedBy,
        entry.action,
        entry.targetType,
        entry.targetId,
        entry.before === undefined ? null : JSON.stringify(entry.before),
        entry.after === undefined ? null : JSON.stringify(entry.after),
        entry.requestId,
      ],
    );
    const requestContext = yield* Effect.serviceOption(RequestContext);
    const traceId = Option.isSome(requestContext) ? requestContext.value.traceId : entry.requestId;
    yield* mirrorAuditActivityLogEffect(client, entry, traceId);
  });
}

interface InternalActorRow extends Record<string, unknown> {
  display_name: string | null;
  email: string;
  id: string;
}

export function auditActorFrom(row: InternalActorRow): AuditActor {
  return {
    displayName: row.display_name,
    email: row.email,
    impersonatedBy: null,
    userId: row.id,
  };
}

export function auditActorFromResolved(actor: ResolvedActor): AuditActor {
  return {
    ...(actor.apiKey ? { apiKeyId: actor.apiKey.id } : {}),
    displayName: actor.displayName,
    email: actor.email,
    impersonatedBy: actor.impersonatedBy ?? null,
    userId: actor.userId,
  };
}

export function recordWorkspaceAuditBestEffort(
  entry: WorkspaceAuditEntry,
): Effect.Effect<void, DatabaseError, Database> {
  return Effect.flatMap(Database, ({ system }) =>
    system?.connectionString
      ? withSystemTransactionEffect((client) => recordWorkspaceAuditEffect(client, entry))
      : Effect.void,
  );
}

export function recordWorkspaceAuditOnceBestEffort(
  entry: Omit<WorkspaceAuditEntry, "requestId">,
  operation: string,
  idempotencyKey: string,
): Effect.Effect<void, DatabaseError, Database> {
  return Effect.gen(function* () {
    const { system } = yield* Database;
    if (!system?.connectionString) return;
    const digest = yield* Effect.promise(() => sha256Hex(`${operation}\u0000${idempotencyKey}`));
    const requestId = `idempotency:${digest}`;
    yield* withSystemTransactionEffect((client) =>
      Effect.gen(function* () {
        yield* client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [requestId]);
        const existing = yield* client.query(
          `SELECT 1 FROM workspace_audit_entries
           WHERE org_id = $1 AND request_id = $2 AND action = $3 AND target_id = $4
           LIMIT 1`,
          [entry.orgId, requestId, entry.action, entry.targetId],
        );
        if (existing.rows.length === 0) {
          yield* recordWorkspaceAuditEffect(client, { ...entry, requestId });
        }
      }),
    );
  });
}
