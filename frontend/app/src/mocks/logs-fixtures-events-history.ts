import type { ActivityLogEntry } from "@/types";
import {
  DAY,
  FIXTURE_ACTOR,
  FIXTURE_API_KEY,
  FIXTURE_CHANNELS,
  FIXTURE_RECORDS,
  fixtureEntry,
  fixtureEntryId,
  HOUR,
  iso,
} from "./logs-fixture-support";

function analyticsSyncEntry(now: number): ActivityLogEntry {
  return fixtureEntry(
    fixtureEntryId(14),
    now - 10 * HOUR,
    "analytics",
    "analytics.sync_completed",
    {
      trace_id: "6a7b8c9d0e1f4a2b4c6d8e0f2a4b6c8d",
      source: "automation",
      service: "automation",
      channel: FIXTURE_CHANNELS.youtube,
      duration_ms: 1_840,
      summary: "Synced analytics for 3 posts",
      details: { snapshots_written: 3, range_days: 1, provider_latency_ms: 1_210 },
    },
  );
}

function weeklyDigestEntry(now: number): ActivityLogEntry {
  return fixtureEntry(
    fixtureEntryId(15),
    now - DAY - 3 * HOUR,
    "notification",
    "notification.email_sent",
    {
      trace_id: "7b8c9d0e1f2a4b3c5d7e9f1a3b5c7d9e",
      source: "system",
      service: "workflow",
      duration_ms: 112,
      summary: "Sent the weekly performance digest",
      details: { recipients: 2, template: "weekly_digest" },
    },
  );
}

function facebookPublishFailureEntry(now: number): ActivityLogEntry {
  return fixtureEntry(
    fixtureEntryId(16),
    now - 2 * DAY - 2 * HOUR,
    "publishing",
    "distribution.publish",
    {
      trace_id: "8c9d0e1f2a3b4c4d6e8f0a2b4c6d8e0f",
      status: "failed",
      source: "automation",
      service: "provider",
      channel: FIXTURE_CHANNELS.facebook,
      post_id: FIXTURE_RECORDS.postAnnouncement,
      distribution_id: FIXTURE_RECORDS.distFacebook,
      duration_ms: 240,
      error_code: "provider_token_expired",
      error_message:
        "Facebook rejected the publish because the Channel authorization expired. Reconnect the Channel.",
      retryable: false,
      summary: "Facebook publish failed",
      details: {
        provider: "facebook",
        provider_status: 401,
        reconnect_required: true,
        post_id: FIXTURE_RECORDS.postAnnouncement,
      },
    },
  );
}

function mediaProcessedEntry(now: number): ActivityLogEntry {
  return fixtureEntry(fixtureEntryId(17), now - 3 * DAY - HOUR, "media", "asset.processed", {
    trace_id: "9d0e1f2a3b4c4d5e7f9a1b3c5d7e9f1a",
    source: "web",
    service: "state",
    asset_id: FIXTURE_RECORDS.assetClip,
    duration_ms: 2_150,
    summary: "Transcoded launch teaser video to 1080p",
    details: {
      mime_type: "video/mp4",
      width: 1080,
      height: 1920,
      duration_sec: 14.2,
      asset_id: FIXTURE_RECORDS.assetClip,
    },
  });
}

function failedApiEntry(
  index: number,
  occurredAtMs: number,
  action: string,
  overrides: Partial<ActivityLogEntry>,
): ActivityLogEntry {
  return fixtureEntry(fixtureEntryId(index), occurredAtMs, "api_request", action, {
    status: "failed",
    service: "api",
    ...overrides,
  });
}

function postNotFoundEntry(now: number): ActivityLogEntry {
  return failedApiEntry(18, now - 4 * DAY - 2 * HOUR, "posts.get", {
    trace_id: "0e1f2a3b4c5d4e6f8a0b2c4d6e8f0a1b",
    source: "api_key",
    http_method: "GET",
    http_status: 404,
    route: "/api/v1/posts/{post_id}",
    api_key: FIXTURE_API_KEY,
    duration_ms: 19,
    request_id: "req-api-04",
    error_code: "not_found",
    error_message: "The Post was not found in this workspace.",
    retryable: false,
    summary: "Post lookup failed",
    details: { requested_id: "48000000-0000-4000-8000-000000000999" },
  });
}

function uploadPartsFailureEntry(now: number): ActivityLogEntry {
  return failedApiEntry(19, now - 5 * DAY - 4 * HOUR, "assets.upload_part_urls.create", {
    trace_id: "1f2a3b4c5d6e4f7a9b1c3d5e7f9a1b3c",
    source: "web",
    http_method: "POST",
    http_status: 500,
    route: "/api/v1/asset-upload-sessions/{session_id}/parts",
    actor: FIXTURE_ACTOR,
    duration_ms: 612,
    request_id: "req-api-05",
    error_code: "dependency_unavailable",
    error_message: "Object storage was temporarily unavailable.",
    retryable: true,
    summary: "Could not create upload part URLs",
    details: { requested_parts: 3, storage: "r2" },
  });
}

function queueSkippedEntry(now: number): ActivityLogEntry {
  return fixtureEntry(fixtureEntryId(20), now - 26 * HOUR, "queue", "queue.slot_skipped", {
    trace_id: "2a3b4c5d6e7f4a8b0c2d4e6f8a0b2c4d",
    status: "skipped",
    source: "system",
    service: "automation",
    duration_ms: 12,
    summary: "Skipped a nonexistent DST slot for the Weekly Queue",
    details: {
      queue_id: "90000000-0000-4000-8000-000000000001",
      weekday: "SUNDAY",
      local_time: "02:30",
      reason: "dst_gap",
    },
  });
}

function queueAssignedEntry(now: number): ActivityLogEntry {
  return fixtureEntry(
    fixtureEntryId(21),
    now - 3 * HOUR - 20 * 60_000,
    "queue",
    "queue.slot_assigned",
    {
      trace_id: "3b4c5d6e7f8a4b9c1d3e5f7a9b1c3d5e",
      source: "system",
      service: "automation",
      channel: FIXTURE_CHANNELS.threads,
      post_id: FIXTURE_RECORDS.postCohort,
      duration_ms: 22,
      summary: "Assigned the next free Queue slot to a Post",
      details: {
        queue_id: "90000000-0000-4000-8000-000000000001",
        queue_name: "Weekly",
        assigned_at: iso(now - 3 * HOUR - 20 * 60_000),
      },
    },
  );
}

export function createHistoryEventEntries(now: number): ActivityLogEntry[] {
  return [
    analyticsSyncEntry(now),
    weeklyDigestEntry(now),
    facebookPublishFailureEntry(now),
    mediaProcessedEntry(now),
    postNotFoundEntry(now),
    uploadPartsFailureEntry(now),
    queueSkippedEntry(now),
    queueAssignedEntry(now),
  ];
}
