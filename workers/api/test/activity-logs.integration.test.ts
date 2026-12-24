import { runnerFor } from "../test-support/bindings";
import { integrationDatabaseUrl } from "../../../scripts/lib/integration-database";
import type { JwtIdentity } from "@medias/auth";
import { ProviderRegistry } from "@medias/providers";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";

import { type ResolvedActor } from "../src/actor-resolution";
import { createApiApp } from "../src/app";
import { withSystemTransactionEffect } from "../src/database";
import type { ApiRuntimeEnv } from "../src/bindings";

const connectionString = process.env.MEDIAS_DATABASE_TEST_URL;
if (!connectionString) {
  throw new Error("MEDIAS_DATABASE_TEST_URL is required for PostgreSQL integration suites");
}

const env = {
  ALLOWED_ORIGINS: "http://localhost:3000",
  APP_URL: "http://localhost:3000",
  DB_AUTHENTICATED: { connectionString } as Hyperdrive,
  DB_SYSTEM: {
    connectionString: integrationDatabaseUrl(connectionString, "system"),
  } as Hyperdrive,
  ENVIRONMENT: "test",
  VERSION: "1.0.0-target.0",
} satisfies ApiRuntimeEnv;
const runBound = runnerFor(env);

const organizationId = "23000000-0000-4000-8000-000000000001";
const userId = "23000000-0000-4000-8000-000000000002";
const authUserId = "auth_activity_integration";
const requestId = "api-activity-integration-1";
const idempotencyKey = "api-activity-integration-idem-1";
const inboundTrace = "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01";
const traceId = "4bf92f3577b34da6a3ce929d0e0e4736";
const brandProfileId = "23000000-0000-4000-8000-000000000011";
const channelAccountId = "23000000-0000-4000-8000-000000000012";
const rescheduleDistributionId = "23000000-0000-4000-8000-000000000013";
const reschedulePostId = "23000000-0000-4000-8000-000000000014";
const deleteProfileId = "23000000-0000-4000-8000-000000000015";
const deleteAccountId = "23000000-0000-4000-8000-000000000016";
const inviteeAuthUserId = "activity_invitee_auth";
const inviteeEmail = "invitee-activity@medias.local";

const actor: ResolvedActor = {
  authUserId,
  claims: {
    organizationId,
    organizationRole: "admin",
    subject: authUserId,
    userId,
  },
  displayName: "Activity Fixture Admin",
  email: "activity-fixture@medias.local",
  isInstallationOwner: false,
  role: "admin",
  userId,
  workspace: {
    id: organizationId,
    name: "Activity Fixture Workspace",
    slug: "activity-fixture-workspace",
  },
};

const identity: JwtIdentity = {
  email: actor.email,
  name: actor.displayName ?? undefined,
  subject: authUserId,
};

async function sql<Row extends Record<string, unknown>>(
  text: string,
  values: readonly unknown[] = [],
): Promise<Row[]> {
  const result = await runBound(
    withSystemTransactionEffect((client) => client.query<Row>(text, values)),
  );
  return result.rows;
}

async function deleteExtendedFixture(): Promise<void> {
  await sql("DELETE FROM outbox_events WHERE org_id = $1", [organizationId]);
  await sql("DELETE FROM platform_accounts WHERE org_id = $1", [organizationId]);
  await sql("DELETE FROM distributions WHERE org_id = $1", [organizationId]);
  await sql("DELETE FROM posts WHERE org_id = $1", [organizationId]);
  await sql("DELETE FROM brand_profiles WHERE org_id = $1", [organizationId]);
  await sql("DELETE FROM workspace_invitations WHERE org_id = $1", [organizationId]);
  await sql('DELETE FROM "user" WHERE id = $1', [inviteeAuthUserId]);
}

async function deleteFixture(): Promise<void> {
  await deleteExtendedFixture();
  await sql("DELETE FROM organizations WHERE id = $1", [organizationId]);
  await sql("DELETE FROM users WHERE id = $1", [userId]);
  await sql('DELETE FROM "user" WHERE id = $1', [authUserId]);
}

function activityApp() {
  return createApiApp({
    providerRegistry: new ProviderRegistry(),
    resolveActor: async () => actor,
    verifyJwtToken: async () => identity,
  });
}

interface ActivityDetailsView {
  readonly target_brand_profile_id?: string;
  readonly target_id?: string;
  readonly target_platform?: string;
  readonly target_platform_account_id?: string;
  readonly target_type?: string;
}

interface OutboxPayloadView {
  readonly brand_profile_id?: string;
  readonly distribution_id?: string;
  readonly platform?: string;
  readonly platform_account_id?: string;
  readonly request_id?: string;
  readonly traceparent?: string;
}

interface ActivityRow extends Record<string, unknown> {
  action: string;
  brand_profile_id: string | null;
  category: string;
  details: ActivityDetailsView;
  distribution_id: string | null;
  platform: string | null;
  platform_account_id: string | null;
  post_id: string | null;
  request_id: string | null;
  route: string | null;
  status: string;
  trace_id: string;
}

async function logsForRequest(request: string): Promise<ActivityRow[]> {
  return sql<ActivityRow>(
    `SELECT action, brand_profile_id, category, details, distribution_id, platform,
            platform_account_id, post_id, request_id, route, status, trace_id
     FROM activity_logs
     WHERE org_id = $1 AND request_id = $2
     ORDER BY category`,
    [organizationId, request],
  );
}

describe("API activity logs with PostgreSQL", () => {
  beforeAll(async () => {
    await deleteFixture();
    await sql(
      `INSERT INTO "user" (id, name, email, "emailVerified")
       VALUES ($1, $2, $3, TRUE)`,
      [authUserId, actor.displayName, actor.email],
    );
    await sql(
      `INSERT INTO users (id, auth_user_id, email, display_name)
       VALUES ($1, $2, $3, $4)`,
      [userId, authUserId, actor.email, actor.displayName],
    );
    await sql(
      `INSERT INTO organizations (id, name, slug)
       VALUES ($1, $2, $3)`,
      [organizationId, actor.workspace.name, actor.workspace.slug],
    );
    await sql(
      `INSERT INTO org_members (org_id, user_id, role)
       VALUES ($1, $2, 'admin')`,
      [organizationId, userId],
    );
  });

  afterAll(async () => {
    await deleteFixture();
  });

  it("writes a non-blocking api_request row and mirrors workspace audit in the same trace", async () => {
    const app = createApiApp({
      resolveActor: async () => actor,
      verifyJwtToken: async () => identity,
    });

    const response = await app.fetch(
      new Request(`http://example.test/api/v1/workspaces/${organizationId}`, {
        body: JSON.stringify({ name: "Activity Fixture Renamed" }),
        headers: {
          Authorization: "Bearer test-only.jwt",
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey,
          "X-Request-ID": requestId,
          traceparent: inboundTrace,
        },
        method: "PATCH",
      }),
      env,
    );

    expect(response.status).toBe(200);
    const renamed = await sql<{ name: string }>("SELECT name FROM organizations WHERE id = $1", [
      organizationId,
    ]);
    expect(renamed[0]?.name).toBe("Activity Fixture Renamed");

    const audit = await sql<{ action: string; target_type: string; target_id: string }>(
      "SELECT action, target_type, target_id FROM workspace_audit_entries WHERE org_id = $1 AND request_id = $2",
      [organizationId, requestId],
    );
    expect(audit).toEqual([
      { action: "workspace.renamed", target_id: organizationId, target_type: "workspace" },
    ]);

    const logs = await sql<{
      action: string;
      actor_user_id: string | null;
      brand_profile_id: string | null;
      category: string;
      details: { target_type?: string; target_id?: string };
      distribution_id: string | null;
      error_code: string | null;
      http_method: string | null;
      http_status: number | null;
      platform: string | null;
      request_id: string;
      route: string | null;
      service: string;
      source: string;
      status: string;
      trace_id: string;
    }>(
      `SELECT action, actor_user_id, brand_profile_id, category, details,
              distribution_id, error_code, http_method, http_status, platform,
              request_id, route, service, source, status, trace_id
       FROM activity_logs
       WHERE org_id = $1 AND request_id = $2
       ORDER BY category`,
      [organizationId, requestId],
    );
    expect(logs).toHaveLength(2);
    const apiRequest = logs.find((row) => row.category === "api_request");
    const auditLog = logs.find((row) => row.category === "audit");
    expect(apiRequest).toMatchObject({
      action: "workspaces.update",
      category: "api_request",
      http_method: "PATCH",
      http_status: 200,
      request_id: requestId,
      route: "/api/v1/workspaces/:workspaceId",
      service: "api",
      source: "web",
      status: "succeeded",
      trace_id: traceId,
      actor_user_id: userId,
      error_code: null,
      brand_profile_id: null,
      distribution_id: null,
      platform: null,
    });
    expect(auditLog).toMatchObject({
      action: "workspace.renamed",
      category: "audit",
      request_id: requestId,
      service: "api",
      status: "succeeded",
      trace_id: traceId,
      actor_user_id: userId,
    });
    expect(auditLog?.details).toMatchObject({
      target_type: "workspace",
      target_id: organizationId,
    });

    const rollups = await sql<{ category: string; events: number }>(
      `SELECT category, SUM(event_count)::int AS events
       FROM activity_log_rollups_hourly
       WHERE org_id = $1
       GROUP BY category
       ORDER BY category`,
      [organizationId],
    );
    expect(rollups).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ category: "api_request" }),
        expect.objectContaining({ category: "audit" }),
      ]),
    );
    expect(rollups.every((row) => row.events >= 1)).toBe(true);
  });

  it("preserves deleted channel identifiers in disconnect logs and mirrors audit trace", async () => {
    await deleteExtendedFixture();
    await sql(
      `INSERT INTO brand_profiles (id, org_id, name, color)
       VALUES ($1, $2, 'Activity Channel Brand', '#1d4ed8')`,
      [brandProfileId, organizationId],
    );
    await sql(
      `INSERT INTO platform_accounts
         (id, org_id, brand_profile_id, platform, platform_user_id,
          display_name, access_token, scopes, connection_status)
       VALUES ($1, $2, $3, 'youtube', 'activity-channel-1',
               'Activity Channel', 'encrypted-token', ARRAY['upload'], 'connected')`,
      [channelAccountId, organizationId, brandProfileId],
    );
    const disconnectRequestId = "api-activity-disconnect-1";
    const response = await activityApp().fetch(
      new Request(`http://example.test/api/v1/platforms/${channelAccountId}`, {
        headers: {
          Authorization: "Bearer test-only.jwt",
          "Idempotency-Key": "api-activity-disconnect-key-1",
          "X-Request-ID": disconnectRequestId,
          traceparent: inboundTrace,
        },
        method: "DELETE",
      }),
      env,
    );
    expect(response.status).toBe(204);
    expect(await sql("SELECT id FROM platform_accounts WHERE id = $1", [channelAccountId])).toEqual(
      [],
    );

    const logs = await logsForRequest(disconnectRequestId);
    const apiRequest = logs.find((row) => row.category === "api_request");
    const channel = logs.find((row) => row.action === "channel.disconnect");
    expect(apiRequest).toMatchObject({
      action: "platforms.disconnect",
      brand_profile_id: brandProfileId,
      platform: "youtube",
      platform_account_id: null,
      post_id: null,
      request_id: disconnectRequestId,
      route: "/api/v1/platforms/:accountId",
      status: "succeeded",
      trace_id: traceId,
    });
    expect(apiRequest?.details).toMatchObject({
      target_brand_profile_id: brandProfileId,
      target_platform: "youtube",
      target_platform_account_id: channelAccountId,
    });
    expect(channel).toMatchObject({
      brand_profile_id: brandProfileId,
      platform: "youtube",
      platform_account_id: null,
      request_id: disconnectRequestId,
      status: "succeeded",
      trace_id: traceId,
    });
    expect(channel?.details).toMatchObject({
      target_brand_profile_id: brandProfileId,
      target_platform: "youtube",
      target_platform_account_id: channelAccountId,
    });

    const [audit] = await sql<ActivityRow>(
      `SELECT action, brand_profile_id, category, details, distribution_id,
              platform, platform_account_id, post_id, request_id, route,
              status, trace_id
       FROM activity_logs
       WHERE org_id = $1 AND action = 'channel.disconnected'
         AND details->>'target_id' = $2
       ORDER BY occurred_at DESC
       LIMIT 1`,
      [organizationId, channelAccountId],
    );
    expect(audit).toMatchObject({
      action: "channel.disconnected",
      brand_profile_id: brandProfileId,
      category: "audit",
      status: "succeeded",
      trace_id: traceId,
    });
    expect(audit?.details).toMatchObject({
      target_brand_profile_id: brandProfileId,
      target_platform: "youtube",
      target_platform_account_id: channelAccountId,
    });

    const replay = await activityApp().fetch(
      new Request(`http://example.test/api/v1/platforms/${channelAccountId}`, {
        headers: {
          Authorization: "Bearer test-only.jwt",
          "Idempotency-Key": "api-activity-disconnect-key-1",
          "X-Request-ID": "api-activity-disconnect-replay-1",
        },
        method: "DELETE",
      }),
      env,
    );
    expect(replay.status).toBe(204);
    const replayed = await logsForRequest("api-activity-disconnect-replay-1");
    expect(replayed.map((row) => row.action)).toEqual(["platforms.disconnect"]);
  });

  it("correlates brand-profile deletion revocations and preserves deleted profile identifiers", async () => {
    await deleteExtendedFixture();
    await sql(
      `INSERT INTO brand_profiles (id, org_id, name, color)
       VALUES ($1, $2, 'Activity Delete Brand', '#1d4ed8')`,
      [deleteProfileId, organizationId],
    );
    await sql(
      `INSERT INTO platform_accounts
         (id, org_id, brand_profile_id, platform, platform_user_id,
          display_name, access_token, scopes, connection_status)
       VALUES ($1, $2, $3, 'youtube', 'activity-delete-channel',
               'Activity Delete Channel', 'encrypted-token', ARRAY['upload'], 'connected')`,
      [deleteAccountId, organizationId, deleteProfileId],
    );
    const deleteRequestId = "api-activity-delete-profile-1";
    const response = await activityApp().fetch(
      new Request(`http://example.test/api/v1/brand-profiles/${deleteProfileId}`, {
        headers: {
          Authorization: "Bearer test-only.jwt",
          "Idempotency-Key": "api-activity-delete-profile-key-1",
          "X-Request-ID": deleteRequestId,
          traceparent: inboundTrace,
        },
        method: "DELETE",
      }),
      env,
    );
    expect(response.status).toBe(200);
    expect(await sql("SELECT id FROM brand_profiles WHERE id = $1", [deleteProfileId])).toEqual([]);

    const [revocation] = await sql<{ payload: OutboxPayloadView }>(
      `SELECT payload
       FROM outbox_events
       WHERE org_id = $1 AND topic = 'channel.revocation.requested' AND aggregate_id = $2`,
      [organizationId, deleteAccountId],
    );
    expect(revocation?.payload).toMatchObject({
      brand_profile_id: deleteProfileId,
      platform: "youtube",
      platform_account_id: deleteAccountId,
      request_id: deleteRequestId,
      traceparent: inboundTrace,
    });

    const logs = await logsForRequest(deleteRequestId);
    const apiRequest = logs.find((row) => row.category === "api_request");
    expect(apiRequest).toMatchObject({
      action: "brand_profiles.delete",
      brand_profile_id: null,
      request_id: deleteRequestId,
      route: "/api/v1/brand-profiles/:profileId",
      status: "succeeded",
      trace_id: traceId,
    });
    expect(apiRequest?.details).toMatchObject({ target_brand_profile_id: deleteProfileId });

    const [audit] = await sql<ActivityRow>(
      `SELECT action, brand_profile_id, category, details, distribution_id,
              platform, platform_account_id, post_id, request_id, route,
              status, trace_id
       FROM activity_logs
       WHERE org_id = $1 AND action = 'brand_profile.deleted'
         AND details->>'target_id' = $2
       ORDER BY occurred_at DESC
       LIMIT 1`,
      [organizationId, deleteProfileId],
    );
    expect(audit).toMatchObject({
      action: "brand_profile.deleted",
      brand_profile_id: null,
      category: "audit",
      status: "succeeded",
      trace_id: traceId,
    });
    expect(audit?.details).toMatchObject({ target_brand_profile_id: deleteProfileId });
  });

  it("includes request_id on distribution reschedule outbox commands", async () => {
    await deleteExtendedFixture();
    await sql(
      `INSERT INTO brand_profiles (id, org_id, name, color)
       VALUES ($1, $2, 'Activity Schedule Brand', '#1d4ed8')`,
      [brandProfileId, organizationId],
    );
    await sql(
      `INSERT INTO posts (id, org_id, brand_profile_id, title, default_text, status)
       VALUES ($1, $2, $3, 'Activity Schedule Post', 'Caption', 'active')`,
      [reschedulePostId, organizationId, brandProfileId],
    );
    await sql(
      `INSERT INTO distributions
         (id, org_id, brand_profile_id, post_id, platform, status, scheduled_at)
       VALUES ($1, $2, $3, $4, 'youtube', 'scheduled', now() + INTERVAL '2 hours')`,
      [rescheduleDistributionId, organizationId, brandProfileId, reschedulePostId],
    );
    const rescheduleRequestId = "api-activity-reschedule-1";
    const scheduledAt = new Date(Date.now() + 3_600_000).toISOString();
    const response = await activityApp().fetch(
      new Request(`http://example.test/api/v1/distributions/${rescheduleDistributionId}`, {
        body: JSON.stringify({ scheduled_at: scheduledAt }),
        headers: {
          Authorization: "Bearer test-only.jwt",
          "Content-Type": "application/json",
          "Idempotency-Key": "api-activity-reschedule-key-1",
          "X-Request-ID": rescheduleRequestId,
          traceparent: inboundTrace,
        },
        method: "PATCH",
      }),
      env,
    );
    expect(response.status).toBe(200);

    const [outbox] = await sql<{ payload: OutboxPayloadView }>(
      `SELECT payload
       FROM outbox_events
       WHERE org_id = $1 AND aggregate_id = $2 AND topic = 'distribution.publish.requested'`,
      [organizationId, rescheduleDistributionId],
    );
    expect(outbox?.payload).toMatchObject({
      distribution_id: rescheduleDistributionId,
      request_id: rescheduleRequestId,
      traceparent: inboundTrace,
    });

    const logs = await logsForRequest(rescheduleRequestId);
    const apiRequest = logs.find((row) => row.category === "api_request");
    expect(apiRequest).toMatchObject({
      action: "distributions.update",
      brand_profile_id: brandProfileId,
      distribution_id: rescheduleDistributionId,
      request_id: rescheduleRequestId,
      status: "succeeded",
      trace_id: traceId,
    });
  });

  it("mirrors invitation acceptance with the request trace during actor resolution", async () => {
    await deleteExtendedFixture();
    await sql(
      `INSERT INTO "user" (id, name, email, "emailVerified")
       VALUES ($1, 'Activity Invitee', $2, TRUE)`,
      [inviteeAuthUserId, inviteeEmail],
    );
    await sql(
      `INSERT INTO workspace_invitations
         (org_id, email, role, invited_by, token_hash, expires_at)
       VALUES ($1, $2, 'viewer', $3, 'activity-invitation-token-1', now() + INTERVAL '1 day')`,
      [organizationId, inviteeEmail, userId],
    );
    const inviteRequestId = "api-activity-invitation-request-1";
    const inviteeIdentity: JwtIdentity = {
      email: inviteeEmail,
      emailVerified: true,
      name: "Activity Invitee",
      subject: inviteeAuthUserId,
    };
    const app = createApiApp({
      providerRegistry: new ProviderRegistry(),
      verifyJwtToken: async () => inviteeIdentity,
    });
    const response = await app.fetch(
      new Request("http://example.test/api/v1/activity-probe", {
        headers: {
          Authorization: "Bearer test-only.jwt",
          "X-Request-ID": inviteRequestId,
          traceparent: inboundTrace,
        },
        method: "POST",
      }),
      env,
    );
    expect(response.status).toBe(404);

    const [mirrored] = await sql<ActivityRow>(
      `SELECT action, brand_profile_id, category, details, distribution_id,
              platform, platform_account_id, post_id, request_id, route,
              status, trace_id
       FROM activity_logs
       WHERE org_id = $1 AND action = 'invitation.accepted'
         AND request_id = $2
       ORDER BY occurred_at DESC
       LIMIT 1`,
      [organizationId, inviteRequestId],
    );
    expect(mirrored).toMatchObject({
      action: "invitation.accepted",
      category: "audit",
      request_id: inviteRequestId,
      status: "succeeded",
      trace_id: traceId,
    });
    expect(mirrored?.details).toMatchObject({ target_type: "invitation" });

    const [requestLog] = await sql<{ request_id: string | null; trace_id: string }>(
      `SELECT request_id, trace_id
       FROM activity_logs
       WHERE category = 'api_request' AND request_id = $1
       ORDER BY occurred_at DESC
       LIMIT 1`,
      [inviteRequestId],
    );
    expect(requestLog).toMatchObject({ request_id: inviteRequestId, trace_id: traceId });
  });
});
