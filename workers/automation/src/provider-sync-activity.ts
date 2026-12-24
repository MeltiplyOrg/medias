import type { Platform } from "@medias/domain";
import { elapsedMilliseconds } from "@medias/observability";
import type { ProviderFailure } from "@medias/providers";
import type { Effect } from "effect";

import { activityPlatform, recordActivitySpan } from "./activity-logs";

export interface DistributionSyncSpanOutcome {
  readonly errorCode: string | null;
  readonly errorMessage: string | null;
  readonly itemCount: number | null;
  readonly retryable: boolean | null;
  readonly status: "failed" | "retrying" | "succeeded";
}

export function recordDistributionSyncSpan(input: {
  readonly outcome: DistributionSyncSpanOutcome;
  readonly platformAccountId: string | null;
  readonly postId: string;
  readonly row: {
    readonly brand_profile_id: string;
    readonly org_id: string;
    readonly platform: Platform;
  };
  readonly startedAt: number;
  readonly workload: "analytics" | "comments";
}): Effect.Effect<void> {
  const { outcome, row, startedAt, workload } = input;
  const analytics = workload === "analytics";
  return recordActivitySpan({
    action: analytics ? "analytics.sync" : "comment.sync",
    attempt: 1,
    brandProfileId: row.brand_profile_id,
    category: analytics ? "analytics" : "inbox",
    details: {
      item_count: outcome.itemCount,
      workload,
    },
    durationMs: elapsedMilliseconds(startedAt),
    errorCode: outcome.errorCode,
    errorMessage: outcome.errorMessage,
    orgId: row.org_id,
    platform: activityPlatform(row.platform),
    platformAccountId: input.platformAccountId,
    postId: input.postId,
    retryable: outcome.retryable,
    status: outcome.status,
  });
}

export interface TokenRefreshRecordRow {
  readonly brand_profile_id: string;
  readonly id: string;
  readonly org_id: string;
  readonly platform: Platform;
  readonly token_expires_at: Date | string;
}

export function recordTokenRefreshResult(input: {
  readonly failure: ProviderFailure | null;
  readonly now: Date;
  readonly row: TokenRefreshRecordRow;
  readonly startedAt: number;
  readonly superseded: boolean;
}): Effect.Effect<void> {
  const { failure, now, row, startedAt, superseded } = input;
  const authorizationLost =
    failure !== null &&
    (failure.classification === "auth" || new Date(row.token_expires_at) <= now);
  const status = superseded ? "skipped" : tokenRefreshStatus(failure, authorizationLost);
  return recordActivitySpan({
    action: "channel.token_refresh",
    attempt: 1,
    brandProfileId: row.brand_profile_id,
    category: "channel",
    durationMs: elapsedMilliseconds(startedAt),
    errorCode: failure?.code ?? null,
    errorMessage: failure?.message ?? null,
    orgId: row.org_id,
    platform: activityPlatform(row.platform),
    platformAccountId: row.id,
    retryable: failure?.retryable ?? null,
    status,
  });
}

function tokenRefreshStatus(
  failure: ProviderFailure | null,
  authorizationLost: boolean,
): "failed" | "retrying" | "succeeded" {
  if (failure === null) return "succeeded";
  return !authorizationLost && failure.retryable ? "retrying" : "failed";
}
