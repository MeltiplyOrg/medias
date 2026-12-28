import { describe, expect, it } from "vite-plus/test";

import { initialNotificationActivityState } from "../src/notification-activity";
import {
  isProviderSyncMessage,
  parseNotificationPayload,
  providerSyncMessage,
  sanitizeNotificationPayload,
  type OutboxMessage,
  type ProviderSyncMessage,
} from "../src/messages";

const distributionId = "00000000-0000-4000-8000-000000000301";
const brandProfileId = "00000000-0000-4000-8000-000000000111";
const accountId = "00000000-0000-4000-8000-000000000401";
const eventId = "00000000-0000-4000-8000-000000000101";
const targetId = "00000000-0000-4000-8000-000000000501";
const orgId = "00000000-0000-4000-8000-000000000001";
const requestId = "request-message-correlation-1";
const traceparent = "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01";

function outboxMessage(payload: OutboxMessage["payload"]): OutboxMessage {
  return {
    aggregate_id: accountId,
    attempt: 1,
    event_id: eventId,
    organization_id: orgId,
    payload,
    request_id: requestId,
    traceparent,
    topic: "notification.delivery.requested",
    type: "outbox.event",
    version: 1,
  };
}

describe("provider sync message correlation", () => {
  it("carries source request_id and traceparent when provided", () => {
    const message = providerSyncMessage("analytics", targetId, eventId, {
      requestId,
      traceparent,
    });
    expect(message).toEqual({
      event_id: eventId,
      request_id: requestId,
      target_id: targetId,
      traceparent,
      type: "provider.sync",
      version: 1,
      workload: "analytics",
    });
    expect(isProviderSyncMessage(message)).toBe(true);
  });

  it("leaves correlation fields absent for scheduled sweeps without an origin", () => {
    const message = providerSyncMessage("token_refresh", targetId, eventId);
    expect(message).not.toHaveProperty("request_id");
    expect(message).not.toHaveProperty("traceparent");
    expect(isProviderSyncMessage(message)).toBe(true);
  });

  it("rejects malformed correlation fields", () => {
    const valid = providerSyncMessage("comments", targetId, eventId, { requestId, traceparent });
    expect(isProviderSyncMessage({ ...valid, request_id: 5 })).toBe(false);
    expect(isProviderSyncMessage({ ...valid, traceparent: 5 })).toBe(false);
    expect(isProviderSyncMessage({ ...valid, traceparent: null })).toBe(true);
    expect(isProviderSyncMessage({ ...valid, request_id: null })).toBe(true);
  });
});

describe("notification payload correlation and identifiers", () => {
  it("preserves brand_profile_id, distribution_id, request_id, and traceparent", () => {
    const sanitized = sanitizeNotificationPayload({
      aggregate_id: accountId,
      brand_profile_id: brandProfileId,
      channel_name: "Activity Channel",
      connection_status: "reconnect_required",
      delivery_key: "channel_disconnected:key",
      distribution_id: distributionId,
      kind: "channel_disconnected",
      platform: "youtube",
      request_id: requestId,
      traceparent,
      version: 1,
    });
    expect(sanitized).toEqual({
      aggregate_id: accountId,
      brand_profile_id: brandProfileId,
      channel_name: "Activity Channel",
      connection_status: "reconnect_required",
      delivery_key: "channel_disconnected:key",
      distribution_id: distributionId,
      kind: "channel_disconnected",
      platform: "youtube",
      request_id: requestId,
      traceparent,
      version: 1,
    });
    expect(parseNotificationPayload(sanitized)).toEqual(sanitized);
  });

  it("seeds notification activity state from stored identifiers for channel disconnects", () => {
    const message = outboxMessage({
      aggregate_id: accountId,
      brand_profile_id: brandProfileId,
      delivery_key: "channel_disconnected:key",
      kind: "channel_disconnected",
      platform: "youtube",
      request_id: requestId,
      traceparent,
      version: 1,
    });
    expect(initialNotificationActivityState(message)).toEqual({
      brandProfileId,
      distributionId: null,
      kind: null,
      platform: "youtube",
      platformAccountId: null,
      postId: null,
      recipientCount: null,
    });
  });

  it("seeds notification activity state with distribution_id for publication failures", () => {
    const message = outboxMessage({
      aggregate_id: distributionId,
      delivery_key: "publication_failed:key",
      distribution_id: distributionId,
      kind: "publication_failed",
      platform: "youtube",
      post_id: targetId,
      version: 1,
    });
    const state = initialNotificationActivityState(message);
    expect(state.distributionId).toBe(distributionId);
    expect(state.brandProfileId).toBeNull();
    expect(state.platform).toBe("youtube");
    expect(state.kind).toBeNull();
  });
});

describe("provider sync message validation", () => {
  it("accepts valid typed messages with optional correlation", () => {
    const message: ProviderSyncMessage = {
      event_id: eventId,
      target_id: targetId,
      type: "provider.sync",
      version: 1,
      workload: "analytics",
    };
    expect(isProviderSyncMessage(message)).toBe(true);
  });
});
