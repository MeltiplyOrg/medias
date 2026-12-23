import type { ActivityLogEntry } from "@/types";
import {
  FIXTURE_ACTOR,
  FIXTURE_CHANNELS,
  FIXTURE_RECORDS,
  fixtureEntry,
  LOGS_PREVIEW_ENTRY_IDS,
  LOGS_PREVIEW_TRACE_IDS,
  MINUTE,
} from "./logs-fixture-support";

function mediaUploadSessionEntry(base: number): ActivityLogEntry {
  return fixtureEntry(
    "00000000-0000-4000-8000-000000000004",
    base - 210,
    "api_request",
    "assets.upload_session.create",
    {
      trace_id: LOGS_PREVIEW_TRACE_IDS.mediaRejection,
      trace_span_count: 2,
      span_id: "span-media-api",
      source: "web",
      service: "api",
      http_method: "POST",
      http_status: 201,
      route: "/api/v1/asset-upload-sessions",
      channel: FIXTURE_CHANNELS.instagram,
      actor: FIXTURE_ACTOR,
      duration_ms: 61,
      request_id: "req-media-01",
      summary: "Started an upload session for a WebP image",
      details: { content_type: "image/webp", file_size: 412_000, asset_type: "image" },
    },
  );
}

function mediaRejectedEntry(base: number): ActivityLogEntry {
  return fixtureEntry(LOGS_PREVIEW_ENTRY_IDS.mediaRejected, base, "media", "asset.inspect", {
    trace_id: LOGS_PREVIEW_TRACE_IDS.mediaRejection,
    trace_span_count: 2,
    span_id: "span-media-inspect",
    parent_span_id: "span-media-api",
    status: "failed",
    source: "web",
    service: "api",
    http_method: "POST",
    http_status: 415,
    route: "/api/v1/asset-upload-sessions/{session_id}/complete",
    channel: FIXTURE_CHANNELS.instagram,
    actor: FIXTURE_ACTOR,
    asset_id: FIXTURE_RECORDS.assetRejected,
    duration_ms: 132,
    request_id: "req-media-02",
    error_code: "unsupported_media_type",
    error_message:
      "image/webp is not accepted for Instagram feed posts. Upload a JPEG or PNG instead.",
    retryable: false,
    summary: "Rejected media during inspection",
    details: {
      mime_type: "image/webp",
      detected_mime_type: "image/webp",
      field: "media[0]",
      accepted_types: ["image/jpeg", "image/png"],
      max_bytes: 8_388_608,
    },
  });
}

export function createMediaRejectionEntries(now: number): ActivityLogEntry[] {
  const base = now - 47 * MINUTE;
  return [mediaUploadSessionEntry(base), mediaRejectedEntry(base)];
}
