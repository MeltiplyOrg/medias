import {
  API_KEY_PERMISSIONS,
  can,
  isUuid,
  type WorkspaceCapability,
  type WorkspaceRole,
} from "@medias/domain";
import { verifyPassword } from "better-auth/crypto";
import { Effect } from "effect";
import type { Hono } from "hono";
import type { ResolvedActor } from "./actor-types";
import { CoreApiError } from "./api-errors";
import { auditActorFromResolved, recordWorkspaceAuditEffect } from "./audit";
import { normalizeWorkspaceRole, requireActor } from "./authorization";
import { authRateLimitHit } from "./better-auth";
import { Database, type ApiWorkerEnvironment } from "./bindings";
import { issueApiKey, listApiKeys, revokeApiKey } from "./contract/api-keys";
import { NoContentResult } from "./contract/operation";
import { registerMutation, registerQuery } from "./contract/register";
import { sha256Hex } from "./crypto";
import { systemPoolFor, withSystemTransactionEffect } from "./database";

interface KeyMetadata extends Record<string, unknown> {
  id: string;
  name: string;
  permissions: WorkspaceCapability[];
  created_at: Date;
  expires_at: Date;
  revoked_at: Date | null;
  state: "active" | "revoked" | "expired";
}

function metadata(row: KeyMetadata, role: WorkspaceRole) {
  return {
    id: row.id,
    name: row.name,
    permissions: row.permissions,
    effective_permissions:
      row.state === "active" ? row.permissions.filter((p) => can(role, false, p)) : [],
    created_at: row.created_at.toISOString(),
    expires_at: row.expires_at.toISOString(),
    revoked_at: row.revoked_at?.toISOString() ?? null,
    state: row.state,
  };
}

function audit(actor: ResolvedActor, requestId: string, targetId: string, action: string) {
  return {
    actor: auditActorFromResolved(actor),
    orgId: actor.workspace.id,
    requestId,
    targetId,
    action,
    targetType: "api_key",
  };
}

function reauthenticate(actor: ResolvedActor, password: string) {
  return Effect.gen(function* () {
    const database = yield* Database;
    const retry = yield* Effect.promise(() =>
      authRateLimitHit(database, "api-key-issue", actor.userId, {
        maxAttempts: 30,
        windowSeconds: 600,
      }),
    );
    if (retry !== null)
      return yield* Effect.fail(
        new CoreApiError(429, "rate_limited", "Too many authentication attempts.", retry),
      );
    const account = yield* Effect.promise(() =>
      systemPoolFor(database).query<{ password: string }>(
        `SELECT password FROM "account" WHERE "userId" = $1 AND "providerId" = 'credential' LIMIT 1`,
        [actor.authUserId],
      ),
    );
    const hash = account.rows[0]?.password;
    if (!hash || !(yield* Effect.promise(() => verifyPassword({ hash, password })))) {
      return yield* Effect.fail(
        new CoreApiError(403, "reauthentication_failed", "Current password is incorrect."),
      );
    }
  });
}

const day = 86_400_000;
const maxLifetimeDays = 365;
const expirationClockSkewMs = 5 * 60_000;

function listKeysForActor(actor: ResolvedActor, limit: number, offset: number) {
  return withSystemTransactionEffect((client) =>
    Effect.gen(function* () {
      const { rows } = yield* client.query<KeyMetadata>(
        `SELECT id, name, permissions, created_at, expires_at, revoked_at,
            CASE WHEN revoked_at IS NOT NULL THEN 'revoked' WHEN expires_at <= statement_timestamp() THEN 'expired' ELSE 'active' END AS state
     FROM member_api_keys WHERE user_id = $1 AND org_id = $2
     ORDER BY created_at DESC, id DESC LIMIT $3 OFFSET $4`,
        [actor.userId, actor.workspace.id, limit + 1, offset],
      );
      return {
        items: rows.slice(0, limit).map((row) => metadata(row, actor.role)),
        has_more: rows.length > limit,
        grantable_permissions: API_KEY_PERMISSIONS.filter((p) => can(actor.role, false, p)),
      };
    }),
  );
}

export function resolveExpiration(issued: Date, expiresAt?: string) {
  const issuedMs = issued.getTime();
  const maxMs = issuedMs + maxLifetimeDays * day;
  if (!expiresAt) return Effect.succeed(new Date(issuedMs + 90 * day));
  const parsed = Date.parse(expiresAt);
  if (Number.isNaN(parsed) || parsed <= issuedMs || parsed > maxMs + expirationClockSkewMs) {
    return Effect.fail(
      new CoreApiError(422, "validation_error", "Expiration must be within the next 365 days."),
    );
  }
  return Effect.succeed(new Date(Math.min(parsed, maxMs)));
}

function insertApiKey(input: {
  actor: ResolvedActor;
  sessionId: string | undefined;
  requestId: string;
  body: { expires_at?: string; name: string; permissions: WorkspaceCapability[] };
  secret: string;
  id: string;
  digest: string;
}) {
  const { actor, sessionId, requestId, body, secret, id, digest } = input;
  return withSystemTransactionEffect((client) =>
    Effect.gen(function* () {
      const locked = yield* client.query<{ role: string }>(
        `SELECT m.role FROM users u JOIN org_members m ON m.user_id = u.id
     JOIN "session" s ON s."userId" = u.auth_user_id
     WHERE u.id = $1 AND m.org_id = $2 AND u.suspended_at IS NULL
       AND s.id = $3 AND s."expiresAt" > clock_timestamp() AND s."impersonatedBy" IS NULL
     FOR UPDATE OF u FOR SHARE OF s, m`,
        [actor.userId, actor.workspace.id, sessionId],
      );
      if (!locked.rows[0])
        return yield* Effect.fail(
          new CoreApiError(401, "authentication_required", "Authentication is required."),
        );
      const role = normalizeWorkspaceRole(locked.rows[0].role);
      if (body.permissions.some((p) => !can(role, false, p)))
        return yield* Effect.fail(
          new CoreApiError(403, "forbidden_role", "Cannot grant the selected permissions."),
        );
      const capacity = yield* client.query<{ full: boolean; issued: Date }>(
        `SELECT count(*) >= 20 AS full, statement_timestamp() AS issued FROM member_api_keys
     WHERE user_id = $1 AND revoked_at IS NULL AND expires_at > statement_timestamp()`,
        [actor.userId],
      );
      const capacityRow = capacity.rows[0];
      if (!capacityRow)
        return yield* Effect.fail(
          new CoreApiError(500, "internal_error", "Failed to check API key capacity."),
        );
      if (capacityRow.full)
        return yield* Effect.fail(
          new CoreApiError(409, "api_key_limit", "Revoke an active key before creating another."),
        );
      const expiresAt = yield* resolveExpiration(capacityRow.issued, body.expires_at);
      const key = {
        id,
        name: body.name,
        permissions: body.permissions,
        created_at: capacityRow.issued,
        expires_at: expiresAt,
        revoked_at: null,
        state: "active" as const,
      };
      yield* client.query(
        `INSERT INTO member_api_keys (id, user_id, org_id, name, permissions, digest, created_at, expires_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [
          id,
          actor.userId,
          actor.workspace.id,
          key.name,
          key.permissions,
          digest,
          capacityRow.issued,
          key.expires_at,
        ],
      );
      yield* recordWorkspaceAuditEffect(client, audit(actor, requestId, id, "api_key.issued"));
      return { replayed: false, value: { key: metadata(key, role), secret } };
    }),
  );
}

function revokeKeyForActor(actor: ResolvedActor, requestId: string, id: string) {
  return withSystemTransactionEffect((client) =>
    Effect.gen(function* () {
      const missing = new CoreApiError(404, "not_found", "The API key was not found.");
      if (!isUuid(id)) return yield* Effect.fail(missing);
      const result = yield* client.query<{ revoked_at: Date | null }>(
        "SELECT revoked_at FROM member_api_keys WHERE id = $1 AND user_id = $2 AND org_id = $3 FOR UPDATE",
        [id, actor.userId, actor.workspace.id],
      );
      if (!result.rows[0]) return yield* Effect.fail(missing);
      if (!result.rows[0].revoked_at) {
        yield* client.query(
          "UPDATE member_api_keys SET revoked_at = clock_timestamp() WHERE id = $1",
          [id],
        );
        yield* recordWorkspaceAuditEffect(client, audit(actor, requestId, id, "api_key.revoked"));
      }
      return new NoContentResult(false);
    }),
  );
}

export function registerApiKeyRoutes(app: Hono<ApiWorkerEnvironment>) {
  registerQuery(app, listApiKeys, (c, _, { limit, offset }) =>
    listKeysForActor(requireActor(c), limit, offset),
  );

  registerMutation(app, issueApiKey, (c, { body }) =>
    Effect.gen(function* () {
      const actor = requireActor(c);
      yield* reauthenticate(actor, body.current_password);
      const id = crypto.randomUUID();
      const entropy = Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) =>
        byte.toString(16).padStart(2, "0"),
      ).join("");
      const secret = `mlt_key_${id}.${entropy}`;
      const digest = yield* Effect.promise(() => sha256Hex(secret));
      return yield* insertApiKey({
        actor,
        sessionId: c.get("identity").sessionId,
        requestId: c.get("requestId"),
        body,
        secret,
        id,
        digest,
      });
    }),
  );

  registerMutation(app, revokeApiKey, (c, { params: { key_id: id } }) =>
    revokeKeyForActor(requireActor(c), c.get("requestId"), id),
  );
}
