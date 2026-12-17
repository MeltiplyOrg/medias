import { timingSafeEqual } from "node:crypto";
import { can, type WorkspaceCapability } from "@medias/domain";
import { resolvedActor, type ResolvedActor } from "./actor-resolution";
import { CoreApiError } from "./api-errors";
import type { DatabaseBinding } from "./bindings";
import { sha256Hex } from "./crypto";
import { lazySystemPoolFor } from "./database-module";
import { requiresEmailVerification, type ApiWorkerEnv } from "./env";

const tokenPattern = /^mlt_key_([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})\.[0-9a-f]{64}$/;

interface KeyRow extends Record<string, unknown> {
  auth_user_id: string;
  digest: string;
  display_name: string;
  email: string;
  email_verified: boolean;
  id: string;
  permissions: WorkspaceCapability[];
  workspace_id: string;
  name: string;
  role: string;
  slug: string;
}

function invalidKey() {
  return new CoreApiError(401, "authentication_required", "Authentication is required.");
}

export function insufficientScope() {
  return new CoreApiError(
    403,
    "insufficient_api_key_scope",
    "The API key does not permit this operation.",
  );
}

export async function resolveApiKey(
  database: DatabaseBinding,
  env: ApiWorkerEnv,
  token: string,
): Promise<ResolvedActor> {
  const id = tokenPattern.exec(token)?.[1];
  if (!id) throw invalidKey();
  const digest = await sha256Hex(token);
  const pool = await lazySystemPoolFor(database);
  const result = await pool.query<KeyRow>(
    `SELECT k.digest, k.permissions, u.id, u.auth_user_id, a.email, a.name AS display_name,
            a."emailVerified" AS email_verified, o.id AS workspace_id, o.name, o.slug, m.role
     FROM member_api_keys k
     JOIN users u ON u.id = k.user_id
     JOIN "user" a ON a.id = u.auth_user_id
     JOIN org_members m ON m.user_id = k.user_id AND m.org_id = k.org_id
     JOIN organizations o ON o.id = m.org_id
     WHERE k.id = $1 AND k.revoked_at IS NULL AND k.expires_at > clock_timestamp()
       AND u.suspended_at IS NULL AND NOT coalesce(a.banned, false)`,
    [id],
  );
  const row = result.rows[0];
  const encoder = new TextEncoder();
  if (!row || !timingSafeEqual(encoder.encode(digest), encoder.encode(row.digest)))
    throw invalidKey();
  if (!row.email_verified && requiresEmailVerification(env)) {
    throw new CoreApiError(403, "email_verification_required", "Verify your email to continue.");
  }
  const actor = resolvedActor(
    { ...row, suspended_at: null, installation_owner: false },
    { id: row.workspace_id, name: row.name, role: row.role, slug: row.slug },
  );
  actor.apiKey = { id, permissions: row.permissions.filter((p) => can(actor.role, false, p)) };
  return actor;
}
