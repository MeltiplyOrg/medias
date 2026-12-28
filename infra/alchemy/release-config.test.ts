import { expect, test } from "bun:test";

import { mediasStackConfigFromEnv } from "./release-config";

test("release environment controls rollout, queue transition, domains, and zone ownership inputs", () => {
  const config = mediasStackConfigFromEnv({
    MEDIAS_API_ROLLOUT_PERCENTAGE: "25",
    MEDIAS_QUEUE_DELIVERY_PAUSED: "false",
    MEDIAS_ATTACH_QUEUE_CONSUMERS: "true",
    MEDIAS_ATTACH_CUSTOM_DOMAINS: "true",
    CLOUDFLARE_ZONE_ID: "0".repeat(32),
  });
  expect(config.api.rolloutTraffic).toBe(25);
  expect(config.queues).toMatchObject({ deliveryPaused: false, attachConsumers: true });
  expect(config.edge).toMatchObject({
    attachCustomDomains: true,
    zoneId: "0".repeat(32),
  });
});

test("release environment captures storage and zone-security values for the install", () => {
  const config = mediasStackConfigFromEnv({
    MEDIAS_ALLOWED_ORIGINS: "https://example.com, https://app.example.com",
    MEDIAS_APP_URL: "https://staging.medias.meltiply.com",
    MEDIAS_PROTECTED_APP_HOSTNAMES:
      "staging=staging.medias.meltiply.com,production=medias.meltiply.com",
    MEDIAS_R2_JURISDICTION: "eu",
    MEDIAS_R2_LOCATION_HINT: "weur",
    MEDIAS_RATE_LIMIT_REQUESTS_PER_MINUTE: "240",
    MEDIAS_PROVIDER_MEDIA_CACHE_SNIPPET: "true",
    MEDIAS_OPERATOR_ACCESS_TAGS: "environment:staging,service:operator",
  });
  expect(config.storage).toMatchObject({
    allowedOrigins: ["https://example.com", "https://app.example.com"],
    appUrl: "https://staging.medias.meltiply.com",
    jurisdiction: "eu",
    locationHint: "weur",
  });
  expect(config.edge).toMatchObject({
    protectedAppHostnames: {
      production: "medias.meltiply.com",
      staging: "staging.medias.meltiply.com",
    },
    rateLimitRequestsPerMinute: 240,
    providerMediaCacheSnippet: true,
    operatorAccess: { tags: ["environment:staging", "service:operator"] },
  });
});

test("release environment rejects malformed install values", () => {
  expect(() => mediasStackConfigFromEnv({ MEDIAS_R2_JURISDICTION: "moon" })).toThrow(
    "MEDIAS_R2_JURISDICTION",
  );
  expect(() => mediasStackConfigFromEnv({ MEDIAS_R2_LOCATION_HINT: "moon" })).toThrow(
    "MEDIAS_R2_LOCATION_HINT",
  );
  expect(() => mediasStackConfigFromEnv({ MEDIAS_PROTECTED_APP_HOSTNAMES: "staging" })).toThrow(
    "MEDIAS_PROTECTED_APP_HOSTNAMES",
  );
  expect(() =>
    mediasStackConfigFromEnv({
      MEDIAS_PROTECTED_APP_HOSTNAMES: "staging=a.com,staging=b.com",
    }),
  ).toThrow("MEDIAS_PROTECTED_APP_HOSTNAMES");
  expect(() => mediasStackConfigFromEnv({ MEDIAS_RATE_LIMIT_REQUESTS_PER_MINUTE: "0" })).toThrow(
    "MEDIAS_RATE_LIMIT_REQUESTS_PER_MINUTE",
  );
  expect(() => mediasStackConfigFromEnv({ MEDIAS_PROVIDER_MEDIA_CACHE_SNIPPET: "yes" })).toThrow(
    "MEDIAS_PROVIDER_MEDIA_CACHE_SNIPPET",
  );
});

test("release environment carries the deployment mode and rejects malformed values", () => {
  expect(mediasStackConfigFromEnv({}).api.deploymentMode).toBe("selfhost");
  expect(mediasStackConfigFromEnv({ MEDIAS_DEPLOYMENT_MODE: "cloud" }).api.deploymentMode).toBe(
    "cloud",
  );
  expect(() => mediasStackConfigFromEnv({ MEDIAS_DEPLOYMENT_MODE: "saas" })).toThrow(
    "MEDIAS_DEPLOYMENT_MODE must be selfhost or cloud",
  );
});

test("release environment forwards the Activity Log retention window", () => {
  expect(
    mediasStackConfigFromEnv({ MEDIAS_ACTIVITY_LOG_RETENTION_DAYS: " 30 " }).automation
      .activityLogRetentionDays,
  ).toBe("30");
  expect(mediasStackConfigFromEnv({}).automation.activityLogRetentionDays).toBeUndefined();
});

test("release environment defaults inherit the stack and rejects malformed values", () => {
  const defaults = mediasStackConfigFromEnv({});
  expect(defaults.api.rolloutTraffic).toBeUndefined();
  expect(defaults.edge.attachCustomDomains).toBe(false);
  expect(defaults.edge.providerMediaCacheSnippet).toBe(false);
  expect(() => mediasStackConfigFromEnv({ MEDIAS_API_ROLLOUT_PERCENTAGE: "12.5" })).toThrow(
    "MEDIAS_API_ROLLOUT_PERCENTAGE",
  );
  expect(() => mediasStackConfigFromEnv({ MEDIAS_QUEUE_DELIVERY_PAUSED: "yes" })).toThrow(
    "true or false",
  );
});
