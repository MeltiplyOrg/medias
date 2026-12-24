import { deflateSync } from "node:zlib";
import { integrationDatabaseUrl } from "../../../scripts/lib/integration-database";
import {
  classifyProviderFailure,
  ProviderAdapterError,
  ProviderRegistry,
  type ProviderAdapter,
} from "@medias/providers";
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
import { processChannelRevocationMessage } from "../src/channel-revocation";
import { createQueuePublisherLive, PublishQueueResolverLive } from "../src/effect/index";
import type { AutomationEnv } from "../src/env";
import {
  isOutboxMessage,
  isProviderSyncMessage,
  sanitizeNotificationPayload,
  type OutboxMessage,
  type ProviderSyncMessage,
} from "../src/messages";
import { processNotificationMessage } from "../src/notifications";
import { relayOutbox } from "../src/outbox";
import { processProviderSyncMessage } from "../src/provider-sync";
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
const postId3 = "24000000-0000-4000-8000-00000000000d";
const distributionId3 = "24000000-0000-4000-8000-00000000000e";
const distributionEventId3 = "24000000-0000-4000-8000-00000000000f";
const postId4 = "24000000-0000-4000-8000-000000000010";
const distributionId4 = "24000000-0000-4000-8000-000000000011";
const distributionEventId4 = "24000000-0000-4000-8000-000000000012";
const postId5 = "24000000-0000-4000-8000-000000000013";
const distributionId5 = "24000000-0000-4000-8000-000000000014";
const distributionEventId5 = "24000000-0000-4000-8000-000000000015";
const postId6 = "24000000-0000-4000-8000-000000000016";
const distributionId6 = "24000000-0000-4000-8000-000000000017";
const analyticsEventId6 = "24000000-0000-4000-8000-000000000018";
const accountId2 = "24000000-0000-4000-8000-000000000019";
const notificationEventId = "24000000-0000-4000-8000-00000000001a";
const revocationEventId = "24000000-0000-4000-8000-00000000001b";
const requestId = "api-request-e2e";
const traceparent = "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01";
const traceId = "4bf92f3577b34da6a3ce929d0e0e4736";

interface NotificationOutboxPayload {
  readonly aggregate_id?: string;
  readonly brand_profile_id?: string;
  readonly connection_status?: string;
  readonly delivery_key?: string;
  readonly distribution_id?: string;
  readonly kind?: string;
  readonly platform?: string;
  readonly post_id?: string;
  readonly request_id?: string;
  readonly traceparent?: string;
  readonly version?: number;
}

interface DistributionOutboxPayload {
  readonly distribution_id?: string;
  readonly request_id?: string;
  readonly traceparent?: string;
  readonly version?: number;
}

interface ActivityDetailsView {
  readonly item_count?: number;
  readonly kind?: string;
  readonly workload?: string;
}

const received: OutboxMessage[] = [];
const receivedSync: ProviderSyncMessage[] = [];
const env = {
  ANALYTICS_QUEUE: fakeQueue({
    sendBatch: async (messages) => {
      for (const entry of messages) {
        if (isProviderSyncMessage(entry.body)) receivedSync.push(entry.body);
      }
    },
  }),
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

function youtubeRegistry(overrides: Partial<ProviderAdapter> = {}): ProviderRegistry {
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
    ...overrides,
  });
  registry.register("youtube", adapter);
  return registry;
}

function analyticsRegistry(
  listAnalytics: NonNullable<ProviderAdapter["listAnalytics"]>,
  platform: "instagram" | "youtube" = "youtube",
): ProviderRegistry {
  const registry = new ProviderRegistry();
  registry.register(
    platform,
    fakeProviderAdapter(platform, {
      capability: fakePlatformCapability(platform, { analytics: true }),
      listAnalytics,
      retryPolicy: { baseDelaySeconds: 15, maxAttempts: 5, maxDelaySeconds: 300 },
      transferModes: ["remote_ingest"],
    }),
  );
  return registry;
}

function distributionMessage(
  distribution: string,
  eventId: string,
  request = requestId,
): OutboxMessage {
  return {
    aggregate_id: distribution,
    attempt: 1,
    event_id: eventId,
    organization_id: organizationId,
    payload: { distribution_id: distribution, version: 1 },
    request_id: request,
    traceparent,
    topic: "distribution.publish.requested",
    type: "outbox.event",
    version: 1,
  };
}

async function cleanup(): Promise<void> {
  await runSystemTransaction(env, async (client) => {
    await client.query(
      `DELETE FROM provider_operation_media
       WHERE distribution_id IN (SELECT id FROM distributions WHERE org_id = $1)`,
      [organizationId],
    );
    await client.query(
      `DELETE FROM provider_operations
       WHERE distribution_id IN (SELECT id FROM distributions WHERE org_id = $1)`,
      [organizationId],
    );
    await client.query("DELETE FROM async_job_events WHERE event_key LIKE $1", [
      "outbox:24000000-%",
    ]);
    await client.query(
      `DELETE FROM rate_limit_budgets
       WHERE platform = 'youtube' AND account_id IN ('activity-e2e-channel', 'activity-e2e-channel-2')`,
    );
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
               'Activity E2E Channel', 'stored-token', ARRAY['upload'], 'connected'),
              ($4, $2, $3, 'instagram', 'activity-e2e-channel-2',
               'Activity E2E Channel 2', 'stored-token-2', ARRAY['upload'], 'connected')`,
      [accountId, organizationId, brandProfileId, accountId2],
    );
    await client.query(
      `INSERT INTO posts (id, org_id, brand_profile_id, title, default_text, status)
       VALUES ($1, $3, $4, 'Activity E2E launch', 'A traced caption', 'active'),
              ($2, $3, $4, 'Activity E2E isolated', 'A traced caption', 'active'),
              ($5, $3, $4, 'Activity E2E awaiting', 'A traced caption', 'active'),
              ($6, $3, $4, 'Activity E2E rate limited', 'A traced caption', 'active'),
              ($7, $3, $4, 'Activity E2E failure', 'A traced caption', 'active'),
              ($8, $3, $4, 'Activity E2E analytics', 'A traced caption', 'active')`,
      [postId, postId2, organizationId, brandProfileId, postId3, postId4, postId5, postId6],
    );
    await client.query(
      `INSERT INTO distributions
         (id, org_id, brand_profile_id, post_id, platform_account_id, platform,
          status, attachment_ids)
       VALUES ($1, $3, $4, $5, $6, 'youtube', 'queued', NULL),
              ($2, $3, $4, $7, $6, 'youtube', 'queued', NULL),
              ($8, $3, $4, $9, $6, 'youtube', 'queued', NULL),
              ($10, $3, $4, $11, $6, 'youtube', 'queued', NULL),
              ($12, $3, $4, $13, $6, 'youtube', 'queued', NULL)`,
      [
        distributionId,
        distributionId2,
        organizationId,
        brandProfileId,
        postId,
        accountId,
        postId2,
        distributionId3,
        postId3,
        distributionId4,
        postId4,
        distributionId5,
        postId5,
      ],
    );
    await client.query(
      `INSERT INTO distributions
         (id, org_id, brand_profile_id, post_id, platform_account_id, platform,
          status, platform_post_id, published_at, analytics_sync_event_id)
       VALUES ($1, $2, $3, $4, $5, 'instagram', 'published', 'provider-post-6', now(), $6)`,
      [distributionId6, organizationId, brandProfileId, postId6, accountId2, analyticsEventId6],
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
    receivedSync.length = 0;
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
    expect(receivedSync).toHaveLength(1);
    expect(receivedSync[0]).toMatchObject({
      request_id: requestId,
      target_id: distributionId,
      traceparent,
      workload: "analytics",
    });
    const analyticsMessage = receivedSync[0];
    if (!analyticsMessage) throw new Error("analytics provider sync message was not captured");
    const syncRegistry = analyticsRegistry(async () => ({ items: [] }));
    const syncOutcome = await Effect.runPromise(
      processProviderSyncMessage(env, analyticsMessage, {
        decryptToken: async () => "plaintext-token",
        providerRegistry: syncRegistry,
      }).pipe(Effect.provide(integrationJobLayer(env, syncRegistry))),
    );
    expect(syncOutcome).toBe("processed");
    expect(receivedSync).toHaveLength(2);
    expect(receivedSync[1]).toMatchObject({
      request_id: requestId,
      target_id: distributionId,
      traceparent,
      workload: "analytics",
    });
    expect(receivedSync[1]?.event_id).not.toBe(analyticsMessage.event_id);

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
      ["analytics.sync", "asset.inspect", "asset.promote", "distribution.publish"].sort(),
    );
    const analyticsLog = logs.find((row) => row.action === "analytics.sync");
    expect(analyticsLog).toMatchObject({
      category: "analytics",
      status: "succeeded",
      trace_id: traceId,
      request_id: requestId,
      brand_profile_id: brandProfileId,
      platform_account_id: accountId,
      platform: "youtube",
      post_id: postId,
    });
    expect(analyticsLog?.details).toMatchObject({ item_count: 0, workload: "analytics" });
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
        expect.objectContaining({ category: "analytics", events: 1 }),
        expect.objectContaining({ category: "publishing", events: 1 }),
        expect.objectContaining({ category: "media", events: 2 }),
      ]),
    );
  });

  it("keeps source correlation on re-armed work and notification triggers", async () => {
    const awaitingRegistry = youtubeRegistry({
      publish: async () => ({
        outcome: "confirmed_success",
        providerOperationId: "provider-operation-awaiting",
      }),
    });
    const awaitingOutcome = await Effect.runPromise(
      processDistributionMessage(env, distributionMessage(distributionId3, distributionEventId3), {
        decryptToken: async () => "plaintext-token",
        providerRegistry: awaitingRegistry,
      }).pipe(Effect.provide(integrationJobLayer(env, awaitingRegistry))),
    );
    expect(awaitingOutcome).toBe("processed");
    const [rearmed] = await runSystemTransaction(env, async (client) => {
      const result = await client.query<{
        dedupe_key: string;
        payload: DistributionOutboxPayload;
      }>(
        `SELECT dedupe_key, payload
         FROM outbox_events
         WHERE org_id = $1 AND aggregate_id = $2 AND topic = 'distribution.reconcile.requested'
         ORDER BY created_at DESC
         LIMIT 1`,
        [organizationId, distributionId3],
      );
      return result.rows;
    });
    expect(rearmed).toBeDefined();
    expect(rearmed?.dedupe_key).toContain(`distribution:${distributionId3}:reconcile:`);
    expect(rearmed?.payload).toMatchObject({
      distribution_id: distributionId3,
      request_id: requestId,
      traceparent,
      version: 1,
    });

    await runSystemTransaction(env, (client) =>
      client.query(
        `INSERT INTO rate_limit_budgets
           (platform, account_id, remaining, percent_used, resets_at, updated_at)
         VALUES ('youtube', 'activity-e2e-channel', 0, 100, now() + INTERVAL '10 minutes', now())
         ON CONFLICT (platform, account_id) DO UPDATE SET
           remaining = EXCLUDED.remaining,
           percent_used = EXCLUDED.percent_used,
           resets_at = EXCLUDED.resets_at,
           updated_at = EXCLUDED.updated_at`,
      ),
    );
    const parkedRegistry = youtubeRegistry();
    const parkedOutcome = await Effect.runPromise(
      processDistributionMessage(env, distributionMessage(distributionId4, distributionEventId4), {
        decryptToken: async () => "plaintext-token",
        providerRegistry: parkedRegistry,
      }).pipe(Effect.provide(integrationJobLayer(env, parkedRegistry))),
    );
    expect(parkedOutcome).toBe("skipped");
    const [parked] = await runSystemTransaction(env, async (client) => {
      const result = await client.query<{
        dedupe_key: string;
        payload: DistributionOutboxPayload;
      }>(
        `SELECT dedupe_key, payload
         FROM outbox_events
         WHERE org_id = $1 AND aggregate_id = $2 AND topic = 'distribution.publish.requested'
         ORDER BY created_at DESC
         LIMIT 1`,
        [organizationId, distributionId4],
      );
      return result.rows;
    });
    expect(parked?.dedupe_key).toContain(`:rate-limit-park:${distributionEventId4}`);
    expect(parked?.payload).toMatchObject({
      distribution_id: distributionId4,
      request_id: requestId,
      traceparent,
      version: 1,
    });
    await runSystemTransaction(env, (client) =>
      client.query(
        "DELETE FROM rate_limit_budgets WHERE platform = 'youtube' AND account_id = 'activity-e2e-channel'",
      ),
    );

    const failingRegistry = youtubeRegistry({
      publish: async () => (
        await new Promise((resolve) => {
          setTimeout(resolve, 300);
        }),
        {
          failure: {
            classification: "deterministic",
            code: "provider_rejected",
            message: "Rejected by test provider",
            retryable: false,
          },
          outcome: "confirmed_failure",
        }
      ),
    });
    const failedOutcome = await Effect.runPromise(
      processDistributionMessage(env, distributionMessage(distributionId5, distributionEventId5), {
        decryptToken: async () => "plaintext-token",
        providerRegistry: failingRegistry,
      }).pipe(Effect.provide(integrationJobLayer(env, failingRegistry))),
    );
    expect(failedOutcome).toBe("processed");
    const [notification] = await runSystemTransaction(env, async (client) => {
      const result = await client.query<{ payload: NotificationOutboxPayload }>(
        `SELECT payload
         FROM outbox_events
         WHERE org_id = $1 AND topic = 'notification.delivery.requested'
           AND aggregate_id = $2
         ORDER BY created_at DESC
         LIMIT 1`,
        [organizationId, distributionId5],
      );
      return result.rows;
    });
    expect(notification?.payload).toMatchObject({
      distribution_id: distributionId5,
      kind: "publication_failed",
      platform: "youtube",
      post_id: postId5,
      request_id: requestId,
      traceparent,
      version: 1,
    });
    const failureLog = await runSystemTransaction(env, async (client) => {
      const result = await client.query<{
        action: string;
        distribution_id: string | null;
        error_code: string | null;
        duration_ms: number;
        request_id: string | null;
        status: string;
        trace_id: string;
      }>(
        `SELECT action, distribution_id, duration_ms, error_code, request_id, status, trace_id
         FROM activity_logs
         WHERE org_id = $1 AND distribution_id = $2 AND action = 'distribution.publish'
         ORDER BY occurred_at DESC
         LIMIT 1`,
        [organizationId, distributionId5],
      );
      return result.rows[0];
    });
    expect(failureLog).toMatchObject({
      action: "distribution.publish",
      distribution_id: distributionId5,
      error_code: "provider_rejected",
      request_id: requestId,
      status: "failed",
      trace_id: traceId,
    });
    expect(failureLog?.duration_ms).toBeGreaterThanOrEqual(300);

    if (!notification) throw new Error("notification outbox row was not captured");
    const notificationMessage: OutboxMessage = {
      aggregate_id: distributionId5,
      attempt: 1,
      event_id: notificationEventId,
      organization_id: organizationId,
      payload: sanitizeNotificationPayload({ ...notification.payload }),
      request_id: notification.payload.request_id ?? null,
      traceparent: notification.payload.traceparent ?? null,
      topic: "notification.delivery.requested",
      type: "outbox.event",
      version: 1,
    };
    await expect(
      Effect.runPromise(processNotificationMessage(env, notificationMessage)),
    ).resolves.toBe("skipped");
    const deliveryLog = await runSystemTransaction(env, async (client) => {
      const result = await client.query<{
        details: ActivityDetailsView | null;
        distribution_id: string | null;
        request_id: string | null;
        status: string;
        trace_id: string;
      }>(
        `SELECT details, distribution_id, request_id, status, trace_id
         FROM activity_logs
         WHERE org_id = $1 AND action = 'notification.deliver'
           AND details->>'kind' = 'publication_failed'
           AND trace_id = $2
         ORDER BY occurred_at DESC
         LIMIT 1`,
        [organizationId, traceId],
      );
      return result.rows[0];
    });
    expect(deliveryLog).toMatchObject({
      distribution_id: distributionId5,
      request_id: requestId,
      status: "skipped",
      trace_id: traceId,
    });
    expect(deliveryLog?.details).toMatchObject({ kind: "publication_failed" });
  });

  it("correlates analytics auth failure with channel disconnect notification activity", async () => {
    const failingAnalytics = analyticsRegistry(async () => {
      throw new ProviderAdapterError(
        classifyProviderFailure({ code: "invalid_grant", status: 401 }),
      );
    }, "instagram");
    const authMessage: ProviderSyncMessage = {
      event_id: analyticsEventId6,
      request_id: requestId,
      target_id: distributionId6,
      traceparent,
      type: "provider.sync",
      version: 1,
      workload: "analytics",
    };
    const outcome = await Effect.runPromise(
      processProviderSyncMessage(env, authMessage, {
        decryptToken: async () => "plaintext-token",
        providerRegistry: failingAnalytics,
      }).pipe(Effect.provide(integrationJobLayer(env, failingAnalytics))),
    );
    expect(outcome).toBe("processed");

    const accountStatus = await runSystemTransaction(env, async (client) => {
      const result = await client.query<{ connection_status: string }>(
        "SELECT connection_status FROM platform_accounts WHERE id = $1",
        [accountId2],
      );
      return result.rows[0]?.connection_status;
    });
    expect(accountStatus).toBe("reconnect_required");

    const [notification] = await runSystemTransaction(env, async (client) => {
      const result = await client.query<{ payload: NotificationOutboxPayload }>(
        `SELECT payload
         FROM outbox_events
         WHERE org_id = $1 AND topic = 'notification.delivery.requested'
           AND aggregate_id = $2 AND payload->>'kind' = 'channel_disconnected'
         ORDER BY created_at DESC
         LIMIT 1`,
        [organizationId, accountId2],
      );
      return result.rows;
    });
    const payload = notification?.payload;
    expect(payload).toMatchObject({
      aggregate_id: accountId2,
      brand_profile_id: brandProfileId,
      connection_status: "reconnect_required",
      kind: "channel_disconnected",
      platform: "instagram",
      request_id: requestId,
      traceparent,
      version: 1,
    });

    const syncLog = await runSystemTransaction(env, async (client) => {
      const result = await client.query<{
        brand_profile_id: string | null;
        error_code: string | null;
        platform_account_id: string | null;
        post_id: string | null;
        request_id: string | null;
        status: string;
        trace_id: string;
      }>(
        `SELECT brand_profile_id, error_code, platform_account_id, post_id,
                request_id, status, trace_id
         FROM activity_logs
         WHERE org_id = $1 AND action = 'analytics.sync'
           AND trace_id = $2 AND request_id = $3 AND error_code = 'invalid_grant'
         ORDER BY occurred_at DESC
         LIMIT 1`,
        [organizationId, traceId, requestId],
      );
      return result.rows[0];
    });
    expect(syncLog).toMatchObject({
      brand_profile_id: brandProfileId,
      error_code: "invalid_grant",
      platform_account_id: accountId2,
      post_id: postId6,
      request_id: requestId,
      status: "failed",
      trace_id: traceId,
    });

    if (!payload) throw new Error("channel disconnect notification payload missing");
    const notificationMessage: OutboxMessage = {
      aggregate_id: accountId2,
      attempt: 1,
      event_id: notificationEventId,
      organization_id: organizationId,
      payload: sanitizeNotificationPayload({ ...payload }),
      request_id: requestId,
      traceparent,
      topic: "notification.delivery.requested",
      type: "outbox.event",
      version: 1,
    };
    await expect(
      Effect.runPromise(processNotificationMessage(env, notificationMessage)),
    ).resolves.toBe("skipped");
    const deliveryLog = await runSystemTransaction(env, async (client) => {
      const result = await client.query<{
        brand_profile_id: string | null;
        details: ActivityDetailsView | null;
        platform_account_id: string | null;
        request_id: string | null;
        status: string;
        trace_id: string;
      }>(
        `SELECT brand_profile_id, details, platform_account_id, request_id, status, trace_id
         FROM activity_logs
         WHERE org_id = $1 AND action = 'notification.deliver'
           AND details->>'kind' = 'channel_disconnected'
           AND trace_id = $2
         ORDER BY occurred_at DESC
         LIMIT 1`,
        [organizationId, traceId],
      );
      return result.rows[0];
    });
    expect(deliveryLog).toMatchObject({
      brand_profile_id: brandProfileId,
      platform_account_id: accountId2,
      request_id: requestId,
      status: "skipped",
      trace_id: traceId,
    });
    expect(deliveryLog?.details).toMatchObject({ kind: "channel_disconnected" });
  });

  it("preserves deleted channel identifiers on channel revoke activity", async () => {
    const revocationMessage: OutboxMessage = {
      aggregate_id: accountId,
      attempt: 1,
      event_id: revocationEventId,
      organization_id: organizationId,
      payload: {
        access_token: "stored-token",
        brand_profile_id: brandProfileId,
        platform: "youtube",
        platform_account_id: accountId,
      },
      request_id: requestId,
      traceparent,
      topic: "channel.revocation.requested",
      type: "outbox.event",
      version: 1,
    };
    const outcome = await Effect.runPromise(
      processChannelRevocationMessage(env, revocationMessage, {
        decryptToken: async () => "plaintext-token",
        providerRegistry: youtubeRegistry({ revoke: async () => undefined }),
      }),
    );
    expect(outcome).toBe("processed");
    const revokeLog = await runSystemTransaction(env, async (client) => {
      const result = await client.query<{
        brand_profile_id: string | null;
        details: ActivityDetailsView | null;
        platform: string | null;
        platform_account_id: string | null;
        request_id: string | null;
        status: string;
        trace_id: string;
      }>(
        `SELECT brand_profile_id, details, platform, platform_account_id,
                request_id, status, trace_id
         FROM activity_logs
         WHERE org_id = $1 AND action = 'channel.revoke'
           AND trace_id = $2 AND request_id = $3
         ORDER BY occurred_at DESC
         LIMIT 1`,
        [organizationId, traceId, requestId],
      );
      return result.rows[0];
    });
    expect(revokeLog).toMatchObject({
      brand_profile_id: brandProfileId,
      platform: "youtube",
      platform_account_id: accountId,
      request_id: requestId,
      status: "succeeded",
      trace_id: traceId,
    });
    expect(revokeLog?.details).toMatchObject({
      target_brand_profile_id: brandProfileId,
      target_platform: "youtube",
      target_platform_account_id: accountId,
    });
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
