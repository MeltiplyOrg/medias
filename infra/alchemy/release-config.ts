import { defaultMediasStackConfig, type MediasStackConfig } from "./stack";

const booleanEnv = (value: string | undefined, name: string) => {
  if (value === undefined || value === "") return undefined;
  if (value === "true") return true;
  if (value === "false") return false;
  throw new TypeError(`${name} must be true or false`);
};

const optional = (value: string | undefined) => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
};

const providerFlag = (env: NodeJS.ProcessEnv, name: string) => booleanEnv(env[name], name) ?? false;

const commaList = (value: string | undefined) =>
  value === undefined
    ? []
    : value
        .split(",")
        .map((entry) => entry.trim())
        .filter((entry) => entry !== "");

const jurisdictionValues = ["default", "eu", "us", "fedramp"] as const;
const locationHintValues = ["apac", "eeur", "enam", "weur", "wnam", "oc"] as const;

const isJurisdiction = (value: string): value is (typeof jurisdictionValues)[number] =>
  (jurisdictionValues as readonly string[]).includes(value);
const isLocationHint = (value: string): value is (typeof locationHintValues)[number] =>
  (locationHintValues as readonly string[]).includes(value);

function protectedAppHostnamesFromEnv(value: string | undefined) {
  if (value === undefined || value.trim() === "") return undefined;
  const hostnames: Record<string, string> = {};
  for (const entry of commaList(value)) {
    const separator = entry.indexOf("=");
    const environment = separator === -1 ? "" : entry.slice(0, separator).trim();
    const hostname = separator === -1 ? "" : entry.slice(separator + 1).trim();
    if (environment === "" || hostname === "" || environment in hostnames) {
      throw new TypeError(
        "MEDIAS_PROTECTED_APP_HOSTNAMES must be comma-separated environment=hostname pairs",
      );
    }
    hostnames[environment] = hostname;
  }
  return hostnames;
}

function rateLimitFromEnv(value: string | undefined) {
  if (value === undefined || value.trim() === "") return undefined;
  const rate = Number(value);
  if (!Number.isInteger(rate) || rate < 1) {
    throw new TypeError("MEDIAS_RATE_LIMIT_REQUESTS_PER_MINUTE must be a positive integer");
  }
  return rate;
}

function runtimeConfigFromEnv(env: NodeJS.ProcessEnv) {
  const deploymentMode = optional(env.MEDIAS_DEPLOYMENT_MODE) ?? "selfhost";
  if (deploymentMode !== "selfhost" && deploymentMode !== "cloud") {
    throw new TypeError("MEDIAS_DEPLOYMENT_MODE must be selfhost or cloud");
  }
  const objectStorageProvider = optional(env.MEDIAS_OBJECT_STORAGE_PROVIDER) ?? "r2";
  if (objectStorageProvider !== "r2" && objectStorageProvider !== "s3") {
    throw new TypeError("MEDIAS_OBJECT_STORAGE_PROVIDER must be r2 or s3");
  }
  const s3 =
    objectStorageProvider === "s3"
      ? {
          bucket: optional(env.MEDIAS_S3_BUCKET) ?? "",
          endpoint: optional(env.MEDIAS_S3_ENDPOINT) ?? "",
          forcePathStyle:
            booleanEnv(env.MEDIAS_S3_FORCE_PATH_STYLE, "MEDIAS_S3_FORCE_PATH_STYLE") ?? true,
          region: optional(env.MEDIAS_S3_REGION) ?? "us-east-1",
        }
      : undefined;
  if (s3 && (!s3.bucket || !s3.endpoint)) {
    throw new TypeError("S3 object storage requires MEDIAS_S3_BUCKET and MEDIAS_S3_ENDPOINT");
  }
  return {
    deploymentMode,
    appUrl: optional(env.MEDIAS_APP_URL) ?? defaultMediasStackConfig.api.appUrl,
    version: optional(env.MEDIAS_VERSION) ?? defaultMediasStackConfig.api.version,
    mailFromAddress:
      optional(env.MEDIAS_MAIL_FROM_ADDRESS) ?? defaultMediasStackConfig.api.mailFromAddress,
    mailFromName: optional(env.MEDIAS_MAIL_FROM_NAME) ?? defaultMediasStackConfig.api.mailFromName,
    objectStorageProvider,
    ...(s3 ? { s3 } : {}),
    reportingForcedOff:
      booleanEnv(env.MEDIAS_REPORTING_FORCED_OFF, "MEDIAS_REPORTING_FORCED_OFF") ?? false,
    ...(optional(env.MEDIAS_ACTIVITY_LOG_RETENTION_DAYS)
      ? { activityLogRetentionDays: optional(env.MEDIAS_ACTIVITY_LOG_RETENTION_DAYS) }
      : {}),
    ...(optional(env.MEDIAS_REPORTING_POSTHOG_HOST)
      ? { reportingPosthogHost: optional(env.MEDIAS_REPORTING_POSTHOG_HOST) }
      : {}),
    ...(optional(env.MEDIAS_REPORTING_POSTHOG_PROJECT_TOKEN)
      ? { reportingPosthogProjectToken: optional(env.MEDIAS_REPORTING_POSTHOG_PROJECT_TOKEN) }
      : {}),
    ...(optional(env.MEDIAS_TIKTOK_MEDIA_URL_PREFIX)
      ? { tiktokMediaUrlPrefix: optional(env.MEDIAS_TIKTOK_MEDIA_URL_PREFIX) }
      : {}),
    providerAcceptance: {
      facebook: providerFlag(env, "FACEBOOK_LIVE_ACCEPTED"),
      instagram: providerFlag(env, "INSTAGRAM_LIVE_ACCEPTED"),
      instagramEngagement: providerFlag(env, "INSTAGRAM_ENGAGEMENT_LIVE_ACCEPTED"),
      threads: providerFlag(env, "THREADS_LIVE_ACCEPTED"),
      threadsEngagement: providerFlag(env, "THREADS_ENGAGEMENT_LIVE_ACCEPTED"),
      tiktok: providerFlag(env, "TIKTOK_LIVE_ACCEPTED"),
      youtube: providerFlag(env, "YOUTUBE_LIVE_ACCEPTED"),
    },
    providerClientIds: {
      ...(optional(env.FACEBOOK_CLIENT_ID) ? { facebook: optional(env.FACEBOOK_CLIENT_ID) } : {}),
      ...(optional(env.INSTAGRAM_CLIENT_ID)
        ? { instagram: optional(env.INSTAGRAM_CLIENT_ID) }
        : {}),
      ...(optional(env.THREADS_CLIENT_ID) ? { threads: optional(env.THREADS_CLIENT_ID) } : {}),
      ...(optional(env.TIKTOK_CLIENT_KEY) ? { tiktok: optional(env.TIKTOK_CLIENT_KEY) } : {}),
      ...(optional(env.YOUTUBE_SHORTS_CLIENT_ID)
        ? { youtubeShorts: optional(env.YOUTUBE_SHORTS_CLIENT_ID) }
        : {}),
    },
  } as const;
}

export function mediasStackConfigFromEnv(env: NodeJS.ProcessEnv = process.env): MediasStackConfig {
  const rolloutValue = env.MEDIAS_API_ROLLOUT_PERCENTAGE;
  const rolloutTraffic =
    rolloutValue === undefined || rolloutValue === "" ? undefined : Number(rolloutValue);
  if (
    rolloutTraffic !== undefined &&
    (!Number.isInteger(rolloutTraffic) || rolloutTraffic < 0 || rolloutTraffic > 100)
  ) {
    throw new TypeError("MEDIAS_API_ROLLOUT_PERCENTAGE must be an integer from 0 through 100");
  }
  const deliveryPaused = booleanEnv(
    env.MEDIAS_QUEUE_DELIVERY_PAUSED,
    "MEDIAS_QUEUE_DELIVERY_PAUSED",
  );
  const attachConsumers = booleanEnv(
    env.MEDIAS_ATTACH_QUEUE_CONSUMERS,
    "MEDIAS_ATTACH_QUEUE_CONSUMERS",
  );
  const attachCustomDomains = booleanEnv(
    env.MEDIAS_ATTACH_CUSTOM_DOMAINS,
    "MEDIAS_ATTACH_CUSTOM_DOMAINS",
  );
  const jurisdiction = optional(env.MEDIAS_R2_JURISDICTION);
  if (jurisdiction !== undefined && !isJurisdiction(jurisdiction)) {
    throw new TypeError(`MEDIAS_R2_JURISDICTION must be one of ${jurisdictionValues.join(", ")}`);
  }
  const locationHint = optional(env.MEDIAS_R2_LOCATION_HINT);
  if (locationHint !== undefined && !isLocationHint(locationHint)) {
    throw new TypeError(`MEDIAS_R2_LOCATION_HINT must be one of ${locationHintValues.join(", ")}`);
  }
  const protectedAppHostnames = protectedAppHostnamesFromEnv(env.MEDIAS_PROTECTED_APP_HOSTNAMES);
  const rateLimitRequestsPerMinute = rateLimitFromEnv(env.MEDIAS_RATE_LIMIT_REQUESTS_PER_MINUTE);
  const providerMediaCacheSnippet = booleanEnv(
    env.MEDIAS_PROVIDER_MEDIA_CACHE_SNIPPET,
    "MEDIAS_PROVIDER_MEDIA_CACHE_SNIPPET",
  );
  return {
    ...defaultMediasStackConfig,
    storage: {
      ...defaultMediasStackConfig.storage,
      appUrl: optional(env.MEDIAS_APP_URL) ?? defaultMediasStackConfig.storage.appUrl,
      allowedOrigins: commaList(env.MEDIAS_ALLOWED_ORIGINS),
      ...(jurisdiction === undefined ? {} : { jurisdiction }),
      ...(locationHint === undefined ? {} : { locationHint }),
    },
    queues: {
      ...defaultMediasStackConfig.queues,
      ...(deliveryPaused === undefined ? {} : { deliveryPaused }),
      ...(attachConsumers === undefined ? {} : { attachConsumers }),
    },
    api: {
      ...runtimeConfigFromEnv(env),
      ...(rolloutTraffic === undefined ? {} : { rolloutTraffic }),
    },
    automation: {
      ...runtimeConfigFromEnv(env),
    },
    frontends: {
      version: optional(env.MEDIAS_VERSION) ?? defaultMediasStackConfig.frontends.version,
      ...(optional(env.MEDIAS_FRONTEND_APP_URL)
        ? { appUrl: optional(env.MEDIAS_FRONTEND_APP_URL) }
        : {}),
      ...(optional(env.MEDIAS_PUBLIC_SITE_URL)
        ? { publicSiteUrl: optional(env.MEDIAS_PUBLIC_SITE_URL) }
        : {}),
    },
    edge: {
      ...defaultMediasStackConfig.edge,
      ...(attachCustomDomains === undefined ? {} : { attachCustomDomains }),
      ...(env.CLOUDFLARE_ZONE_ID ? { zoneId: env.CLOUDFLARE_ZONE_ID } : {}),
      ...(booleanEnv(env.MEDIAS_MANAGE_ZONE_SECURITY, "MEDIAS_MANAGE_ZONE_SECURITY") === undefined
        ? {}
        : {
            manageZoneSecurity: booleanEnv(
              env.MEDIAS_MANAGE_ZONE_SECURITY,
              "MEDIAS_MANAGE_ZONE_SECURITY",
            ),
          }),
      ...(optional(env.MEDIAS_MANAGED_WAF_RULESET_ID)
        ? { managedWafRulesetId: optional(env.MEDIAS_MANAGED_WAF_RULESET_ID) }
        : {}),
      ...(protectedAppHostnames === undefined ? {} : { protectedAppHostnames }),
      ...(rateLimitRequestsPerMinute === undefined ? {} : { rateLimitRequestsPerMinute }),
      ...(providerMediaCacheSnippet === undefined ? {} : { providerMediaCacheSnippet }),
      operatorAccess: {
        enabled:
          booleanEnv(env.MEDIAS_OPERATOR_ACCESS_ENABLED, "MEDIAS_OPERATOR_ACCESS_ENABLED") ?? false,
        ...(optional(env.MEDIAS_OPERATOR_HOSTNAME)
          ? { hostname: optional(env.MEDIAS_OPERATOR_HOSTNAME) }
          : {}),
        ...(optional(env.MEDIAS_OPERATOR_EMAIL_DOMAINS)
          ? {
              emailDomains: optional(env.MEDIAS_OPERATOR_EMAIL_DOMAINS)
                ?.split(",")
                .map((domain) => domain.trim()),
            }
          : {}),
        ...(commaList(env.MEDIAS_OPERATOR_ACCESS_TAGS).length > 0
          ? { tags: commaList(env.MEDIAS_OPERATOR_ACCESS_TAGS) }
          : {}),
      },
    },
  };
}
