import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { z } from "zod";
import {
  createActivityLogWriter,
  type ActivityLogInput,
  type ActivityLogTransactionRunner,
} from "@medias/observability";

import type { ResolvedActor } from "../src/actor-types";
import type { ActivityLogEntry as Entry } from "../src/contract/logs";
import { createApiApp } from "../src/app";
import type { ApiRuntimeEnv } from "../src/bindings";
import { authenticatedPoolFor, systemPoolFor, withSystemTransactionEffect } from "../src/database";
import { databaseOf, runnerFor } from "../test-support/bindings";
import { integrationDatabaseUrl } from "../../../scripts/lib/integration-database";

const connectionString = process.env.MEDIAS_DATABASE_TEST_URL;
if (!connectionString) {
  throw new Error("MEDIAS_DATABASE_TEST_URL is required for PostgreSQL integration suites");
}

const env: ApiRuntimeEnv = {
  ALLOWED_ORIGINS: "http://localhost:3000",
  APP_URL: "http://localhost:3000",
  DB_AUTHENTICATED: { connectionString } as Hyperdrive,
  DB_SYSTEM: {
    connectionString: integrationDatabaseUrl(connectionString, "system"),
  } as Hyperdrive,
  ENVIRONMENT: "test",
  REQUIRE_EMAIL_VERIFICATION: "false",
  VERSION: "logs-integration",
};

const runBound = runnerFor(env);

async function rows<Row extends Record<string, unknown>>(
  text: string,
  values: readonly unknown[] = [],
): Promise<Row[]> {
  const result = await runBound(
    withSystemTransactionEffect((client) => client.query<Row>(text, values)),
  );
  return result.rows;
}

const suffix = randomUUID().slice(0, 8);
const orgId = randomUUID();
const foreignOrgId = randomUUID();
const brandA = randomUUID();
const brandB = randomUUID();
const channelA = randomUUID();
const channelB = randomUUID();
const apiKeyId = randomUUID();
const postId1 = randomUUID();
const distributionId1 = randomUUID();
const assetId1 = randomUUID();
const adminUserId = "10000000-0000-4000-8000-000000000002";
const editorUserId = "10000000-0000-4000-8000-000000000003";
const foreignActorUserId = "10000000-0000-4000-8000-000000000004";

const windowFrom = "2026-12-01T00:00:00Z";
const windowTo = "2026-12-04T00:00:00Z";
const windowParams = { from: windowFrom, to: windowTo } as const;

function actorFor(
  workspaceId: string,
  role: "admin" | "editor",
  user: { userId: string; subject: string; email: string; displayName: string },
  options: { impersonatedBy?: string } = {},
): ResolvedActor {
  return {
    authUserId: user.subject,
    claims: {
      organizationId: workspaceId,
      organizationRole: role,
      subject: user.subject,
      userId: user.userId,
    },
    displayName: user.displayName,
    email: user.email,
    ...(options.impersonatedBy ? { impersonatedBy: options.impersonatedBy } : {}),
    isInstallationOwner: false,
    role,
    userId: user.userId,
    workspace: { id: workspaceId, name: "Logs Integration", slug: `logs-int-${suffix}` },
  };
}

const adminUser = {
  displayName: "Beta Admin",
  email: "beta@medias.local",
  subject: "auth_user_local_beta",
  userId: adminUserId,
};
const editorUser = {
  displayName: "Gamma Editor",
  email: "gamma@medias.local",
  subject: "auth_user_local_gamma",
  userId: editorUserId,
};

const admin = actorFor(orgId, "admin", adminUser);
const editor = actorFor(orgId, "editor", editorUser);
const foreignAdmin = actorFor(foreignOrgId, "admin", adminUser);
const impersonatingAdmin = actorFor(orgId, "admin", adminUser, {
  impersonatedBy: "operator-subject",
});

function makeApp(actor: ResolvedActor) {
  return createApiApp({
    resolveActor: async () => actor,
    verifyJwtToken: async () => ({
      email: actor.email,
      name: actor.displayName ?? "Test User",
      subject: actor.authUserId,
    }),
  });
}

const apps = new Map<string, ReturnType<typeof createApiApp>>();

function appFor(actor: ResolvedActor) {
  const key = `${actor.workspace.id}:${actor.role}:${actor.userId}:${actor.impersonatedBy ?? ""}`;
  let app = apps.get(key);
  if (!app) {
    app = makeApp(actor);
    apps.set(key, app);
  }
  return app;
}

function request(
  actor: ResolvedActor,
  path: string,
  options: {
    readonly env?: ApiRuntimeEnv;
    readonly headers?: Record<string, string>;
    readonly requestId?: string;
  } = {},
) {
  return appFor(actor).request(
    path,
    {
      headers: {
        Authorization: "Bearer test-only.jwt",
        "X-Request-ID": options.requestId ?? "logs-integration-request",
        "X-Workspace-ID": actor.workspace.id,
        ...options.headers,
      },
      method: "GET",
    },
    options.env ?? env,
  );
}

function urlWithParams(path: string, params: Record<string, string | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) search.set(key, value);
  }
  const query = search.toString();
  return query.length > 0 ? `${path}?${query}` : path;
}

interface ListBody {
  entries: Entry[];
  has_more: boolean;
  newest_cursor: string | null;
  next_cursor: string | null;
  retention_days: number;
}

interface HistogramBody {
  bucket_seconds: number;
  buckets: {
    end: string;
    failed: number;
    other: number;
    start: string;
    succeeded: number;
    total: number;
  }[];
  from: string;
  source: "raw" | "rollup";
  summary: {
    avg_duration_ms: number;
    error_count: number;
    error_rate: number;
    max_duration_ms: number;
    p95_duration_ms: number | null;
    total_events: number;
  };
  to: string;
}

interface TraceBody {
  finished_at: string;
  span_count: number;
  spans: Entry[];
  started_at: string;
  status: string;
  total_duration_ms: number;
  trace_id: string;
  truncated: boolean;
}

const exportEntrySchema = z.object({
  action: z.string(),
  brand_profile: z.object({ id: z.string() }).nullable(),
  channel: z.object({ id: z.string() }).nullable(),
  request_id: z.string().nullable(),
  trace_span_count: z.number(),
});

async function list(
  actor: ResolvedActor,
  params: Record<string, string | undefined> = {},
  options: { readonly env?: ApiRuntimeEnv; readonly headers?: Record<string, string> } = {},
): Promise<ListBody> {
  const url = urlWithParams("/api/v1/logs", {
    from: windowFrom,
    to: windowTo,
    limit: "100",
    ...params,
  });
  const response = await request(actor, url, options);
  expect(response.status, url).toBe(200);
  return response.json<ListBody>();
}

async function histogram(
  actor: ResolvedActor,
  params: Record<string, string | undefined> = {},
  options: { readonly env?: ApiRuntimeEnv } = {},
): Promise<HistogramBody> {
  const url = urlWithParams("/api/v1/logs/histogram", {
    from: windowFrom,
    to: windowTo,
    ...params,
  });
  const response = await request(actor, url, options);
  expect(response.status, url).toBe(200);
  return response.json<HistogramBody>();
}

async function allPages(
  params: Record<string, string | undefined>,
  limit: string,
): Promise<ListBody[]> {
  const pages: ListBody[] = [];
  let cursor: string | undefined;
  for (;;) {
    const body = await list(admin, {
      ...params,
      limit,
      ...(cursor === undefined ? {} : { cursor }),
    });
    pages.push(body);
    if (!body.has_more) break;
    cursor = body.next_cursor ?? undefined;
  }
  return pages;
}

function requestIds(body: ListBody): string[] {
  return body.entries
    .map((entry) => entry.request_id)
    .filter((value): value is string => value !== null)
    .sort();
}

function entryFor(body: ListBody, requestId: string): Entry {
  const entry = body.entries.find((candidate) => candidate.request_id === requestId);
  if (!entry) throw new Error(`missing entry ${requestId}`);
  return entry;
}

const mainEntries: ActivityLogInput[] = [
  {
    action: "distribution.publish",
    actorUserId: adminUserId,
    attempt: 1,
    brandProfileId: brandA,
    category: "publishing",
    details: { provider: "youtube", stage: "upload" },
    distributionId: distributionId1,
    durationMs: 1200,
    occurredAt: "2026-12-01T10:15:00.000Z",
    orgId,
    platform: "youtube",
    platformAccountId: channelA,
    postId: postId1,
    requestId: "logs-e1",
    service: "automation",
    source: "automation",
    spanId: "span-e1",
    status: "succeeded",
    summary: "Published launch video",
    traceId: "trace-001",
  },
  {
    action: "asset.promote",
    actorUserId: adminUserId,
    assetId: assetId1,
    attempt: 2,
    brandProfileId: brandA,
    category: "media",
    details: { bytes: 1024 },
    distributionId: distributionId1,
    durationMs: 800,
    errorCode: "MEDIA_TIMEOUT",
    errorMessage: "Provider timed out",
    occurredAt: "2026-12-01T10:15:30.000Z",
    orgId,
    parentSpanId: "span-e1",
    platform: "youtube",
    platformAccountId: channelA,
    postId: postId1,
    requestId: "logs-e2",
    retryable: true,
    service: "workflow",
    source: "automation",
    spanId: "span-e2",
    status: "failed",
    summary: "Promote failed",
    traceId: "trace-001",
  },
  {
    action: "posts.create",
    actorUserId: adminUserId,
    apiKeyId,
    attempt: 1,
    brandProfileId: brandA,
    category: "api_request",
    details: { posts: 1 },
    durationMs: 45,
    httpMethod: "POST",
    httpStatus: 201,
    occurredAt: "2026-12-01T11:00:00.000Z",
    orgId,
    platform: "instagram",
    platformAccountId: channelB,
    postId: postId1,
    requestId: "logs-e3",
    route: "/api/v1/posts",
    service: "api",
    source: "api_key",
    spanId: "span-e3",
    status: "succeeded",
    summary: "Created post",
    traceId: "trace-002",
  },
  {
    action: "posts.schedule",
    actorUserId: adminUserId,
    apiKeyId,
    attempt: 1,
    brandProfileId: brandA,
    category: "api_request",
    details: { field: "title" },
    durationMs: 30,
    errorCode: "VALIDATION_ERROR",
    errorMessage: "title required",
    httpMethod: "POST",
    httpStatus: 422,
    occurredAt: "2026-12-01T11:05:00.000Z",
    orgId,
    platform: "instagram",
    platformAccountId: channelB,
    postId: postId1,
    requestId: "logs-e4",
    retryable: false,
    route: "/api/v1/posts/:postId/schedule",
    service: "api",
    source: "api_key",
    spanId: "span-e4",
    status: "failed",
    summary: "Validation failed",
    traceId: "trace-002",
  },
  {
    action: "member.role_changed",
    actorUserId: adminUserId,
    attempt: 1,
    brandProfileId: brandA,
    category: "audit",
    details: { from: "viewer", to: "editor" },
    durationMs: 10,
    httpMethod: "PATCH",
    httpStatus: 200,
    occurredAt: "2026-12-01T12:30:00.000Z",
    orgId,
    requestId: "logs-e5",
    route: "/api/v1/workspaces/:workspaceId/members/:memberId",
    service: "api",
    source: "web",
    spanId: "span-e5",
    status: "succeeded",
    summary: "Member role changed",
    traceId: "trace-003",
  },
  {
    action: "queue.process",
    attempt: 2,
    category: "queue",
    details: { attempt: 2 },
    durationMs: null,
    errorCode: "QUEUE_BUSY",
    occurredAt: "2026-12-02T00:00:00.000Z",
    orgId,
    requestId: "logs-e6",
    retryable: true,
    service: "automation",
    source: "automation",
    spanId: "span-e6",
    status: "retrying",
    summary: "Queue retry",
    traceId: "trace-004",
  },
  {
    action: "comment.reply",
    actorUserId: editorUserId,
    attempt: 1,
    brandProfileId: brandA,
    category: "inbox",
    details: { stage: "queued" },
    durationMs: 500,
    httpMethod: "GET",
    httpStatus: 200,
    occurredAt: "2026-12-02T00:30:00.000Z",
    orgId,
    parentSpanId: "span-e6",
    platform: "threads",
    requestId: "logs-e7",
    route: "/api/v1/inbox",
    service: "state",
    source: "web",
    spanId: "span-e7",
    status: "running",
    summary: "Reply drafting",
    traceId: "trace-004",
  },
  {
    action: "asset.inspect",
    actorUserId: adminUserId,
    assetId: assetId1,
    attempt: 1,
    brandProfileId: brandB,
    category: "media",
    details: { content_type: "video/mp4" },
    durationMs: 75,
    httpMethod: "HEAD",
    httpStatus: 200,
    occurredAt: "2026-12-02T02:00:00.000Z",
    orgId,
    platform: "tiktok",
    requestId: "logs-e8",
    route: "/api/v1/assets/:assetId",
    service: "api",
    source: "system",
    spanId: "span-e8",
    status: "pending",
    summary: "Inspect asset",
    traceId: "trace-005",
  },
  {
    action: "formula.test",
    actorUserId: adminUserId,
    attempt: 1,
    brandProfileId: brandA,
    category: "api_request",
    details: { note: "formula" },
    durationMs: 600,
    errorCode: "+ERR",
    errorMessage: "@SUM(A1)",
    httpMethod: "POST",
    httpStatus: 500,
    occurredAt: "2026-12-03T12:00:00.000Z",
    orgId,
    requestId: "logs-e9",
    retryable: true,
    route: "/api/v1/formula",
    service: "api",
    source: "web",
    spanId: "span-e9",
    status: "failed",
    summary: '=1+1, "quoted"',
    traceId: "trace-009",
  },
];

const runWriterTransaction: ActivityLogTransactionRunner = (operation) =>
  runBound(
    withSystemTransactionEffect((client) =>
      operation({
        query: (text, values) => client.query(text, values),
      }),
    ),
  );

beforeAll(async () => {
  await rows(
    `INSERT INTO organizations (id, name, slug) VALUES ($1, 'Logs Integration', $2), ($3, 'Logs Foreign', $4)`,
    [orgId, `logs-int-${suffix}`, foreignOrgId, `logs-int-foreign-${suffix}`],
  );
  await rows(
    `INSERT INTO org_members (org_id, user_id, role)
     VALUES ($1, $2, 'admin'), ($1, $3, 'editor'), ($4, $2, 'admin')`,
    [orgId, adminUserId, editorUserId, foreignOrgId],
  );
  await rows(
    `INSERT INTO brand_profiles (id, org_id, name, color)
     VALUES ($1, $3, $4, '#1d4ed8'), ($2, $3, $5, '#15803d')`,
    [brandA, brandB, orgId, `Logs Brand A ${suffix}`, `Logs Brand B ${suffix}`],
  );
  await rows(
    `INSERT INTO platform_accounts
       (id, org_id, brand_profile_id, platform, platform_user_id, display_name, username, access_token)
     VALUES
       ($1, $3, $4, 'youtube', $6, 'Alpha Channel', 'alpha.creator', 'test-access-token'),
       ($2, $3, $5, 'instagram', $7, 'Beta Channel', 'beta.creator', 'test-access-token')`,
    [channelA, channelB, orgId, brandA, brandB, `logs-int-yt-${suffix}`, `logs-int-ig-${suffix}`],
  );
  await rows(
    `INSERT INTO member_api_keys (id, user_id, org_id, name, digest, permissions, created_at, expires_at)
     VALUES ($1, $2, $3, 'Logs integration key', $4, $5::text[], now(), now() + interval '1 day')`,
    [apiKeyId, adminUserId, orgId, "a".repeat(64), ["logs:read", "audit:read"]],
  );

  const writer = createActivityLogWriter({
    env: { DB_SYSTEM: env.DB_SYSTEM, ENVIRONMENT: "test", VERSION: "logs-integration" },
    runTransaction: runWriterTransaction,
    service: "automation",
  });
  await writer.writeBatch(mainEntries);

  await rows(
    `INSERT INTO activity_logs
       (id, org_id, occurred_at, trace_id, category, action, status, source, service, summary)
     VALUES
       ('00000000-0000-4000-8000-000000000002', $1, '2026-12-04T10:00:00.123456Z',
        'trace-micro-001', 'media', 'micro.first', 'succeeded', 'system', 'api', 'Micro first'),
       ('00000000-0000-4000-8000-000000000003', $1, '2026-12-04T10:00:00.123457Z',
        'trace-micro-001', 'media', 'micro.second', 'succeeded', 'system', 'api', 'Micro second')`,
    [orgId],
  );
  await rows(
    `INSERT INTO activity_logs
       (org_id, trace_id, occurred_at, category, action, status, source, service, duration_ms)
     SELECT $1, 'trace-big-001',
            timestamptz '2026-12-05T00:00:00Z' + g * interval '1 millisecond',
            'analytics', 'analytics.sync', 'succeeded', 'automation', 'automation', 5
     FROM generate_series(1, 205) AS g`,
    [orgId],
  );
  await rows(
    `INSERT INTO activity_logs
       (org_id, trace_id, occurred_at, category, action, status, source, service, duration_ms)
     SELECT $1, 'trace-bulk-001',
            timestamptz '2026-12-06T00:00:00Z' + g * interval '1 millisecond',
            'analytics', 'bulk.export', 'succeeded', 'system', 'api', 10
     FROM generate_series(1, 510) AS g`,
    [orgId],
  );
  await rows(
    `INSERT INTO activity_logs
       (org_id, trace_id, occurred_at, category, action, status, source, service, duration_ms)
     SELECT $1, concat('trace-late-', delayed_status, '-001'),
            timestamptz '2026-12-05T01:00:00Z'
              + (variant * 1000 + g) * interval '1 millisecond',
            'analytics', 'analytics.late',
            CASE WHEN g = 205 THEN delayed_status ELSE 'succeeded' END,
            'automation', 'automation', 5
     FROM (VALUES (1, 'failed'), (2, 'running'), (3, 'retrying'))
       AS variants(variant, delayed_status)
     CROSS JOIN generate_series(1, 205) AS g`,
    [orgId],
  );
  await rows(
    `INSERT INTO activity_logs
       (org_id, trace_id, request_id, occurred_at, category, action, status, source, service, actor_user_id, summary)
     VALUES ($1, 'trace-foreign-actor-001', 'logs-foreign-actor', '2026-11-01T10:00:00Z',
             'inbox', 'actor.foreign', 'succeeded', 'web', 'api', $2, 'Foreign actor')`,
    [orgId, foreignActorUserId],
  );
  await rows(
    `INSERT INTO activity_logs
       (org_id, trace_id, request_id, occurred_at, category, action, status, source, service, summary)
     VALUES ($1, 'foreign-trace-001', 'foreign-request', '2026-12-01T10:15:00Z',
             'api_request', 'foreign.action', 'succeeded', 'system', 'api', 'Foreign only')`,
    [foreignOrgId],
  );
});

afterAll(async () => {
  await rows("DELETE FROM organizations WHERE id = ANY($1::uuid[])", [[orgId, foreignOrgId]]);
  await authenticatedPoolFor(databaseOf(env)).end();
  await systemPoolFor(databaseOf(env)).end();
});

describe("workspace logs read API", () => {
  it("lists enriched workspace entries, hides foreign rows, and keeps audit rows admin-only", async () => {
    const adminList = await list(admin);
    expect(adminList.retention_days).toBe(90);
    expect(requestIds(adminList)).toEqual([
      "logs-e1",
      "logs-e2",
      "logs-e3",
      "logs-e4",
      "logs-e5",
      "logs-e6",
      "logs-e7",
      "logs-e8",
      "logs-e9",
    ]);
    expect(adminList.has_more).toBe(false);
    expect(adminList.next_cursor).toBeNull();
    expect(adminList.newest_cursor).not.toBeNull();

    const first = entryFor(adminList, "logs-e1");
    expect(first).toMatchObject({
      action: "distribution.publish",
      actor: {
        display_name: "Beta Admin",
        email: "beta@medias.local",
        id: adminUserId,
      },
      api_key: null,
      brand_profile: { color: "#1d4ed8", id: brandA, name: `Logs Brand A ${suffix}` },
      category: "publishing",
      channel: {
        display_name: "Alpha Channel",
        id: channelA,
        platform: "youtube",
        username: "alpha.creator",
      },
      details: { provider: "youtube", stage: "upload" },
      distribution_id: distributionId1,
      duration_ms: 1200,
      id: expect.any(String),
      occurred_at: "2026-12-01T10:15:00.000Z",
      platform: "youtube",
      post_id: postId1,
      request_id: "logs-e1",
      service: "automation",
      source: "automation",
      status: "succeeded",
      summary: "Published launch video",
      trace_id: "trace-001",
      trace_span_count: 2,
    });

    const api = entryFor(adminList, "logs-e3");
    expect(api).toMatchObject({
      api_key: { id: apiKeyId, name: "Logs integration key" },
      brand_profile: { id: brandA },
      channel: { id: channelB, platform: "instagram" },
      http_method: "POST",
      http_status: 201,
      route: "/api/v1/posts",
      source: "api_key",
      trace_span_count: 2,
    });
    expect(entryFor(adminList, "logs-e6")).toMatchObject({
      actor: null,
      api_key: null,
      brand_profile: null,
      channel: null,
      duration_ms: null,
    });

    const editorResponse = await request(
      editor,
      urlWithParams("/api/v1/logs", { ...windowParams }),
    );
    expect(editorResponse.status).toBe(200);
    expect(editorResponse.headers.get("Cache-Control")).toBe("private, no-store");
    const editorList = await editorResponse.json<ListBody>();
    expect(requestIds(editorList)).toEqual([
      "logs-e1",
      "logs-e2",
      "logs-e3",
      "logs-e4",
      "logs-e6",
      "logs-e7",
      "logs-e8",
      "logs-e9",
    ]);
  });

  it("only enriches actors who are members of the active workspace", async () => {
    const scoped = await list(admin, {
      from: "2026-11-01T00:00:00Z",
      request_id: "logs-foreign-actor",
      to: "2026-11-02T00:00:00Z",
    });
    expect(requestIds(scoped)).toEqual(["logs-foreign-actor"]);
    expect(scoped.entries[0]?.actor).toBeNull();
  });

  it("isolates tenants on list and trace reads", async () => {
    const foreignListResponse = await request(
      foreignAdmin,
      urlWithParams("/api/v1/logs", { ...windowParams }),
    );
    expect(foreignListResponse.status).toBe(200);
    const foreignList = await foreignListResponse.json<ListBody>();
    expect(foreignList.entries.map((entry) => entry.request_id)).toEqual(["foreign-request"]);

    const foreignTrace = await request(admin, "/api/v1/logs/traces/foreign-trace-001");
    expect(foreignTrace.status).toBe(404);
    expect(await foreignTrace.json()).toMatchObject({ error: { code: "not_found" } });

    const crossTenantTrace = await request(foreignAdmin, "/api/v1/logs/traces/trace-001");
    expect(crossTenantTrace.status).toBe(404);
  });

  it.each([
    [{ category: "publishing" }, ["logs-e1"]],
    [{ category: "publishing,media" }, ["logs-e1", "logs-e2", "logs-e8"]],
    [{ category: "api_request" }, ["logs-e3", "logs-e4", "logs-e9"]],
    [
      { exclude_category: "api_request" },
      ["logs-e1", "logs-e2", "logs-e5", "logs-e6", "logs-e7", "logs-e8"],
    ],
    [{ category: "api_request", exclude_status: "failed" }, ["logs-e3"]],
    [{ category: "api_request", status: "failed" }, ["logs-e4", "logs-e9"]],
    [{ status: "failed" }, ["logs-e2", "logs-e4", "logs-e9"]],
    [{ status: "succeeded" }, ["logs-e1", "logs-e3", "logs-e5"]],
    [
      { exclude_status: "failed" },
      ["logs-e1", "logs-e3", "logs-e5", "logs-e6", "logs-e7", "logs-e8"],
    ],
    [{ has_error: "true" }, ["logs-e2", "logs-e4", "logs-e9"]],
    [{ has_error: "false" }, ["logs-e1", "logs-e3", "logs-e5", "logs-e6", "logs-e7", "logs-e8"]],
    [{ platform: "youtube" }, ["logs-e1", "logs-e2"]],
    [{ platform: "instagram,threads" }, ["logs-e3", "logs-e4", "logs-e7"]],
    [
      { exclude_platform: "youtube" },
      ["logs-e3", "logs-e4", "logs-e5", "logs-e6", "logs-e7", "logs-e8", "logs-e9"],
    ],
    [{ platform: "youtube", exclude_status: "failed" }, ["logs-e1"]],
    [
      { brand_profile_id: brandA },
      ["logs-e1", "logs-e2", "logs-e3", "logs-e4", "logs-e5", "logs-e7", "logs-e9"],
    ],
    [{ brand_profile_id: brandB }, ["logs-e8"]],
    [{ platform_account_id: channelA }, ["logs-e1", "logs-e2"]],
    [{ platform_account_id: channelB }, ["logs-e3", "logs-e4"]],
    [{ api_key_id: apiKeyId }, ["logs-e3", "logs-e4"]],
    [{ source: "api_key" }, ["logs-e3", "logs-e4"]],
    [{ source: "automation" }, ["logs-e1", "logs-e2", "logs-e6"]],
    [{ source: "web" }, ["logs-e5", "logs-e7", "logs-e9"]],
    [{ source: "web", exclude_category: "api_request" }, ["logs-e5", "logs-e7"]],
    [{ service: "automation" }, ["logs-e1", "logs-e6"]],
    [{ service: "api" }, ["logs-e3", "logs-e4", "logs-e5", "logs-e8", "logs-e9"]],
    [{ service: "workflow" }, ["logs-e2"]],
    [{ http_method: "POST" }, ["logs-e3", "logs-e4", "logs-e9"]],
    [{ http_status: "201" }, ["logs-e3"]],
    [{ http_status: "2xx" }, ["logs-e3", "logs-e5", "logs-e7", "logs-e8"]],
    [{ http_status: "4xx" }, ["logs-e4"]],
    [{ http_status: "5xx" }, ["logs-e9"]],
    [{ route: "/api/v1/posts" }, ["logs-e3", "logs-e4"]],
    [{ route: "/api/v1/formula" }, ["logs-e9"]],
    [{ action: "posts" }, ["logs-e3", "logs-e4"]],
    [{ action: "asset" }, ["logs-e2", "logs-e8"]],
    [{ error_code: "VALIDATION_ERROR" }, ["logs-e4"]],
    [{ trace_id: "trace-001" }, ["logs-e1", "logs-e2"]],
    [{ request_id: "logs-e3" }, ["logs-e3"]],
    [{ post_id: postId1 }, ["logs-e1", "logs-e2", "logs-e3", "logs-e4"]],
    [{ distribution_id: distributionId1 }, ["logs-e1", "logs-e2"]],
    [{ asset_id: assetId1 }, ["logs-e2", "logs-e8"]],
    [{ min_duration_ms: "800" }, ["logs-e1", "logs-e2"]],
    [{ min_duration_ms: "600" }, ["logs-e1", "logs-e2", "logs-e9"]],
    [{ q: "timeout" }, ["logs-e2"]],
    [{ q: "PROVIDER TIMED" }, ["logs-e2"]],
    [{ q: "launch" }, ["logs-e1"]],
    [{ q: "posts" }, ["logs-e3", "logs-e4"]],
    [{ q: "VALIDATION" }, ["logs-e4"]],
    [{ q: "logs-e9" }, ["logs-e9"]],
    [{ q: "trace-002" }, ["logs-e3", "logs-e4"]],
    [{ q: "formula" }, ["logs-e9"]],
    [{ q: "@SUM" }, ["logs-e9"]],
    [{ category: "media", platform: "youtube" }, ["logs-e2"]],
    [{ status: "failed", platform: "instagram" }, ["logs-e4"]],
    [
      { exclude_category: "media,audit", exclude_status: "failed" },
      ["logs-e1", "logs-e3", "logs-e6", "logs-e7"],
    ],
  ])("applies filter %j", async (params, expected) => {
    const body = await list(admin, params);
    expect(requestIds(body)).toEqual(expected);
    expect(body.entries.length).toBe(expected.length);
    expect(body.has_more).toBe(false);
  });

  it("excludes audit rows for editors even when explicitly requested", async () => {
    expect(requestIds(await list(editor, { category: "audit" }))).toEqual([]);
    expect(requestIds(await list(editor, { request_id: "logs-e5" }))).toEqual([]);
    expect(requestIds(await list(admin, { category: "audit" }))).toEqual(["logs-e5"]);
  });

  it("honors X-Brand-Profile-ID and explicit brand_profile_id precedence", async () => {
    const headerOnly = await list(admin, {}, { headers: { "X-Brand-Profile-ID": brandB } });
    expect(requestIds(headerOnly)).toEqual(["logs-e8"]);

    const explicitAll = await list(
      admin,
      { brand_profile_id: "all" },
      { headers: { "X-Brand-Profile-ID": brandB } },
    );
    expect(requestIds(explicitAll)).toEqual([
      "logs-e1",
      "logs-e2",
      "logs-e3",
      "logs-e4",
      "logs-e5",
      "logs-e6",
      "logs-e7",
      "logs-e8",
      "logs-e9",
    ]);

    const explicitQuery = await list(
      admin,
      { brand_profile_id: brandA },
      { headers: { "X-Brand-Profile-ID": brandB } },
    );
    expect(requestIds(explicitQuery)).not.toContain("logs-e8");
    expect(requestIds(explicitQuery)).toContain("logs-e1");

    const headerAll = await list(admin, {}, { headers: { "X-Brand-Profile-ID": "all" } });
    expect(headerAll.entries.length).toBe(9);

    const invalidHeader = await request(admin, "/api/v1/logs", {
      headers: { "X-Brand-Profile-ID": "not-a-uuid" },
    });
    expect(invalidHeader.status).toBe(400);
    expect(await invalidHeader.json()).toMatchObject({
      error: {
        code: "invalid_request",
        message: "X-Brand-Profile-ID must be a valid UUID or all.",
      },
    });
  });

  it("paginates every sort with stable keyset cursors without duplicates or skips", async () => {
    const descPages = await allPages({ sort: "occurred_at_desc" }, "3");
    expect(descPages).toHaveLength(3);
    expect(descPages.slice(0, -1).map((page) => page.has_more)).toEqual([true, true]);
    expect(descPages.slice(0, -1).map((page) => page.next_cursor !== null)).toEqual([true, true]);
    expect(descPages.at(-1)?.has_more).toBe(false);
    expect(descPages.at(-1)?.next_cursor).toBeNull();
    expect(
      descPages.flatMap((page) => page.entries.map((entry) => entry.request_id ?? "")),
    ).toEqual([
      "logs-e9",
      "logs-e8",
      "logs-e7",
      "logs-e6",
      "logs-e5",
      "logs-e4",
      "logs-e3",
      "logs-e2",
      "logs-e1",
    ]);

    const ascPages = await allPages({ sort: "occurred_at_asc" }, "4");
    expect(ascPages).toHaveLength(3);
    expect(ascPages.at(-1)?.next_cursor).toBeNull();
    expect(ascPages.flatMap((page) => page.entries.map((entry) => entry.request_id ?? ""))).toEqual(
      [
        "logs-e1",
        "logs-e2",
        "logs-e3",
        "logs-e4",
        "logs-e5",
        "logs-e6",
        "logs-e7",
        "logs-e8",
        "logs-e9",
      ],
    );

    const durationPages = await allPages({ sort: "duration_desc" }, "3");
    expect(durationPages).toHaveLength(3);
    expect(durationPages.at(-1)?.has_more).toBe(false);
    expect(durationPages.at(-1)?.next_cursor).toBeNull();
    const byDuration = durationPages.flatMap((page) =>
      page.entries.map((entry) => entry.request_id ?? ""),
    );
    expect(byDuration).toEqual([
      "logs-e1",
      "logs-e2",
      "logs-e9",
      "logs-e7",
      "logs-e8",
      "logs-e3",
      "logs-e4",
      "logs-e5",
      "logs-e6",
    ]);
    expect(new Set(byDuration).size).toBe(9);
  });

  async function insertTailRows(trace: string, count: number, insertedSecondsAgo: number) {
    await rows(
      `INSERT INTO activity_logs
         (org_id, trace_id, occurred_at, inserted_at, category, action, status, source, service)
       SELECT $1, $2,
              timestamptz '2026-11-15T00:00:00Z' + g * interval '1 second',
              clock_timestamp() - make_interval(secs => $4::int),
              'media', 'tail.' || g, 'succeeded', 'system', 'api'
       FROM generate_series(1, $3::int) AS g`,
      [orgId, trace, count, insertedSecondsAgo],
    );
  }

  const tailWindow = { from: "2026-11-15T00:00:00Z", to: "2026-11-16T00:00:00Z" };

  it("tails rows written late even when newer events were already shown", async () => {
    await rows(
      `INSERT INTO activity_logs
         (org_id, trace_id, occurred_at, category, action, status, source, service)
       VALUES ($1, 'trace-tail-seen-001', '2026-11-15T12:00:00Z',
               'api_request', 'tail.seen', 'succeeded', 'web', 'api')`,
      [orgId],
    );
    const baseline = await list(admin, tailWindow);
    expect(baseline.entries.map((entry) => entry.action)).toContain("tail.seen");
    await insertTailRows("trace-tail-late-001", 1, 0);
    const tail = await list(admin, { ...tailWindow, after: baseline.newest_cursor ?? undefined });

    expect(tail.entries.map((entry) => entry.trace_id)).toContain("trace-tail-late-001");
  });

  it("drains a tail burst in insertion order without repeating or skipping rows", async () => {
    const baseline = await list(admin, tailWindow);
    await insertTailRows("trace-tail-burst-001", 7, 0);
    const seen: string[] = [];
    let after = baseline.newest_cursor ?? undefined;
    for (let page = 0; page < 10; page += 1) {
      const body = await list(admin, {
        ...tailWindow,
        after,
        limit: "3",
        trace_id: "trace-tail-burst-001",
      });
      seen.push(...body.entries.map((entry) => entry.action));
      if (!body.has_more) break;
      after = body.next_cursor ?? undefined;
    }

    expect(seen.toSorted()).toEqual([1, 2, 3, 4, 5, 6, 7].map((index) => `tail.${index}`));
  });

  it("stops re-delivering rows once they are older than the settle window", async () => {
    await insertTailRows("trace-tail-settled-001", 1, 120);
    const baseline = await list(admin, tailWindow);

    const tail = await list(admin, {
      ...tailWindow,
      after: baseline.newest_cursor ?? undefined,
      trace_id: "trace-tail-settled-001",
    });

    expect(tail.entries).toEqual([]);
    expect(tail.has_more).toBe(false);
    expect(tail.newest_cursor).not.toBeNull();
  });

  it("rejects combining a paging cursor with a tail cursor", async () => {
    const page = await list(admin, { limit: "3" });
    const url = urlWithParams("/api/v1/logs", {
      ...windowParams,
      after: page.newest_cursor ?? undefined,
      cursor: page.next_cursor ?? undefined,
    });

    expect((await request(admin, url)).status).toBe(400);
  });

  it("keeps microsecond timestamps in cursors so pages never repeat or skip rows", async () => {
    const firstResponse = await request(
      admin,
      urlWithParams("/api/v1/logs", {
        from: "2026-12-04T00:00:00Z",
        to: "2026-12-05T00:00:00Z",
        limit: "1",
        sort: "occurred_at_asc",
        trace_id: "trace-micro-001",
      }),
    );
    expect(firstResponse.status).toBe(200);
    const first = await firstResponse.json<ListBody>();
    expect(first.entries).toHaveLength(1);
    expect(first.entries[0]?.id).toBe("00000000-0000-4000-8000-000000000002");
    expect(first.has_more).toBe(true);
    expect(first.next_cursor).not.toBeNull();

    const secondResponse = await request(
      admin,
      urlWithParams("/api/v1/logs", {
        from: "2026-12-04T00:00:00Z",
        to: "2026-12-05T00:00:00Z",
        limit: "1",
        sort: "occurred_at_asc",
        trace_id: "trace-micro-001",
        cursor: first.next_cursor ?? undefined,
      }),
    );
    expect(secondResponse.status).toBe(200);
    const second = await secondResponse.json<ListBody>();
    expect(second.entries).toHaveLength(1);
    expect(second.entries[0]?.id).toBe("00000000-0000-4000-8000-000000000003");
    expect(second.has_more).toBe(false);
    expect(second.next_cursor).toBeNull();
  });
});

describe("adaptive activity log histogram", () => {
  it("uses hourly rollups for a 72 hour window and reports exact summary and buckets", async () => {
    const response = await request(
      admin,
      urlWithParams("/api/v1/logs/histogram", { ...windowParams }),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    const body = await response.json<HistogramBody>();
    expect(body.from).toBe("2026-12-01T00:00:00.000Z");
    expect(body.to).toBe("2026-12-04T00:00:00.000Z");
    expect(body.bucket_seconds).toBe(7200);
    expect(body.source).toBe("rollup");
    expect(body.summary).toEqual({
      avg_duration_ms: 407.5,
      error_count: 3,
      error_rate: 3 / 9,
      max_duration_ms: 1200,
      p95_duration_ms: null,
      total_events: 9,
    });
    expect(body.buckets).toHaveLength(36);
    expect(body.buckets[0]).toEqual({
      end: "2026-12-01T02:00:00.000Z",
      failed: 0,
      other: 0,
      start: "2026-12-01T00:00:00.000Z",
      succeeded: 0,
      total: 0,
    });
    expect(body.buckets[5]).toEqual({
      end: "2026-12-01T12:00:00.000Z",
      failed: 2,
      other: 0,
      start: "2026-12-01T10:00:00.000Z",
      succeeded: 2,
      total: 4,
    });
    expect(body.buckets[6]).toMatchObject({ failed: 0, other: 0, succeeded: 1, total: 1 });
    expect(body.buckets[12]).toMatchObject({ failed: 0, other: 2, succeeded: 0, total: 2 });
    expect(body.buckets[13]).toMatchObject({ failed: 0, other: 1, succeeded: 0, total: 1 });
    expect(body.buckets[30]).toMatchObject({ failed: 1, other: 0, succeeded: 0, total: 1 });
    expect(
      body.buckets.reduce(
        (sum, bucket) => ({
          failed: sum.failed + bucket.failed,
          other: sum.other + bucket.other,
          succeeded: sum.succeeded + bucket.succeeded,
          total: sum.total + bucket.total,
        }),
        { failed: 0, other: 0, succeeded: 0, total: 0 },
      ),
    ).toEqual({ failed: 3, other: 3, succeeded: 3, total: 9 });
  });

  it("uses rollup for rollup-compatible filters and raw for fine filters", async () => {
    const youtube = await histogram(admin, { platform: "youtube" });
    expect(youtube.source).toBe("rollup");
    expect(youtube.summary.total_events).toBe(2);
    expect(youtube.summary.error_count).toBe(1);
    expect(youtube.summary.avg_duration_ms).toBe(1000);
    expect(youtube.summary.max_duration_ms).toBe(1200);
    expect(youtube.summary.p95_duration_ms).toBeNull();

    const failed = await histogram(admin, { status: "failed" });
    expect(failed.source).toBe("rollup");
    expect(failed.summary.total_events).toBe(3);
    expect(failed.summary.error_count).toBe(3);
    expect(failed.summary.error_rate).toBe(1);
    expect(failed.summary.p95_duration_ms).toBeNull();

    const rawFiltered = await histogram(admin, { platform_account_id: channelA });
    expect(rawFiltered.source).toBe("raw");
    expect(rawFiltered.summary.total_events).toBe(2);
    expect(rawFiltered.summary.error_count).toBe(1);
    expect(rawFiltered.summary.avg_duration_ms).toBe(1000);
    expect(rawFiltered.summary.max_duration_ms).toBe(1200);
    expect(rawFiltered.summary.p95_duration_ms).not.toBeNull();
    expect(rawFiltered.bucket_seconds).toBe(7200);
    expect(rawFiltered.buckets).toHaveLength(36);

    const auditFiltered = await histogram(admin, { category: "audit" });
    expect(auditFiltered.source).toBe("rollup");
    expect(auditFiltered.summary.total_events).toBe(1);
  });

  it("falls back to raw rows for short windows and zoomed sub-hour buckets", async () => {
    const short = await histogram(admin, {
      from: "2026-12-01T00:00:00Z",
      to: "2026-12-02T00:00:00Z",
      platform: "youtube",
    });
    expect(short.source).toBe("raw");
    expect(short.bucket_seconds).toBe(1800);
    expect(short.buckets).toHaveLength(48);
    expect(short.summary).toMatchObject({
      avg_duration_ms: 1000,
      error_count: 1,
      error_rate: 0.5,
      max_duration_ms: 1200,
      total_events: 2,
    });
    expect(short.summary.p95_duration_ms).not.toBeNull();
    expect(short.buckets[20]).toMatchObject({ failed: 1, succeeded: 1, total: 2 });

    const zoomed = await histogram(admin, { buckets: "96" });
    expect(zoomed.source).toBe("raw");
    expect(zoomed.bucket_seconds).toBe(2700);
    expect(zoomed.buckets).toHaveLength(96);
    expect(zoomed.summary.total_events).toBe(9);
    expect(zoomed.summary.error_count).toBe(3);
    expect(zoomed.summary.avg_duration_ms).toBe(407.5);
    expect(zoomed.summary.max_duration_ms).toBe(1200);
    expect(zoomed.summary.p95_duration_ms).not.toBeNull();
    expect(zoomed.buckets.reduce((sum, bucket) => sum + bucket.total, 0)).toBe(9);
  });

  it("hides audit rows from editor histograms on both query paths", async () => {
    const adminAudit = await histogram(admin, { category: "audit" });
    expect(adminAudit.summary.total_events).toBe(1);

    const editorAudit = await histogram(editor, { category: "audit" });
    expect(editorAudit.source).toBe("rollup");
    expect(editorAudit.summary).toEqual({
      avg_duration_ms: 0,
      error_count: 0,
      error_rate: 0,
      max_duration_ms: 0,
      p95_duration_ms: null,
      total_events: 0,
    });
    expect(editorAudit.buckets.every((bucket) => bucket.total === 0)).toBe(true);

    const editorRawAudit = await histogram(editor, { buckets: "96", category: "audit" });
    expect(editorRawAudit.source).toBe("raw");
    expect(editorRawAudit.summary.total_events).toBe(0);

    const editorAll = await histogram(editor);
    expect(editorAll.source).toBe("rollup");
    expect(editorAll.summary.total_events).toBe(8);
  });

  it("handles the exact 48 hour threshold and non-UTC database sessions", async () => {
    const boundary = await histogram(admin, {
      from: "2026-12-01T00:00:00Z",
      to: "2026-12-03T00:00:00Z",
    });
    expect(boundary.source).toBe("rollup");
    expect(boundary.bucket_seconds).toBe(3600);
    expect(boundary.buckets).toHaveLength(48);
    expect(boundary.summary.total_events).toBe(8);
    expect(boundary.buckets[10]).toMatchObject({ failed: 1, succeeded: 1, total: 2 });
    expect(boundary.buckets[11]).toMatchObject({ failed: 1, succeeded: 1, total: 2 });
    expect(boundary.buckets[12]).toMatchObject({ failed: 0, succeeded: 1, total: 1 });

    const nonUtcUrl = new URL(connectionString);
    nonUtcUrl.searchParams.set("options", "-c timezone=America/Los_Angeles");
    const nonUtcEnv: ApiRuntimeEnv = {
      ...env,
      DB_AUTHENTICATED: { connectionString: nonUtcUrl.toString() } as Hyperdrive,
    };
    const nonUtc = await histogram(admin, {}, { env: nonUtcEnv });
    expect(nonUtc).toEqual(await histogram(admin));
    await authenticatedPoolFor(databaseOf(nonUtcEnv)).end();
  });
});

describe("activity log trace waterfall", () => {
  it("returns ordered enriched spans and derived timing and status", async () => {
    const response = await request(admin, "/api/v1/logs/traces/trace-001");
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    const body = await response.json<TraceBody>();
    expect(body).toMatchObject({
      finished_at: "2026-12-01T10:15:30.000Z",
      span_count: 2,
      started_at: "2026-12-01T10:15:00.000Z",
      status: "failed",
      total_duration_ms: 30_000,
      trace_id: "trace-001",
      truncated: false,
    });
    expect(body.spans.map((span) => span.request_id)).toEqual(["logs-e1", "logs-e2"]);
    expect(body.spans[1]).toMatchObject({
      error_code: "MEDIA_TIMEOUT",
      error_message: "Provider timed out",
      parent_span_id: "span-e1",
      retryable: true,
      span_id: "span-e2",
      trace_span_count: 2,
    });

    const running = await (await request(admin, "/api/v1/logs/traces/trace-004")).json<TraceBody>();
    expect(running.spans.map((span) => span.request_id)).toEqual(["logs-e6", "logs-e7"]);
    expect(running).toMatchObject({
      finished_at: "2026-12-02T00:30:00.000Z",
      span_count: 2,
      started_at: "2026-12-02T00:00:00.000Z",
      status: "running",
      total_duration_ms: 1_800_000,
      truncated: false,
    });
  });

  it("caps traces at 200 spans and marks truncation", async () => {
    const response = await request(admin, "/api/v1/logs/traces/trace-big-001");
    expect(response.status).toBe(200);
    const body = await response.json<TraceBody>();
    expect(body.span_count).toBe(200);
    expect(body.spans).toHaveLength(200);
    expect(body.truncated).toBe(true);
    expect(body.status).toBe("succeeded");
    expect(body.trace_id).toBe("trace-big-001");
    expect(body.started_at).toBe("2026-12-05T00:00:00.001Z");
    expect(body.finished_at).toBe("2026-12-05T00:00:00.205Z");
    expect(body.total_duration_ms).toBe(204);
    expect(body.spans.every((span) => span.trace_span_count === 205)).toBe(true);
    expect(body.spans[0]?.occurred_at).toBe("2026-12-05T00:00:00.001Z");
  });

  it("derives trace status from all visible spans even past the 200-span cap", async () => {
    for (const [traceId, expectedStatus] of [
      ["trace-late-failed-001", "failed"],
      ["trace-late-running-001", "running"],
      ["trace-late-retrying-001", "retrying"],
    ] as const) {
      const response = await request(admin, `/api/v1/logs/traces/${traceId}`);
      expect(response.status, traceId).toBe(200);
      const body = await response.json<TraceBody>();
      expect(body.truncated, traceId).toBe(true);
      expect(body.span_count, traceId).toBe(200);
      expect(body.spans, traceId).toHaveLength(200);
      expect(body.status, traceId).toBe(expectedStatus);
      expect(
        body.spans.some((span) => span.status === expectedStatus),
        traceId,
      ).toBe(false);
      expect(
        body.spans.every((span) => span.trace_span_count === 205),
        traceId,
      ).toBe(true);
    }
  });

  it("returns 404 for audit-only traces to editors and unknown ids", async () => {
    const editorAudit = await request(editor, "/api/v1/logs/traces/trace-003");
    expect(editorAudit.status).toBe(404);
    expect(await editorAudit.json()).toMatchObject({ error: { code: "not_found" } });

    const adminAudit = await request(admin, "/api/v1/logs/traces/trace-003");
    expect(adminAudit.status).toBe(200);
    const auditBody = await adminAudit.json<TraceBody>();
    expect(auditBody.span_count).toBe(1);
    expect(auditBody.spans[0]?.request_id).toBe("logs-e5");
    expect(auditBody.status).toBe("succeeded");

    const unknown = await request(admin, "/api/v1/logs/traces/trace-does-not-exist");
    expect(unknown.status).toBe(404);
    expect(await unknown.json()).toMatchObject({
      error: { code: "not_found", message: "The trace was not found." },
    });

    const invalid = await request(admin, "/api/v1/logs/traces/short");
    expect(invalid.status).toBe(400);
  });
});

describe("activity log export", () => {
  it("streams ndjson with attachment headers and audit visibility", async () => {
    const response = await request(
      admin,
      urlWithParams("/api/v1/logs/export", {
        ...windowParams,
        brand_profile_id: brandA,
        limit: "100",
        sort: "occurred_at_asc",
      }),
      { requestId: "logs-export-request" },
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("application/x-ndjson; charset=utf-8");
    expect(response.headers.get("Content-Disposition")).toMatch(
      /^attachment; filename="medias-logs-\d{8}T\d{6}Z\.ndjson"$/,
    );
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(response.headers.get("X-Request-ID")).toBe("logs-export-request");
    const lines = (await response.text()).split("\n").filter((line) => line.length > 0);
    expect(lines).toHaveLength(7);
    const entries = lines.map((line) => exportEntrySchema.parse(JSON.parse(line)));
    expect(entries.map((entry) => entry.request_id)).toEqual([
      "logs-e1",
      "logs-e2",
      "logs-e3",
      "logs-e4",
      "logs-e5",
      "logs-e7",
      "logs-e9",
    ]);
    expect(entries[0]).toMatchObject({
      brand_profile: { id: brandA },
      channel: { id: channelA },
      request_id: "logs-e1",
      trace_span_count: 2,
    });

    const editorAudit = await request(
      editor,
      urlWithParams("/api/v1/logs/export", {
        ...windowParams,
        format: "ndjson",
        category: "audit",
      }),
    );
    expect(editorAudit.status).toBe(200);
    expect(await editorAudit.text()).toBe("");

    const adminAudit = await request(
      admin,
      urlWithParams("/api/v1/logs/export", {
        ...windowParams,
        format: "ndjson",
        category: "audit",
      }),
    );
    expect(adminAudit.status).toBe(200);
    const adminAuditLines = (await adminAudit.text()).split("\n").filter(Boolean);
    expect(adminAuditLines).toHaveLength(1);
    expect(exportEntrySchema.parse(JSON.parse(adminAuditLines[0] ?? "{}")).request_id).toBe(
      "logs-e5",
    );
  });

  it("streams CSV with formula-prefix protection and quoting", async () => {
    const response = await request(
      admin,
      urlWithParams("/api/v1/logs/export", {
        from: "2026-12-03T00:00:00Z",
        to: "2026-12-04T00:00:00Z",
        format: "csv",
      }),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("text/csv; charset=utf-8");
    expect(response.headers.get("Content-Disposition")).toMatch(
      /^attachment; filename="medias-logs-\d{8}T\d{6}Z\.csv"$/,
    );
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    const text = await response.text();
    const lines = text.split("\n").filter(Boolean);
    expect(lines[0]).toContain("id,occurred_at,trace_id");
    expect(lines[0]).toContain("error_code,error_message");
    expect(lines).toHaveLength(2);
    const row = lines[1] ?? "";
    expect(row).toContain('"\'=1+1, ""quoted"""');
    expect(row).toContain("'+ERR");
    expect(row).toContain("'@SUM(A1)");
    expect(row).toContain("logs-e9");

    const emptyCsv = await request(
      admin,
      urlWithParams("/api/v1/logs/export", {
        ...windowParams,
        format: "csv",
        request_id: "logs-missing",
      }),
    );
    expect(emptyCsv.status).toBe(200);
    const emptyLines = (await emptyCsv.text()).split("\n").filter(Boolean);
    expect(emptyLines).toHaveLength(1);
    expect(emptyLines[0]?.startsWith("id,occurred_at,trace_id")).toBe(true);
  });

  it("streams valid JSON arrays for populated and empty results", async () => {
    const response = await request(
      admin,
      urlWithParams("/api/v1/logs/export", {
        ...windowParams,
        format: "json",
        request_id: "logs-e3",
      }),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("application/json; charset=utf-8");
    expect(response.headers.get("Content-Disposition")).toMatch(
      /^attachment; filename="medias-logs-\d{8}T\d{6}Z\.json"$/,
    );
    const entries = await response.json<Entry[]>();
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      api_key: { id: apiKeyId, name: "Logs integration key" },
      request_id: "logs-e3",
    });

    const empty = await request(
      admin,
      urlWithParams("/api/v1/logs/export", {
        ...windowParams,
        format: "json",
        request_id: "logs-missing",
      }),
    );
    expect(empty.status).toBe(200);
    expect(await empty.json()).toEqual([]);
  });

  it("streams more than 500 rows in chunks and respects the export limit", async () => {
    const params = {
      from: "2026-12-06T00:00:00Z",
      to: "2026-12-07T00:00:00Z",
      q: "bulk.export",
    };
    const fullResponse = await request(
      admin,
      urlWithParams("/api/v1/logs/export", {
        ...params,
        format: "ndjson",
        limit: "600",
      }),
    );
    expect(fullResponse.status).toBe(200);
    const fullLines = (await fullResponse.text()).split("\n").filter(Boolean);
    expect(fullLines).toHaveLength(510);

    const limitedResponse = await request(
      admin,
      urlWithParams("/api/v1/logs/export", {
        ...params,
        format: "ndjson",
        limit: "25",
      }),
    );
    expect(limitedResponse.status).toBe(200);
    const limitedLines = (await limitedResponse.text()).split("\n").filter(Boolean);
    expect(limitedLines).toHaveLength(25);
    expect(exportEntrySchema.parse(JSON.parse(limitedLines[0] ?? "{}"))).toMatchObject({
      action: "bulk.export",
      trace_span_count: 510,
    });
  });

  it("blocks export while impersonating", async () => {
    const response = await request(
      impersonatingAdmin,
      urlWithParams("/api/v1/logs/export", { ...windowParams }),
    );
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({
      error: {
        code: "impersonation_restricted",
        message: "This action is not available while viewing as another user.",
      },
    });
  });
});
