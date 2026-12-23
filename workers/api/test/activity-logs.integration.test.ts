import { runnerFor } from "../test-support/bindings";
import { integrationDatabaseUrl } from "../../../scripts/lib/integration-database";
import type { JwtIdentity } from "@medias/auth";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";

import type { ResolvedActor } from "../src/actor-resolution";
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

async function deleteFixture(): Promise<void> {
  await sql("DELETE FROM organizations WHERE id = $1", [organizationId]);
  await sql("DELETE FROM users WHERE id = $1", [userId]);
  await sql('DELETE FROM "user" WHERE id = $1', [authUserId]);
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
});
