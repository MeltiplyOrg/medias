import type { JwtIdentity } from "@medias/auth";
import type { ResolvedActor } from "./actor-types";
import {
  resolveActor,
  resolvedActor,
  requestedWorkspaceId,
  type ExistingMembershipRow,
} from "./actor-resolution";
import { CoreApiError } from "./api-errors";
import { activeIdentity } from "./auth-policy";
import type { DatabaseBinding } from "./bindings";
import { lazySystemPoolFor } from "./database-module";
import { requiresEmailVerification, type DeploymentSettingsEnv } from "./env";

interface SessionActorRow extends ExistingMembershipRow {
  auth_email: string;
  auth_email_verified: boolean;
  auth_name: string;
  client_channel: "web" | "cli" | "unknown";
  session_impersonated_by: string | null;
}

const sessionActorSql = `SELECT u.id, u.auth_user_id, u.email, u.display_name,
             u.installation_owner, u.suspended_at,
             o.id AS workspace_id, o.name AS workspace_name,
             o.slug AS workspace_slug, membership.role AS workspace_role,
             auth_user.email AS auth_email,
             auth_user.name AS auth_name,
             auth_user."emailVerified" AS auth_email_verified,
             s."clientChannel" AS client_channel,
             s."impersonatedBy" AS session_impersonated_by
      FROM "session" s
      JOIN "user" auth_user ON auth_user.id = s."userId"
      JOIN users u ON u.auth_user_id = auth_user.id
      JOIN org_members membership ON membership.user_id = u.id
      JOIN organizations o ON o.id = membership.org_id
      WHERE s.id = $1 AND auth_user.id = $2 AND s."expiresAt" > now()
        AND u.email = auth_user.email
        AND u.display_name IS NOT DISTINCT FROM auth_user.name
        AND ($3::uuid IS NULL OR o.id = $3)
        AND (NOT u.installation_owner OR membership.role = 'admin')
      ORDER BY membership.created_at ASC,
              (o.slug = 'workspace-' || replace(u.id::text, '-', '')) DESC,
              o.id ASC
      LIMIT 1`;

function sessionActorIdentity(
  tokenIdentity: JwtIdentity,
  row: SessionActorRow,
  env: DeploymentSettingsEnv,
): JwtIdentity {
  if (row.suspended_at !== null) {
    throw new CoreApiError(403, "account_suspended", "This account is suspended.");
  }
  const verificationBypassed = !requiresEmailVerification(env);
  if (!row.auth_email_verified && !verificationBypassed) {
    throw new CoreApiError(403, "email_verification_required", "Verify your email to continue.");
  }
  return {
    ...tokenIdentity,
    clientChannel: row.client_channel,
    email: row.auth_email,
    emailVerified: row.auth_email_verified || verificationBypassed,
    ...(row.session_impersonated_by ? { impersonatedBy: row.session_impersonated_by } : {}),
    name: row.auth_name,
  };
}

export async function resolveSessionActor(
  database: DatabaseBinding,
  tokenIdentity: JwtIdentity,
  request: Request,
  requestId: string,
  env: DeploymentSettingsEnv,
): Promise<{ actor: ResolvedActor; identity: JwtIdentity }> {
  if (!tokenIdentity.sessionId) {
    throw new CoreApiError(401, "authentication_required", "Authentication is required.");
  }
  const requested = requestedWorkspaceId(request);
  if (database.system?.connectionString.trim()) {
    const pool = await lazySystemPoolFor(database);
    const result = await pool.query<SessionActorRow>(sessionActorSql, [
      tokenIdentity.sessionId,
      tokenIdentity.subject,
      requested ?? null,
    ]);
    const row = result.rows[0];
    if (row) {
      const identity = sessionActorIdentity(tokenIdentity, row, env);
      return {
        actor: resolvedActor(
          row,
          {
            id: row.workspace_id,
            name: row.workspace_name,
            slug: row.workspace_slug,
            role: row.workspace_role,
          },
          row.session_impersonated_by,
        ),
        identity,
      };
    }
  }
  const identity = await activeIdentity(env, database, tokenIdentity);
  return {
    actor: await resolveActor(database, identity, request, requestId, env),
    identity,
  };
}
