import { PLATFORM_IDS, type Platform } from "@medias/domain";
import { createEmulator, type Emulator } from "emulate";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";

import {
  createProviderRegistryFromEnvironment,
  type ProviderRegistry,
  type ProviderRegistryEnvironment,
} from "../src";
import type { ProviderOriginSetting } from "../src/origin-overrides";
import type {
  OAuthConnection,
  OAuthExchangeResult,
  ProviderAdapter,
  ProviderCredentials,
  ProviderOperationResult,
  ProviderPublicationStatus,
  ProviderRemoteMedia,
  ProviderStreamMedia,
  PublishInput,
} from "../src/types";

type SocialPlatform = Platform;

const services = PLATFORM_IDS;
const appUrl = "http://localhost:3000";
const verifier = "v".repeat(43);
const context = { operationId: "emulator-contract", requestId: "emulator-contract" };

const clientCredentials: Record<SocialPlatform, readonly [string, string]> = {
  facebook: ["facebook-local-app", "facebook-local-secret"],
  instagram: ["instagram-local-app", "instagram-local-secret"],
  threads: ["threads-local-app", "threads-local-secret"],
  tiktok: ["tiktok-local-app", "tiktok-local-secret"],
  youtube: ["youtube-local-app.apps.googleusercontent.com", "youtube-local-secret"],
};

const originKeys: Record<SocialPlatform, readonly string[]> = {
  facebook: ["AUTH", "GRAPH", "UPLOAD"],
  instagram: ["AUTH", "API", "GRAPH"],
  threads: ["AUTH", "GRAPH"],
  tiktok: ["AUTH", "API"],
  youtube: ["AUTH", "ANALYTICS", "API", "TOKEN"],
};

const emulators = new Map<SocialPlatform, Emulator>();
const authorizationUrls = new Map<SocialPlatform, string>();
let registry: ProviderRegistry;
let connections: Record<SocialPlatform, OAuthConnection>;

function redirectUri(service: SocialPlatform) {
  return `${appUrl}/api/v1/platforms/${service}/callback`;
}

function seed(service: SocialPlatform) {
  const [clientId, clientSecret] = clientCredentials[service];
  const client = {
    client_id: clientId,
    client_secret: clientSecret,
    name: "Medias provider contract tests",
    redirect_uris: [redirectUri(service)],
  };
  const config = { oauth_clients: [client], publish_processing_ms: 120, strict_scopes: false };
  if (service === "tiktok") {
    return {
      tiktok: {
        ...config,
        oauth_clients: [{ ...client, client_key: clientId }],
        publish_processing_ms: 1_100,
      },
    };
  }
  return { [service]: config };
}

function decodeHtml(value: string) {
  return value
    .replaceAll("&quot;", '"')
    .replaceAll("&#x27;", "'")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&");
}

function hiddenInputs(form: string) {
  const body = new URLSearchParams();
  for (const match of form.matchAll(/<input[^>]*type="hidden"[^>]*>/gi)) {
    const tag = match[0];
    const name = tag.match(/name="([^"]+)"/i)?.[1];
    const value = tag.match(/value="([^"]*)"/i)?.[1] ?? "";
    if (name) body.set(decodeHtml(name), decodeHtml(value));
  }
  return body;
}

async function consentCallback(url: string) {
  const response = await fetch(url, { redirect: "manual" });
  if (response.status >= 300 && response.status < 400) {
    return new URL(response.headers.get("location") ?? "");
  }
  const html = await response.text();
  const form = html.match(/<form[^>]*method="post"[^>]*>([\s\S]*?)<\/form>/i);
  if (!form) throw new TypeError("emulator consent form is missing");
  const action = html.match(/<form[^>]*action="([^"]+)"/i)?.[1];
  const target = new URL(action ?? new URL(url).pathname, url);
  const posted = await fetch(target, {
    body: hiddenInputs(form[1] ?? ""),
    method: "POST",
    redirect: "manual",
  });
  const location = posted.headers.get("location");
  if (!location) throw new TypeError("emulator consent did not redirect");
  return new URL(location);
}

async function pkceChallenge(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return btoa(String.fromCharCode(...new Uint8Array(digest)))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}

function environment(): ProviderRegistryEnvironment {
  const value: ProviderRegistryEnvironment = {
    APP_URL: appUrl,
    FACEBOOK_CLIENT_ID: clientCredentials.facebook[0],
    FACEBOOK_CLIENT_SECRET: clientCredentials.facebook[1],
    FACEBOOK_LIVE_ACCEPTED: "true",
    INSTAGRAM_CLIENT_ID: clientCredentials.instagram[0],
    INSTAGRAM_CLIENT_SECRET: clientCredentials.instagram[1],
    INSTAGRAM_ENGAGEMENT_LIVE_ACCEPTED: "true",
    INSTAGRAM_LIVE_ACCEPTED: "true",
    THREADS_CLIENT_ID: clientCredentials.threads[0],
    THREADS_CLIENT_SECRET: clientCredentials.threads[1],
    THREADS_ENGAGEMENT_LIVE_ACCEPTED: "true",
    THREADS_LIVE_ACCEPTED: "true",
    TIKTOK_CLIENT_KEY: clientCredentials.tiktok[0],
    TIKTOK_CLIENT_SECRET: clientCredentials.tiktok[1],
    TIKTOK_LIVE_ACCEPTED: "true",
    TIKTOK_MEDIA_URL_PREFIX: "https://assets.example/media/",
    YOUTUBE_LIVE_ACCEPTED: "true",
    YOUTUBE_SHORTS_CLIENT_ID: clientCredentials.youtube[0],
    YOUTUBE_SHORTS_CLIENT_SECRET: clientCredentials.youtube[1],
  };
  for (const service of services) {
    for (const key of originKeys[service]) {
      const setting = `PROVIDER_ORIGIN_${service.toUpperCase()}_${key}` as ProviderOriginSetting;
      value[setting] = emulators.get(service)!.url;
    }
  }
  return value;
}

function selectedConnection(result: OAuthExchangeResult) {
  if ("accounts" in result) {
    const [account] = result.accounts;
    if (!account) throw new TypeError("emulator returned no provider accounts");
    return account;
  }
  return result;
}

async function connect(service: SocialPlatform, challenge: string) {
  const provider = registry.get(service);
  if (!provider?.authorizationUrl || !provider.exchangeAuthorizationCode) {
    throw new TypeError(`${service} adapter is not configured`);
  }
  const authorizationUrl = provider.authorizationUrl({
    codeChallenge: challenge,
    redirectUri: redirectUri(service),
    state: `state-${service}`,
  });
  authorizationUrls.set(service, authorizationUrl);
  const callback = await consentCallback(authorizationUrl);
  expect(callback.searchParams.get("state")).toBe(`state-${service}`);
  const code = callback.searchParams.get("code");
  if (!code) throw new TypeError(`${service} emulator returned no authorization code`);
  return selectedConnection(
    await provider.exchangeAuthorizationCode(context, {
      code,
      codeVerifier: verifier,
      redirectUri: redirectUri(service),
    }),
  );
}

function credentials(service: SocialPlatform): ProviderCredentials {
  const connection = connections[service];
  return { accessToken: connection.accessToken, accountId: connection.account.id };
}

function adapter(service: SocialPlatform): ProviderAdapter {
  const value = registry.get(service);
  if (!value) throw new TypeError(`${service} adapter is not configured`);
  return value;
}

function remoteVideo(name: string): ProviderRemoteMedia {
  return {
    contentType: "video/mp4",
    fileSize: 1_024,
    metadata: { durationSeconds: 30, height: 1_920, width: 1_080 },
    mode: "remote_ingest",
    url: `https://assets.example/media/${name}.mp4`,
  };
}

function remotePhoto(name: string): ProviderRemoteMedia {
  return {
    contentType: "image/jpeg",
    fileSize: 1_024,
    metadata: { height: 1_080, width: 1_080 },
    mode: "remote_ingest",
    url: `https://assets.example/media/${name}.jpg`,
  };
}

function uploadVideo(): ProviderStreamMedia {
  const bytes = new Uint8Array(1_024);
  return {
    body: new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(bytes);
        controller.close();
      },
    }),
    contentType: "video/mp4",
    fileSize: bytes.byteLength,
    metadata: { durationSeconds: 30, height: 1_920, width: 1_080 },
    mode: "resumable_upload",
  };
}

function publishInput(idempotencyKey: string, media: PublishInput["media"]): PublishInput {
  return {
    caption: `Emulator contract ${idempotencyKey} #emulation`,
    hashtags: ["emulation"],
    idempotencyKey,
    media,
  };
}

async function waitForPublication(
  service: SocialPlatform,
  published: ProviderOperationResult,
): Promise<ProviderPublicationStatus> {
  if (published.outcome !== "confirmed_success") {
    throw new TypeError(`publish did not reach the provider: ${published.outcome}`);
  }
  const lookup = {
    ...(published.providerOperationId
      ? { providerOperationId: published.providerOperationId }
      : {}),
    ...(published.providerPostId ? { providerPostId: published.providerPostId } : {}),
  };
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const status = await adapter(service).lookupPublication!(context, credentials(service), lookup);
    if (status.state !== "processing") return status;
    await new Promise((resolve) => {
      setTimeout(resolve, 25);
    });
  }
  throw new TypeError(`${service} publication stayed processing`);
}

async function publishAndWait(
  service: SocialPlatform,
  input: PublishInput,
): Promise<ProviderPublicationStatus> {
  const published = await adapter(service).publish!(context, credentials(service), input);
  return waitForPublication(service, published);
}

async function expectPostAnalytics(service: SocialPlatform, providerPostId: string) {
  const page = await adapter(service).listAnalytics!(
    context,
    credentials(service),
    { providerPostId },
    { limit: 100 },
  );
  expect(page.items.length).toBeGreaterThan(0);
  expect(page.items[0]).toMatchObject({ providerPostId });
}

async function expectPublished(service: SocialPlatform, input: PublishInput): Promise<string> {
  const status = await publishAndWait(service, input);
  if (status.state !== "published") {
    throw new TypeError(`${service} publication ended as ${status.state}`);
  }
  const providerPostId = status.result.providerPostId;
  if (!providerPostId) throw new TypeError(`${service} publication has no provider post id`);
  return providerPostId;
}

beforeAll(async () => {
  await Promise.all(
    services.map(async (service) => {
      emulators.set(service, await createEmulator({ port: 0, seed: seed(service), service }));
    }),
  );
  registry = createProviderRegistryFromEnvironment(environment());
  const challenge = await pkceChallenge(verifier);
  const [facebook, instagram, threads, tiktok, youtube] = await Promise.all([
    connect("facebook", challenge),
    connect("instagram", challenge),
    connect("threads", challenge),
    connect("tiktok", challenge),
    connect("youtube", challenge),
  ]);
  connections = { facebook, instagram, threads, tiktok, youtube };
});

afterAll(async () => {
  await Promise.all([...emulators.values()].map((emulator) => emulator.close()));
});

describe("social provider emulator contracts", () => {
  it("connects all five platforms through authorization origin overrides", () => {
    for (const service of services) {
      expect(new URL(authorizationUrls.get(service) ?? "").origin).toBe(
        emulators.get(service)?.url,
      );
      expect(connections[service].account.id).toBeTruthy();
      expect(
        connections[service].account.displayName ?? connections[service].account.username,
      ).toBeTruthy();
      expect(connections[service].accessToken).toBeTruthy();
    }
  });

  it.each(services)("reads %s account analytics", async (service) => {
    const analytics = await adapter(service).getAccountAnalytics!(context, credentials(service));
    expect(analytics.followers).toEqual(expect.any(Number));
    expect(analytics.recordedAt).toEqual(expect.any(String));
  });

  it("publishes and reads Facebook reels, videos, and photo posts", async () => {
    const reelPost = await expectPublished(
      "facebook",
      publishInput("facebook-reel", [remoteVideo("facebook-reel")]),
    );
    await expectPostAnalytics("facebook", reelPost);

    await expectPublished("facebook", {
      ...publishInput("facebook-video", [remoteVideo("facebook-video")]),
      providerOptions: { facebook: { postType: "video" } },
    });

    await expectPublished("facebook", {
      ...publishInput("facebook-photo", [remotePhoto("facebook-photo")]),
      providerOptions: { facebook: { postType: "feed" } },
    });
  });

  it("publishes and reads Instagram photos and reels", async () => {
    const photoPost = await expectPublished(
      "instagram",
      publishInput("instagram-photo", [remotePhoto("instagram-photo")]),
    );
    await expectPostAnalytics("instagram", photoPost);

    await expectPublished("instagram", {
      ...publishInput("instagram-reel", [remoteVideo("instagram-reel")]),
      providerOptions: { instagram: { postType: "reel" } },
    });
  });

  it("publishes and reads a Threads post", async () => {
    const providerPostId = await expectPublished("threads", publishInput("threads-post", []));
    await expectPostAnalytics("threads", providerPostId);
  });

  it("publishes, reads, cancels, and revokes TikTok content", async () => {
    const choices = {
      allowComment: false,
      allowDuet: false,
      allowStitch: false,
      brandContent: false,
      brandOrganic: false,
      isAiGenerated: false,
      musicUsageConfirmed: true as const,
      privacyLevel: "PUBLIC_TO_EVERYONE" as const,
    };
    const providerPostId = await expectPublished("tiktok", {
      ...publishInput("tiktok-video", [remoteVideo("tiktok-video")]),
      providerOptions: { tiktok: choices },
    });
    await expectPostAnalytics("tiktok", providerPostId);

    const inbox = await publishAndWait("tiktok", {
      ...publishInput("tiktok-inbox", [remoteVideo("tiktok-inbox")]),
      providerOptions: { tiktok: { ...choices, postMode: "inbox" as const } },
    });
    expect(inbox.state).toBe("delivered");

    const cancelPublish = await adapter("tiktok").publish!(context, credentials("tiktok"), {
      ...publishInput("tiktok-cancel", [remoteVideo("tiktok-cancel")]),
      providerOptions: { tiktok: choices },
    });
    expect(cancelPublish.outcome).toBe("confirmed_success");
    const cancel = await adapter("tiktok").cancelPublication!(context, credentials("tiktok"), {
      providerOperationId: cancelPublish.providerOperationId,
    });
    expect(cancel.outcome).toBe("confirmed_success");

    const revocable = await connect("tiktok", await pkceChallenge(verifier));
    await expect(adapter("tiktok").revoke!(revocable.accessToken, context)).resolves.toBeUndefined();
    await expect(
      adapter("tiktok").getAccountAnalytics!(context, {
        accessToken: revocable.accessToken,
        accountId: revocable.account.id,
      }),
    ).rejects.toThrow();
  });

  it("publishes and reads a YouTube Short", async () => {
    const providerPostId = await expectPublished("youtube", {
      ...publishInput("youtube-short", [uploadVideo()]),
      providerOptions: { youtube: { madeForKids: false, privacyStatus: "public" } },
    });
    await expectPostAnalytics("youtube", providerPostId);
  });
});
