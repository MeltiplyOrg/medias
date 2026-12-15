import { oauthCallbackPath, PLATFORM_IDS, type Platform } from "@medias/domain";
import {
  createProviderRegistryFromEnvironment,
  createProviderServiceLive,
  type OAuthConnection,
  type ProviderMedia,
  type ProviderPublishOptions,
} from "@medias/providers";
import { Effect } from "effect";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";

import {
  approveEmulatorOAuthConsent,
  DEFAULT_EMULATE_APP_URL,
  DEFAULT_EMULATE_TIKTOK_MEDIA_PREFIX,
  startProviderEmulators,
  type ProviderEmulatorHarness,
} from "../../../scripts/lib/emulate-harness";
import { integrationDatabaseUrl } from "../../../scripts/lib/integration-database";
import { sweepAccountAnalytics } from "../src/account-analytics";
import { systemPoolFor } from "../src/database";
import { processDistributionMessage } from "../src/distribution";
import type { AutomationEnv } from "../src/env";
import type { OutboxMessage, ProviderSyncMessage } from "../src/messages";
import { tokenCipherFor } from "../src/provider-credentials";
import { processProviderSyncMessage } from "../src/provider-sync";
import { integrationJobLayer } from "./integration-doubles";
import { runSystemTransaction } from "./system-transaction";
import { fakeQueue } from "./test-doubles";

const connectionString = process.env.MEDIAS_DATABASE_TEST_URL;
if (!connectionString) {
  throw new Error("MEDIAS_DATABASE_TEST_URL is required for PostgreSQL integration suites");
}

const TOKEN_ENCRYPTION_KEY = "0123456789abcdef0123456789abcdef";
const organizationId = "9f000000-0000-4000-8000-000000000478";
const brandProfileId = "9f100000-0000-4000-8000-000000000478";
const assetId = "9f200000-0000-4000-8000-000000000478";
const objectId = "9f300000-0000-4000-8000-000000000478";
const renditionId = "9f400000-0000-4000-8000-000000000478";
const objectKey = `${organizationId}/${assetId}/clip.mp4`;

const SAMPLE_MP4 = new Uint8Array([
  0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d, 0x00, 0x00, 0x02, 0x00,
  0x69, 0x73, 0x6f, 0x6d, 0x69, 0x73, 0x6f, 0x32, 0x00, 0x00, 0x00, 0x08, 0x6d, 0x64, 0x61, 0x74,
]);

const accountIds: Readonly<Record<Platform, string>> = {
  facebook: "9f500000-0000-4000-8000-000000000001",
  instagram: "9f500000-0000-4000-8000-000000000002",
  threads: "9f500000-0000-4000-8000-000000000003",
  tiktok: "9f500000-0000-4000-8000-000000000004",
  youtube: "9f500000-0000-4000-8000-000000000005",
};

const postIds: Readonly<Record<Platform, string>> = {
  facebook: "9f600000-0000-4000-8000-000000000001",
  instagram: "9f600000-0000-4000-8000-000000000002",
  threads: "9f600000-0000-4000-8000-000000000003",
  tiktok: "9f600000-0000-4000-8000-000000000004",
  youtube: "9f600000-0000-4000-8000-000000000005",
};

const distributionIds: Readonly<Record<Platform, string>> = {
  facebook: "9f700000-0000-4000-8000-000000000001",
  instagram: "9f700000-0000-4000-8000-000000000002",
  threads: "9f700000-0000-4000-8000-000000000003",
  tiktok: "9f700000-0000-4000-8000-000000000004",
  youtube: "9f700000-0000-4000-8000-000000000005",
};

async function connectEmulatorAccount(
  platform: Platform,
  env: AutomationEnv,
): Promise<OAuthConnection> {
  const registry = createProviderRegistryFromEnvironment(env);
  const adapter = registry.get(platform)!;
  const redirectUri = `${DEFAULT_EMULATE_APP_URL}${oauthCallbackPath(platform)}`;
  const codeVerifier = "v".repeat(64);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(codeVerifier));
  const codeChallenge = Buffer.from(digest).toString("base64url");
  const authUrl = adapter.authorizationUrl!({
    codeChallenge,
    redirectUri,
    state: `auto-${platform}-${crypto.randomUUID()}`,
  });
  const callback = await approveEmulatorOAuthConsent(authUrl);
  const code = callback.searchParams.get("code");
  if (!code) throw new Error(`Missing code for ${platform}`);
  const exchanged = await adapter.exchangeAuthorizationCode!(
    { operationId: crypto.randomUUID(), requestId: crypto.randomUUID() },
    { code, codeVerifier, redirectUri },
  );
  const connection = "accounts" in exchanged ? exchanged.accounts[0] : exchanged;
  if (!connection) throw new Error(`No account returned for ${platform}`);
  return connection;
}

function buildMediaFor(platform: Platform) {
  return async (request: {
    contentType: string;
    fileSize: number;
    objectKey: string;
  }): Promise<ProviderMedia> => {
    if (platform === "youtube") {
      return {
        body: new Blob([SAMPLE_MP4]).stream(),
        contentType: request.contentType,
        fileSize: SAMPLE_MP4.length,
        metadata: { durationSeconds: 5, height: 1280, width: 720 },
        mode: "resumable_upload",
      };
    }
    return {
      contentType: request.contentType,
      fileSize: SAMPLE_MP4.length,
      metadata: { durationSeconds: 5, height: 1280, width: 720 },
      mode: "remote_ingest",
      url: `${DEFAULT_EMULATE_TIKTOK_MEDIA_PREFIX}${platform}-clip.mp4`,
    };
  };
}

function outboxMessage(topic: string, distributionId: string): OutboxMessage {
  return {
    aggregate_id: distributionId,
    event_id: crypto.randomUUID(),
    organization_id: organizationId,
    payload: { distribution_id: distributionId, version: 1 },
    topic,
    type: "outbox.event",
    version: 1,
  };
}

let harness: ProviderEmulatorHarness | undefined;
let env: AutomationEnv | undefined;

function activeEnv(): AutomationEnv {
  if (!env) {
    throw new Error("Automation environment was not initialized");
  }
  return env;
}

describe("Automation Worker PostgreSQL + emulate publishing and analytics", () => {
  beforeAll(async () => {
    harness = await startProviderEmulators();
    const noopQueue = fakeQueue();
    env = {
      ...harness.env,
      ANALYTICS_QUEUE: noopQueue,
      COMMENTS_QUEUE: noopQueue,
      DB_SYSTEM: {
        connectionString: integrationDatabaseUrl(connectionString, "system"),
      } as Hyperdrive,
      ENVIRONMENT: "test",
      TOKEN_ENCRYPTION_KEY,
      VERSION: "1.0.0-target.0",
    } satisfies AutomationEnv;

    const cipher = tokenCipherFor(env);
    const connections = new Map<Platform, OAuthConnection>();
    for (const platform of PLATFORM_IDS) {
      connections.set(platform, await connectEmulatorAccount(platform, env));
    }

    await runSystemTransaction(env, async (client) => {
      await client.query("DELETE FROM organizations WHERE id = $1", [organizationId]);
      await client.query(
        `INSERT INTO organizations (id, name, slug)
         VALUES ($1, 'Emulate Automation Org', 'emulate-automation-org')`,
        [organizationId],
      );
      await client.query(
        `INSERT INTO brand_profiles (id, org_id, name, color)
         VALUES ($1, $2, 'Emulate Automation Brand', '#1d4ed8')`,
        [brandProfileId, organizationId],
      );

      for (const platform of PLATFORM_IDS) {
        const connection = connections.get(platform)!;
        const encryptedAccess = await cipher.encrypt(connection.accessToken);
        const encryptedRefresh = connection.refreshToken
          ? await cipher.encrypt(connection.refreshToken)
          : null;
        await client.query(
          `INSERT INTO platform_accounts
             (id, org_id, brand_profile_id, platform, platform_user_id, username,
              display_name, access_token, refresh_token, token_expires_at, scopes, connection_status)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, now() + INTERVAL '2 hours', $10, 'connected')`,
          [
            accountIds[platform],
            organizationId,
            brandProfileId,
            platform,
            connection.account.id,
            connection.account.username ?? `${platform}_emulate`,
            connection.account.displayName ?? `${platform} Emulate`,
            encryptedAccess,
            encryptedRefresh,
            connection.scopes,
          ],
        );
      }

      await client.query(
        `INSERT INTO assets
           (id, org_id, brand_profile_id, uploaded_by, asset_type, title,
            file_size, mime_type, width, height, duration_sec, status,
            original_filename, finalized_at)
         VALUES ($1, $2, $3, NULL, 'video', 'Emulate test clip',
                 $4, 'video/mp4', 720, 1280, 5, 'ready',
                 'clip.mp4', now() - INTERVAL '1 day')`,
        [assetId, organizationId, brandProfileId, SAMPLE_MP4.length],
      );
      await client.query(
        `INSERT INTO asset_objects
           (id, org_id, asset_id, brand_profile_id, kind, profile, r2_key,
            bytes, etag, content_type, width, height, duration_sec, status)
         VALUES ($1, $2, $3, $4, 'rendition', 'video_h264_aac_1920x1080', $5,
                 $6, 'etag-emulate-clip', 'video/mp4', 720, 1280, 5, 'ready')`,
        [objectId, organizationId, assetId, brandProfileId, objectKey, SAMPLE_MP4.length],
      );
      await client.query(
        `INSERT INTO asset_renditions
           (id, org_id, asset_id, brand_profile_id, profile, object_id, status)
         VALUES ($1, $2, $3, $4, 'video_h264_aac_1920x1080', $5, 'ready')`,
        [renditionId, organizationId, assetId, brandProfileId, objectId],
      );

      const postSpecs: ReadonlyArray<{
        caption: string;
        distributionId: string;
        platform: Platform;
        postId: string;
        providerOptions: ProviderPublishOptions;
      }> = [
        {
          caption: "Facebook automation emulate reel",
          distributionId: distributionIds.facebook,
          platform: "facebook",
          postId: postIds.facebook,
          providerOptions: { facebook: { postType: "reel" } },
        },
        {
          caption: "Instagram automation emulate reel",
          distributionId: distributionIds.instagram,
          platform: "instagram",
          postId: postIds.instagram,
          providerOptions: { instagram: { postType: "reel" } },
        },
        {
          caption: "Threads automation emulate post",
          distributionId: distributionIds.threads,
          platform: "threads",
          postId: postIds.threads,
          providerOptions: {},
        },
        {
          caption: "TikTok automation emulate post",
          distributionId: distributionIds.tiktok,
          platform: "tiktok",
          postId: postIds.tiktok,
          providerOptions: {
            tiktok: {
              allowComment: true,
              allowDuet: false,
              allowStitch: false,
              brandContent: false,
              brandOrganic: false,
              isAiGenerated: false,
              musicUsageConfirmed: true,
              postMode: "direct",
              privacyLevel: "SELF_ONLY",
            },
          },
        },
        {
          caption: "YouTube automation emulate short",
          distributionId: distributionIds.youtube,
          platform: "youtube",
          postId: postIds.youtube,
          providerOptions: {
            youtube: {
              madeForKids: false,
              privacyStatus: "private",
            },
          },
        },
      ];

      for (const spec of postSpecs) {
        const serializedOptions = JSON.stringify(spec.providerOptions);
        await client.query(
          `INSERT INTO posts (id, org_id, brand_profile_id, title, default_text, status)
           VALUES ($1, $2, $3, $4, $4, 'active')`,
          [spec.postId, organizationId, brandProfileId, spec.caption],
        );
        await client.query(
          `INSERT INTO post_targets
             (post_id, platform_account_id, org_id, brand_profile_id,
              attachment_ids, provider_options)
           VALUES ($1, $2, $3, $4, NULL, $5::jsonb)`,
          [
            spec.postId,
            accountIds[spec.platform],
            organizationId,
            brandProfileId,
            serializedOptions,
          ],
        );
        await client.query(
          `INSERT INTO post_attachments
             (post_id, asset_id, org_id, brand_profile_id, position)
           VALUES ($1, $2, $3, $4, 0)`,
          [spec.postId, assetId, organizationId, brandProfileId],
        );
        await client.query(
          `INSERT INTO distributions
             (id, post_id, org_id, brand_profile_id, platform_account_id, platform,
              status, provider_options, attachment_ids)
           VALUES ($1, $2, $3, $4, $5, $6, 'queued', $7::jsonb, NULL)`,
          [
            spec.distributionId,
            spec.postId,
            organizationId,
            brandProfileId,
            accountIds[spec.platform],
            spec.platform,
            serializedOptions,
          ],
        );
      }
    });
  }, 30_000);

  afterAll(async () => {
    try {
      if (env) {
        await runSystemTransaction(env, async (client) => {
          await client.query("DELETE FROM organizations WHERE id = $1", [organizationId]);
        });
      }
    } finally {
      try {
        await harness?.close();
      } finally {
        if (env) {
          await systemPoolFor(env).end();
        }
      }
    }
  });

  it("publishes distributions, completes status lookup, and syncs post analytics into PostgreSQL across all 5 platforms", async () => {
    const currentEnv = activeEnv();
    for (const platform of PLATFORM_IDS) {
      const distributionId = distributionIds[platform];

      const publishOutcome = await Effect.runPromise(
        Effect.provide(
          processDistributionMessage(
            currentEnv,
            outboxMessage("distribution.publish.requested", distributionId),
            { mediaFor: buildMediaFor(platform) },
          ),
          integrationJobLayer(currentEnv),
        ),
      );
      expect(publishOutcome).toBe("processed");

      let state = await runSystemTransaction(currentEnv, async (client) => {
        const result = await client.query<{
          error_message: string | null;
          failure_code: string | null;
          platform_post_id: string | null;
          provider_operation_id: string | null;
          status: string;
        }>(
          `SELECT status, platform_post_id, provider_operation_id, failure_code, error_message
           FROM distributions
           WHERE id = $1`,
          [distributionId],
        );
        return result.rows[0]!;
      });

      let reconcileOutcome: "processed" | "skipped" | null = null;
      if (state.status === "awaiting_provider") {
        reconcileOutcome = await Effect.runPromise(
          Effect.provide(
            processDistributionMessage(
              currentEnv,
              outboxMessage("distribution.reconcile.requested", distributionId),
              { mediaFor: buildMediaFor(platform) },
            ),
            integrationJobLayer(currentEnv),
          ),
        );
        state = await runSystemTransaction(currentEnv, async (client) => {
          const result = await client.query<{
            error_message: string | null;
            failure_code: string | null;
            platform_post_id: string | null;
            provider_operation_id: string | null;
            status: string;
          }>(
            `SELECT status, platform_post_id, provider_operation_id, failure_code, error_message
             FROM distributions
             WHERE id = $1`,
            [distributionId],
          );
          return result.rows[0]!;
        });
      }
      expect(reconcileOutcome).not.toBe("skipped");

      expect(state).toMatchObject({
        error_message: null,
        failure_code: null,
        platform_post_id: expect.any(String),
        status: "published",
      });

      // Arm and run post analytics sync through the real provider adapter
      const analyticsEventId = crypto.randomUUID();
      await runSystemTransaction(currentEnv, async (client) => {
        await client.query(
          `UPDATE distributions
           SET analytics_sync_event_id = $2::uuid,
               analytics_next_sync_at = now() - INTERVAL '1 minute'
           WHERE id = $1`,
          [distributionId, analyticsEventId],
        );
      });

      const syncMessage: ProviderSyncMessage = {
        event_id: analyticsEventId,
        target_id: distributionId,
        type: "provider.sync",
        version: 1,
        workload: "analytics",
      };
      const syncOutcome = await Effect.runPromise(
        Effect.provide(
          processProviderSyncMessage(currentEnv, syncMessage),
          integrationJobLayer(currentEnv),
        ),
      );
      expect(syncOutcome).toBe("processed");

      const snapshots = await runSystemTransaction(currentEnv, async (client) => {
        const result = await client.query<{ count: string }>(
          "SELECT count(*)::text AS count FROM analytics_snapshots WHERE distribution_id = $1",
          [distributionId],
        );
        return Number(result.rows[0]?.count ?? "0");
      });
      expect(snapshots).toBeGreaterThan(0);
    }
  });

  it("sweeps account analytics across all 5 emulated platforms into PostgreSQL", async () => {
    const currentEnv = activeEnv();
    const registry = createProviderRegistryFromEnvironment(currentEnv);
    const result = await Effect.runPromise(
      Effect.provide(
        sweepAccountAnalytics(currentEnv, { providerRegistry: registry }),
        createProviderServiceLive(registry),
      ),
    );
    expect(result.recorded).toBeGreaterThanOrEqual(PLATFORM_IDS.length);

    const rows = await runSystemTransaction(currentEnv, async (client) => {
      const res = await client.query<{ followers: number; platform: Platform }>(
        `SELECT a.platform, s.followers
         FROM platform_account_snapshots AS s
         JOIN platform_accounts AS a ON a.id = s.platform_account_id
         WHERE a.org_id = $1`,
        [organizationId],
      );
      return res.rows;
    });
    expect(rows.map((row) => row.platform).sort()).toEqual([...PLATFORM_IDS].sort());
    expect(rows.every((row) => row.followers >= 0)).toBe(true);
  });
});
