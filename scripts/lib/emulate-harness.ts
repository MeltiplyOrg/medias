import { PLATFORM_IDS, oauthCallbackPath, type Platform } from "../../packages/domain/src/index";
import type { ProviderRegistryEnvironment } from "../../packages/providers/src/index";
import { createEmulator, type Emulator, type SeedConfig } from "emulate";

export const DEFAULT_EMULATE_APP_URL = "http://localhost:3000";
export const DEFAULT_EMULATE_TIKTOK_MEDIA_PREFIX = "https://media.example.test/m/";

const EMULATE_CLIENT_CREDENTIALS = {
  facebook: {
    clientId: "facebook-local-app",
    clientSecret: "facebook-local-secret",
  },
  instagram: {
    clientId: "instagram-local-app",
    clientSecret: "instagram-local-secret",
  },
  threads: {
    clientId: "threads-local-app",
    clientSecret: "threads-local-secret",
  },
  tiktok: {
    clientKey: "tiktok-local-app",
    clientSecret: "tiktok-local-secret",
  },
  youtube: {
    clientId: "youtube-local-app.apps.googleusercontent.com",
    clientSecret: "youtube-local-secret",
  },
} as const;

export interface StartProviderEmulatorsOptions {
  readonly appUrl?: string;
  readonly platforms?: readonly Platform[];
  readonly tiktokMediaUrlPrefix?: string;
  readonly tiktokPublishProcessingMs?: number;
}

export interface ProviderEmulatorHarness {
  close(): Promise<void>;
  readonly env: ProviderRegistryEnvironment;
  readonly urls: Partial<Record<Platform, string>>;
}

function decodeHtmlEntities(value: string): string {
  return value.replaceAll("&quot;", '"').replaceAll("&#39;", "'").replaceAll("&amp;", "&");
}

function seedForPlatform(
  platform: Platform,
  appUrl: string,
  tiktokPublishProcessingMs?: number,
): SeedConfig {
  const redirectUris = [`${new URL(appUrl).origin}${oauthCallbackPath(platform)}`];
  switch (platform) {
    case "facebook":
      return {
        facebook: {
          oauth_clients: [
            {
              category: "Business",
              client_id: EMULATE_CLIENT_CREDENTIALS.facebook.clientId,
              client_secret: EMULATE_CLIENT_CREDENTIALS.facebook.clientSecret,
              link: `https://developers.facebook.com/apps/${EMULATE_CLIENT_CREDENTIALS.facebook.clientId}`,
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
              client_id: EMULATE_CLIENT_CREDENTIALS.instagram.clientId,
              client_secret: EMULATE_CLIENT_CREDENTIALS.instagram.clientSecret,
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
              client_id: EMULATE_CLIENT_CREDENTIALS.threads.clientId,
              client_secret: EMULATE_CLIENT_CREDENTIALS.threads.clientSecret,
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
              client_key: EMULATE_CLIENT_CREDENTIALS.tiktok.clientKey,
              client_secret: EMULATE_CLIENT_CREDENTIALS.tiktok.clientSecret,
              name: "Medias Local TikTok",
              redirect_uris: redirectUris,
            },
          ],
          ...(tiktokPublishProcessingMs === undefined
            ? {}
            : { publish_processing_ms: tiktokPublishProcessingMs }),
        },
      };
    case "youtube":
      return {
        youtube: {
          oauth_clients: [
            {
              client_id: EMULATE_CLIENT_CREDENTIALS.youtube.clientId,
              client_secret: EMULATE_CLIENT_CREDENTIALS.youtube.clientSecret,
              name: "Medias Local YouTube",
              redirect_uris: redirectUris,
            },
          ],
        },
      };
  }
}

function environmentForUrls(
  urls: Partial<Record<Platform, string>>,
  appUrl: string,
  tiktokMediaUrlPrefix: string,
): ProviderRegistryEnvironment {
  const env: ProviderRegistryEnvironment = { APP_URL: appUrl };
  if (urls.facebook) {
    env.FACEBOOK_CLIENT_ID = EMULATE_CLIENT_CREDENTIALS.facebook.clientId;
    env.FACEBOOK_CLIENT_SECRET = EMULATE_CLIENT_CREDENTIALS.facebook.clientSecret;
    env.FACEBOOK_LIVE_ACCEPTED = "true";
    env.PROVIDER_ORIGIN_FACEBOOK_AUTH = urls.facebook;
    env.PROVIDER_ORIGIN_FACEBOOK_GRAPH = urls.facebook;
    env.PROVIDER_ORIGIN_FACEBOOK_UPLOAD = urls.facebook;
  }
  if (urls.instagram) {
    env.INSTAGRAM_CLIENT_ID = EMULATE_CLIENT_CREDENTIALS.instagram.clientId;
    env.INSTAGRAM_CLIENT_SECRET = EMULATE_CLIENT_CREDENTIALS.instagram.clientSecret;
    env.INSTAGRAM_ENGAGEMENT_LIVE_ACCEPTED = "true";
    env.INSTAGRAM_LIVE_ACCEPTED = "true";
    env.PROVIDER_ORIGIN_INSTAGRAM_API = urls.instagram;
    env.PROVIDER_ORIGIN_INSTAGRAM_AUTH = urls.instagram;
    env.PROVIDER_ORIGIN_INSTAGRAM_GRAPH = urls.instagram;
  }
  if (urls.threads) {
    env.THREADS_CLIENT_ID = EMULATE_CLIENT_CREDENTIALS.threads.clientId;
    env.THREADS_CLIENT_SECRET = EMULATE_CLIENT_CREDENTIALS.threads.clientSecret;
    env.THREADS_ENGAGEMENT_LIVE_ACCEPTED = "true";
    env.THREADS_LIVE_ACCEPTED = "true";
    env.PROVIDER_ORIGIN_THREADS_AUTH = urls.threads;
    env.PROVIDER_ORIGIN_THREADS_GRAPH = urls.threads;
  }
  if (urls.tiktok) {
    env.TIKTOK_CLIENT_KEY = EMULATE_CLIENT_CREDENTIALS.tiktok.clientKey;
    env.TIKTOK_CLIENT_SECRET = EMULATE_CLIENT_CREDENTIALS.tiktok.clientSecret;
    env.TIKTOK_LIVE_ACCEPTED = "true";
    env.TIKTOK_MEDIA_URL_PREFIX = tiktokMediaUrlPrefix;
    env.PROVIDER_ORIGIN_TIKTOK_API = urls.tiktok;
    env.PROVIDER_ORIGIN_TIKTOK_AUTH = urls.tiktok;
  }
  if (urls.youtube) {
    env.YOUTUBE_LIVE_ACCEPTED = "true";
    env.YOUTUBE_SHORTS_CLIENT_ID = EMULATE_CLIENT_CREDENTIALS.youtube.clientId;
    env.YOUTUBE_SHORTS_CLIENT_SECRET = EMULATE_CLIENT_CREDENTIALS.youtube.clientSecret;
    env.PROVIDER_ORIGIN_YOUTUBE_ANALYTICS = urls.youtube;
    env.PROVIDER_ORIGIN_YOUTUBE_API = urls.youtube;
    env.PROVIDER_ORIGIN_YOUTUBE_AUTH = urls.youtube;
    env.PROVIDER_ORIGIN_YOUTUBE_TOKEN = urls.youtube;
  }
  return env;
}

async function closeEmulators(emulators: readonly Emulator[]): Promise<void> {
  for (const emulator of emulators) {
    try {
      await emulator.close();
    } catch {
      // Best-effort cleanup so remaining emulators still close.
    }
  }
}

export async function startProviderEmulators(
  options: StartProviderEmulatorsOptions = {},
): Promise<ProviderEmulatorHarness> {
  const appUrl = options.appUrl ?? DEFAULT_EMULATE_APP_URL;
  const platforms = options.platforms ?? PLATFORM_IDS;
  const tiktokMediaUrlPrefix = options.tiktokMediaUrlPrefix ?? DEFAULT_EMULATE_TIKTOK_MEDIA_PREFIX;
  const started: Emulator[] = [];
  const urls: Partial<Record<Platform, string>> = {};
  try {
    for (const platform of platforms) {
      const emulator = await createEmulator({
        port: 0,
        seed: seedForPlatform(platform, appUrl, options.tiktokPublishProcessingMs),
        service: platform,
      });
      started.push(emulator);
      urls[platform] = emulator.url;
    }
    return {
      close: () => closeEmulators(started),
      env: environmentForUrls(urls, appUrl, tiktokMediaUrlPrefix),
      urls,
    };
  } catch (error) {
    await closeEmulators(started);
    throw error;
  }
}

export async function approveEmulatorOAuthConsent(authorizationUrl: string): Promise<URL> {
  const authOrigin = new URL(authorizationUrl).origin;
  const consentPage = await fetch(authorizationUrl);
  if (consentPage.status !== 200) {
    throw new Error(`Emulator consent page returned HTTP ${consentPage.status}`);
  }
  const html = await consentPage.text();
  const formMatch = html.match(/<form[^>]*action="([^"]+)"[^>]*>([\s\S]*?)<\/form>/);
  if (!formMatch?.[1] || formMatch[2] === undefined) {
    throw new Error(`Emulator consent page did not render an OAuth form: ${authorizationUrl}`);
  }
  const body = new URLSearchParams();
  for (const input of formMatch[2].matchAll(/<input[^>]*name="([^"]+)"[^>]*value="([^"]*)"/g)) {
    if (input[1] !== undefined && input[2] !== undefined) {
      body.set(input[1], decodeHtmlEntities(input[2]));
    }
  }
  const submitUrl = new URL(decodeHtmlEntities(formMatch[1]), authOrigin);
  const approved = await fetch(submitUrl, { body, method: "POST", redirect: "manual" });
  const location = approved.headers.get("location");
  if (approved.status < 300 || approved.status >= 400 || !location) {
    throw new Error(
      `Emulator consent submit returned HTTP ${approved.status} without a redirect location`,
    );
  }
  return new URL(location, submitUrl);
}
