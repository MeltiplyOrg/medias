import type { Platform } from "@medias/domain";

import {
  FACEBOOK_AUTH_ORIGIN,
  FACEBOOK_GRAPH_ORIGIN,
  FACEBOOK_UPLOAD_ORIGIN,
} from "./facebook/types";
import { instagramApiOrigin, instagramAuthOrigin, instagramGraphOrigin } from "./instagram/adapter";
import { threadsAuthOrigin, threadsGraphOrigin } from "./threads/adapter";
import { tiktokApiOrigin, tiktokAuthOrigin } from "./tiktok/adapter";
import {
  YOUTUBE_ANALYTICS_ORIGIN,
  YOUTUBE_API_ORIGIN,
  YOUTUBE_AUTHORIZATION_ORIGIN,
  YOUTUBE_TOKEN_ORIGIN,
} from "./youtube/types";

const overridableOrigins = {
  PROVIDER_ORIGIN_FACEBOOK_AUTH: FACEBOOK_AUTH_ORIGIN,
  PROVIDER_ORIGIN_FACEBOOK_GRAPH: FACEBOOK_GRAPH_ORIGIN,
  PROVIDER_ORIGIN_FACEBOOK_UPLOAD: FACEBOOK_UPLOAD_ORIGIN,
  PROVIDER_ORIGIN_INSTAGRAM_API: instagramApiOrigin,
  PROVIDER_ORIGIN_INSTAGRAM_AUTH: instagramAuthOrigin,
  PROVIDER_ORIGIN_INSTAGRAM_GRAPH: instagramGraphOrigin,
  PROVIDER_ORIGIN_THREADS_AUTH: threadsAuthOrigin,
  PROVIDER_ORIGIN_THREADS_GRAPH: threadsGraphOrigin,
  PROVIDER_ORIGIN_TIKTOK_API: tiktokApiOrigin,
  PROVIDER_ORIGIN_TIKTOK_AUTH: tiktokAuthOrigin,
  PROVIDER_ORIGIN_YOUTUBE_ANALYTICS: YOUTUBE_ANALYTICS_ORIGIN,
  PROVIDER_ORIGIN_YOUTUBE_API: YOUTUBE_API_ORIGIN,
  PROVIDER_ORIGIN_YOUTUBE_AUTH: YOUTUBE_AUTHORIZATION_ORIGIN,
  PROVIDER_ORIGIN_YOUTUBE_TOKEN: YOUTUBE_TOKEN_ORIGIN,
} as const;

export type ProviderOriginSetting = keyof typeof overridableOrigins;

function isProviderOriginSetting(value: string): value is ProviderOriginSetting {
  return Object.hasOwn(overridableOrigins, value);
}

export const providerOriginSettings =
  Object.keys(overridableOrigins).filter(isProviderOriginSetting);

const loopbackHosts: ReadonlySet<string> = new Set(["127.0.0.1", "localhost"]);

function loopbackOrigin(name: ProviderOriginSetting, value: string): string {
  const url = URL.canParse(value) ? new URL(value) : undefined;
  if (
    url?.protocol !== "http:" ||
    !loopbackHosts.has(url.hostname) ||
    url.href !== `${url.origin}/`
  ) {
    throw new TypeError(`${name} must be a loopback HTTP origin`);
  }
  return url.origin;
}

const platformAuthOriginSettings: Readonly<Record<Platform, ProviderOriginSetting>> = {
  facebook: "PROVIDER_ORIGIN_FACEBOOK_AUTH",
  instagram: "PROVIDER_ORIGIN_INSTAGRAM_AUTH",
  threads: "PROVIDER_ORIGIN_THREADS_AUTH",
  tiktok: "PROVIDER_ORIGIN_TIKTOK_AUTH",
  youtube: "PROVIDER_ORIGIN_YOUTUBE_AUTH",
};

/** Returns the validated loopback HTTP override origin for a platform's browser OAuth flow, if configured. */
export function platformAuthOriginOverride(
  platform: Platform,
  environment: Partial<Record<ProviderOriginSetting, string>>,
): string | undefined {
  const name = platformAuthOriginSettings[platform];
  const value = environment[name]?.trim();
  return value ? loopbackOrigin(name, value) : undefined;
}

/** Maps each overridden provider origin to its loopback replacement; throws for any other value. */
export function providerOriginOverrides(
  environment: Partial<Record<ProviderOriginSetting, string>>,
): ReadonlyMap<string, string> {
  const overrides = new Map<string, string>();
  for (const name of providerOriginSettings) {
    const value = environment[name]?.trim();
    if (value) overrides.set(overridableOrigins[name], loopbackOrigin(name, value));
  }
  return overrides;
}

export function overriddenUrl(url: string, overrides: ReadonlyMap<string, string>): string {
  const parsed = new URL(url);
  const replacement = overrides.get(parsed.origin);
  return replacement ? `${replacement}${parsed.pathname}${parsed.search}` : url;
}

type FetchCall = (
  input: Parameters<typeof fetch>[0],
  init?: Parameters<typeof fetch>[1],
) => ReturnType<typeof fetch>;

/** Sends requests for overridden origins elsewhere, after every allowlist check has run on the real URL. */
export function redirectingFetch(
  overrides: ReadonlyMap<string, string>,
  send: FetchCall,
): FetchCall {
  return (input, init) =>
    send.call(
      globalThis,
      input instanceof Request ? input : overriddenUrl(String(input), overrides),
      init,
    );
}
