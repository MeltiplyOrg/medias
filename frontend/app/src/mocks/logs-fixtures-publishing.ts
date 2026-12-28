import type { ActivityLogEntry } from "@/types";
import {
  FIXTURE_API_KEY,
  FIXTURE_CHANNELS,
  FIXTURE_RECORDS,
  fixtureEntry,
  LOGS_PREVIEW_ENTRY_IDS,
  LOGS_PREVIEW_TRACE_IDS,
  MINUTE,
} from "./logs-fixture-support";

const TIKTOK_TRACE = {
  trace_id: LOGS_PREVIEW_TRACE_IDS.failedTikTok,
  channel: FIXTURE_CHANNELS.tiktok,
  post_id: FIXTURE_RECORDS.postLaunch,
  distribution_id: FIXTURE_RECORDS.distTiktok,
  trace_span_count: 4,
};

function failedTiktokApiEntry(base: number): ActivityLogEntry {
  return fixtureEntry(
    LOGS_PREVIEW_ENTRY_IDS.failedTikTokApi,
    base - 2_500,
    "api_request",
    "posts.schedule",
    {
      ...TIKTOK_TRACE,
      span_id: "span-tiktok-api",
      source: "api_key",
      http_method: "POST",
      http_status: 202,
      route: "/api/v1/posts/{post_id}/schedule",
      api_key: FIXTURE_API_KEY,
      duration_ms: 86,
      request_id: "req-tiktok-01",
      summary: "Scheduled launch clip for TikTok",
      details: {
        post_id: FIXTURE_RECORDS.postLaunch,
        distribution_ids: [FIXTURE_RECORDS.distTiktok],
        scheduled_at: new Date(base - 2_500).toISOString(),
      },
    },
  );
}

function failedTiktokAutomationEntry(base: number): ActivityLogEntry {
  return fixtureEntry(
    LOGS_PREVIEW_ENTRY_IDS.failedTikTokAutomation,
    base - 2_380,
    "publishing",
    "distribution.publish",
    {
      ...TIKTOK_TRACE,
      span_id: "span-tiktok-automation",
      parent_span_id: "span-tiktok-api",
      source: "automation",
      service: "automation",
      duration_ms: 420,
      summary: "Automation picked up the scheduled distribution",
      details: {
        distribution_id: FIXTURE_RECORDS.distTiktok,
        queue: "publishing-v2",
        delay_ms: 0,
      },
    },
  );
}

function failedTiktokProviderEntry(base: number): ActivityLogEntry {
  return fixtureEntry(
    LOGS_PREVIEW_ENTRY_IDS.failedTikTokProvider,
    base - 1_900,
    "publishing",
    "provider.publish",
    {
      ...TIKTOK_TRACE,
      span_id: "span-tiktok-provider",
      parent_span_id: "span-tiktok-automation",
      status: "failed",
      source: "automation",
      service: "provider",
      asset_id: FIXTURE_RECORDS.assetClip,
      duration_ms: 1_840,
      attempt: 2,
      error_code: "provider_upload_timeout",
      error_message:
        "TikTok rejected the upload: the video never finished processing. Retry from the Post after the Asset is ready.",
      retryable: true,
      summary: "TikTok rejected the video upload",
      details: {
        provider: "tiktok",
        attempt: 2,
        provider_status: 503,
        privacy_level: "PUBLIC_TO_EVERYONE",
        post_id: FIXTURE_RECORDS.postLaunch,
        distribution_id: FIXTURE_RECORDS.distTiktok,
        upload: { bytes: 18_432_000, mime_type: "video/mp4", poll_interval_sec: 15 },
      },
    },
  );
}

function failedTiktokNotificationEntry(base: number): ActivityLogEntry {
  return fixtureEntry(
    LOGS_PREVIEW_ENTRY_IDS.failedTikTokNotification,
    base - 10,
    "notification",
    "notification.failed_publish",
    {
      trace_id: LOGS_PREVIEW_TRACE_IDS.failedTikTok,
      trace_span_count: 4,
      span_id: "span-tiktok-notification",
      parent_span_id: "span-tiktok-provider",
      source: "system",
      service: "workflow",
      duration_ms: 55,
      summary: "Sent a failure alert to workspace admins",
      details: {
        recipients: ["alpha@medias.local"],
        delivery: "email",
        template: "publish_failed",
      },
    },
  );
}

export function createFailedTiktokTraceEntries(now: number): ActivityLogEntry[] {
  const base = now - 2 * MINUTE;
  return [
    failedTiktokApiEntry(base),
    failedTiktokAutomationEntry(base),
    failedTiktokProviderEntry(base),
    failedTiktokNotificationEntry(base),
  ];
}

const INSTAGRAM_TRACE = {
  trace_id: LOGS_PREVIEW_TRACE_IDS.successInstagram,
  channel: FIXTURE_CHANNELS.instagram,
  post_id: FIXTURE_RECORDS.postCohort,
  distribution_id: FIXTURE_RECORDS.distInstagram,
  trace_span_count: 3,
};

function instagramApiEntry(base: number): ActivityLogEntry {
  return fixtureEntry(
    "00000000-0000-4000-8000-000000000001",
    base - 1_400,
    "api_request",
    "posts.create",
    {
      ...INSTAGRAM_TRACE,
      span_id: "span-ig-api",
      source: "api_key",
      service: "api",
      http_method: "POST",
      http_status: 201,
      route: "/api/v1/posts",
      api_key: FIXTURE_API_KEY,
      duration_ms: 74,
      request_id: "req-ig-01",
      summary: "Created post with a Reel for Instagram",
      details: {
        post_id: FIXTURE_RECORDS.postCohort,
        target_count: 1,
        attachment_ids: [FIXTURE_RECORDS.assetClip],
      },
    },
  );
}

function instagramAutomationEntry(base: number): ActivityLogEntry {
  return fixtureEntry(
    "00000000-0000-4000-8000-000000000002",
    base - 1_220,
    "publishing",
    "distribution.publish",
    {
      ...INSTAGRAM_TRACE,
      span_id: "span-ig-automation",
      parent_span_id: "span-ig-api",
      source: "automation",
      service: "automation",
      duration_ms: 140,
      summary: "Distribution queued for provider delivery",
      details: { distribution_id: FIXTURE_RECORDS.distInstagram, queue: "publishing-v2" },
    },
  );
}

function instagramProviderEntry(base: number): ActivityLogEntry {
  return fixtureEntry(
    "00000000-0000-4000-8000-000000000003",
    base - 980,
    "publishing",
    "provider.publish",
    {
      ...INSTAGRAM_TRACE,
      span_id: "span-ig-provider",
      parent_span_id: "span-ig-automation",
      source: "automation",
      service: "provider",
      asset_id: FIXTURE_RECORDS.assetClip,
      duration_ms: 980,
      summary: "Published Reel to Instagram",
      details: {
        provider: "instagram",
        media_type: "REELS",
        permalink: "https://instagram.com/p/preview01",
        container_id: "ig-container-4821",
      },
    },
  );
}

export function createInstagramTraceEntries(now: number): ActivityLogEntry[] {
  const base = now - 18 * MINUTE;
  return [instagramApiEntry(base), instagramAutomationEntry(base), instagramProviderEntry(base)];
}
