import { deflateSync } from "node:zlib";
import { integrationDatabaseUrl } from "../../../scripts/lib/integration-database";
import { ProviderRegistry, type ProviderAdapter } from "@medias/providers";
import { readyObjectKey } from "@medias/storage";
import { Effect, Layer } from "effect";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";

import {
  ActivityLogRecorderService,
  createActivityLogBatch,
  outboxActivityCorrelation,
} from "../src/activity-logs";
import { processDistributionMessage } from "../src/distribution";
import { processAssetMediaMessage } from "../src/asset-workflow-runtime";
import { createQueuePublisherLive, PublishQueueResolverLive } from "../src/effect/index";
import type { AutomationEnv } from "../src/env";
import { isOutboxMessage, type OutboxMessage } from "../src/messages";
import { relayOutbox } from "../src/outbox";
import { integrationJobLayer } from "./integration-doubles";
import { runSystemTransaction } from "./system-transaction";
import {
  fakeObjectStore,
  fakePlatformCapability,
  fakeProviderAdapter,
  fakeQueue,
} from "./test-doubles";

const connectionString = process.env.MEDIAS_DATABASE_TEST_URL;
if (!connectionString) {
  throw new Error("MEDIAS_DATABASE_TEST_URL is required for PostgreSQL integration suites");
}

const organizationId = "24000000-0000-4000-8000-000000000001";
const brandProfileId = "24000000-0000-4000-8000-000000000003";
const accountId = "24000000-0000-4000-8000-000000000004";
const postId = "24000000-0000-4000-8000-000000000005";
const distributionId = "24000000-0000-4000-8000-000000000006";
const postId2 = "24000000-0000-4000-8000-000000000007";
const distributionId2 = "24000000-0000-4000-8000-000000000008";
const assetId = "24000000-0000-4000-8000-000000000009";
const objectId = "24000000-0000-4000-8000-00000000000a";
const assetEventId = "24000000-0000-4000-8000-00000000000b";
const distributionEventId2 = "24000000-0000-4000-8000-00000000000c";
const requestId = "api-request-e2e";
const traceparent = "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01";
const traceId = "4bf92f3577b34da6a3ce929d0e0e4736";

const received: OutboxMessage[] = [];
const env = {
  ANALYTICS_QUEUE: fakeQueue(),
  DB_SYSTEM: {
    connectionString: integrationDatabaseUrl(connectionString, "system"),
  } as Hyperdrive,
  ENVIRONMENT: "test",
  VERSION: "activity-logs-layer2-integration",
  YOUTUBE_PUBLISH_QUEUE: fakeQueue({
    sendBatch: async (messages) => {
      for (const entry of messages) {
        if (isOutboxMessage(entry.body)) received.push(entry.body);
      }
    },
  }),
} satisfies AutomationEnv;

function u32(value: number): number[] {
  return [(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff];
}

function crc32(bytes: readonly number[]): number {
  let value = 0xffffffff;
  for (const byte of bytes) {
    value ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? (value >>> 1) ^ 0xedb88320 : value >>> 1;
    }
  }
  return (value ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, payload: readonly number[] = []): number[] {
  const body = [...type].map((character) => character.charCodeAt(0)).concat(payload);
  return [...u32(payload.length), ...body, ...u32(crc32(body))];
}

function tinyPng(): Uint8Array {
  const width = 1;
  const height = 1;
  const ihdr = [...u32(width), ...u32(height), 8, 6, 0, 0, 0];
  const scanlines = new Uint8Array((width * 4 + 1) * height);
  const idat = [...deflateSync(scanlines).values()];
  return Uint8Array.from([
    0x89,
    0x50,
    0x4e,
    0x47,
    0x0d,
    0x0a,
    0x1a,
    0x0a,
    ...pngChunk("IHDR", ihdr),
    ...pngChunk("IDAT", idat),
    ...pngChunk("IEND"),
  ]);
}

function youtubeRegistry(): ProviderRegistry {
  const registry = new ProviderRegistry();
  const adapter: ProviderAdapter = fakeProviderAdapter("youtube", {
    capability: fakePlatformCapability("youtube", {
      accepted_mime_types: ["image/png", "video/mp4"],
      asset_types: ["image", "video"],
      max_media_count: 1,
      min_media_count: 0,
      publish: true,
    }),
    lookupPublication: async () => ({ state: "not_found" }),
    publish: async () => ({
      outcome: "confirmed_success",
      providerOperationId: "provider-operation-e2e",
      providerPostId: "provider-post-e2e",
      providerUrl: "https://provider.example.invalid/post-e2e",
    }),
    retryPolicy: { baseDelaySeconds: 15, maxAttempts: 5, maxDelaySeconds: 300 },
    transferModes: ["remote_ingest"],
  });
  registry.register("youtube", adapter);
  return registry;
}

async function cleanup(): Promise<void> {
  await runSystemTransaction(env, async (client) => {
    await client.query(
      "DELETE FROM provider_operation_media WHERE distribution_id = ANY($1::uuid[])",
      [[distributionId, distributionId2]],
    );
    await client.query("DELETE FROM provider_operations WHERE distribution_id = ANY($1::uuid[])", [
      [distributionId, distributionId2],
    ]);
    await client.query("DELETE FROM async_job_events WHERE event_key LIKE $1", [
      "outbox:24000000-%",
    ]);
    await client.query("DELETE FROM outbox_events WHERE org_id = $1", [organizationId]);
    await client.query("DELETE FROM organizations WHERE id = $1", [organizationId]);
  });
}

async function seedFixture(): Promise<void> {
  await cleanup();
  await runSystemTransaction(env, async (client) => {
    await client.query(
      `INSERT INTO organizations (id, name, slug)
       VALUES ($1, 'Activity E2E Workspace', 'activity-e2e-workspace')`,
      [organizationId],
    );
    await client.query(
      `INSERT INTO brand_profiles (id, org_id, name, color)
       VALUES ($1, $2, 'Activity E2E Brand', '#1d4ed8')`,
      [brandProfileId, organizationId],
    );
    await client.query(
      `INSERT INTO platform_accounts
         (id, org_id, brand_profile_id, platform, platform_user_id,
          display_name, access_token, scopes, connection_status)
       VALUES ($1, $2, $3, 'youtube', 'activity-e2e-channel',
               'Activity E2E Channel', 'stored-token', ARRAY['upload'], 'connected')`,
      [accountId, organizationId, brandProfileId],
    );
    await client.query(
      `INSERT INTO posts (id, org_id, brand_profile_id, title, default_text, status)
       VALUES ($1, $3, $4, 'Activity E2E launch', 'A traced caption', 'active'),
              ($2, $3, $4, 'Activity E2E isolated', 'A traced caption', 'active')`,
      [postId, postId2, organizationId, brandProfileId],
    );
    await client.query(
      `INSERT INTO distributions
         (id, org_id, brand_profile_id, post_id, platform_account_id, platform,
          status, attachment_ids)
       VALUES ($1, $3, $4, $5, $6, 'youtube', 'queued', NULL),
              ($2, $3, $4, $7, $6, 'youtube', 'queued', NULL)`,
      [distributionId, distributionId2, organizationId, brandProfileId, postId, accountId, postId2],
    );
    const png = tinyPng();
    const key = readyObjectKey(organizationId, assetId, "original");
    await client.query(
      `INSERT INTO assets
         (id, org_id, brand_profile_id, asset_type, title, status, mime_type,
          file_size, original_filename, finalized_at)
       VALUES ($1, $2, $3, 'image', 'Activity E2E asset', 'processing',
               'image/png', $4, 'tiny.png', now())`,
      [assetId, organizationId, brandProfileId, png.length],
    );
    await client.query(
      `INSERT INTO asset_objects
         (id, org_id, asset_id, brand_profile_id, kind, profile, r2_key,
          bytes, etag, content_type, width, height, status)
       VALUES ($1, $2, $3, $4, 'original', 'original', $5, $6,
               'etag-e2e', 'image/png', 1, 1, 'ready')`,
      [objectId, organizationId, assetId, brandProfileId, key, png.length],
    );
  });
}

describe("activity log Layer 2 trace ingestion with PostgreSQL", () => {
  beforeAll(async () => {
    await seedFixture();
  });

  afterAll(async () => {
    await cleanup();
  });

  it("propagates one API trace through outbox relay, publishing, and asset processing", async () => {
    received.length = 0;
    const registry = youtubeRegistry();
    const outbox = await runSystemTransaction(env, async (client) => {
      const result = await client.query<{ id: string }>(
        `INSERT INTO outbox_events
           (org_id, topic, aggregate_type, aggregate_id, dedupe_key, payload)
         VALUES ($1, 'distribution.publish.requested', 'distribution', $2, $3, $4::jsonb)
         RETURNING id`,
        [
          organizationId,
          distributionId,
          "activity-logs-layer2-e2e-publish",
          {
            distribution_id: distributionId,
            request_id: requestId,
            traceparent,
            version: 1,
          },
        ],
      );
      return result.rows[0]?.id;
    });
    expect(outbox).toBeDefined();

    const relayed = await Effect.runPromise(
      relayOutbox(env, 100).pipe(
        Effect.provide(Layer.merge(createQueuePublisherLive(env), PublishQueueResolverLive)),
      ),
    );
    expect(relayed.published).toBeGreaterThanOrEqual(1);
    const message = received.find((entry) => entry.event_id === outbox);
    if (!message) throw new Error("relayed outbox message was not captured");
    expect(message.request_id).toBe(requestId);
    expect(message.traceparent).toBe(traceparent);

    const publishOutcome = await Effect.runPromise(
      processDistributionMessage(env, message, {
        decryptToken: async () => "plaintext-token",
        providerRegistry: registry,
      }).pipe(Effect.provide(integrationJobLayer(env, registry))),
    );
    expect(publishOutcome).toBe("processed");

    const png = tinyPng();
    const objectKey = readyObjectKey(organizationId, assetId, "original");
    const objectStore = fakeObjectStore({
      head: async () => ({
        contentType: "image/png",
        etag: "etag-e2e",
        key: objectKey,
        size: png.length,
        uploadedAt: new Date("2026-07-18T12:00:00Z"),
      }),
      readRange: async (_key: string, offset: number, maximumBytes: number) =>
        png.subarray(offset, offset + maximumBytes),
    });
    const assetMessage: OutboxMessage = {
      aggregate_id: assetId,
      attempt: 1,
      event_id: assetEventId,
      organization_id: organizationId,
      payload: { asset_id: assetId },
      request_id: requestId,
      traceparent,
      topic: "asset.processing.requested",
      type: "outbox.event",
      version: 1,
    };
    await expect(
      Effect.runPromise(processAssetMediaMessage(env, objectStore, assetMessage)),
    ).resolves.toBe("processed");

    const logs = await runSystemTransaction(env, async (client) => {
      const result = await client.query<{
        action: string;
        asset_id: string | null;
        brand_profile_id: string | null;
        category: string;
        details: {
          bytes?: number;
          content_type?: string;
          height?: number;
          provider_operation_id?: string;
          provider_post_id?: string;
          rejection_reason?: string;
          width?: number;
        } | null;
        distribution_id: string | null;
        platform: string | null;
        platform_account_id: string | null;
        post_id: string | null;
        request_id: string | null;
        status: string;
        trace_id: string;
      }>(
        `SELECT action, asset_id, brand_profile_id, category, details,
                distribution_id, platform, platform_account_id, post_id,
                request_id, status, trace_id
         FROM activity_logs
         WHERE org_id = $1 AND trace_id = $2 AND request_id = $3
         ORDER BY occurred_at, action`,
        [organizationId, traceId, requestId],
      );
      return result.rows;
    });
    expect(logs.map((row) => row.action).sort()).toEqual(
      ["asset.inspect", "asset.promote", "distribution.publish"].sort(),
    );
    const publishLog = logs.find((row) => row.action === "distribution.publish");
    expect(publishLog).toMatchObject({
      category: "publishing",
      status: "succeeded",
      trace_id: traceId,
      request_id: requestId,
      brand_profile_id: brandProfileId,
      platform_account_id: accountId,
      platform: "youtube",
      post_id: postId,
      distribution_id: distributionId,
    });
    expect(publishLog?.details).toMatchObject({
      provider_operation_id: "provider-operation-e2e",
      provider_post_id: "provider-post-e2e",
    });
    const inspectLog = logs.find((row) => row.action === "asset.inspect");
    expect(inspectLog).toMatchObject({
      category: "media",
      status: "succeeded",
      trace_id: traceId,
      request_id: requestId,
      brand_profile_id: brandProfileId,
      asset_id: assetId,
    });
    expect(inspectLog?.details).toMatchObject({
      bytes: png.length,
      content_type: "image/png",
      height: 1,
      width: 1,
    });
    const promoteLog = logs.find((row) => row.action === "asset.promote");
    expect(promoteLog).toMatchObject({
      category: "media",
      status: "succeeded",
      trace_id: traceId,
      request_id: requestId,
      brand_profile_id: brandProfileId,
      asset_id: assetId,
    });

    const rollups = await runSystemTransaction(env, async (client) => {
      const result = await client.query<{ category: string; events: number }>(
        `SELECT category, SUM(event_count)::int AS events
         FROM activity_log_rollups_hourly
         WHERE org_id = $1
         GROUP BY category
         ORDER BY category`,
        [organizationId],
      );
      return result.rows;
    });
    expect(rollups).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ category: "publishing", events: 1 }),
        expect.objectContaining({ category: "media", events: 2 }),
      ]),
    );
  });

  it("keeps the publish job successful when the activity log writer fails", async () => {
    const registry = youtubeRegistry();
    const batch = createActivityLogBatch(env, {
      writer: {
        writeBatch: async () => {
          throw new Error("simulated activity log storage failure");
        },
      },
    });
    const recorder = batch.recorder(
      outboxActivityCorrelation({
        aggregate_id: distributionId2,
        event_id: distributionEventId2,
        organization_id: organizationId,
        payload: { distribution_id: distributionId2, version: 1 },
        request_id: requestId,
        traceparent,
        topic: "distribution.publish.requested",
        type: "outbox.event",
        version: 1,
      }),
    );
    const outcome = await Effect.runPromise(
      processDistributionMessage(
        env,
        {
          aggregate_id: distributionId2,
          attempt: 1,
          event_id: distributionEventId2,
          organization_id: organizationId,
          payload: { distribution_id: distributionId2, version: 1 },
          request_id: requestId,
          traceparent,
          topic: "distribution.publish.requested",
          type: "outbox.event",
          version: 1,
        },
        {
          decryptToken: async () => "plaintext-token",
          providerRegistry: registry,
        },
      ).pipe(
        Effect.provideService(ActivityLogRecorderService, recorder),
        Effect.provide(integrationJobLayer(env, registry)),
      ),
    );
    await expect(batch.flush()).resolves.toBeUndefined();
    expect(outcome).toBe("processed");
    const status = await runSystemTransaction(env, async (client) => {
      const result = await client.query<{ status: string }>(
        "SELECT status FROM distributions WHERE id = $1",
        [distributionId2],
      );
      return result.rows[0]?.status;
    });
    expect(status).toBe("published");
  });
});
