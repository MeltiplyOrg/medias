import { PLATFORM_IDS, type Platform } from "@medias/domain";
import { createEmulator, type Emulator } from "emulate";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";

import {
  createProviderRegistryFromEnvironment,
  ProviderAdapterError,
  type OAuthConnection,
  type ProviderAdapter,
  type ProviderCredentials,
  type ProviderMedia,
  type ProviderOperationResult,
  type ProviderPublicationStatus,
  type ProviderRegistry,
  type ProviderRegistryEnvironment,
} from "../src";

const APP_URL = "http://localhost:3000";
const TIKTOK_MEDIA_URL_PREFIX = "https://media.example.test/m/";

// Minimal valid ISO BMFF header + payload bytes for resumable video upload tests.
const SAMPLE_MP4 = new Uint8Array([
  0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d, 0x00, 0x00, 0x02, 0x00,
  0x69, 0x73, 0x6f, 0x6d, 0x69, 0x73, 0x6f, 0x32, 0x00, 0x00, 0x00, 0x08, 0x6d, 0x64, 0x61, 0x74,
]);
const VIDEO_META = { durationSeconds: 5, height: 1280, width: 720 } as const;

function requestContext() {
  return { operationId: crypto.randomUUID(), requestId: crypto.randomUUID() };
}

function callbackUrl(platform: Platform): string {
  return `${APP_URL}/api/v1/platforms/${platform}/callback`;
}

function decodeHtmlEntities(value: string): string {
  return value.replaceAll("&quot;", '"').replaceAll("&#39;", "'").replaceAll("&amp;", "&");
}

function streamVideo(mode: "byte_upload" | "resumable_upload"): ProviderMedia {
  return {
    body: new Blob([SAMPLE_MP4]).stream(),
    contentType: "video/mp4",
    fileSize: SAMPLE_MP4.length,
    metadata: VIDEO_META,
    mode,
  };
}

function remoteMedia(contentType: string, filename: string): ProviderMedia {
  return {
    contentType,
    fileSize: SAMPLE_MP4.length,
    metadata: VIDEO_META,
    mode: "remote_ingest",
    url: `${TIKTOK_MEDIA_URL_PREFIX}${filename}`,
  };
}

function expectConfirmedSuccess(
  result: ProviderOperationResult,
): Extract<ProviderOperationResult, { outcome: "confirmed_success" }> {
  expect(result.outcome).toBe("confirmed_success");
  if (result.outcome !== "confirmed_success") {
    throw new Error(`Expected confirmed_success, got ${result.outcome}`);
  }
  return result;
}

function expectPublished(
  status: ProviderPublicationStatus,
): Extract<ProviderPublicationStatus, { state: "published" }> {
  expect(status.state).toBe("published");
  if (status.state !== "published") {
    throw new Error(`Expected published, got ${status.state}`);
  }
  return status;
}

interface OAuthSeedOptions {
  readonly publishProcessingMs?: number;
}

function oauthSeed(platform: Platform, options?: OAuthSeedOptions) {
  const redirectUris = [callbackUrl(platform)];
  switch (platform) {
    case "facebook":
      return {
        facebook: {
          oauth_clients: [
            {
              category: "Business",
              client_id: "facebook-local-app",
              client_secret: "facebook-local-secret",
              link: "https://developers.facebook.com/apps/facebook-local-app",
              name: "Medias Local Facebook",
              redirect_uris: redirectUris,
            },
          ],
        },
      };
    case "instagram":
      return {
        instagram: {
          oauth_clients: [
            {
              client_id: "instagram-local-app",
              client_secret: "instagram-local-secret",
              name: "Medias Local Instagram",
              redirect_uris: redirectUris,
            },
          ],
        },
      };
    case "threads":
      return {
        threads: {
          oauth_clients: [
            {
              client_id: "threads-local-app",
              client_secret: "threads-local-secret",
              name: "Medias Local Threads",
              redirect_uris: redirectUris,
            },
          ],
        },
      };
    case "tiktok":
      return {
        tiktok: {
          oauth_clients: [
            {
              client_key: "tiktok-local-app",
              client_secret: "tiktok-local-secret",
              name: "Medias Local TikTok",
              redirect_uris: redirectUris,
            },
          ],
          ...(options?.publishProcessingMs === undefined
            ? {}
            : { publish_processing_ms: options.publishProcessingMs }),
        },
      };
    case "youtube":
      return {
        youtube: {
          oauth_clients: [
            {
              client_id: "youtube-local-app.apps.googleusercontent.com",
              client_secret: "youtube-local-secret",
              name: "Medias Local YouTube",
              redirect_uris: redirectUris,
            },
          ],
        },
      };
  }
}

function emulatorEnvironment(urls: Record<Platform, string>): ProviderRegistryEnvironment {
  return {
    APP_URL,
    FACEBOOK_CLIENT_ID: "facebook-local-app",
    FACEBOOK_CLIENT_SECRET: "facebook-local-secret",
    FACEBOOK_LIVE_ACCEPTED: "true",
    INSTAGRAM_CLIENT_ID: "instagram-local-app",
    INSTAGRAM_CLIENT_SECRET: "instagram-local-secret",
    INSTAGRAM_ENGAGEMENT_LIVE_ACCEPTED: "true",
    INSTAGRAM_LIVE_ACCEPTED: "true",
    PROVIDER_ORIGIN_FACEBOOK_AUTH: urls.facebook,
    PROVIDER_ORIGIN_FACEBOOK_GRAPH: urls.facebook,
    PROVIDER_ORIGIN_FACEBOOK_UPLOAD: urls.facebook,
    PROVIDER_ORIGIN_INSTAGRAM_API: urls.instagram,
    PROVIDER_ORIGIN_INSTAGRAM_AUTH: urls.instagram,
    PROVIDER_ORIGIN_INSTAGRAM_GRAPH: urls.instagram,
    PROVIDER_ORIGIN_THREADS_AUTH: urls.threads,
    PROVIDER_ORIGIN_THREADS_GRAPH: urls.threads,
    PROVIDER_ORIGIN_TIKTOK_API: urls.tiktok,
    PROVIDER_ORIGIN_TIKTOK_AUTH: urls.tiktok,
    PROVIDER_ORIGIN_YOUTUBE_ANALYTICS: urls.youtube,
    PROVIDER_ORIGIN_YOUTUBE_API: urls.youtube,
    PROVIDER_ORIGIN_YOUTUBE_AUTH: urls.youtube,
    PROVIDER_ORIGIN_YOUTUBE_TOKEN: urls.youtube,
    THREADS_CLIENT_ID: "threads-local-app",
    THREADS_CLIENT_SECRET: "threads-local-secret",
    THREADS_ENGAGEMENT_LIVE_ACCEPTED: "true",
    THREADS_LIVE_ACCEPTED: "true",
    TIKTOK_CLIENT_KEY: "tiktok-local-app",
    TIKTOK_CLIENT_SECRET: "tiktok-local-secret",
    TIKTOK_LIVE_ACCEPTED: "true",
    TIKTOK_MEDIA_URL_PREFIX,
    YOUTUBE_LIVE_ACCEPTED: "true",
    YOUTUBE_SHORTS_CLIENT_ID: "youtube-local-app.apps.googleusercontent.com",
    YOUTUBE_SHORTS_CLIENT_SECRET: "youtube-local-secret",
  };
}

async function authorizeViaEmulator(
  platform: Platform,
  adapter: ProviderAdapter,
  expectedOrigin: string,
): Promise<OAuthConnection> {
  const redirectUri = callbackUrl(platform);
  const codeVerifier = "v".repeat(64);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(codeVerifier));
  const codeChallenge = Buffer.from(digest).toString("base64url");
  const state = `state-${platform}-${crypto.randomUUID()}`;

  const authUrl = adapter.authorizationUrl!({ codeChallenge, redirectUri, state });
  expect(new URL(authUrl).origin).toBe(expectedOrigin);

  const consentPage = await fetch(authUrl);
  expect(consentPage.status).toBe(200);
  const html = await consentPage.text();
  const formMatch = html.match(/<form[^>]*action="([^"]+)"[^>]*>([\s\S]*?)<\/form>/);
  expect(formMatch).not.toBeNull();

  const body = new URLSearchParams();
  for (const input of formMatch![2]!.matchAll(/<input[^>]*name="([^"]+)"[^>]*value="([^"]*)"/g)) {
    body.set(input[1]!, decodeHtmlEntities(input[2]!));
  }

  const submitUrl = new URL(decodeHtmlEntities(formMatch![1]!), expectedOrigin);
  const approved = await fetch(submitUrl, { body, method: "POST", redirect: "manual" });
  expect(approved.status).toBeGreaterThanOrEqual(300);
  expect(approved.status).toBeLessThan(400);

  const location = approved.headers.get("location");
  expect(location).toBeTruthy();
  const callback = new URL(location!);
  expect(callback.searchParams.get("state")).toBe(state);
  const code = callback.searchParams.get("code");
  expect(code).toBeTruthy();

  const exchanged = await adapter.exchangeAuthorizationCode!(requestContext(), {
    code: code!,
    codeVerifier,
    redirectUri,
  });
  const connection = "accounts" in exchanged ? exchanged.accounts[0] : exchanged;
  expect(connection).toBeDefined();
  expect(connection!.accessToken).toBeTruthy();
  expect(connection!.account.id).toBeTruthy();
  return connection!;
}

function credentialsFor(connection: OAuthConnection): ProviderCredentials {
  return { accessToken: connection.accessToken, accountId: connection.account.id };
}

describe("5-platform emulate provider contracts", () => {
  const emulators = new Map<Platform, Emulator>();
  const urls = {} as Record<Platform, string>;
  let registry: ProviderRegistry;

  beforeAll(async () => {
    const started = await Promise.all(
      PLATFORM_IDS.map(async (platform) => {
        const emulator = await createEmulator({
          port: 0,
          seed: oauthSeed(platform),
          service: platform,
        });
        return [platform, emulator] as const;
      }),
    );
    for (const [platform, emulator] of started) {
      emulators.set(platform, emulator);
      urls[platform] = emulator.url;
    }
    registry = createProviderRegistryFromEnvironment(emulatorEnvironment(urls));
  }, 30_000);

  afterAll(async () => {
    await Promise.allSettled([...emulators.values()].map((emulator) => emulator.close()));
  });

  it("connects, publishes Reel/video/photo, checks status, and reads analytics on Facebook", async () => {
    const adapter = registry.get("facebook")!;
    const connection = await authorizeViaEmulator("facebook", adapter, urls.facebook);
    const creds = credentialsFor(connection);

    const accountStats = await adapter.getAccountAnalytics!(requestContext(), creds);
    expect(accountStats.followers).toBeGreaterThanOrEqual(0);
    expect(accountStats.recordedAt).toBeTruthy();

    const reel = expectConfirmedSuccess(
      await adapter.publish!(requestContext(), creds, {
        caption: "Facebook emulator reel",
        hashtags: ["emulate"],
        idempotencyKey: crypto.randomUUID(),
        media: [remoteMedia("video/mp4", "fb-reel.mp4")],
        providerOptions: { facebook: { postType: "reel" } },
      }),
    );
    const reelStatus = expectPublished(
      await adapter.lookupPublication!(requestContext(), creds, {
        providerOperationId: reel.providerOperationId,
        providerPostId: reel.providerPostId,
      }),
    );
    const reelPostId = reelStatus.result.providerPostId ?? reel.providerPostId;
    expect(reelPostId).toBeTruthy();
    const reelStats = await adapter.listAnalytics!(
      requestContext(),
      creds,
      { providerPostId: reelPostId! },
      { limit: 10 },
    );
    expect(reelStats.items.length).toBeGreaterThan(0);

    const video = expectConfirmedSuccess(
      await adapter.publish!(requestContext(), creds, {
        caption: "Facebook emulator video",
        hashtags: [],
        idempotencyKey: crypto.randomUUID(),
        media: [remoteMedia("video/mp4", "fb-video.mp4")],
        providerOptions: { facebook: { postType: "video" } },
      }),
    );
    expectPublished(
      await adapter.lookupPublication!(requestContext(), creds, {
        providerOperationId: video.providerOperationId,
        providerPostId: video.providerPostId,
      }),
    );

    const photo = expectConfirmedSuccess(
      await adapter.publish!(requestContext(), creds, {
        caption: "Facebook emulator photo",
        hashtags: [],
        idempotencyKey: crypto.randomUUID(),
        media: [remoteMedia("image/jpeg", "fb-photo.jpg")],
        providerOptions: {},
      }),
    );
    expectPublished(
      await adapter.lookupPublication!(requestContext(), creds, {
        providerOperationId: photo.providerOperationId,
        providerPostId: photo.providerPostId,
      }),
    );
  });

  it("connects, publishes Reel and photo, checks status, and reads analytics on Instagram", async () => {
    const adapter = registry.get("instagram")!;
    const connection = await authorizeViaEmulator("instagram", adapter, urls.instagram);
    const creds = credentialsFor(connection);

    const accountStats = await adapter.getAccountAnalytics!(requestContext(), creds);
    expect(accountStats.followers).toBeGreaterThanOrEqual(0);
    expect(accountStats.recordedAt).toBeTruthy();

    const reel = expectConfirmedSuccess(
      await adapter.publish!(requestContext(), creds, {
        caption: "Instagram emulator reel",
        hashtags: ["emulate"],
        idempotencyKey: crypto.randomUUID(),
        media: [remoteMedia("video/mp4", "ig-reel.mp4")],
        providerOptions: { instagram: { postType: "reel" } },
      }),
    );
    const reelStatus = expectPublished(
      await adapter.lookupPublication!(requestContext(), creds, {
        providerOperationId: reel.providerOperationId,
        providerPostId: reel.providerPostId,
      }),
    );
    const reelPostId = reelStatus.result.providerPostId ?? reel.providerPostId;
    expect(reelPostId).toBeTruthy();
    const reelStats = await adapter.listAnalytics!(
      requestContext(),
      creds,
      { providerPostId: reelPostId! },
      { limit: 10 },
    );
    expect(reelStats.items.length).toBeGreaterThan(0);

    const photo = expectConfirmedSuccess(
      await adapter.publish!(requestContext(), creds, {
        caption: "Instagram emulator photo",
        hashtags: [],
        idempotencyKey: crypto.randomUUID(),
        media: [remoteMedia("image/jpeg", "ig-photo.jpg")],
        providerOptions: { instagram: { postType: "feed" } },
      }),
    );
    expectPublished(
      await adapter.lookupPublication!(requestContext(), creds, {
        providerOperationId: photo.providerOperationId,
        providerPostId: photo.providerPostId,
      }),
    );
  });

  it("connects, publishes video post, checks status, and reads analytics on Threads", async () => {
    const adapter = registry.get("threads")!;
    const connection = await authorizeViaEmulator("threads", adapter, urls.threads);
    const creds = credentialsFor(connection);

    const accountStats = await adapter.getAccountAnalytics!(requestContext(), creds);
    expect(accountStats.followers).toBeGreaterThanOrEqual(0);
    expect(accountStats.recordedAt).toBeTruthy();

    const post = expectConfirmedSuccess(
      await adapter.publish!(requestContext(), creds, {
        caption: "Threads emulator video post",
        hashtags: ["emulate"],
        idempotencyKey: crypto.randomUUID(),
        media: [remoteMedia("video/mp4", "threads-clip.mp4")],
        providerOptions: {},
      }),
    );
    const status = expectPublished(
      await adapter.lookupPublication!(requestContext(), creds, {
        providerOperationId: post.providerOperationId,
        providerPostId: post.providerPostId,
      }),
    );
    const postId = status.result.providerPostId ?? post.providerPostId;
    expect(postId).toBeTruthy();
    const stats = await adapter.listAnalytics!(
      requestContext(),
      creds,
      { providerPostId: postId! },
      { limit: 10 },
    );
    expect(stats.items.length).toBeGreaterThan(0);
  });

  it("connects, publishes direct video and inbox draft, reads analytics, cancels, and revokes on TikTok", async () => {
    const adapter = registry.get("tiktok")!;
    const connection = await authorizeViaEmulator("tiktok", adapter, urls.tiktok);
    const creds = credentialsFor(connection);

    const requirements = await adapter.getPublicationRequirements!(requestContext(), creds);
    expect(requirements.privacyLevels.length).toBeGreaterThan(0);

    const accountStats = await adapter.getAccountAnalytics!(requestContext(), creds);
    expect(accountStats.followers).toBeGreaterThanOrEqual(0);
    expect(accountStats.recordedAt).toBeTruthy();

    const direct = expectConfirmedSuccess(
      await adapter.publish!(requestContext(), creds, {
        caption: "TikTok direct emulator video",
        hashtags: ["emulate"],
        idempotencyKey: crypto.randomUUID(),
        media: [remoteMedia("video/mp4", "tiktok-direct.mp4")],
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
      }),
    );
    const directStatus = expectPublished(
      await adapter.lookupPublication!(requestContext(), creds, {
        providerOperationId: direct.providerOperationId,
        providerPostId: direct.providerPostId,
      }),
    );
    const directPostId = directStatus.result.providerPostId ?? direct.providerPostId;
    expect(directPostId).toBeTruthy();
    const postStats = await adapter.listAnalytics!(
      requestContext(),
      creds,
      { providerPostId: directPostId! },
      { limit: 10 },
    );
    expect(postStats.items.length).toBeGreaterThan(0);

    const inbox = expectConfirmedSuccess(
      await adapter.publish!(requestContext(), creds, {
        caption: "TikTok inbox draft",
        hashtags: [],
        idempotencyKey: crypto.randomUUID(),
        media: [remoteMedia("video/mp4", "tiktok-inbox.mp4")],
        providerOptions: {
          tiktok: {
            allowComment: true,
            allowDuet: false,
            allowStitch: false,
            brandContent: false,
            brandOrganic: false,
            isAiGenerated: false,
            musicUsageConfirmed: true,
            postMode: "inbox",
          },
        },
      }),
    );
    const inboxStatus = await adapter.lookupPublication!(requestContext(), creds, {
      providerOperationId: inbox.providerOperationId,
      providerPostId: inbox.providerPostId,
    });
    expect(inboxStatus.state).toBe("delivered");

    // Cancel an in-progress publish using a dedicated TikTok emulator with processing delay.
    const slowTikTok = await createEmulator({
      port: 0,
      seed: oauthSeed("tiktok", { publishProcessingMs: 60_000 }),
      service: "tiktok",
    });
    try {
      const slowRegistry = createProviderRegistryFromEnvironment(
        emulatorEnvironment({ ...urls, tiktok: slowTikTok.url }),
      );
      const slowAdapter = slowRegistry.get("tiktok")!;
      const slowConnection = await authorizeViaEmulator("tiktok", slowAdapter, slowTikTok.url);
      const slowCreds = credentialsFor(slowConnection);

      const pending = expectConfirmedSuccess(
        await slowAdapter.publish!(requestContext(), slowCreds, {
          caption: "TikTok cancellable draft",
          hashtags: [],
          idempotencyKey: crypto.randomUUID(),
          media: [remoteMedia("video/mp4", "tiktok-cancel.mp4")],
          providerOptions: {
            tiktok: {
              allowComment: true,
              allowDuet: false,
              allowStitch: false,
              brandContent: false,
              brandOrganic: false,
              isAiGenerated: false,
              musicUsageConfirmed: true,
              postMode: "inbox",
            },
          },
        }),
      );
      const cancelled = expectConfirmedSuccess(
        await slowAdapter.cancelPublication!(requestContext(), slowCreds, {
          providerOperationId: pending.providerOperationId,
          providerPostId: pending.providerPostId,
        }),
      );
      expect(cancelled.outcome).toBe("confirmed_success");
      const afterCancel = await slowAdapter.lookupPublication!(requestContext(), slowCreds, {
        providerOperationId: pending.providerOperationId,
        providerPostId: pending.providerPostId,
      });
      expect(afterCancel.state).toBe("failed");
    } finally {
      await slowTikTok.close();
    }

    await adapter.revoke!(creds.accessToken);
    await expect(adapter.getAccountAnalytics!(requestContext(), creds)).rejects.toBeInstanceOf(
      ProviderAdapterError,
    );
  });

  it("connects, publishes a Short, checks status, and reads analytics on YouTube", async () => {
    const adapter = registry.get("youtube")!;
    const connection = await authorizeViaEmulator("youtube", adapter, urls.youtube);
    const creds = credentialsFor(connection);

    const accountStats = await adapter.getAccountAnalytics!(requestContext(), creds);
    expect(accountStats.followers).toBeGreaterThanOrEqual(0);
    expect(accountStats.recordedAt).toBeTruthy();

    const short = expectConfirmedSuccess(
      await adapter.publish!(requestContext(), creds, {
        caption: "YouTube emulator short",
        hashtags: ["shorts"],
        idempotencyKey: crypto.randomUUID(),
        media: [streamVideo("resumable_upload")],
        providerOptions: {
          youtube: {
            madeForKids: false,
            privacyStatus: "private",
          },
        },
      }),
    );
    const status = expectPublished(
      await adapter.lookupPublication!(requestContext(), creds, {
        providerOperationId: short.providerOperationId,
        providerPostId: short.providerPostId,
      }),
    );
    const videoId = status.result.providerPostId ?? short.providerPostId;
    expect(videoId).toBeTruthy();
    const stats = await adapter.listAnalytics!(
      requestContext(),
      creds,
      { providerPostId: videoId! },
      { limit: 10 },
    );
    expect(stats.items.length).toBeGreaterThan(0);
  });
});
