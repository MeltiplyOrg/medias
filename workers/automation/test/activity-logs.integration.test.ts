import { integrationDatabaseUrl } from "../../../scripts/lib/integration-database";
import { Effect, Exit } from "effect";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import {
  createActivityLogWriter,
  sanitizeActivityLogInput,
  type ActivityLogDetailValue,
  type ActivityLogInput,
  type ActivityLogTransactionRunner,
} from "@medias/observability";
import { createHyperdrivePool, withAuthenticatedTransactionEffect } from "@medias/database";

import { withSystemTransactionEffect } from "../src/database";
import type { AutomationEnv } from "../src/env";
import {
  createPostgresRetentionRepository,
  type RetentionRepository,
} from "../src/repositories/retention-repository";
import { runRetention } from "../src/retention";
import { runSystemTransaction } from "./system-transaction";

const connectionString = process.env.MEDIAS_DATABASE_TEST_URL;
if (!connectionString) {
  throw new Error("MEDIAS_DATABASE_TEST_URL is required for the activity log integration suite");
}

const env: AutomationEnv = {
  DB_SYSTEM: {
    connectionString: integrationDatabaseUrl(connectionString, "system"),
  } as Hyperdrive,
  ENVIRONMENT: "test",
  VERSION: "activity-logs-integration",
};

const rlsPool = createHyperdrivePool({ connectionString }, { max: 2 });

const alphaOrgId = "20000000-0000-4000-8000-000000000001";
const betaOrgId = "20000000-0000-4000-8000-000000000002";
const alphaSubject = "auth_user_local_alpha";
const betaSubject = "auth_user_local_beta";
const alphaBrandProfileId = "a0000000-0000-4000-8000-000000000001";
const alphaPlatformAccountId = "50000000-0000-4000-8000-000000000001";
const testOrgIds = [alphaOrgId, betaOrgId];

const baseEntry: ActivityLogInput = {
  orgId: alphaOrgId,
  traceId: "trace-activity-log",
  category: "publishing",
  action: "distribution.publish",
  status: "succeeded",
  source: "automation",
  service: "automation",
};

const runTransaction: ActivityLogTransactionRunner = (operation) =>
  Effect.runPromise(
    withSystemTransactionEffect(env, (client) =>
      operation({
        query: (text, values) => client.query(text, values),
      }),
    ),
  );

function createWriter(service: "api" | "automation" = "api") {
  return createActivityLogWriter({ env, runTransaction, service });
}

async function sql<Row extends Record<string, unknown>>(
  text: string,
  values: readonly unknown[] = [],
) {
  return runSystemTransaction(env, (client) => client.query<Row>(text, values));
}

async function rlsRows<Row extends Record<string, unknown>>(
  orgId: string,
  sub: string,
  text: string,
  values: readonly unknown[] = [],
): Promise<Row[]> {
  const result = await Effect.runPromise(
    withAuthenticatedTransactionEffect(rlsPool, { org_id: orgId, sub }, (client) =>
      client.query<Row>(text, values),
    ),
  );
  return result.rows;
}

async function rlsAttempt(
  orgId: string,
  sub: string,
  text: string,
  values: readonly unknown[] = [],
): Promise<boolean> {
  const exit = await Effect.runPromiseExit(
    withAuthenticatedTransactionEffect(rlsPool, { org_id: orgId, sub }, (client) =>
      client.query(text, values),
    ),
  );
  return Exit.isFailure(exit);
}

beforeEach(async () => {
  await sql("DELETE FROM activity_logs WHERE org_id = ANY($1::uuid[])", [testOrgIds]);
  await sql("DELETE FROM activity_log_rollups_hourly WHERE org_id = ANY($1::uuid[])", [testOrgIds]);
});

afterEach(() => {
  vi.restoreAllMocks();
});

afterAll(async () => {
  await sql("DELETE FROM activity_logs WHERE org_id = ANY($1::uuid[])", [testOrgIds]);
  await sql("DELETE FROM activity_log_rollups_hourly WHERE org_id = ANY($1::uuid[])", [testOrgIds]);
  await rlsPool.end();
});

describe("activity logs with PostgreSQL", () => {
  it("isolates logs and rollups per workspace and keeps tenant reads read-only", async () => {
    const writer = createWriter("automation");
    await writer.writeBatch([
      {
        ...baseEntry,
        orgId: alphaOrgId,
        traceId: "trace-alpha-rls",
        occurredAt: "2026-02-01T10:15:00.000Z",
        platform: "youtube",
        brandProfileId: alphaBrandProfileId,
      },
      {
        ...baseEntry,
        orgId: betaOrgId,
        traceId: "trace-beta-rls",
        occurredAt: "2026-02-01T10:45:00.000Z",
        platform: "instagram",
      },
    ]);

    const alphaLogs = await rlsRows<{ org_id: string; trace_id: string }>(
      alphaOrgId,
      alphaSubject,
      "SELECT org_id, trace_id FROM activity_logs ORDER BY trace_id",
    );
    const betaLogs = await rlsRows<{ org_id: string; trace_id: string }>(
      betaOrgId,
      betaSubject,
      "SELECT org_id, trace_id FROM activity_logs ORDER BY trace_id",
    );
    const alphaRollups = await rlsRows<{ org_id: string; event_count: number }>(
      alphaOrgId,
      alphaSubject,
      "SELECT org_id, event_count FROM activity_log_rollups_hourly ORDER BY org_id",
    );
    const betaRollups = await rlsRows<{ org_id: string; event_count: number }>(
      betaOrgId,
      betaSubject,
      "SELECT org_id, event_count FROM activity_log_rollups_hourly ORDER BY org_id",
    );

    expect(alphaLogs).toEqual([{ org_id: alphaOrgId, trace_id: "trace-alpha-rls" }]);
    expect(betaLogs).toEqual([{ org_id: betaOrgId, trace_id: "trace-beta-rls" }]);
    expect(alphaRollups).toEqual([{ org_id: alphaOrgId, event_count: 1 }]);
    expect(betaRollups).toEqual([{ org_id: betaOrgId, event_count: 1 }]);
    expect(await rlsAttempt(alphaOrgId, alphaSubject, "DELETE FROM activity_logs")).toBe(true);
    expect(
      await rlsAttempt(
        alphaOrgId,
        alphaSubject,
        "INSERT INTO activity_log_rollups_hourly (org_id, bucket_hour, category, status) VALUES ($1, $2, 'media', 'succeeded')",
        [alphaOrgId, "2026-02-01T10:00:00.000Z"],
      ),
    ).toBe(true);
  });

  it("writes 50 mixed events in one query and produces exact hourly rollups", async () => {
    let transactions = 0;
    let queries = 0;
    const countingRunner: ActivityLogTransactionRunner = (operation) => {
      transactions += 1;
      return Effect.runPromise(
        withSystemTransactionEffect(env, (client) =>
          operation({
            query: (text, values) => {
              queries += 1;
              return client.query(text, values);
            },
          }),
        ),
      );
    };
    const writer = createActivityLogWriter({
      env,
      runTransaction: countingRunner,
      service: "api",
    });
    const entries: ActivityLogInput[] = Array.from({ length: 50 }, (_, index) => ({
      orgId: alphaOrgId,
      occurredAt: index % 10 === 0 ? "2026-03-01T11:05:00.000Z" : "2026-03-01T10:05:00.000Z",
      traceId: `trace-batch-${String(index).padStart(4, "0")}`,
      category: index % 3 === 0 ? "publishing" : "api_request",
      action: "probe.event",
      status: index % 7 === 0 ? "failed" : index % 5 === 0 ? "pending" : "succeeded",
      source: "api_key",
      httpMethod: "POST",
      httpStatus: index % 7 === 0 ? 500 : 200,
      platform: index % 4 === 0 ? "youtube" : index % 4 === 1 ? "instagram" : null,
      brandProfileId: index % 2 === 0 ? alphaBrandProfileId : null,
      platformAccountId: index % 10 === 0 ? alphaPlatformAccountId : null,
      durationMs: index % 3 === 0 ? null : index * 10,
      summary: `event ${index}`,
      details: { index },
    }));

    await writer.writeBatch(entries);

    expect(transactions).toBe(1);
    expect(queries).toBe(1);
    const logCount = await sql<{ count: number }>(
      "SELECT count(*)::int AS count FROM activity_logs WHERE org_id = $1",
      [alphaOrgId],
    );
    expect(logCount.rows[0]?.count).toBe(50);

    const expected = new Map<
      string,
      {
        bucketHour: string;
        category: string;
        status: string;
        platformKey: string;
        brandProfileKey: string;
        eventCount: number;
        errorCount: number;
        durationSumMs: number;
        durationCount: number;
        durationMaxMs: number | null;
      }
    >();
    for (const entry of entries) {
      const occurred = new Date(entry.occurredAt as string);
      const bucketHour = `${occurred.toISOString().slice(0, 13)}:00:00Z`;
      const platformKey = entry.platform ?? "";
      const brandProfileKey = entry.brandProfileId ?? "";
      const key = [bucketHour, entry.category, entry.status, platformKey, brandProfileKey].join(
        "|",
      );
      const current = expected.get(key) ?? {
        bucketHour,
        category: entry.category,
        status: entry.status,
        platformKey,
        brandProfileKey,
        eventCount: 0,
        errorCount: 0,
        durationSumMs: 0,
        durationCount: 0,
        durationMaxMs: null,
      };
      current.eventCount += 1;
      if (entry.status === "failed") current.errorCount += 1;
      if (entry.durationMs !== undefined && entry.durationMs !== null) {
        current.durationSumMs += entry.durationMs;
        current.durationCount += 1;
        current.durationMaxMs = Math.max(current.durationMaxMs ?? 0, entry.durationMs);
      }
      expected.set(key, current);
    }

    const readRollups = async () =>
      (
        await sql<{
          bucket_hour: string;
          category: string;
          status: string;
          platform_key: string;
          brand_profile_key: string;
          event_count: number;
          error_count: number;
          duration_sum_ms: string;
          duration_count: number;
          duration_max_ms: number | null;
        }>(
          `SELECT
             to_char(bucket_hour AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS bucket_hour,
             category, status, platform_key, brand_profile_key,
             event_count, error_count, duration_sum_ms::text AS duration_sum_ms,
             duration_count, duration_max_ms
           FROM activity_log_rollups_hourly
           WHERE org_id = $1
           ORDER BY bucket_hour, category, status, platform_key, brand_profile_key`,
          [alphaOrgId],
        )
      ).rows.map((row) => ({
        bucketHour: row.bucket_hour,
        category: row.category,
        status: row.status,
        platformKey: row.platform_key,
        brandProfileKey: row.brand_profile_key,
        eventCount: row.event_count,
        errorCount: row.error_count,
        durationSumMs: Number(row.duration_sum_ms),
        durationCount: row.duration_count,
        durationMaxMs: row.duration_max_ms,
      }));

    const rollups = await readRollups();
    expect(rollups).toHaveLength(expected.size);
    expect(
      [...expected.values()].sort((left, right) =>
        JSON.stringify(left).localeCompare(JSON.stringify(right)),
      ),
    ).toEqual(
      rollups.sort((left, right) => JSON.stringify(left).localeCompare(JSON.stringify(right))),
    );

    const target = rollups.find(
      (row) =>
        row.bucketHour === "2026-03-01T11:00:00Z" &&
        row.category === "publishing" &&
        row.status === "failed" &&
        row.platformKey === "youtube" &&
        row.brandProfileKey === alphaBrandProfileId,
    );
    if (!target) throw new Error("expected baseline rollup missing");
    await writer.writeBatch([
      {
        ...baseEntry,
        service: "api",
        occurredAt: "2026-03-01T11:30:00.000Z",
        traceId: "trace-batch-increment",
        status: "failed",
        platform: "youtube",
        brandProfileId: alphaBrandProfileId,
        durationMs: 500,
      },
    ]);
    const incremented = (await readRollups()).find(
      (row) =>
        row.bucketHour === target.bucketHour &&
        row.category === target.category &&
        row.status === target.status &&
        row.platformKey === target.platformKey &&
        row.brandProfileKey === target.brandProfileKey,
    );
    expect(incremented).toEqual({
      ...target,
      eventCount: target.eventCount + 1,
      errorCount: target.errorCount + 1,
      durationSumMs: target.durationSumMs + 500,
      durationCount: target.durationCount + 1,
      durationMaxMs: Math.max(target.durationMaxMs ?? 0, 500),
    });
  });

  it("sanitizes secrets and caps details inside database constraints", async () => {
    const raw: ActivityLogInput = {
      ...baseEntry,
      service: "api",
      traceId: "trace-sanitize-it",
      occurredAt: "2026-04-01T08:15:00.000Z",
      summary: `Bearer super-secret-summary ${"s".repeat(300)}`,
      errorMessage: `https://api.example.test/cb?token=raw-token ${"m".repeat(700)}`,
      details: {
        authorization: "Bearer raw-detail-secret",
        nested: {
          signedUrl: "https://cdn.example.test/upload?Signature=raw-signature",
          note: "safe note",
        },
        huge: "h".repeat(5_000),
        items: Array.from({ length: 60 }, (_, index) => `item-${index}-${"q".repeat(40)}`),
      },
    };
    const sanitized = sanitizeActivityLogInput(raw, { service: "api" });

    expect(sanitized.summary?.length).toBeLessThanOrEqual(240);
    expect(sanitized.errorMessage?.length).toBeLessThanOrEqual(512);
    expect(sanitized.summary).not.toContain("super-secret");
    expect(sanitized.errorMessage).not.toContain("raw-token");

    await createWriter("api").writeBatch([raw]);

    const result = await sql<{
      summary: string | null;
      error_message: string | null;
      details_text: string;
      details_bytes: number;
      summary_length: number;
      error_length: number;
    }>(
      `SELECT summary, error_message, details::text AS details_text,
              octet_length(details::text)::int AS details_bytes,
              length(summary)::int AS summary_length,
              length(error_message)::int AS error_length
       FROM activity_logs WHERE trace_id = $1`,
      ["trace-sanitize-it"],
    );
    const row = result.rows[0];
    expect(row).toBeDefined();
    expect(row?.summary_length).toBeLessThanOrEqual(240);
    expect(row?.error_length).toBeLessThanOrEqual(512);
    expect(row?.details_bytes).toBeLessThanOrEqual(2048);
    expect(row?.summary).not.toContain("super-secret");
    expect(row?.error_message).not.toContain("raw-token");
    expect(row?.details_text).toContain("[REDACTED]");
    expect(row?.details_text).toContain("details truncated");
    expect(row?.details_text).not.toContain("raw-detail-secret");
    expect(row?.details_text).not.toContain("raw-signature");
  });

  it("nulls missing optional foreign keys and saves the whole batch", async () => {
    const errors = vi.spyOn(console, "error");
    const writer = createWriter("automation");
    const missing = "90000000-0000-4000-8000-000000000999";

    await writer.writeBatch([
      { ...baseEntry, traceId: "trace-fk-brand", brandProfileId: missing },
      { ...baseEntry, traceId: "trace-fk-account", platformAccountId: missing },
      { ...baseEntry, traceId: "trace-fk-key", apiKeyId: missing },
      { ...baseEntry, traceId: "trace-fk-actor", actorUserId: missing },
      {
        ...baseEntry,
        traceId: "trace-fk-valid",
        brandProfileId: alphaBrandProfileId,
        platformAccountId: alphaPlatformAccountId,
      },
    ]);

    expect(errors).not.toHaveBeenCalled();
    const rows = await sql<{
      trace_id: string;
      brand_profile_id: string | null;
      platform_account_id: string | null;
      api_key_id: string | null;
      actor_user_id: string | null;
    }>(
      `SELECT trace_id, brand_profile_id, platform_account_id, api_key_id, actor_user_id
       FROM activity_logs
       WHERE org_id = $1 AND trace_id IN (
         'trace-fk-brand', 'trace-fk-account', 'trace-fk-key', 'trace-fk-actor', 'trace-fk-valid'
       )
       ORDER BY trace_id`,
      [alphaOrgId],
    );
    expect(rows.rows).toEqual([
      {
        trace_id: "trace-fk-account",
        brand_profile_id: null,
        platform_account_id: null,
        api_key_id: null,
        actor_user_id: null,
      },
      {
        trace_id: "trace-fk-actor",
        brand_profile_id: null,
        platform_account_id: null,
        api_key_id: null,
        actor_user_id: null,
      },
      {
        trace_id: "trace-fk-brand",
        brand_profile_id: null,
        platform_account_id: null,
        api_key_id: null,
        actor_user_id: null,
      },
      {
        trace_id: "trace-fk-key",
        brand_profile_id: null,
        platform_account_id: null,
        api_key_id: null,
        actor_user_id: null,
      },
      {
        trace_id: "trace-fk-valid",
        brand_profile_id: alphaBrandProfileId,
        platform_account_id: alphaPlatformAccountId,
        api_key_id: null,
        actor_user_id: null,
      },
    ]);
  });

  it("nulls a missing optional foreign key at index 0 of a 150-entry batch", async () => {
    const errors = vi.spyOn(console, "error");
    const writer = createWriter("automation");
    const missing = "90000000-0000-4000-8000-000000000997";
    const entries: ActivityLogInput[] = Array.from({ length: 150 }, (_, index) => ({
      ...baseEntry,
      occurredAt: "2026-05-03T10:15:00.000Z",
      traceId: `trace-fk-batch-${String(index).padStart(4, "0")}`,
      brandProfileId: index === 0 ? missing : undefined,
    }));

    await writer.writeBatch(entries);

    expect(errors).not.toHaveBeenCalled();
    const count = await sql<{ count: number }>(
      `SELECT count(*)::int AS count
       FROM activity_logs
       WHERE org_id = $1 AND trace_id LIKE 'trace-fk-batch-%'`,
      [alphaOrgId],
    );
    expect(count.rows[0]?.count).toBe(150);
    const first = await sql<{ brand_profile_id: string | null }>(
      `SELECT brand_profile_id
       FROM activity_logs
       WHERE org_id = $1 AND trace_id = 'trace-fk-batch-0000'`,
      [alphaOrgId],
    );
    expect(first.rows).toEqual([{ brand_profile_id: null }]);
  });

  it("falls back to per-row writes when a missing org id poisons a chunk", async () => {
    const errors = vi.spyOn(console, "error");
    const writer = createWriter("api");
    const missingOrgId = "90000000-0000-4000-8000-000000000998";
    const entries: ActivityLogInput[] = Array.from({ length: 150 }, (_, index) => ({
      ...baseEntry,
      orgId: index === 0 ? missingOrgId : alphaOrgId,
      occurredAt: "2026-05-01T10:15:00.000Z",
      traceId: `trace-fallback-${String(index).padStart(4, "0")}`,
    }));

    await writer.writeBatch(entries);

    const count = await sql<{ count: number }>(
      `SELECT count(*)::int AS count
       FROM activity_logs
       WHERE org_id = $1 AND trace_id LIKE 'trace-fallback-%'`,
      [alphaOrgId],
    );
    expect(count.rows[0]?.count).toBe(149);
    const poison = await sql("SELECT 1 FROM activity_logs WHERE trace_id = 'trace-fallback-0000'");
    expect(poison.rows).toHaveLength(0);
    expect(errors).toHaveBeenCalledTimes(1);
    expect(String(errors.mock.calls[0]?.[0])).toContain("activity_log_write_failed");
  });

  it("persists valid siblings when one entry is invalid", async () => {
    const errors = vi.spyOn(console, "error");
    const writer = createWriter("api");

    await writer.writeBatch([
      { ...baseEntry, traceId: "trace-invalid-one" },
      { ...baseEntry, traceId: "trace-invalid-bad", category: "not-a-category" as never },
      { ...baseEntry, traceId: "trace-invalid-two" },
    ]);

    const rows = await sql<{ trace_id: string }>(
      `SELECT trace_id FROM activity_logs
       WHERE org_id = $1 AND trace_id LIKE 'trace-invalid-%'
       ORDER BY trace_id`,
      [alphaOrgId],
    );
    expect(rows.rows).toEqual([
      { trace_id: "trace-invalid-one" },
      { trace_id: "trace-invalid-two" },
    ]);
    expect(errors).toHaveBeenCalledTimes(1);
  });

  it("persists redacted control-character keys, sparse arrays, and lone surrogates into JSONB", async () => {
    const writer = createWriter("api");
    const lone = "\u{1F600}".slice(0, 1);
    const longKey = `${"k".repeat(126)}\u{1F600}tail`;
    const list: ActivityLogDetailValue[] = [undefined as never, "ok"];
    const sparse: ActivityLogDetailValue[] = [];
    sparse.length = 2;

    await writer.writeBatch([
      {
        ...baseEntry,
        traceId: "trace-jsonb-edge",
        occurredAt: "2026-05-02T10:15:00.000Z",
        summary: `summary ${lone}`,
        details: {
          "pass\u0001word": "hunter2-secret",
          password: "other-secret",
          "to\u0000ken": "tok-secret",
          list,
          sparse,
          [longKey]: `value ${lone} suffix`,
        },
      },
    ]);

    const result = await sql<{ details_text: string; details_bytes: number }>(
      `SELECT details::text AS details_text, octet_length(details::text)::int AS details_bytes
       FROM activity_logs WHERE trace_id = $1`,
      ["trace-jsonb-edge"],
    );
    const row = result.rows[0];
    expect(row).toBeDefined();
    expect(row?.details_bytes).toBeLessThanOrEqual(2048);
    const detailsText = row?.details_text ?? "";
    const parsed: unknown = JSON.parse(detailsText);
    expect(parsed).toEqual({
      password: "[REDACTED]",
      token: "[REDACTED]",
      list: [null, "ok"],
      sparse: [null, null],
      [`${"k".repeat(126)}…`]: "value \uFFFD suffix",
    });
    expect(detailsText).not.toContain("hunter2-secret");
    expect(detailsText).not.toContain("other-secret");
    expect(detailsText).not.toContain("tok-secret");
  });

  it("drains more than one retention batch per run for logs and rollups", async () => {
    const writer = createWriter("automation");
    const now = Date.now();
    const entries: ActivityLogInput[] = Array.from({ length: 15 }, (_, index) => ({
      ...baseEntry,
      traceId: `trace-retention-drain-${String(index).padStart(2, "0")}`,
      occurredAt: new Date(now - 40 * 24 * 60 * 60 * 1_000 + index * 3_600_000).toISOString(),
      platform: "youtube",
      status: "succeeded",
    }));
    await writer.writeBatch(entries);
    const envWithRetention: AutomationEnv = { ...env, ACTIVITY_LOG_RETENTION_DAYS: "30" };
    const real = createPostgresRetentionRepository(envWithRetention);
    const noop = () => Effect.succeed(0);
    const repository: RetentionRepository = {
      ...real,
      deleteExpiredIdempotencyKeys: noop,
      deleteProcessedWebhookEvents: noop,
      deleteTerminalOutboxEvents: noop,
      deleteCompletedAsyncJobEvents: noop,
      deleteOldUsageCorrections: noop,
      deleteOldAnalyticsSnapshots: noop,
      deleteStaleUsageBuckets: noop,
      findDueBrandProfiles: () => Effect.succeed([]),
      claimBrandProfileObjects: () => Effect.succeed([]),
      settleDeletedObjects: () => Effect.succeed(undefined),
      deletePurgedBrandProfiles: () => Effect.succeed(0),
    };

    const result = await Effect.runPromise(
      runRetention(envWithRetention, { batchSize: 10, repository }),
    );

    expect(result).toEqual({ deleted: 30, errors: 0 });
    const logs = await sql<{ count: number }>(
      `SELECT count(*)::int AS count
       FROM activity_logs
       WHERE org_id = $1 AND trace_id LIKE 'trace-retention-drain-%'`,
      [alphaOrgId],
    );
    expect(logs.rows[0]?.count).toBe(0);
    const rollups = await sql<{ count: number }>(
      `SELECT count(*)::int AS count
       FROM activity_log_rollups_hourly
       WHERE org_id = $1 AND bucket_hour < now() - interval '30 days'`,
      [alphaOrgId],
    );
    expect(rollups.rows[0]?.count).toBe(0);
  });

  it("prunes expired activity logs and rollups in bounded batches", async () => {
    const now = Date.now();
    const oldTime = new Date(now - 40 * 24 * 60 * 60 * 1_000).toISOString();
    const freshTime = new Date(now - 5 * 24 * 60 * 60 * 1_000).toISOString();
    await createWriter().writeBatch([
      {
        ...baseEntry,
        traceId: "trace-retention-old-1",
        occurredAt: oldTime,
        status: "succeeded",
        platform: "youtube",
      },
      {
        ...baseEntry,
        traceId: "trace-retention-old-2",
        occurredAt: oldTime,
        category: "api_request",
        status: "failed",
      },
      {
        ...baseEntry,
        traceId: "trace-retention-fresh-1",
        occurredAt: freshTime,
        status: "succeeded",
        platform: "youtube",
      },
      {
        ...baseEntry,
        traceId: "trace-retention-fresh-2",
        occurredAt: freshTime,
        category: "api_request",
        status: "failed",
      },
    ]);
    const repository = createPostgresRetentionRepository({
      ...env,
      ACTIVITY_LOG_RETENTION_DAYS: "30",
    });

    const logBatchCounts: number[] = [];
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const deleted = await Effect.runPromise(repository.deleteOldActivityLogs(1));
      logBatchCounts.push(deleted);
      if (deleted === 0) break;
    }
    const rollupBatchCounts: number[] = [];
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const deleted = await Effect.runPromise(repository.deleteOldActivityLogRollups(1));
      rollupBatchCounts.push(deleted);
      if (deleted === 0) break;
    }

    expect(logBatchCounts).toEqual([1, 1, 0]);
    expect(rollupBatchCounts[0]).toBe(1);
    expect(rollupBatchCounts.at(-1)).toBe(0);
    const logs = await sql<{ trace_id: string }>(
      "SELECT trace_id FROM activity_logs WHERE org_id = $1 ORDER BY trace_id",
      [alphaOrgId],
    );
    expect(logs.rows.map((row) => row.trace_id)).toEqual([
      "trace-retention-fresh-1",
      "trace-retention-fresh-2",
    ]);
    const freshRollups = await sql<{ count: number }>(
      "SELECT count(*)::int AS count FROM activity_log_rollups_hourly WHERE org_id = $1",
      [alphaOrgId],
    );
    expect(freshRollups.rows[0]?.count).toBe(2);
  });

  it("uses the surgical indexes and keeps rollup aggregation under 5 ms at 10,000 rows", async () => {
    const betaBrandProfileId = "a0000000-0000-4000-8000-000000000002";
    const seedWorkspaces: Array<[string, string, string | null]> = [
      [alphaOrgId, alphaBrandProfileId, alphaPlatformAccountId],
      [betaOrgId, betaBrandProfileId, null],
    ];
    for (const [orgId, brandProfileId, platformAccountId] of seedWorkspaces) {
      await sql(
        `INSERT INTO activity_logs (
           org_id, occurred_at, trace_id, category, action, status, source, service,
           platform, brand_profile_id, platform_account_id, duration_ms, attempt, details
         )
         SELECT
           $1::uuid,
           TIMESTAMPTZ '2026-01-01T00:00:00Z' + (i * INTERVAL '3 minutes'),
           'trace-probe-' || lpad(i::text, 6, '0'),
           (ARRAY['api_request','publishing','media','channel','inbox','analytics','queue','notification','audit'])[1 + (i % 9)],
           'probe.event',
           CASE
             WHEN i % 20 = 0 THEN 'failed'
             WHEN i % 7 = 0 THEN 'retrying'
             WHEN i % 11 = 0 THEN 'pending'
             ELSE 'succeeded'
           END,
           'system',
           'api',
           (ARRAY['youtube','instagram','facebook','threads','tiktok'])[1 + (i % 5)],
           CASE WHEN i % 2 = 0 THEN $2::uuid ELSE NULL END,
           CASE WHEN $3::uuid IS NOT NULL AND i % 2 = 0 THEN $3::uuid ELSE NULL END,
           CASE WHEN i % 4 = 0 THEN (i * 17) % 5000 ELSE NULL END,
           1,
           jsonb_build_object('index', i)
         FROM generate_series(0, 4999) AS i`,
        [orgId, brandProfileId, platformAccountId],
      );
    }
    await sql(
      `INSERT INTO activity_log_rollups_hourly (
         org_id, bucket_hour, category, status, platform_key, brand_profile_key,
         event_count, error_count, duration_sum_ms, duration_count, duration_max_ms
       )
       SELECT
         org_id,
         (date_trunc('hour', occurred_at AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'),
         category,
         status,
         COALESCE(platform, ''),
         COALESCE(brand_profile_id::text, ''),
         COUNT(*)::int,
         (COUNT(*) FILTER (WHERE status = 'failed'))::int,
         COALESCE(SUM(duration_ms), 0)::bigint,
         COUNT(duration_ms)::int,
         MAX(duration_ms)::int
       FROM activity_logs
       WHERE org_id = ANY($1::uuid[])
       GROUP BY
         org_id,
         (date_trunc('hour', occurred_at AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'),
         category,
         status,
         COALESCE(platform, ''),
         COALESCE(brand_profile_id::text, '')`,
      [testOrgIds],
    );
    await sql("ANALYZE activity_logs");
    await sql("ANALYZE activity_log_rollups_hourly");

    async function explain(query: string, values: readonly unknown[]) {
      const result = await sql<{ "QUERY PLAN": string }>(
        `EXPLAIN (ANALYZE, BUFFERS) ${query}`,
        values,
      );
      const text = result.rows.map((row) => row["QUERY PLAN"]).join("\n");
      const timing = /Execution Time: ([0-9.]+) ms/.exec(text);
      if (!timing?.[1]) throw new Error(`EXPLAIN did not report a timing:\n${text}`);
      return { text, executionMs: Number(timing[1]) };
    }

    const timeline = await explain(
      `SELECT id, trace_id, category, action, status, occurred_at
       FROM activity_logs
       WHERE org_id = $1
       ORDER BY occurred_at DESC, id DESC
       LIMIT 50`,
      [alphaOrgId],
    );
    const trace = await explain(
      `SELECT id, trace_id, category, action, status, occurred_at
       FROM activity_logs
       WHERE org_id = $1 AND trace_id = $2
       ORDER BY occurred_at ASC, id ASC`,
      [alphaOrgId, "trace-probe-000123"],
    );
    const brand = await explain(
      `SELECT id, trace_id, brand_profile_id, occurred_at
       FROM activity_logs
       WHERE org_id = $1 AND brand_profile_id = $2 AND brand_profile_id IS NOT NULL
       ORDER BY occurred_at DESC, id DESC
       LIMIT 50`,
      [alphaOrgId, alphaBrandProfileId],
    );
    const account = await explain(
      `SELECT id, trace_id, platform_account_id, occurred_at
       FROM activity_logs
       WHERE org_id = $1 AND platform_account_id = $2 AND platform_account_id IS NOT NULL
       ORDER BY occurred_at DESC, id DESC
       LIMIT 50`,
      [alphaOrgId, alphaPlatformAccountId],
    );
    const failed = await explain(
      `SELECT id, trace_id, status, occurred_at
       FROM activity_logs
       WHERE org_id = $1 AND status = 'failed'
       ORDER BY occurred_at DESC, id DESC
       LIMIT 50`,
      [alphaOrgId],
    );
    const rollups = await explain(
      `SELECT
         COALESCE(SUM(event_count), 0)::bigint AS events,
         COALESCE(SUM(error_count), 0)::bigint AS errors,
         COALESCE(SUM(duration_sum_ms), 0)::bigint AS duration_sum
       FROM activity_log_rollups_hourly
       WHERE org_id = $1 AND bucket_hour >= $2 AND bucket_hour < $3`,
      [alphaOrgId, "2026-01-01T00:00:00.000Z", "2026-01-15T00:00:00.000Z"],
    );

    expect(timeline.text).toContain("idx_activity_logs_org_time");
    expect(trace.text).toContain("idx_activity_logs_org_trace");
    expect(brand.text).toContain("idx_activity_logs_org_brand_time");
    expect(account.text).toContain("idx_activity_logs_org_account_time");
    expect(failed.text).toContain("idx_activity_logs_org_failed_time");
    expect(rollups.executionMs).toBeLessThan(5);
    expect(rollups.text).not.toContain("Seq Scan on activity_logs");
  });
});
