import { elapsedMilliseconds, type ActivityLogPlatform } from "@medias/observability";
import { type Effect, Predicate } from "effect";

import { activityPlatform, automationErrorFields, recordActivitySpan } from "./activity-logs";
import type { OutboxMessage } from "./messages";

export interface NotificationActivityState {
  brandProfileId: string | null;
  distributionId: string | null;
  kind: string | null;
  platform: ActivityLogPlatform | null;
  platformAccountId: string | null;
  postId: string | null;
  recipientCount: number | null;
}

export function initialNotificationActivityState(
  message: OutboxMessage,
): NotificationActivityState {
  const rawPlatform = message.payload.platform;
  const rawBrandProfileId = message.payload.brand_profile_id;
  const rawDistributionId = message.payload.distribution_id;
  return {
    brandProfileId: Predicate.isString(rawBrandProfileId) ? rawBrandProfileId : null,
    distributionId: Predicate.isString(rawDistributionId) ? rawDistributionId : null,
    kind: null,
    platform: Predicate.isString(rawPlatform) ? activityPlatform(rawPlatform) : null,
    platformAccountId: null,
    postId: null,
    recipientCount: null,
  };
}

function notificationDetails(state: NotificationActivityState) {
  return {
    ...(state.kind === null ? {} : { kind: state.kind }),
    ...(state.recipientCount === null ? {} : { recipient_count: state.recipientCount }),
  };
}

export function recordNotificationOutcome(input: {
  readonly message: OutboxMessage;
  readonly outcome: "processed" | "skipped";
  readonly startedAt: number;
  readonly state: NotificationActivityState;
}): Effect.Effect<void> {
  const { message, outcome, startedAt, state } = input;
  return recordActivitySpan({
    action: "notification.deliver",
    attempt: message.attempt ?? 1,
    brandProfileId: state.brandProfileId,
    category: "notification",
    details: notificationDetails(state),
    distributionId: state.distributionId,
    durationMs: elapsedMilliseconds(startedAt),
    orgId: message.organization_id,
    platform: state.platform,
    platformAccountId: state.platformAccountId,
    postId: state.postId,
    status: outcome === "skipped" ? "skipped" : "succeeded",
  });
}

export function recordNotificationFailure(input: {
  readonly cause: unknown;
  readonly message: OutboxMessage;
  readonly startedAt: number;
  readonly state: NotificationActivityState;
}): Effect.Effect<void> {
  const { cause, message, startedAt, state } = input;
  const fields = automationErrorFields(cause);
  return recordActivitySpan({
    action: "notification.deliver",
    attempt: message.attempt ?? 1,
    brandProfileId: state.brandProfileId,
    category: "notification",
    details: notificationDetails(state),
    distributionId: state.distributionId,
    durationMs: elapsedMilliseconds(startedAt),
    errorCode: fields.errorCode ?? "notification_delivery_failed",
    errorMessage: fields.errorMessage ?? "Notification delivery failed.",
    orgId: message.organization_id,
    platform: state.platform,
    platformAccountId: state.platformAccountId,
    postId: state.postId,
    retryable: fields.retryable,
    status: fields.retryable === true ? "retrying" : "failed",
  });
}
