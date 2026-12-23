import type { ActivityLogEntry } from "@/types";
import {
  DAY,
  FIXTURE_ACTOR,
  FIXTURE_API_KEY,
  FIXTURE_BRANDS,
  FIXTURE_CHANNELS,
  fixtureEntry,
  fixtureEntryId,
  HOUR,
  iso,
  LOGS_PREVIEW_ENTRY_IDS,
  LOGS_PREVIEW_TRACE_IDS,
} from "./logs-fixture-support";

function oauthConnectedEntry(now: number): ActivityLogEntry {
  return fixtureEntry(
    LOGS_PREVIEW_ENTRY_IDS.channelConnect,
    now - 3 * HOUR,
    "channel",
    "channel.oauth_connected",
    {
      trace_id: LOGS_PREVIEW_TRACE_IDS.channelConnect,
      source: "web",
      service: "api",
      http_method: "GET",
      http_status: 302,
      route: "/api/v1/platforms/oauth/callback",
      channel: FIXTURE_CHANNELS.threads,
      actor: FIXTURE_ACTOR,
      duration_ms: 412,
      request_id: "req-oauth-01",
      summary: "Connected @alpha.threads to Alpha Brand",
      details: {
        provider: "threads",
        scopes: ["threads_basic", "threads_content_publish"],
        token_expires_at: iso(now + 60 * DAY),
      },
    },
  );
}

function oauthFailedEntry(now: number): ActivityLogEntry {
  return fixtureEntry(fixtureEntryId(5), now - 5 * HOUR, "channel", "channel.oauth_failed", {
    trace_id: "8d3e5f7a9b1c2d4e6f8a0b2c4d6e8f1a",
    status: "failed",
    source: "web",
    service: "api",
    http_method: "GET",
    http_status: 400,
    route: "/api/v1/platforms/oauth/callback",
    brand_profile: FIXTURE_BRANDS.nights,
    channel: FIXTURE_CHANNELS.tiktok,
    actor: FIXTURE_ACTOR,
    duration_ms: 189,
    request_id: "req-oauth-02",
    error_code: "oauth_state_invalid",
    error_message:
      "The authorization response did not match the pending state. Start the connection again.",
    retryable: true,
    summary: "TikTok connection could not be completed",
    details: { provider: "tiktok", reason: "state_mismatch" },
  });
}

function memberInvitedAuditEntry(now: number): ActivityLogEntry {
  return fixtureEntry(
    LOGS_PREVIEW_ENTRY_IDS.audit,
    now - 7 * HOUR,
    "audit",
    "workspace.member_invited",
    {
      trace_id: LOGS_PREVIEW_TRACE_IDS.audit,
      source: "web",
      service: "api",
      http_method: "POST",
      http_status: 201,
      route: "/api/v1/workspaces/{workspaceId}/invitations",
      brand_profile: null,
      actor: FIXTURE_ACTOR,
      duration_ms: 58,
      request_id: "req-audit-01",
      summary: "Invited editor@medias.local as Editor",
      details: { email: "editor@medias.local", role: "editor", expires_in_hours: 72 },
    },
  );
}

function apiKeyIssuedAuditEntry(now: number): ActivityLogEntry {
  return fixtureEntry(fixtureEntryId(6), now - 6 * DAY - HOUR, "audit", "api_key.issued", {
    trace_id: "6a8c0e2f4b6d8f1a3c5e7a9b1d3f5a7c",
    source: "web",
    service: "api",
    http_method: "POST",
    http_status: 201,
    route: "/api/v1/api-keys",
    brand_profile: null,
    actor: FIXTURE_ACTOR,
    duration_ms: 66,
    summary: "Issued API key “Scheduled report”",
    details: {
      key_id: FIXTURE_API_KEY.id,
      permissions: ["content:read", "logs:read"],
      lifetime_days: 90,
    },
  });
}

export function createChannelAndAuditEntries(now: number): ActivityLogEntry[] {
  return [
    oauthConnectedEntry(now),
    oauthFailedEntry(now),
    memberInvitedAuditEntry(now),
    apiKeyIssuedAuditEntry(now),
  ];
}
