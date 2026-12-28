import type { ActivityLogEntry } from "@/types";

export type BrandProfileRef = NonNullable<ActivityLogEntry["brand_profile"]>;
export type ChannelRef = NonNullable<ActivityLogEntry["channel"]>;
export type ApiKeyRef = NonNullable<ActivityLogEntry["api_key"]>;
export type ActorRef = NonNullable<ActivityLogEntry["actor"]>;

export const LOGS_PREVIEW_TRACE_IDS = {
  failedTikTok: "9a3f6c2e8b1d4f7aa5c0e2d9b7f43160",
  successInstagram: "4c1e8a7d2f9b4e6ca3d5f0b1e2c4d6a8",
  mediaRejection: "7b2d9f4a1c3e4f5aa6b7c8d9e0f1a2b3",
  channelConnect: "00000000000040008000000000000906",
  audit: "5d1f7b3a9c2e4f6aa8b0c2d4e6f8a0b2",
  publishingRetry: "1a3c5e7f9b2d4f6ca8e0b2d4f6a8c0e2",
} as const;

export const LOGS_PREVIEW_ENTRY_IDS = {
  failedTikTokProvider: "00000000-0000-4000-8000-000000000901",
  failedTikTokNotification: "00000000-0000-4000-8000-000000000902",
  failedTikTokAutomation: "00000000-0000-4000-8000-000000000903",
  failedTikTokApi: "00000000-0000-4000-8000-000000000904",
  mediaRejected: "00000000-0000-4000-8000-000000000905",
  channelConnect: "00000000-0000-4000-8000-000000000906",
  audit: "00000000-0000-4000-8000-000000000907",
} as const;

export const FIXTURE_BRANDS = {
  alpha: {
    id: "c0000000-0000-4000-8000-000000000001",
    name: "Alpha Brand",
    color: "#1d4ed8",
  } satisfies BrandProfileRef,
  nights: {
    id: "c0000000-0000-4000-8000-000000000002",
    name: "Alpha Nights",
    color: "#6d28d9",
  } satisfies BrandProfileRef,
} as const;

export const FIXTURE_CHANNELS = {
  youtube: {
    id: "e0000000-0000-4000-8000-000000000001",
    display_name: "Alpha Channel",
    username: "alpha.studio",
    platform: "youtube",
  } satisfies ChannelRef,
  tiktok: {
    id: "e0000000-0000-4000-8000-000000000002",
    display_name: "@alphastudio",
    username: "alphastudio",
    platform: "tiktok",
  } satisfies ChannelRef,
  instagramNights: {
    id: "e0000000-0000-4000-8000-000000000003",
    display_name: "@alpha.nights",
    username: "alpha.nights",
    platform: "instagram",
  } satisfies ChannelRef,
  instagram: {
    id: "e3000000-0000-4000-8000-000000000002",
    display_name: null,
    username: "alpha.studio",
    platform: "instagram",
  } satisfies ChannelRef,
  facebook: {
    id: "e3000000-0000-4000-8000-000000000001",
    display_name: "Alpha Page",
    username: "alphapage",
    platform: "facebook",
  } satisfies ChannelRef,
  threads: {
    id: "e3000000-0000-4000-8000-000000000003",
    display_name: "Alpha Threads",
    username: "alpha.threads",
    platform: "threads",
  } satisfies ChannelRef,
} as const;

export const FIXTURE_API_KEY = {
  id: "7677371e-8b58-4d80-b8b6-e3fc11225f2b",
  name: "Scheduled report",
} satisfies ApiKeyRef;

export const FIXTURE_ACTOR = {
  id: "10000000-0000-4000-8000-000000000001",
  email: "alpha@medias.local",
  display_name: "Alpha Creator",
} satisfies ActorRef;

export const FIXTURE_RECORDS = {
  postLaunch: "48000000-0000-4000-8000-000000000002",
  postTeaser: "48000000-0000-4000-8000-000000000003",
  postStill: "48000000-0000-4000-8000-000000000004",
  postAnnouncement: "48000000-0000-4000-8000-000000000005",
  postNights: "48000000-0000-4000-8000-000000000006",
  postCohort: "48000000-0000-4000-8000-000000000007",
  distInstagram: "f8000000-0000-4000-8000-000000000101",
  distYoutube: "f8000000-0000-4000-8000-000000000102",
  distTiktok: "f8000000-0000-4000-8000-000000000103",
  distFacebook: "f8000000-0000-4000-8000-000000000104",
  assetClip: "d7000000-0000-4000-8000-000000000001",
  assetRejected: "d7000000-0000-4000-8000-000000000009",
} as const;

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

export function iso(ms: number): string {
  return new Date(ms).toISOString();
}

export function fixtureEntryId(index: number): string {
  return `00000000-0000-4000-8000-${String(1000 + index).padStart(12, "0")}`;
}

type EntryOverrides = Partial<Omit<ActivityLogEntry, "id" | "occurred_at" | "category" | "action">>;

export function fixtureEntry(
  id: string,
  occurredAtMs: number,
  category: ActivityLogEntry["category"],
  action: string,
  overrides: EntryOverrides = {},
): ActivityLogEntry {
  const { channel = null, brand_profile = FIXTURE_BRANDS.alpha, ...rest } = overrides;
  return {
    id,
    occurred_at: iso(occurredAtMs),
    trace_id: "3c5e7a9b1d2f4e6ca8b0d2e4f6a8c0b2",
    request_id: null,
    span_id: null,
    parent_span_id: null,
    category,
    action,
    status: "succeeded",
    source: "web",
    service: "api",
    http_method: null,
    http_status: null,
    route: null,
    platform: channel?.platform ?? null,
    brand_profile,
    channel,
    api_key: null,
    actor: null,
    post_id: null,
    distribution_id: null,
    asset_id: null,
    duration_ms: null,
    attempt: 1,
    error_code: null,
    error_message: null,
    retryable: null,
    summary: null,
    details: {},
    trace_span_count: 1,
    ...rest,
  };
}
