import type { ActivityLogEntry } from "@/types";
import {
  FIXTURE_ACTOR,
  FIXTURE_API_KEY,
  FIXTURE_BRANDS,
  FIXTURE_CHANNELS,
  FIXTURE_RECORDS,
  fixtureEntry,
  fixtureEntryId,
  HOUR,
  LOGS_PREVIEW_TRACE_IDS,
  MINUTE,
} from "./logs-fixture-support";

function runningUploadEntry(now: number): ActivityLogEntry {
  return fixtureEntry(fixtureEntryId(7), now - 40_000, "publishing", "provider.upload", {
    trace_id: "0a1b2c3d4e5f4a6b8c0d2e4f6a8b0c2d",
    status: "running",
    source: "automation",
    service: "provider",
    channel: FIXTURE_CHANNELS.youtube,
    post_id: FIXTURE_RECORDS.postTeaser,
    distribution_id: FIXTURE_RECORDS.distYoutube,
    asset_id: FIXTURE_RECORDS.assetClip,
    duration_ms: 4_200,
    summary: "Uploading 24 MB video to YouTube",
    details: {
      provider: "youtube",
      bytes_uploaded: 12_582_912,
      bytes_total: 26_214_400,
      title: "Launch teaser cut",
    },
  });
}

function retryScheduledEntry(now: number): ActivityLogEntry {
  return fixtureEntry(
    fixtureEntryId(8),
    now - 14 * MINUTE,
    "publishing",
    "distribution.retry_scheduled",
    {
      trace_id: LOGS_PREVIEW_TRACE_IDS.publishingRetry,
      status: "retrying",
      source: "automation",
      service: "workflow",
      channel: FIXTURE_CHANNELS.youtube,
      post_id: FIXTURE_RECORDS.postTeaser,
      distribution_id: FIXTURE_RECORDS.distYoutube,
      duration_ms: 240,
      attempt: 2,
      summary: "Scheduled retry 2 after a YouTube upload timeout",
      details: { attempt: 2, backoff_ms: 30_000, previous_error: "provider_timeout" },
    },
  );
}

function listPostsApiEntry(now: number): ActivityLogEntry {
  return fixtureEntry(fixtureEntryId(9), now - 6 * MINUTE, "api_request", "posts.list", {
    trace_id: "1b2c3d4e5f6a4b7c9d1e3f5a7b9c1d3e",
    source: "web",
    service: "api",
    http_method: "GET",
    http_status: 200,
    route: "/api/v1/posts",
    actor: FIXTURE_ACTOR,
    duration_ms: 38,
    request_id: "req-web-01",
    summary: "Listed posts in the workspace",
    details: { limit: 60, offset: 0, status: "active" },
  });
}

function createPostApiEntry(now: number): ActivityLogEntry {
  return fixtureEntry(fixtureEntryId(10), now - 55 * MINUTE, "api_request", "posts.create", {
    trace_id: "2c3d4e5f6a7b4c8d0e2f4a6b8c0d2e4f",
    source: "api_key",
    service: "api",
    http_method: "POST",
    http_status: 201,
    route: "/api/v1/posts",
    channel: FIXTURE_CHANNELS.facebook,
    api_key: FIXTURE_API_KEY,
    post_id: FIXTURE_RECORDS.postStill,
    duration_ms: 94,
    request_id: "req-api-02",
    summary: "Created a launch post for Facebook",
    details: { post_id: FIXTURE_RECORDS.postStill, target_count: 1, attachment_count: 1 },
  });
}

function deleteAssetApiEntry(now: number): ActivityLogEntry {
  return fixtureEntry(fixtureEntryId(11), now - 2 * HOUR, "api_request", "assets.delete", {
    trace_id: "3d4e5f6a7b8c4d9e1f3a5b7c9d1e3f5a",
    source: "web",
    service: "api",
    http_method: "DELETE",
    http_status: 204,
    route: "/api/v1/assets/{asset_id}",
    actor: FIXTURE_ACTOR,
    asset_id: FIXTURE_RECORDS.assetRejected,
    duration_ms: 71,
    request_id: "req-api-03",
    summary: "Deleted the rejected media asset",
    details: { asset_id: FIXTURE_RECORDS.assetRejected, reason: "inspection_rejected" },
  });
}

function rateLimitedPublishEntry(now: number): ActivityLogEntry {
  return fixtureEntry(fixtureEntryId(12), now - 4 * HOUR, "api_request", "posts.publish", {
    trace_id: "4e5f6a7b8c9d4e0f2a4b6c8d0e2f4a6b",
    status: "failed",
    source: "api_key",
    service: "api",
    http_method: "POST",
    http_status: 429,
    route: "/api/v1/posts/{post_id}/publish",
    brand_profile: FIXTURE_BRANDS.nights,
    channel: FIXTURE_CHANNELS.tiktok,
    api_key: FIXTURE_API_KEY,
    post_id: FIXTURE_RECORDS.postNights,
    duration_ms: 28,
    error_code: "rate_limited",
    error_message: "Too many requests. Wait a moment and try again.",
    retryable: true,
    summary: "Publishing request was rate limited",
    details: { retry_after_sec: 30, api_key_id: FIXTURE_API_KEY.id },
  });
}

function inboxMessageEntry(now: number): ActivityLogEntry {
  return fixtureEntry(fixtureEntryId(13), now - 8 * HOUR, "inbox", "inbox.message_received", {
    trace_id: "5f6a7b8c9d0e4f1a3b5c7d9e1f3a5b7c",
    source: "webhook",
    service: "api",
    channel: FIXTURE_CHANNELS.instagram,
    duration_ms: 84,
    summary: "Received 2 new Instagram conversations",
    details: { provider: "instagram", conversation_count: 2, cursor: "inbox-cursor-921" },
  });
}

export function createRecentEventEntries(now: number): ActivityLogEntry[] {
  return [
    runningUploadEntry(now),
    retryScheduledEntry(now),
    listPostsApiEntry(now),
    createPostApiEntry(now),
    deleteAssetApiEntry(now),
    rateLimitedPublishEntry(now),
    inboxMessageEntry(now),
  ];
}
