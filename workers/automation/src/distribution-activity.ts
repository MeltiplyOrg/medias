import {
  elapsedMilliseconds,
  type ActivityLogDetails,
  type ActivityLogPlatform,
} from "@medias/observability";
import type { ProviderRetryPolicy } from "@medias/providers";
import type { Effect } from "effect";

import { recordActivitySpan } from "./activity-logs";
import type { DistributionPublishExecution } from "./distribution-provider";
import { providerPollIntervalSeconds } from "./due-work";
import { nextDelaySeconds } from "./retry-policy";

type DistributionSpanStatus =
  | "cancelled"
  | "failed"
  | "pending"
  | "retrying"
  | "skipped"
  | "succeeded";

export interface DistributionSpanOutcome {
  readonly details?: ActivityLogDetails;
  readonly errorCode?: string | null;
  readonly errorMessage?: string | null;
  readonly retryable?: boolean | null;
  readonly status: DistributionSpanStatus;
}

export interface DistributionSpanBase {
  readonly attempt: number;
  readonly brandProfileId: string;
  readonly distributionId: string;
  readonly orgId: string;
  readonly platform: ActivityLogPlatform | null;
  readonly platformAccountId: string | null;
  readonly postId: string;
  readonly startedAt: number;
}

function publishStatus(status: string, retryDelay: number | null): DistributionSpanStatus {
  switch (status) {
    case "published":
    case "delivered":
      return "succeeded";
    case "failed":
      return retryDelay === null ? "failed" : "retrying";
    case "awaiting_provider":
      return "pending";
    default:
      return "retrying";
  }
}

interface PublishSpanInput {
  readonly code: string | null;
  readonly errorClass: string | null;
  readonly mediaCount: number;
  readonly message: string | null;
  readonly providerOperationId: string | null;
  readonly providerPostId: string | null;
  readonly publishMode: string;
  readonly retryDelay: number | null;
  readonly retryable: boolean | null;
  readonly status: string;
}

function publishSpanOutcome(input: PublishSpanInput): DistributionSpanOutcome {
  return {
    status: publishStatus(input.status, input.retryDelay),
    errorCode: input.code,
    errorMessage: input.message,
    retryable: input.retryable,
    details: {
      error_class: input.errorClass,
      media_count: input.mediaCount,
      provider_operation_id: input.providerOperationId,
      provider_post_id: input.providerPostId,
      publish_mode: input.publishMode,
    },
  };
}

export function boundedDistributionDelaySeconds(
  policy: ProviderRetryPolicy,
  completedAttempts: number,
  random: () => number,
  retryAfter = 0,
): number | null {
  return nextDelaySeconds(
    {
      attemptBase: 1,
      baseSeconds: policy.baseDelaySeconds,
      clampBeforeJitter: true,
      jitter: "quarter",
      maxAttempts: policy.maxAttempts,
      maxSeconds: policy.maxDelaySeconds,
    },
    completedAttempts,
    { random, retryAfterSeconds: retryAfter },
  );
}

interface PublishOutcomePlanInput extends Omit<PublishSpanInput, "retryDelay"> {
  readonly attemptCount: number;
  readonly failure?: {
    readonly retryAfterSeconds?: number;
    readonly retryable: boolean;
  };
  readonly outcome: "confirmed_failure" | "confirmed_success" | "unknown";
  readonly random: () => number;
  readonly retryPolicy?: ProviderRetryPolicy;
}

interface PublishOutcomePlan {
  readonly nextAttemptDelay: number | null;
  readonly summary: DistributionSpanOutcome;
}

function publishOutcomePlan(input: PublishOutcomePlanInput): PublishOutcomePlan {
  const retryDelay =
    input.outcome === "confirmed_failure" && input.failure?.retryable && input.retryPolicy
      ? boundedDistributionDelaySeconds(
          input.retryPolicy,
          input.attemptCount,
          input.random,
          input.failure.retryAfterSeconds ?? 0,
        )
      : null;
  const reconciliationDelay =
    input.status === "needs_reconciliation" && input.retryPolicy
      ? boundedDistributionDelaySeconds(input.retryPolicy, 0, input.random)
      : null;
  const nextAttemptDelay =
    retryDelay ??
    (input.status === "awaiting_provider"
      ? providerPollIntervalSeconds
      : input.status === "needs_reconciliation"
        ? (reconciliationDelay ?? providerPollIntervalSeconds)
        : null);
  return {
    nextAttemptDelay,
    summary: publishSpanOutcome({ ...input, retryDelay }),
  };
}

interface CancelFailure {
  readonly classification: string;
  readonly code: string;
  readonly message: string;
  readonly retryable: boolean;
}

export interface CancelSpanInput {
  readonly confirmed: boolean;
  readonly failure: CancelFailure | null;
  readonly outcome: "confirmed_failure" | "confirmed_success" | "unknown";
  readonly providerOperationId: string | null;
  readonly providerPostId: string | null;
}

export function cancelSpanOutcome(input: CancelSpanInput): DistributionSpanOutcome {
  const failed = input.outcome === "confirmed_failure" && input.failure?.retryable === false;
  const status: DistributionSpanStatus = input.confirmed
    ? "cancelled"
    : failed
      ? "failed"
      : "retrying";
  return {
    status,
    errorCode: input.failure?.code ?? null,
    errorMessage: input.failure?.message ?? null,
    retryable: input.failure?.retryable ?? (input.outcome === "unknown" ? false : null),
    details: {
      error_class:
        input.failure?.classification ?? (input.outcome === "unknown" ? "ambiguous" : null),
      provider_operation_id: input.providerOperationId,
      provider_post_id: input.providerPostId,
    },
  };
}

export interface ReconciliationSpanInput {
  readonly code: string | null;
  readonly errorClass: string | null;
  readonly message: string | null;
  readonly providerOperationId: string | null;
  readonly providerPostId: string | null;
  readonly providerStillProcessing: boolean;
  readonly retryable: boolean | null;
  readonly status: string;
}

function reconciliationStatus(status: string): DistributionSpanStatus {
  switch (status) {
    case "published":
    case "delivered":
      return "succeeded";
    case "failed":
      return "failed";
    case "awaiting_provider":
      return "pending";
    default:
      return "retrying";
  }
}

export function reconciliationSpanOutcome(input: ReconciliationSpanInput): DistributionSpanOutcome {
  return {
    status: reconciliationStatus(input.status),
    errorCode: input.code,
    errorMessage: input.message,
    retryable: input.retryable,
    details: {
      error_class: input.errorClass,
      provider_operation_id: input.providerOperationId,
      provider_post_id: input.providerPostId,
      provider_still_processing: input.providerStillProcessing,
    },
  };
}

export function recordDistributionActivity(input: {
  readonly action: string;
  readonly base: DistributionSpanBase;
  readonly summary: DistributionSpanOutcome;
}): Effect.Effect<void> {
  const { action, base, summary } = input;
  return recordActivitySpan({
    action,
    attempt: base.attempt,
    brandProfileId: base.brandProfileId,
    category: "publishing",
    details: summary.details,
    distributionId: base.distributionId,
    durationMs: elapsedMilliseconds(base.startedAt),
    errorCode: summary.errorCode ?? null,
    errorMessage: summary.errorMessage ?? null,
    orgId: base.orgId,
    platform: base.platform,
    platformAccountId: base.platformAccountId,
    postId: base.postId,
    retryable: summary.retryable ?? null,
    status: summary.status,
  });
}

export interface PublishOutcomeState {
  readonly code: string | null;
  readonly errorClass: string | null;
  readonly message: string | null;
  readonly retryable: boolean | null;
  readonly status: string;
}

export function publishResultPlan(input: {
  readonly attemptCount: number;
  readonly execution: DistributionPublishExecution;
  readonly mediaCount: number;
  readonly random: () => number;
  readonly state: PublishOutcomeState;
}) {
  const { execution, state } = input;
  const result = execution.result;
  const success = result.outcome === "confirmed_success";
  const providerOperationId = result.providerOperationId ?? null;
  const providerPostId = success ? (result.providerPostId ?? null) : null;
  const providerUrl = success ? (result.providerUrl ?? null) : null;
  const { nextAttemptDelay, summary } = publishOutcomePlan({
    attemptCount: input.attemptCount,
    code: state.code,
    errorClass: state.errorClass,
    failure: result.outcome === "confirmed_failure" ? result.failure : undefined,
    mediaCount: input.mediaCount,
    message: state.message,
    outcome: result.outcome,
    providerOperationId,
    providerPostId,
    publishMode: success ? (result.delivery ?? "sync") : "sync",
    random: input.random,
    retryPolicy: execution.retryPolicy,
    retryable: state.retryable,
    status: state.status,
  });
  return { nextAttemptDelay, providerOperationId, providerPostId, providerUrl, summary };
}

export function publishRateLimitBudget(
  execution: DistributionPublishExecution,
): { percentUsed: number | null; remaining: number | null; resetsInSeconds: number | null } | null {
  const result = execution.result;
  if (result.metadata?.rateLimitBudget) return result.metadata.rateLimitBudget;
  if (result.outcome === "confirmed_failure" && result.failure.classification === "rate_limit") {
    return {
      percentUsed: 100,
      remaining: 0,
      resetsInSeconds: result.failure.retryAfterSeconds ?? null,
    };
  }
  return null;
}
