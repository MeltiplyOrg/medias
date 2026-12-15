import { mkdirSync, renameSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { createEmulator } from "emulate";

const DEFAULT_PORT_BASE = 4110;
const DEFAULT_APP_URL = "http://127.0.0.1:3000";
const DEFAULT_TIKTOK_MEDIA_URL_PREFIX = "https://media.medias.local/m/";

const CLIENT_CREDENTIALS = {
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
};

const SERVICE_ORDER = ["facebook", "instagram", "threads", "tiktok", "youtube"];

function parseArgs(argv) {
  let envFile = null;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--write-env") {
      envFile = argv[index + 1] ?? null;
      index += 1;
    } else if (arg?.startsWith("--write-env=")) {
      envFile = arg.slice("--write-env=".length);
    }
  }
  return { envFile };
}

function resolvePortBase() {
  const raw = process.env.MEDIAS_EMULATE_PORT_BASE?.trim();
  const base = raw ? Number(raw) : DEFAULT_PORT_BASE;
  if (!Number.isInteger(base) || base < 1024 || base > 65000) {
    throw new RangeError(
      `MEDIAS_EMULATE_PORT_BASE must be an integer port in 1024..65000, got: ${raw}`,
    );
  }
  return base;
}

function resolveAppOrigin() {
  const raw = process.env.APP_URL?.trim() || DEFAULT_APP_URL;
  return new URL(raw).origin;
}

function resolveTikTokMediaPrefix() {
  const raw = process.env.TIKTOK_MEDIA_URL_PREFIX?.trim();
  if (raw && raw.startsWith("https://") && raw.endsWith("/")) {
    return raw;
  }
  return DEFAULT_TIKTOK_MEDIA_URL_PREFIX;
}

function seedForService(service, appOrigin) {
  const redirectUris = [`${appOrigin}/api/v1/platforms/${service}/callback`];
  switch (service) {
    case "facebook":
      return {
        facebook: {
          oauth_clients: [
            {
              category: "Business",
              client_id: CLIENT_CREDENTIALS.facebook.clientId,
              client_secret: CLIENT_CREDENTIALS.facebook.clientSecret,
              link: `https://developers.facebook.com/apps/${CLIENT_CREDENTIALS.facebook.clientId}`,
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
              client_id: CLIENT_CREDENTIALS.instagram.clientId,
              client_secret: CLIENT_CREDENTIALS.instagram.clientSecret,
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
              client_id: CLIENT_CREDENTIALS.threads.clientId,
              client_secret: CLIENT_CREDENTIALS.threads.clientSecret,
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
              client_key: CLIENT_CREDENTIALS.tiktok.clientKey,
              client_secret: CLIENT_CREDENTIALS.tiktok.clientSecret,
              name: "Medias Local TikTok",
              redirect_uris: redirectUris,
            },
          ],
        },
      };
    case "youtube":
      return {
        youtube: {
          oauth_clients: [
            {
              client_id: CLIENT_CREDENTIALS.youtube.clientId,
              client_secret: CLIENT_CREDENTIALS.youtube.clientSecret,
              name: "Medias Local YouTube",
              redirect_uris: redirectUris,
            },
          ],
        },
      };
    default:
      throw new Error(`Unsupported emulator service: ${service}`);
  }
}

function shellQuote(value) {
  return `'${String(value).replaceAll("'", "'\\''")}'`;
}

function buildExportLines(urls, tiktokMediaUrlPrefix) {
  const entries = {
    FACEBOOK_CLIENT_ID: CLIENT_CREDENTIALS.facebook.clientId,
    FACEBOOK_CLIENT_SECRET: CLIENT_CREDENTIALS.facebook.clientSecret,
    FACEBOOK_LIVE_ACCEPTED: "true",
    INSTAGRAM_CLIENT_ID: CLIENT_CREDENTIALS.instagram.clientId,
    INSTAGRAM_CLIENT_SECRET: CLIENT_CREDENTIALS.instagram.clientSecret,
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
    THREADS_CLIENT_ID: CLIENT_CREDENTIALS.threads.clientId,
    THREADS_CLIENT_SECRET: CLIENT_CREDENTIALS.threads.clientSecret,
    THREADS_ENGAGEMENT_LIVE_ACCEPTED: "true",
    THREADS_LIVE_ACCEPTED: "true",
    TIKTOK_CLIENT_KEY: CLIENT_CREDENTIALS.tiktok.clientKey,
    TIKTOK_CLIENT_SECRET: CLIENT_CREDENTIALS.tiktok.clientSecret,
    TIKTOK_LIVE_ACCEPTED: "true",
    TIKTOK_MEDIA_URL_PREFIX: tiktokMediaUrlPrefix,
    YOUTUBE_LIVE_ACCEPTED: "true",
    YOUTUBE_SHORTS_CLIENT_ID: CLIENT_CREDENTIALS.youtube.clientId,
    YOUTUBE_SHORTS_CLIENT_SECRET: CLIENT_CREDENTIALS.youtube.clientSecret,
  };
  return Object.entries(entries)
    .map(([key, value]) => `export ${key}=${shellQuote(value)}`)
    .join("\n")
    .concat("\n");
}

async function main() {
  const { envFile } = parseArgs(process.argv.slice(2));
  const portBase = resolvePortBase();
  const appOrigin = resolveAppOrigin();
  const tiktokMediaUrlPrefix = resolveTikTokMediaPrefix();

  const started = [];
  const urls = {};
  let shuttingDown = false;

  const closeAll = async () => {
    for (const emulator of started) {
      try {
        await emulator.close();
      } catch {
        // Keep closing remaining emulators during shutdown.
      }
    }
  };

  const shutdown = async (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    const forceTimer = setTimeout(() => process.exit(0), 5_000);
    forceTimer.unref();
    await closeAll();
    clearTimeout(forceTimer);
    if (signal) process.exit(0);
  };

  process.on("SIGTERM", () => {
    void shutdown("SIGTERM");
  });
  process.on("SIGINT", () => {
    void shutdown("SIGINT");
  });

  try {
    for (let index = 0; index < SERVICE_ORDER.length; index += 1) {
      const service = SERVICE_ORDER[index];
      const port = portBase + index;
      const emulator = await createEmulator({
        hostname: "127.0.0.1",
        port,
        seed: seedForService(service, appOrigin),
        service,
      });
      started.push(emulator);
      urls[service] = emulator.url;
    }

    if (envFile) {
      const resolved = resolve(envFile);
      mkdirSync(dirname(resolved), { recursive: true });
      const tempPath = `${resolved}.${process.pid}.tmp`;
      writeFileSync(tempPath, buildExportLines(urls, tiktokMediaUrlPrefix), "utf8");
      renameSync(tempPath, resolved);
    }

    const summary = SERVICE_ORDER.map((service) => `${service}=${urls[service]}`).join(" ");
    console.log(`Social emulators ready (${appOrigin}): ${summary}`);
  } catch (error) {
    await closeAll();
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}

void main();
