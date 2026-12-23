import { Effect, Predicate } from "effect";
import { claimJobLease, finishJobLease } from "./job-lease";
import {
  cachedProviderRegistryFromEnvironment,
  type ProviderOperationResult,
  type ProviderPublishOptions,
  type ProviderRegistry,
  type ProviderService,
} from "@medias/providers";
import {
  entitlementPublishBlock,
  isPlatform,
  rateLimitBudgetFreshSeconds,
  type DatabaseError,
  type Platform,
  type PlatformCapability,
} from "@medias/domain";
import type { EffectTransactionClient } from "@medias/database";
import { correlateNotificationOutboxEffect } from "@medias/database/notification-outbox";
import { loadWorkspaceEntitlementOrDefault } from "@medias/database/entitlements";
import { executeTypedQuery } from "@medias/database/typed-sql";
import { elapsedMilliseconds, errorDiagnostic, log } from "@medias/observability";
import {
  isProviderFailureClass,
  recordPublicationUsage,
  reportingConfiguration,
  type ReportingService,
} from "@medias/reporting";

import { withSystemTransactionEffect } from "./database";
import { activityPlatform, outboxActivityCorrelation, withActivityLogScope } from "./activity-logs";
import {
  boundedDistributionDelaySeconds,
  cancelSpanOutcome,
  publishRateLimitBudget,
  publishResultPlan,
  reconciliationSpanOutcome,
  recordDistributionActivity,
  type DistributionSpanBase,
  type DistributionSpanOutcome,
} from "./distribution-activity";
import { withDistributionOutcomeSpan } from "./trace";
import {
  claimDueOutboxWork,
  distributionProcessingGraceSeconds,
  maximumDelayedDeliverySeconds,
  maximumProviderPollAttempts,
  maximumReconciliationAttempts,
  overdueRecoveryGraceSeconds,
  providerPollIntervalSeconds,
} from "./due-work";
import { recordDiagnostic } from "./diagnostic-reporting";
import {
  classifyJobError,
  QueuePublisher,
  RetryableJobError,
  type AutomationJobError,
} from "./effect/index";
import {
  candidateConstraint,
  executeProviderCancelEffect,
  executeProviderLookupEffect,
  executeProviderPublishEffect,
  type DistributionLookupExecution,
  type DistributionProviderDependencies,
  type DistributionPublishExecution,
  type PublicationMediaEntry,
} from "./distribution-provider";
import {
  failBlockedDistribution,
  failUnavailableDistributionMedia,
  insertProviderOperationIntent,
  latestPublicationSnapshot,
  insertProviderOperationMedia,
  lockDistributionForAttempt,
  markDistributionAttempt,
  markDistributionOutcomeAmbiguous,
  markProviderOperationIntentAmbiguous,
  parkDistributionForRateLimit,
  updateProviderOperationOutcome,
  type DistributionClaimRow,
  type DistributionMediaCandidate,
  type DistributionMediaEntry,
} from "./distribution-sql";
import {
  markCancelProviderOperationUnavailable,
  updateCancelDistributionOutcome,
  updatePublishDistributionOutcome,
  updateReconciliationDistributionOutcome,
  type DistributionOutcomeWriteRow,
} from "./distribution-outcome-sql";
import { entitlementsEnforced, recurringCommentsEnabled, type AutomationEnv } from "./env";
import { createProviderMediaResolver, providerMediaRetrievalLeaseSeconds } from "./provider-media";
import {
  armDistributionReconcile,
  armOutboxCommand,
  outboxDedupeKey,
  propagatedTraceparent,
} from "./outbox-commands";
import {
  decryptStoredToken,
  encryptRotatedTokens,
  nextTokenRefreshAt,
  persistRotatedPlatformTokens,
} from "./provider-credentials";
import {
  isOutboxMessage,
  providerSyncMessage,
  type MessageCorrelation,
  type OutboxMessage,
} from "./messages";

type DistributionMessage = OutboxMessage;

type DistributionRow = Omit<DistributionClaimRow, "platform" | "provider_options"> & {
  platform: Platform;
  provider_options: ProviderPublishOptions | null;
};

type DistributionPreparation =
  | { outcome: "deferred" }
  | { outcome: "ready"; row: DistributionRow; snapshot: PublicationSnapshot }
  | { outcome: "rate_limited"; resetInSeconds: number; row: DistributionRow }
  | { outcome: "skipped" };

export interface DistributionProcessingDependencies {
  decryptToken?: DistributionProviderDependencies["decryptToken"];
  mediaFor?: DistributionProviderDependencies["mediaFor"];
  now?: () => Date;
  persistRefreshedTokens?: DistributionProviderDependencies["persistRefreshedTokens"];
  providerRegistry?: ProviderRegistry;
  random?: () => number;
  transaction?: typeof withSystemTransactionEffect;
}

const leaseSeconds = distributionProcessingGraceSeconds;

function eventKey(message: DistributionMessage): string {
  return `outbox:${message.event_id}`;
}

type DistributionOperation = "cancel" | "publish" | "reconcile";

function operation(message: DistributionMessage): DistributionOperation | undefined {
  switch (message.topic) {
    case "distribution.cancel.requested":
      return "cancel";
    case "distribution.publish.requested":
      return "publish";
    case "distribution.reconcile.requested":
      return "reconcile";
    default:
      return undefined;
  }
}

function idempotencyKey(message: DistributionMessage): string {
  return `queue:${message.event_id}`;
}

const rateLimitRemainingThreshold = 5;
const rateLimitPercentThreshold = 90;
const rateLimitMaxParkSeconds = 3_600;
const rateLimitUnknownResetParkSeconds = 60;

function rateLimitParkSeconds(
  client: EffectTransactionClient,
  platform: string,
  accountId: string,
  now: Date,
): Effect.Effect<number | null, DatabaseError> {
  return Effect.gen(function* () {
    const result = yield* client.query<{
      percent_used: number | null;
      remaining: number | null;
      resets_at: Date | string | null;
    }>(
      `SELECT remaining, percent_used, resets_at
       FROM rate_limit_budgets
      WHERE platform = $1 AND account_id = $2
        AND updated_at > now() - ($3 * INTERVAL '1 second')`,
      [platform, accountId, rateLimitBudgetFreshSeconds],
    );
    const budget = result.rows[0];
    if (!budget) return null;
    if (!(
      (budget.remaining !== null && budget.remaining < rateLimitRemainingThreshold) ||
      (budget.percent_used !== null && budget.percent_used >= rateLimitPercentThreshold)
    )) {
      return null;
    }
    const resetsAt = budget.resets_at === null ? Number.NaN : new Date(budget.resets_at).getTime();
    if (!Number.isFinite(resetsAt)) return rateLimitUnknownResetParkSeconds;
    return Math.max(
      1,
      Math.min(rateLimitMaxParkSeconds, Math.ceil((resetsAt - now.getTime()) / 1_000)),
    );
  });
}

function recordRateLimitBudget(
  client: EffectTransactionClient,
  platform: string,
  accountId: string,
  budget: {
    percentUsed: number | null;
    remaining: number | null;
    resetsInSeconds: number | null;
  },
): Effect.Effect<void, DatabaseError> {
  return client
    .query(
      `INSERT INTO rate_limit_budgets
       (platform, account_id, remaining, percent_used, resets_at, updated_at)
     VALUES ($1, $2, $3, $4,
             CASE WHEN $5::integer IS NULL THEN NULL
                  ELSE now() + ($5 * INTERVAL '1 second') END,
             now())
     ON CONFLICT (platform, account_id) DO UPDATE
       SET remaining = EXCLUDED.remaining,
           percent_used = EXCLUDED.percent_used,
           resets_at = EXCLUDED.resets_at,
           updated_at = now()`,
      [platform, accountId, budget.remaining, budget.percentUsed, budget.resetsInSeconds],
    )
    .pipe(Effect.asVoid);
}

function candidateDeliversTo(
  capability: PlatformCapability,
  candidate: DistributionMediaCandidate,
): boolean {
  return (
    candidateConstraint(capability, {
      contentType: candidate.content_type,
      fileSize: candidate.file_size ?? 0,
      ...(candidate.duration_sec === null ? {} : { durationSeconds: candidate.duration_sec }),
      ...(candidate.height === null ? {} : { height: candidate.height }),
      ...(candidate.width === null ? {} : { width: candidate.width }),
    }) === undefined
  );
}

function frozenCandidate(
  entry: DistributionMediaEntry,
  capability: PlatformCapability | null,
): DistributionMediaCandidate | null {
  if (!capability) return null;
  return entry.candidates.find((candidate) => candidateDeliversTo(capability, candidate)) ?? null;
}

interface FrozenMediaItem {
  asset_id: string;
  asset_type: "image" | "video";
  content_type: string | null;
  duration_sec: number | null;
  etag: string | null;
  file_size: number | null;
  height: number | null;
  object_id: string | null;
  object_key: string | null;
  position: number;
  rendition_id: string | null;
  width: number | null;
}

interface PublicationSnapshot {
  content: {
    hashtags: string[];
    provider_options?: ProviderPublishOptions;
    signature?: string | null;
    text: string;
    title: string;
  };
  media: FrozenMediaItem[];
  post_id: string;
  version: 1;
}

function publicationSnapshot(
  row: DistributionRow,
  capability: PlatformCapability | null,
): PublicationSnapshot {
  return {
    version: 1,
    post_id: row.post_id,
    content: {
      title: row.title_override ?? row.post_title,
      text: row.description_override ?? row.post_default_text,
      signature: row.signature_text ?? null,
      hashtags: row.hashtags ?? [],
      ...(row.provider_options ? { provider_options: row.provider_options } : {}),
    },
    media: row.media.map((entry) => {
      const candidate = frozenCandidate(entry, capability);
      return {
        position: entry.position,
        asset_id: entry.asset_id,
        asset_type: entry.asset_type,
        rendition_id: candidate?.rendition_id ?? null,
        object_id: candidate?.object_id ?? null,
        object_key: candidate?.object_key ?? null,
        content_type: candidate?.content_type ?? entry.content_type,
        file_size: candidate?.file_size ?? entry.file_size,
        etag: candidate?.etag ?? null,
        width: candidate?.width ?? entry.width,
        height: candidate?.height ?? entry.height,
        duration_sec: candidate?.duration_sec ?? entry.duration_sec,
      };
    }),
  };
}

function frozenMediaEntries(snapshot: PublicationSnapshot): PublicationMediaEntry[] {
  return snapshot.media.map((item) => ({
    position: item.position,
    assetId: item.asset_id,
    assetType: item.asset_type,
    candidates:
      item.object_key === null || item.object_id === null || item.file_size === null
        ? []
        : [
            {
              contentType: item.content_type,
              fileSize: item.file_size,
              objectId: item.object_id,
              objectKey: item.object_key,
              ...(item.duration_sec === null ? {} : { durationSeconds: item.duration_sec }),
              ...(item.etag === null ? {} : { etag: item.etag }),
              ...(item.height === null ? {} : { height: item.height }),
              ...(item.width === null ? {} : { width: item.width }),
            },
          ],
  }));
}

function frozenSnapshotFor(
  client: EffectTransactionClient,
  distributionId: string,
): Effect.Effect<PublicationSnapshot, DatabaseError> {
  return executeTypedQuery(
    client,
    latestPublicationSnapshot<PublicationSnapshot>(distributionId),
  ).pipe(
    Effect.map(
      (rows) =>
        rows[0]?.publication_snapshot ?? {
          version: 1,
          post_id: "",
          content: { title: "", text: "", hashtags: [] },
          media: [],
        },
    ),
  );
}

function distributionRow(row: DistributionClaimRow): DistributionRow {
  if (!isPlatform(row.platform)) {
    throw new TypeError(`Unsupported distribution platform in durable row: ${row.platform}`);
  }
  if (
    row.provider_options != null &&
    (!Predicate.isObject(row.provider_options) || Array.isArray(row.provider_options))
  ) {
    throw new TypeError("Distribution provider options must be a JSON object.");
  }
  // SAFETY: the database CHECK constrains this payload to an object, and the
  // object is validated semantically again before a provider publish call.
  const providerOptions = (row.provider_options ?? null) as ProviderPublishOptions | null;
  return { ...row, platform: row.platform, provider_options: providerOptions };
}

function prepare(
  env: AutomationEnv,
  message: DistributionMessage,
  operationType: DistributionOperation,
  transaction: typeof withSystemTransactionEffect,
  now: Date,
  capabilityFor: (platform: Platform) => PlatformCapability | null,
): Effect.Effect<DistributionPreparation, DatabaseError> {
  return transaction(env, (client) =>
    Effect.gen(function* () {
      const lease = yield* claimJobLease(client, {
        aggregateId: message.aggregate_id,
        aggregateType: "distribution",
        eventKey: eventKey(message),
        jobType: message.topic,
        leaseSeconds,
        orgId: message.organization_id,
      });
      if (lease === "processing") return { outcome: "deferred" };
      if (lease === "settled") return { outcome: "skipped" };
      const lockedRows = yield* executeTypedQuery(
        client,
        lockDistributionForAttempt(message.aggregate_id, message.organization_id),
      );
      const locked = lockedRows[0];
      const distribution = locked ? distributionRow(locked) : undefined;
      const dueScheduledPublish =
        distribution !== undefined &&
        distribution.status === "scheduled" &&
        distribution.scheduled_at !== null &&
        new Date(distribution.scheduled_at).getTime() <= now.getTime();
      if (
        !distribution ||
        (operationType === "publish" && distribution.status !== "queued" && !dueScheduledPublish) ||
        (operationType === "cancel" && distribution.status !== "cancel_requested") ||
        (operationType === "reconcile" &&
          distribution.status !== "awaiting_provider" &&
          distribution.status !== "needs_reconciliation")
      ) {
        yield* finishJobLease(client, eventKey(message), "skipped");
        return { outcome: "skipped" };
      }
      if (operationType === "publish" && entitlementsEnforced(env)) {
        const record = yield* loadWorkspaceEntitlementOrDefault(client, distribution.org_id);
        const block = entitlementPublishBlock(record);
        if (block) {
          yield* executeTypedQuery(
            client,
            failBlockedDistribution(
              distribution.id,
              block,
              block === "workspace_suspended"
                ? "This workspace is suspended."
                : "Publishing is frozen for this workspace.",
            ),
          );
          yield* finishJobLease(client, eventKey(message), "succeeded");
          return { outcome: "skipped" };
        }
      }
      const parkSeconds =
        operationType === "publish" && distribution.platform_user_id !== null
          ? yield* rateLimitParkSeconds(
              client,
              distribution.platform,
              distribution.platform_user_id,
              now,
            )
          : null;
      if (parkSeconds !== null) {
        yield* executeTypedQuery(
          client,
          parkDistributionForRateLimit(distribution.id, parkSeconds),
        );
        yield* armOutboxCommand(client, {
          aggregateId: distribution.id,
          aggregateType: "distribution",
          dedupeKey: outboxDedupeKey.distributionRateLimitPark(distribution.id, message.event_id),
          onConflict: "nothing",
          orgId: distribution.org_id,
          payload: { distribution_id: distribution.id, version: 1 },
          requestId: message.request_id ?? message.event_id,
          topic: "distribution.publish.requested",
          traceparent: message.traceparent,
        });
        yield* finishJobLease(client, eventKey(message), "skipped");
        return {
          outcome: "rate_limited",
          resetInSeconds: parkSeconds,
          row: distribution,
        };
      }
      const selectedAttachmentIds = distribution.attachment_ids;
      const attachedAssetIds = new Set(distribution.media.map((entry) => entry.asset_id));
      if (
        operationType === "publish" &&
        selectedAttachmentIds !== null &&
        selectedAttachmentIds.some((assetId) => !attachedAssetIds.has(assetId))
      ) {
        yield* executeTypedQuery(client, failUnavailableDistributionMedia(distribution.id));
        yield* finishJobLease(client, eventKey(message), "succeeded");
        return { outcome: "skipped" };
      }
      const snapshot =
        operationType === "publish"
          ? publicationSnapshot(distribution, capabilityFor(distribution.platform))
          : yield* frozenSnapshotFor(client, distribution.id);
      const frozenAssetIds = snapshot.media
        .map((item) => (Predicate.isObject(item) && "asset_id" in item ? item.asset_id : null))
        .filter(Predicate.isString);
      const intentRows = yield* executeTypedQuery(
        client,
        insertProviderOperationIntent({
          distributionId: distribution.id,
          frozenAssetIds,
          idempotencyKey: idempotencyKey(message),
          mediaHoldSeconds: providerMediaRetrievalLeaseSeconds,
          operation: operationType,
          organizationId: distribution.org_id,
          snapshot,
        }),
      );
      const intentRow = intentRows[0];
      if (intentRow) {
        const rows = snapshot.media.flatMap((item) =>
          item.object_key === null
            ? []
            : [
                {
                  asset_id: item.asset_id,
                  brand_profile_id: distribution.brand_profile_id,
                  distribution_id: distribution.id,
                  object_id: item.object_id,
                  object_key: item.object_key,
                  operation_id: intentRow.id,
                  org_id: distribution.org_id,
                  position: item.position,
                  rendition_id: item.rendition_id,
                },
              ],
        );
        if (rows.length > 0) {
          yield* executeTypedQuery(client, insertProviderOperationMedia(rows));
        }
      }
      if (!intentRow) {
        yield* executeTypedQuery(
          client,
          markProviderOperationIntentAmbiguous({
            distributionId: distribution.id,
            idempotencyKey: idempotencyKey(message),
            operation: operationType,
          }),
        );
        yield* executeTypedQuery(client, markDistributionOutcomeAmbiguous(distribution.id));
        yield* armDistributionReconcile(client, {
          completedAttempts: distribution.reconciliation_attempt_count,
          distributionId: distribution.id,
          orgId: distribution.org_id,
          requestId: message.request_id ?? message.event_id,
          traceparent: message.traceparent,
        });
        yield* finishJobLease(client, eventKey(message), "succeeded");
        return { outcome: "skipped" };
      }
      yield* executeTypedQuery(client, markDistributionAttempt(distribution.id, operationType));
      return { outcome: "ready", row: distribution, snapshot };
    }),
  );
}

type ProviderOutcomeState = {
  code: string | null;
  errorClass: string | null;
  message: string | null;
  operationStatus: "failed" | "needs_reconciliation" | "started" | "succeeded";
  retryable: boolean | null;
  status: "awaiting_provider" | "delivered" | "failed" | "needs_reconciliation" | "published";
};

function failureState(result: ProviderOperationResult): ProviderOutcomeState {
  if (result.outcome === "unknown") {
    return {
      code: result.failure.code,
      errorClass: "ambiguous",
      message: result.failure.message,
      operationStatus: "needs_reconciliation",
      retryable: false,
      status: "needs_reconciliation",
    };
  }
  if (result.outcome === "confirmed_failure") {
    return {
      code: result.failure.code,
      errorClass: result.failure.classification,
      message: result.failure.message,
      operationStatus: "failed",
      retryable: result.failure.retryable,
      status: "failed",
    };
  }
  if (result.delivery) {
    return {
      code: null,
      errorClass: null,
      message: null,
      operationStatus: "succeeded",
      retryable: null,
      status: "delivered",
    };
  }
  if (!result.providerPostId) {
    return {
      code: null,
      errorClass: null,
      message: null,
      operationStatus: "started",
      retryable: null,
      status: "awaiting_provider",
    };
  }
  return {
    code: null,
    errorClass: null,
    message: null,
    operationStatus: "succeeded",
    retryable: null,
    status: "published",
  };
}

function boundedDelaySeconds(
  policy: NonNullable<DistributionPublishExecution["retryPolicy"]>,
  completedAttempts: number,
  random: () => number,
  retryAfter = 0,
): number | null {
  return boundedDistributionDelaySeconds(policy, completedAttempts, random, retryAfter);
}

function engagementTriggerEffect(
  env: AutomationEnv,
  queue: "analytics" | "comments" | undefined,
  workload: "analytics" | "comments",
  distributionId: string,
  eventId: string | null | undefined,
  correlation: MessageCorrelation = {},
): Effect.Effect<void, never, QueuePublisher> {
  if (!eventId || !queue) return Effect.void;
  const propagated = propagatedTraceparent(correlation.traceparent);
  return Effect.flatMap(QueuePublisher, (publisher) =>
    publisher.sendBatch(queue, [
      {
        body: providerSyncMessage(workload, distributionId, eventId, {
          requestId: correlation.requestId,
          traceparent: propagated,
        }),
      },
    ]),
  ).pipe(
    Effect.catch((cause) =>
      Effect.sync(() =>
        log(
          "warn",
          {
            environment: env.ENVIRONMENT,
            job_id: eventId,
            service: "automation",
            trace_id: eventId,
            version: env.VERSION,
          },
          {
            ...errorDiagnostic(cause),
            distribution_id: distributionId,
            event: "engagement_trigger_send_failed",
            outcome: "deferred_to_sweep",
            retry_class: "none",
            workload,
          },
        ),
      ),
    ),
  );
}

function dispatchInitialEngagementTriggers(
  env: AutomationEnv,
  distributionId: string,
  analyticsEventId: string | null | undefined,
  commentsEventId: string | null | undefined,
  correlation: MessageCorrelation = {},
): Effect.Effect<void, never, QueuePublisher> {
  return Effect.gen(function* () {
    yield* engagementTriggerEffect(
      env,
      "analytics",
      "analytics",
      distributionId,
      analyticsEventId,
      correlation,
    );
    if (recurringCommentsEnabled(env)) {
      yield* engagementTriggerEffect(
        env,
        "comments",
        "comments",
        distributionId,
        commentsEventId,
        correlation,
      );
    }
  });
}

function settleUpdatedDistributionEffects(
  client: EffectTransactionClient,
  env: AutomationEnv,
  row: DistributionRow,
  updatedRow: DistributionOutcomeWriteRow | undefined,
  options: {
    budget:
      | { percentUsed: number | null; remaining: number | null; resetsInSeconds: number | null }
      | null
      | undefined;
    eventKey: string;
    nextAttemptDelay: number | null;
    requestId?: string | null;
    traceparent?: string | null;
  },
): Effect.Effect<void, DatabaseError> {
  return Effect.gen(function* () {
    if (updatedRow?.status === "published") {
      yield* recordPublicationUsage(
        client,
        {
          distributionId: row.id,
          platform: row.platform,
          postId: row.post_id,
        },
        reportingConfiguration(env),
      );
    }
    if (row.platform_user_id !== null && options.budget) {
      yield* recordRateLimitBudget(client, row.platform, row.platform_user_id, options.budget);
    }
    if (
      options.nextAttemptDelay !== null &&
      updatedRow !== undefined &&
      (updatedRow.status === "awaiting_provider" || updatedRow.status === "needs_reconciliation")
    ) {
      yield* armDistributionReconcile(client, {
        completedAttempts: updatedRow.reconciliation_attempt_count,
        distributionId: row.id,
        orgId: row.org_id,
        requestId: options.requestId,
        traceparent: options.traceparent,
      });
    }
    yield* finishJobLease(client, options.eventKey, "succeeded");
  });
}

function reportCommittedProviderFailure(
  row: { platform: string },
  execution: DistributionPublishExecution,
): Effect.Effect<void, never, ReportingService> {
  const { result } = execution;
  if (result.outcome === "confirmed_success") return Effect.void;
  const classification = result.failure.classification;
  if (!isProviderFailureClass(classification)) return Effect.void;
  const platform = isPlatform(row.platform) ? row.platform : undefined;
  return recordDiagnostic({
    category: "provider_failure",
    failureClass: classification,
    error: { name: "ProviderAdapterError" },
    handled: true,
    occurredAt: new Date().toISOString(),
    operation: "publish",
    ...(platform === undefined ? {} : { platform }),
  }).pipe(Effect.asVoid);
}

function updateProviderOperationRow(
  client: EffectTransactionClient,
  input: {
    readonly message: DistributionMessage;
    readonly operation: "publish" | "reconcile";
    readonly providerOperationId: string | null;
    readonly providerPostId: string | null;
    readonly providerUrl: string | null;
    readonly row: DistributionRow;
    readonly state: ProviderOutcomeState;
  },
): Effect.Effect<void, DatabaseError> {
  return executeTypedQuery(
    client,
    updateProviderOperationOutcome({
      completedStatus: input.state.operationStatus,
      distributionId: input.row.id,
      errorClass: input.state.errorClass,
      idempotencyKey: idempotencyKey(input.message),
      lastError: input.state.message,
      mediaHoldSeconds: providerMediaRetrievalLeaseSeconds,
      operation: input.operation,
      providerOperationId: input.providerOperationId,
      providerPostId: input.providerPostId,
      providerUrl: input.providerUrl,
    }),
  ).pipe(Effect.asVoid);
}

function recordPublishOutcome(
  env: AutomationEnv,
  message: DistributionMessage,
  row: DistributionRow,
  execution: DistributionPublishExecution,
  random: () => number,
  transaction: typeof withSystemTransactionEffect,
): Effect.Effect<DistributionSpanOutcome, DatabaseError, QueuePublisher> {
  return Effect.gen(function* () {
    const result = execution.result;
    const state = failureState(result);
    const { nextAttemptDelay, providerOperationId, providerPostId, providerUrl, summary } =
      publishResultPlan({
        attemptCount: row.attempt_count + 1,
        execution,
        mediaCount: row.media.length,
        random,
        state,
      });
    let analyticsEventId: string | null | undefined;
    let commentsEventId: string | null | undefined;
    yield* transaction(env, (client) =>
      Effect.gen(function* () {
        yield* updateProviderOperationRow(client, {
          message,
          operation: "publish",
          providerOperationId,
          providerPostId,
          providerUrl,
          row,
          state,
        });
        const updatedRows = yield* executeTypedQuery(
          client,
          updatePublishDistributionOutcome({
            commentsEnabled: recurringCommentsEnabled(env),
            distributionId: row.id,
            errorCode: state.code,
            errorMessage: state.message,
            failureRetryable: state.retryable,
            nextAttemptDelay,
            outcomeStatus: state.status,
            providerOperationId,
            providerPostId,
            providerUrl,
            warningsJson:
              result.outcome === "confirmed_success" && result.warnings
                ? JSON.stringify(result.warnings)
                : null,
          }),
        );
        yield* correlateNotificationOutboxEffect(client, {
          aggregateIds: [row.id],
          orgId: row.org_id,
          requestId: message.request_id,
          traceparent: message.traceparent,
        });
        const updatedRow = updatedRows[0];
        analyticsEventId = updatedRow?.analytics_event_id;
        commentsEventId = updatedRow?.comments_event_id;
        const budget = publishRateLimitBudget(execution);
        yield* settleUpdatedDistributionEffects(client, env, row, updatedRow, {
          budget,
          eventKey: eventKey(message),
          nextAttemptDelay,
          requestId: message.request_id ?? message.event_id,
          traceparent: message.traceparent,
        });
      }),
    );
    if (state.status === "published") {
      yield* dispatchInitialEngagementTriggers(env, row.id, analyticsEventId, commentsEventId, {
        requestId: message.request_id,
        traceparent: message.traceparent,
      });
    }
    return summary;
  });
}

function markCancelNeedsReconciliation(
  env: AutomationEnv,
  message: DistributionMessage,
  row: DistributionRow,
  transaction: typeof withSystemTransactionEffect,
): Effect.Effect<void, DatabaseError> {
  return transaction(env, (client) =>
    Effect.gen(function* () {
      yield* executeTypedQuery(
        client,
        markCancelProviderOperationUnavailable({
          distributionId: row.id,
          idempotencyKey: idempotencyKey(message),
          mediaHoldSeconds: providerMediaRetrievalLeaseSeconds,
        }),
      );
      yield* executeTypedQuery(
        client,
        updateCancelDistributionOutcome({
          distributionId: row.id,
          errorCode: "provider_cancel_unavailable",
          errorMessage: "Cancellation requires provider reconciliation.",
          outcomeStatus: "needs_reconciliation",
        }),
      );
      yield* armDistributionReconcile(client, {
        completedAttempts: row.reconciliation_attempt_count,
        distributionId: row.id,
        orgId: row.org_id,
        requestId: message.request_id ?? message.event_id,
        traceparent: message.traceparent,
      });
      yield* finishJobLease(client, eventKey(message), "succeeded");
    }),
  );
}

function recordCancelOutcome(
  env: AutomationEnv,
  message: DistributionMessage,
  row: DistributionRow,
  execution: DistributionPublishExecution,
  transaction: typeof withSystemTransactionEffect,
): Effect.Effect<DistributionSpanOutcome, DatabaseError> {
  const result = execution.result;
  const confirmed = result.outcome === "confirmed_success";
  const failure = confirmed ? null : result.failure;
  return transaction(env, (client) =>
    Effect.gen(function* () {
      yield* executeTypedQuery(
        client,
        updateProviderOperationOutcome({
          completedStatus: confirmed
            ? "succeeded"
            : result.outcome === "unknown"
              ? "needs_reconciliation"
              : "failed",
          distributionId: row.id,
          errorClass: failure?.classification ?? null,
          idempotencyKey: idempotencyKey(message),
          lastError: failure?.message ?? null,
          mediaHoldSeconds: providerMediaRetrievalLeaseSeconds,
          operation: "cancel",
          providerOperationId: result.providerOperationId ?? null,
          providerPostId:
            result.outcome === "confirmed_success" ? (result.providerPostId ?? null) : null,
          providerUrl: result.outcome === "confirmed_success" ? (result.providerUrl ?? null) : null,
        }),
      );
      yield* executeTypedQuery(
        client,
        updateCancelDistributionOutcome({
          distributionId: row.id,
          errorCode: failure?.code ?? null,
          errorMessage: failure?.message ?? null,
          outcomeStatus: confirmed ? "cancelled" : "needs_reconciliation",
        }),
      );
      if (!confirmed) {
        yield* armDistributionReconcile(client, {
          completedAttempts: row.reconciliation_attempt_count,
          distributionId: row.id,
          orgId: row.org_id,
          requestId: message.request_id ?? message.event_id,
          traceparent: message.traceparent,
        });
      }
      yield* finishJobLease(client, eventKey(message), "succeeded");
    }),
  ).pipe(
    Effect.map(() =>
      cancelSpanOutcome({
        confirmed,
        failure: failure === null ? null : failure,
        outcome: result.outcome,
        providerOperationId: result.providerOperationId ?? null,
        providerPostId:
          result.outcome === "confirmed_success" ? (result.providerPostId ?? null) : null,
      }),
    ),
  );
}

function reconciliationState(execution: DistributionLookupExecution): ProviderOutcomeState & {
  providerOperationId: string | null;
  providerPostId: string | null;
  providerUrl: string | null;
  shouldPoll: boolean;
} {
  if (execution.result.kind === "lookup_failure") {
    const { failure } = execution.result;
    const evidenceMissing = failure.code === "provider_lookup_evidence_unavailable";
    return {
      code: failure.code,
      errorClass: failure.classification,
      message: failure.message,
      operationStatus: evidenceMissing ? "failed" : "needs_reconciliation",
      providerOperationId: null,
      providerPostId: null,
      providerUrl: null,
      retryable: false,
      shouldPoll: !evidenceMissing && failure.retryable,
      status: evidenceMissing ? "failed" : "needs_reconciliation",
    };
  }
  const { status } = execution.result;
  switch (status.state) {
    case "processing":
      return {
        code: null,
        errorClass: null,
        message: null,
        operationStatus: "succeeded",
        providerOperationId: status.providerOperationId,
        providerPostId: null,
        providerUrl: null,
        retryable: null,
        shouldPoll: true,
        status: "awaiting_provider",
      };
    case "delivered":
      return {
        code: null,
        errorClass: null,
        message: null,
        operationStatus: "succeeded",
        providerOperationId: status.result.providerOperationId ?? null,
        providerPostId: null,
        providerUrl: null,
        retryable: null,
        shouldPoll: false,
        status: "delivered",
      };
    case "published":
      return {
        code: null,
        errorClass: null,
        message: null,
        operationStatus: "succeeded",
        providerOperationId: status.result.providerOperationId ?? null,
        providerPostId: status.result.providerPostId ?? null,
        providerUrl: status.result.providerUrl ?? null,
        retryable: null,
        shouldPoll: false,
        status: "published",
      };
    case "failed":
      return {
        code: status.result.failure.code,
        errorClass: status.result.failure.classification,
        message: status.result.failure.message,
        operationStatus: "succeeded",
        providerOperationId: status.result.providerOperationId ?? null,
        providerPostId: null,
        providerUrl: null,
        retryable: status.result.failure.retryable,
        shouldPoll: false,
        status: "failed",
      };
    case "unknown":
      return {
        code: status.result.failure.code,
        errorClass: "ambiguous",
        message: status.result.failure.message,
        operationStatus: "needs_reconciliation",
        providerOperationId: status.result.providerOperationId ?? null,
        providerPostId: null,
        providerUrl: null,
        retryable: false,
        shouldPoll: true,
        status: "needs_reconciliation",
      };
    case "not_found":
      return {
        code: "provider_publication_not_found",
        errorClass: "deterministic",
        message: "The provider publication could not be found.",
        operationStatus: "succeeded",
        providerOperationId: null,
        providerPostId: null,
        providerUrl: null,
        retryable: false,
        shouldPoll: true,
        status: "needs_reconciliation",
      };
  }
}

function recordReconciliationOutcome(
  env: AutomationEnv,
  message: DistributionMessage,
  row: DistributionRow,
  execution: DistributionLookupExecution,
  random: () => number,
  transaction: typeof withSystemTransactionEffect,
): Effect.Effect<DistributionSpanOutcome, DatabaseError, QueuePublisher> {
  return Effect.gen(function* () {
    const state = reconciliationState(execution);
    const providerStillProcessing = state.status === "awaiting_provider";
    const pollBudgetExhausted =
      providerStillProcessing && row.provider_poll_attempts >= maximumProviderPollAttempts - 1;
    const rearmDelay =
      !providerStillProcessing &&
      state.status === "needs_reconciliation" &&
      state.shouldPoll &&
      execution.retryPolicy
        ? boundedDelaySeconds(execution.retryPolicy, row.reconciliation_attempt_count + 1, random)
        : null;
    const reconciliationBudgetExhausted =
      !providerStillProcessing &&
      state.status === "needs_reconciliation" &&
      (rearmDelay === null ||
        row.reconciliation_attempt_count + 1 >= maximumReconciliationAttempts);
    const outcome = pollBudgetExhausted
      ? {
          code: "provider_poll_budget_exhausted",
          message: "The provider did not confirm the publication within its poll window.",
          retryable: false,
          status: "failed" as const,
        }
      : reconciliationBudgetExhausted
        ? {
            code: state.code ?? "reconciliation_attempts_exhausted",
            message:
              state.message ??
              "The provider outcome could not be confirmed within the reconciliation budget.",
            retryable: false,
            status: "failed" as const,
          }
        : {
            code: state.code,
            message: state.message,
            retryable: state.retryable,
            status: state.status,
          };
    const nextAttemptDelay =
      providerStillProcessing && !pollBudgetExhausted
        ? providerPollIntervalSeconds
        : rearmDelay !== null && !reconciliationBudgetExhausted
          ? rearmDelay
          : null;
    let analyticsEventId: string | null | undefined;
    let commentsEventId: string | null | undefined;
    yield* transaction(env, (client) =>
      Effect.gen(function* () {
        yield* updateProviderOperationRow(client, {
          message,
          operation: "reconcile",
          providerOperationId: state.providerOperationId ?? row.provider_operation_id,
          providerPostId: state.providerPostId,
          providerUrl: state.providerUrl,
          row,
          state,
        });
        const updatedRows = yield* executeTypedQuery(
          client,
          updateReconciliationDistributionOutcome({
            commentsEnabled: recurringCommentsEnabled(env),
            distributionId: row.id,
            errorCode: outcome.code,
            errorMessage: outcome.message,
            failureRetryable: outcome.retryable,
            nextAttemptDelay,
            outcomeStatus: outcome.status,
            providerOperationId: state.providerOperationId,
            providerPostId: state.providerPostId,
            providerStillProcessing,
            providerUrl: state.providerUrl,
            warningsJson:
              execution.result.kind === "publication" &&
              (execution.result.status.state === "published" ||
                execution.result.status.state === "delivered") &&
              execution.result.status.result.warnings
                ? JSON.stringify(execution.result.status.result.warnings)
                : null,
          }),
        );
        yield* correlateNotificationOutboxEffect(client, {
          aggregateIds: [row.id],
          orgId: row.org_id,
          requestId: message.request_id,
          traceparent: message.traceparent,
        });
        const updatedRow = updatedRows[0];
        analyticsEventId = updatedRow?.analytics_event_id;
        commentsEventId = updatedRow?.comments_event_id;
        yield* settleUpdatedDistributionEffects(client, env, row, updatedRow, {
          budget: execution.metadata?.rateLimitBudget,
          eventKey: eventKey(message),
          nextAttemptDelay,
          requestId: message.request_id ?? message.event_id,
          traceparent: message.traceparent,
        });
      }),
    );
    if (outcome.status === "published") {
      yield* dispatchInitialEngagementTriggers(env, row.id, analyticsEventId, commentsEventId, {
        requestId: message.request_id,
        traceparent: message.traceparent,
      });
    }
    return reconciliationSpanOutcome({
      code: outcome.code,
      errorClass: state.errorClass,
      message: outcome.message,
      providerOperationId: state.providerOperationId ?? row.provider_operation_id,
      providerPostId: state.providerPostId,
      providerStillProcessing,
      retryable: outcome.retryable,
      status: outcome.status,
    });
  });
}
function persistRotatedTokens(
  env: AutomationEnv,
  transaction: typeof withSystemTransactionEffect,
  expectedTokenExpiresAt: Date | string | null,
  now: Date,
  rotation: {
    accessToken: string;
    expiresAt?: string;
    platformAccountId: string;
    refreshToken?: string;
    scopes: string[];
  },
): Effect.Effect<boolean, DatabaseError> {
  return Effect.gen(function* () {
    const encrypted = yield* Effect.promise(() => encryptRotatedTokens(env, rotation));
    const expiresAt = rotation.expiresAt !== undefined ? new Date(rotation.expiresAt) : null;
    const nextAttemptAt = nextTokenRefreshAt(expiresAt, now);
    return yield* transaction(env, (client) =>
      persistRotatedPlatformTokens(client, {
        accessToken: encrypted.accessToken,
        expectedTokenExpiresAt,
        expiresAt,
        nextAttemptAt,
        platformAccountId: rotation.platformAccountId,
        refreshToken: encrypted.refreshToken,
        scopes: rotation.scopes.length > 0 ? rotation.scopes : null,
      }),
    );
  });
}

function commitDistributionOutcome(input: {
  readonly action: string;
  readonly base: DistributionSpanBase;
  readonly message: DistributionMessage;
  readonly operation: "cancel" | "publish" | "reconcile";
  readonly outcome: Effect.Effect<DistributionSpanOutcome, DatabaseError, QueuePublisher>;
  readonly rowPlatform: Platform;
}): Effect.Effect<DistributionSpanOutcome, AutomationJobError, QueuePublisher> {
  return Effect.gen(function* () {
    const summary = yield* withDistributionOutcomeSpan(
      input.outcome.pipe(Effect.mapError(classifyJobError)),
      input.operation,
      input.message,
      input.rowPlatform,
    );
    yield* recordDistributionActivity({ action: input.action, base: input.base, summary });
    return summary;
  });
}

export function processDistributionMessage(
  env: AutomationEnv,
  message: DistributionMessage,
  dependencies: DistributionProcessingDependencies = {},
): Effect.Effect<
  "processed" | "skipped",
  AutomationJobError,
  ProviderService | QueuePublisher | ReportingService
> {
  return withActivityLogScope(
    env,
    outboxActivityCorrelation(message),
    Effect.gen(function* () {
      const startedAt = performance.now();
      if (!isOutboxMessage(message)) return "skipped" as const;
      const operationType = operation(message);
      if (!operationType) return "skipped" as const;
      const transaction = dependencies.transaction ?? withSystemTransactionEffect;
      let built: ProviderRegistry | undefined;
      const registry = (): ProviderRegistry =>
        (built ??= dependencies.providerRegistry ?? cachedProviderRegistryFromEnvironment(env));
      const prepared = yield* prepare(
        env,
        message,
        operationType,
        transaction,
        dependencies.now?.() ?? new Date(),
        (platform) => registry().get(platform)?.capability ?? null,
      ).pipe(Effect.mapError(classifyJobError));
      if (prepared.outcome === "deferred") {
        return yield* Effect.fail(
          new RetryableJobError({
            message: "distribution event lease is still active",
          }),
        );
      }
      if (prepared.outcome === "rate_limited") {
        const parked = prepared.row;
        yield* recordDistributionActivity({
          action: "distribution.rate_limited",
          base: {
            attempt: message.attempt ?? 1,
            brandProfileId: parked.brand_profile_id,
            distributionId: parked.id,
            durationMs: elapsedMilliseconds(startedAt),
            orgId: parked.org_id,
            platform: activityPlatform(parked.platform),
            platformAccountId: parked.platform_account_id,
            postId: parked.post_id,
          },
          summary: {
            status: "retrying",
            errorCode: "provider_rate_limited",
            errorMessage: "Rate limit budget is low; publication parked until the budget resets.",
            retryable: true,
            details: { reset_in_seconds: prepared.resetInSeconds },
          },
        });
        return "skipped" as const;
      }
      if (prepared.outcome === "skipped") return "skipped" as const;
      const { row, snapshot } = prepared;
      const spanBase = {
        attempt: message.attempt ?? 1,
        brandProfileId: row.brand_profile_id,
        distributionId: row.id,
        durationMs: elapsedMilliseconds(startedAt),
        orgId: row.org_id,
        platform: activityPlatform(row.platform),
        platformAccountId: row.platform_account_id,
        postId: row.post_id,
      };
      const providers = registry();
      if (operationType === "reconcile") {
        const execution = yield* executeProviderLookupEffect(
          providers,
          {
            environment: env.ENVIRONMENT,
            operationId: idempotencyKey(message),
            requestId: message.request_id ?? message.event_id,
            ...(message.traceparent ? { traceparent: message.traceparent } : {}),
          },
          {
            connectionStatus: row.connection_status ?? "unavailable",
            media: frozenMediaEntries(snapshot),
            platform: row.platform,
            providerAccountId: row.platform_user_id ?? undefined,
            providerOperationId: row.provider_operation_id,
            providerPostId: row.platform_post_id,
            storedAccessToken: row.access_token ?? "",
            tokenExpiresAt: row.token_expires_at === null ? null : new Date(row.token_expires_at),
          },
          {
            decryptToken: dependencies.decryptToken ?? decryptStoredToken(env),
            mediaFor: dependencies.mediaFor ?? createProviderMediaResolver(env),
          },
          dependencies.now?.() ?? new Date(),
        );
        yield* commitDistributionOutcome({
          action: "distribution.reconcile",
          base: spanBase,
          message,
          operation: "reconcile",
          outcome: recordReconciliationOutcome(
            env,
            message,
            row,
            execution,
            dependencies.random ?? Math.random,
            transaction,
          ),
          rowPlatform: row.platform,
        });
        return "processed" as const;
      }
      if (operationType === "cancel") {
        if (!providers.get(row.platform)?.cancelPublication) {
          yield* markCancelNeedsReconciliation(env, message, row, transaction).pipe(
            Effect.mapError(classifyJobError),
          );
          yield* recordDistributionActivity({
            action: "distribution.cancel",
            base: spanBase,
            summary: {
              status: "retrying",
              errorCode: "provider_cancel_unavailable",
              errorMessage: "Cancellation requires provider reconciliation.",
              retryable: true,
              details: {
                error_class: "reconciliation",
                provider_operation_id: row.provider_operation_id,
              },
            },
          });
          return "processed" as const;
        }
        const execution = yield* executeProviderCancelEffect(
          providers,
          {
            environment: env.ENVIRONMENT,
            operationId: idempotencyKey(message),
            requestId: message.request_id ?? message.event_id,
            ...(message.traceparent ? { traceparent: message.traceparent } : {}),
          },
          {
            connectionStatus: row.connection_status ?? "unavailable",
            platform: row.platform,
            providerAccountId: row.platform_user_id ?? undefined,
            providerOperationId: row.provider_operation_id,
            providerPostId: row.platform_post_id,
            storedAccessToken: row.access_token ?? "",
            tokenExpiresAt: row.token_expires_at === null ? null : new Date(row.token_expires_at),
          },
          {
            decryptToken: dependencies.decryptToken ?? decryptStoredToken(env),
          },
          dependencies.now?.() ?? new Date(),
        );
        yield* commitDistributionOutcome({
          action: "distribution.cancel",
          base: spanBase,
          message,
          operation: "cancel",
          outcome: recordCancelOutcome(env, message, row, execution, transaction),
          rowPlatform: row.platform,
        });
        return "processed" as const;
      }
      const now = dependencies.now?.() ?? new Date();
      // Last-moment entitlement recheck: prepare() recorded the provider
      // intent, but a suspension or freeze committed since then must still
      // stop this publish before any provider call. Settling mirrors the
      // prepare-time block (retryable failure, lease finished); the recorded
      // intent is reused idempotently if the distribution is retried after
      // the workspace is restored.
      if (entitlementsEnforced(env)) {
        const block = yield* transaction(env, (client) =>
          loadWorkspaceEntitlementOrDefault(client, row.org_id).pipe(
            Effect.map((record) => entitlementPublishBlock(record)),
          ),
        ).pipe(Effect.mapError(classifyJobError));
        if (block) {
          const errorMessage =
            block === "workspace_suspended"
              ? "This workspace is suspended."
              : "Publishing is frozen for this workspace.";
          yield* transaction(env, (client) =>
            Effect.gen(function* () {
              yield* executeTypedQuery(
                client,
                failBlockedDistribution(row.id, block, errorMessage),
              );
              yield* finishJobLease(client, eventKey(message), "succeeded");
            }),
          ).pipe(Effect.mapError(classifyJobError));
          yield* recordDistributionActivity({
            action: "distribution.publish",
            base: spanBase,
            summary: {
              status: "skipped",
              errorCode: block,
              errorMessage,
              retryable: false,
            },
          });
          return "skipped" as const;
        }
      }
      const execution = yield* executeProviderPublishEffect(
        providers,
        {
          environment: env.ENVIRONMENT,
          operationId: idempotencyKey(message),
          requestId: message.request_id ?? message.event_id,
          ...(message.traceparent ? { traceparent: message.traceparent } : {}),
        },
        {
          connectionStatus: row.connection_status ?? "unavailable",
          hashtags: snapshot.content.hashtags,
          idempotencyKey: idempotencyKey(message),
          media: frozenMediaEntries(snapshot),
          platform: row.platform,
          platformAccountId: row.platform_account_id ?? undefined,
          postId: row.post_id,
          providerAccountId: row.platform_user_id ?? undefined,
          providerOptions: snapshot.content.provider_options,
          signature: snapshot.content.signature ?? null,
          storedAccessToken: row.access_token ?? "",
          storedRefreshToken: row.refresh_token,
          textContent: snapshot.content.text,
          title: snapshot.content.title,
          tokenExpiresAt: row.token_expires_at === null ? null : new Date(row.token_expires_at),
        },
        {
          decryptToken: dependencies.decryptToken ?? decryptStoredToken(env),
          mediaFor: dependencies.mediaFor ?? createProviderMediaResolver(env),
          persistRefreshedTokens:
            dependencies.persistRefreshedTokens ??
            ((rotation) =>
              persistRotatedTokens(env, transaction, row.token_expires_at, now, rotation)),
        },
        now,
      );
      yield* commitDistributionOutcome({
        action: "distribution.publish",
        base: spanBase,
        message,
        operation: "publish",
        outcome: recordPublishOutcome(
          env,
          message,
          row,
          execution,
          dependencies.random ?? Math.random,
          transaction,
        ),
        rowPlatform: row.platform,
      });
      yield* reportCommittedProviderFailure(row, execution);
      return "processed" as const;
    }),
  );
}

export function enqueueDueDistributions(
  env: AutomationEnv,
  limit = 100,
  stalledGraceSeconds = distributionProcessingGraceSeconds,
): Effect.Effect<number, AutomationJobError> {
  return claimDueOutboxWork(env, "distribution", limit, [stalledGraceSeconds]);
}

export function sweepDueDistributions(
  env: AutomationEnv,
  limit = 100,
  overdueGraceSeconds = overdueRecoveryGraceSeconds,
  horizonSeconds = maximumDelayedDeliverySeconds,
): Effect.Effect<number, AutomationJobError> {
  return claimDueOutboxWork(env, "distribution_sweep", limit, [
    overdueGraceSeconds,
    horizonSeconds,
  ]);
}
