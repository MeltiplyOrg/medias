import { DatabaseError } from "@medias/domain";
import { Effect } from "effect";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import type { AutomationEnv } from "../src/env";
import {
  activityLogRetentionDays,
  DEFAULT_ACTIVITY_LOG_RETENTION_DAYS,
} from "../src/activity-log-retention";
import {
  createFakeRetentionRepository,
  FakeRetentionStore,
} from "../test-support/fake-retention-repository";
import { runRetention } from "../src/retention";

const env = {
  ENVIRONMENT: "test",
  VERSION: "retention-unit-test",
} as AutomationEnv;

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("runRetention", () => {
  it.each([0, 5_001, 1.5])("rejects out-of-range batch size %s before querying", async (size) => {
    const store = new FakeRetentionStore();

    await expect(
      Effect.runPromise(
        runRetention(env, {
          batchSize: size,
          repository: createFakeRetentionRepository(store),
        }),
      ),
    ).rejects.toThrow("retention batch size");
    expect(store.invokedSteps).toEqual([]);
  });

  it.each([0, -1, 1.5])(
    "rejects out-of-range maxBatches %s before querying",
    async (maxBatches) => {
      const store = new FakeRetentionStore();

      await expect(
        Effect.runPromise(
          runRetention(env, {
            maxBatches,
            repository: createFakeRetentionRepository(store),
          }),
        ),
      ).rejects.toThrow("retention max batches");
      expect(store.invokedSteps).toEqual([]);
    },
  );

  it("counts a failing cleanup step while sweeping the remaining tables", async () => {
    const store = new FakeRetentionStore();
    store.failures.set("idempotency_keys", new DatabaseError({ message: "database unavailable" }));
    for (const table of [
      "webhook_events",
      "outbox_events",
      "async_job_events",
      "usage_corrections",
      "analytics_snapshots",
      "reporting_publication_daily",
    ]) {
      store.counts.set(table, 2);
    }

    const result = await Effect.runPromise(
      runRetention(env, {
        batchSize: 10,
        repository: createFakeRetentionRepository(store),
      }),
    );

    expect(result).toEqual({ deleted: 12, errors: 1 });
    expect(store.invokedSteps).toContain("brand_profiles");
  });

  it("purges owed Brand Profile objects through the configured S3 store and settles them", async () => {
    const requests: Array<{ method: string | undefined; url: string }> = [];
    vi.stubGlobal("fetch", async (input: string | URL | Request, init?: RequestInit) => {
      requests.push({ method: init?.method, url: String(input) });
      return new Response(null, { status: 204 });
    });
    const store = new FakeRetentionStore();
    store.dueBrandProfileIds = ["profile-1"];
    store.claimedObjects = [
      { brand_profile_id: "profile-1", id: "object-1", r2_key: "org/asset/original" },
    ];

    const result = await Effect.runPromise(
      runRetention(
        {
          ...env,
          OBJECT_STORAGE_PROVIDER: "s3",
          S3_ACCESS_KEY_ID: "s3-access-key",
          S3_BUCKET: "medias-assets",
          S3_ENDPOINT: "https://objects.example.test",
          S3_SECRET_ACCESS_KEY: "s3-secret",
        },
        { batchSize: 10, repository: createFakeRetentionRepository(store) },
      ),
    );

    expect(requests).toEqual([
      { method: "DELETE", url: "https://objects.example.test/medias-assets/org/asset/original" },
    ]);
    expect(store.settledObjectIds).toEqual(["object-1"]);
    expect(store.deletedProfileBatches).toEqual([["profile-1"]]);
    expect(result).toEqual({ deleted: 1, errors: 0 });
  });

  it("sweeps old activity logs and hourly rollups", async () => {
    const store = new FakeRetentionStore();
    store.counts.set("activity_logs", 7);
    store.counts.set("activity_log_rollups_hourly", 3);

    const result = await Effect.runPromise(
      runRetention(env, {
        batchSize: 10,
        repository: createFakeRetentionRepository(store),
      }),
    );

    expect(store.invokedSteps).toContain("activity_logs");
    expect(store.invokedSteps).toContain("activity_log_rollups_hourly");
    expect(result).toEqual({ deleted: 10, errors: 0 });
  });

  it("drains activity logs and rollups across batches up to maxBatches", async () => {
    const store = new FakeRetentionStore();
    store.counts.set("activity_logs", 10);
    store.counts.set("activity_log_rollups_hourly", 10);

    const result = await Effect.runPromise(
      runRetention(env, {
        batchSize: 10,
        maxBatches: 3,
        repository: createFakeRetentionRepository(store),
      }),
    );

    expect(result).toEqual({ deleted: 60, errors: 0 });
    expect(store.invokedSteps.filter((step) => step === "activity_logs")).toHaveLength(3);
    expect(
      store.invokedSteps.filter((step) => step === "activity_log_rollups_hourly"),
    ).toHaveLength(3);
  });
});

describe("activityLogRetentionDays", () => {
  it.each([
    [undefined, DEFAULT_ACTIVITY_LOG_RETENTION_DAYS],
    ["", DEFAULT_ACTIVITY_LOG_RETENTION_DAYS],
    ["invalid", DEFAULT_ACTIVITY_LOG_RETENTION_DAYS],
    ["1", 7],
    ["7", 7],
    ["30", 30],
    ["30.9", 30],
    ["90", 90],
    ["365", 90],
  ])("maps %s to %s", (ACTIVITY_LOG_RETENTION_DAYS, expected) => {
    expect(activityLogRetentionDays({ ACTIVITY_LOG_RETENTION_DAYS })).toBe(expected);
  });
});
