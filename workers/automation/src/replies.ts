import { elapsedMilliseconds } from "@medias/observability";
import { Effect } from "effect";
import { claimJobLease, finishJobLease } from "./job-lease";
import type { DatabaseError, Platform } from "@medias/domain";
import type { EffectTransactionClient } from "@medias/database";
import { correlateNotificationOutboxEffect } from "@medias/database/notification-outbox";
import {
  cachedProviderRegistryFromEnvironment,
  type ProviderFailure,
  type ProviderOperationResult,
  type ProviderRegistry,
  type ProviderRequestContext,
  type ProviderService,
} from "@medias/providers";

import {
  activityPlatform,
  outboxActivityCorrelation,
  recordActivitySpan,
  withActivityLogScope,
} from "./activity-logs";
import { withSystemTransactionEffect } from "./database";
import { classifyJobError, RetryableJobError, type AutomationJobError } from "./effect/index";
import { maximumReconciliationAttempts } from "./due-work";
import { armOutboxCommand, outboxDedupeKey } from "./outbox-commands";
import {
  executeProviderLookupEffect,
  executeProviderReplyEffect,
  type DistributionLookupExecution,
  type ProviderReplyExecution,
} from "./distribution-provider";
import type { AutomationEnv } from "./env";
import { isOutboxMessage, type OutboxMessage } from "./messages";
import { decryptStoredToken } from "./provider-credentials";
import { nextDelaySeconds, REPLY_RECONCILIATION_RETRY_POLICY } from "./retry-policy";

type ReplyMessage = OutboxMessage;
type SystemTransaction = typeof withSystemTransactionEffect;

interface ReplySelection extends Record<string, unknown> {
  access_token: string | null;
  brand_profile_id: string;
  comment_id: string;
  connection_status: string | null;
  distribution_id: string;
  org_id: string;
  platform: Platform;
  platform_account_id: string | null;
  platform_user_id: string | null;
  platform_comment_id: string;
  post_id: string;
  provider_operation_id: string | null;
  provider_post_id: string | null;
  reply_attempt_count: number;
  reply_reconciliation_attempt_count: number;
  replied: boolean;
  reply_status: string;
  reply_text: string;
  token_expires_at: Date | string | null;
}

interface ReplyRow extends ReplySelection {
  operation_database_id: string;
}

type ReplyPreparation =
  | { outcome: "deferred" }
  | { outcome: "ready"; phase: "lookup" | "send"; row: ReplyRow }
  | { outcome: "skipped" };

export interface ReplyProcessingDependencies {
  decryptToken?: (storedToken: string) => Promise<string>;
  now?: () => Date;
  providerRegistry?: ProviderRegistry;
  transaction?: SystemTransaction;
}

const leaseSeconds = 300;

function emitDelayedReconciliation(
  client: EffectTransactionClient,
  row: Pick<ReplyRow, "comment_id" | "org_id" | "reply_reconciliation_attempt_count">,
  delaySeconds: number,
  traceparent?: string | null,
  requestId?: string | null,
): Effect.Effect<void, DatabaseError> {
  return armOutboxCommand(client, {
    aggregateId: row.comment_id,
    aggregateType: "comment",
    dedupeKey: outboxDedupeKey.commentReplyReconcile(
      row.comment_id,
      row.reply_reconciliation_attempt_count,
    ),
    onConflict: "nothing",
    orgId: row.org_id,
    payload: {
      comment_id: row.comment_id,
      delay_seconds: delaySeconds,
      reconciliation: true,
    },
    requestId,
    topic: "comment.reply.requested",
    traceparent,
  }).pipe(Effect.asVoid);
}

export function replyReconciliationCadenceSeconds(attemptCount: number): number {
  return (
    nextDelaySeconds(REPLY_RECONCILIATION_RETRY_POLICY, attemptCount) ??
    REPLY_RECONCILIATION_RETRY_POLICY.maxSeconds
  );
}

function eventKey(message: ReplyMessage): string {
  return `outbox:${message.event_id}`;
}

function idempotencyKey(commentId: string): string {
  return `reply:${commentId}`;
}

function selectReply(
  client: EffectTransactionClient,
  message: ReplyMessage,
): Effect.Effect<ReplySelection | undefined, DatabaseError> {
  return Effect.map(
    client.query<ReplySelection>(
      `SELECT comment.id AS comment_id, comment.org_id,
            comment.distribution_id, comment.platform_comment_id,
            comment.replied, comment.reply_status,
            COALESCE(comment.reply_text, '') AS reply_text,
            comment.reply_attempt_count,
            comment.reply_reconciliation_attempt_count,
            distribution.platform, account.access_token,
            distribution.brand_profile_id, distribution.platform_account_id,
            distribution.post_id,
            account.connection_status, account.token_expires_at,
            account.platform_user_id,
            comment.reply_provider_operation_id AS provider_operation_id,
            comment.reply_provider_post_id AS provider_post_id
       FROM comments AS comment
       JOIN distributions AS distribution
         ON distribution.id = comment.distribution_id
       LEFT JOIN platform_accounts AS account
         ON account.id = distribution.platform_account_id
      WHERE comment.id = $1 AND comment.org_id = $2
      FOR UPDATE OF comment`,
      [message.aggregate_id, message.organization_id],
    ),
    (result) => result.rows[0],
  );
}

function markManualReconciliation(
  client: EffectTransactionClient,
  row: ReplySelection,
  operationId: string,
  message: ReplyMessage,
): Effect.Effect<void, DatabaseError> {
  const error = "A prior reply may have succeeded without durable provider evidence.";
  return Effect.gen(function* () {
    yield* client.query(
      `UPDATE provider_operations
     SET status = 'needs_reconciliation', error_class = 'ambiguous',
         last_error = $2, completed_at = NULL, updated_at = now()
     WHERE id = $1`,
      [operationId, error],
    );
    yield* client.query(
      `UPDATE comments
     SET reply_status = 'needs_reconciliation', reply_error = $2,
         reply_lease_expires_at = NULL, updated_at = now()
     WHERE id = $1`,
      [row.comment_id, error],
    );
    yield* finishJobLease(client, eventKey(message), "succeeded");
  });
}

function prepare(
  env: AutomationEnv,
  message: ReplyMessage,
  transaction: SystemTransaction,
): Effect.Effect<ReplyPreparation, DatabaseError> {
  return transaction(env, (client) =>
    Effect.gen(function* () {
      const lease = yield* claimJobLease(client, {
        aggregateId: message.aggregate_id,
        aggregateType: "comment",
        eventKey: eventKey(message),
        jobType: message.topic,
        leaseSeconds,
        orgId: message.organization_id,
      });
      if (lease === "processing") return { outcome: "deferred" };
      if (lease === "settled") return { outcome: "skipped" };

      const row = yield* selectReply(client, message);
      if (
        !row ||
        row.replied ||
        !["queued", "in_progress", "needs_reconciliation"].includes(row.reply_status)
      ) {
        yield* finishJobLease(client, eventKey(message), "skipped");
        return { outcome: "skipped" };
      }

      const key = idempotencyKey(row.comment_id);
      const operation = yield* client.query<{
        attempt_count: number;
        id: string;
        provider_operation_id: string | null;
        provider_post_id: string | null;
        status: string;
      }>(
        `SELECT id, status, attempt_count, provider_operation_id,
              provider_post_id
         FROM provider_operations
        WHERE distribution_id = $1 AND operation = 'reply'
          AND idempotency_key = $2
        FOR UPDATE`,
        [row.distribution_id, key],
      );
      const existing = operation.rows[0];
      if (existing?.status === "succeeded") {
        yield* client.query(
          `UPDATE comments
         SET replied = true, reply_status = 'succeeded', reply_error = NULL,
             reply_provider_operation_id = $2,
             reply_provider_post_id = $3,
             reply_lease_expires_at = NULL,
             reply_attempted_at = COALESCE(reply_attempted_at, now()),
             updated_at = now()
         WHERE id = $1`,
          [row.comment_id, existing.provider_operation_id, existing.provider_post_id],
        );
        yield* finishJobLease(client, eventKey(message), "succeeded");
        return { outcome: "skipped" };
      }

      if (existing && ["started", "needs_reconciliation"].includes(existing.status)) {
        const providerOperationId = existing.provider_operation_id ?? row.provider_operation_id;
        const providerPostId = existing.provider_post_id ?? row.provider_post_id;
        if (!providerOperationId && !providerPostId) {
          yield* markManualReconciliation(client, row, existing.id, message);
          return { outcome: "skipped" };
        }
        if (row.reply_reconciliation_attempt_count >= maximumReconciliationAttempts) {
          yield* markManualReconciliation(client, row, existing.id, message);
          return { outcome: "skipped" };
        }
        const claimedAttempt = row.reply_reconciliation_attempt_count + 1;
        yield* client.query(
          `UPDATE provider_operations
         SET status = 'needs_reconciliation', error_class = 'ambiguous',
             completed_at = NULL, updated_at = now()
         WHERE id = $1`,
          [existing.id],
        );
        yield* client.query(
          `UPDATE comments
         SET reply_status = 'needs_reconciliation', reply_error = NULL,
             reply_provider_operation_id = $2,
             reply_provider_post_id = $3,
             reply_reconciliation_attempt_count =
               reply_reconciliation_attempt_count + 1,
             reply_lease_expires_at = now() + ($4 * INTERVAL '1 second'),
             updated_at = now()
         WHERE id = $1`,
          [row.comment_id, providerOperationId, providerPostId, leaseSeconds],
        );
        return {
          outcome: "ready",
          phase: "lookup",
          row: {
            ...row,
            operation_database_id: existing.id,
            provider_operation_id: providerOperationId,
            provider_post_id: providerPostId,
            reply_reconciliation_attempt_count: claimedAttempt,
          },
        };
      }

      const maxSendAttempts = 10;
      if (
        row.reply_attempt_count >= maxSendAttempts ||
        (existing?.status === "failed" && existing.attempt_count >= maxSendAttempts)
      ) {
        yield* client.query(
          `UPDATE comments
         SET reply_status = 'failed',
             reply_error = 'Reply retry attempts were exhausted.',
             reply_lease_expires_at = NULL, updated_at = now()
         WHERE id = $1`,
          [row.comment_id],
        );
        yield* finishJobLease(client, eventKey(message), "succeeded");
        return { outcome: "skipped" };
      }

      const intent = existing
        ? yield* client.query<{ id: string }>(
            `UPDATE provider_operations
           SET status = 'started', attempt_count = attempt_count + 1,
               error_class = NULL, last_error = NULL, completed_at = NULL,
               provider_operation_id = NULL, provider_post_id = NULL,
               provider_url = NULL, updated_at = now()
           WHERE id = $1 AND status = 'failed'
           RETURNING id`,
            [existing.id],
          )
        : yield* client.query<{ id: string }>(
            `INSERT INTO provider_operations
             (org_id, distribution_id, comment_id, operation,
              idempotency_key, status)
           VALUES ($1, $2, $3, 'reply', $4, 'started')
           RETURNING id`,
            [row.org_id, row.distribution_id, row.comment_id, key],
          );
      const operationDatabaseId = intent.rows[0]?.id;
      if (!operationDatabaseId) {
        yield* finishJobLease(client, eventKey(message), "failed", {
          error: "Reply intent could not be claimed.",
        });
        return { outcome: "deferred" };
      }
      yield* client.query(
        `UPDATE comments
       SET reply_status = 'in_progress', reply_error = NULL,
           reply_attempt_count = reply_attempt_count + 1,
           reply_attempted_at = now(),
           reply_lease_expires_at = now() + ($2 * INTERVAL '1 second'),
           updated_at = now()
       WHERE id = $1`,
        [row.comment_id, leaseSeconds],
      );
      return {
        outcome: "ready",
        phase: "send",
        row: {
          ...row,
          operation_database_id: operationDatabaseId,
          provider_operation_id: null,
          provider_post_id: null,
          reply_attempt_count: row.reply_attempt_count + 1,
        },
      };
    }),
  );
}

function markAccountReconnectRequired(
  client: EffectTransactionClient,
  row: ReplyRow,
  failure: ProviderFailure | null,
  correlation: { readonly requestId?: string | null; readonly traceparent?: string | null } = {},
): Effect.Effect<void, DatabaseError> {
  if (failure?.classification !== "auth") return Effect.void;
  return Effect.gen(function* () {
    yield* client.query(
      `UPDATE platform_accounts AS account
     SET connection_status = 'reconnect_required', updated_at = now()
     FROM distributions AS distribution
     WHERE distribution.id = $1
       AND account.id = distribution.platform_account_id
       AND account.connection_status IN ('connected', 'expiring', 'expired')`,
      [row.distribution_id],
    );
    if (row.platform_account_id !== null) {
      yield* correlateNotificationOutboxEffect(client, {
        aggregateIds: [row.platform_account_id],
        orgId: row.org_id,
        requestId: correlation.requestId,
        traceparent: correlation.traceparent,
      });
    }
  });
}

function recordReplySuccess(
  env: AutomationEnv,
  message: ReplyMessage,
  row: ReplyRow,
  providerOperationId: string | null,
  providerPostId: string | null,
  transaction: SystemTransaction,
): Effect.Effect<void, DatabaseError> {
  return transaction(env, (client) =>
    Effect.gen(function* () {
      yield* client.query(
        `UPDATE provider_operations
       SET status = 'succeeded', provider_operation_id = $2,
           provider_post_id = $3, error_class = NULL, last_error = NULL,
           completed_at = now(), updated_at = now()
       WHERE id = $1`,
        [row.operation_database_id, providerOperationId, providerPostId],
      );
      yield* client.query(
        `UPDATE comments
       SET replied = true, reply_status = 'succeeded', reply_error = NULL,
           reply_provider_operation_id = $2,
           reply_provider_post_id = $3, reply_lease_expires_at = NULL,
           reply_attempted_at = COALESCE(reply_attempted_at, now()),
           updated_at = now()
       WHERE id = $1
         AND reply_status IN ('in_progress', 'needs_reconciliation')`,
        [row.comment_id, providerOperationId, providerPostId],
      );
      yield* finishJobLease(client, eventKey(message), "succeeded");
    }),
  );
}

function recordReplyFailure(
  env: AutomationEnv,
  message: ReplyMessage,
  row: ReplyRow,
  failure: ProviderFailure,
  retry: boolean,
  transaction: SystemTransaction,
): Effect.Effect<void, DatabaseError> {
  return transaction(env, (client) =>
    Effect.gen(function* () {
      yield* client.query(
        `UPDATE provider_operations
       SET status = 'failed', error_class = $2, last_error = $3,
           completed_at = now(), updated_at = now()
       WHERE id = $1`,
        [row.operation_database_id, failure.classification, failure.message],
      );
      yield* client.query(
        `UPDATE comments
       SET reply_status = $2, reply_error = $3,
           reply_lease_expires_at = NULL, updated_at = now()
       WHERE id = $1
         AND reply_status IN ('in_progress', 'needs_reconciliation')`,
        [row.comment_id, retry ? "queued" : "failed", failure.message],
      );
      yield* markAccountReconnectRequired(client, row, failure, {
        requestId: message.request_id,
        traceparent: message.traceparent,
      });
      yield* finishJobLease(client, eventKey(message), retry ? "failed" : "succeeded", {
        error: retry ? failure.message : undefined,
      });
    }),
  );
}

function recordReplyAmbiguous(
  env: AutomationEnv,
  message: ReplyMessage,
  row: ReplyRow,
  result: Extract<ProviderOperationResult, { outcome: "unknown" }>,
  transaction: SystemTransaction,
): Effect.Effect<boolean, DatabaseError> {
  const canLookup = Boolean(result.providerOperationId);
  const delay = replyReconciliationCadenceSeconds(row.reply_reconciliation_attempt_count + 1);
  return Effect.gen(function* () {
    yield* transaction(env, (client) =>
      Effect.gen(function* () {
        yield* client.query(
          `UPDATE provider_operations
       SET status = 'needs_reconciliation', provider_operation_id = $2,
           error_class = 'ambiguous', last_error = $3,
           completed_at = NULL, updated_at = now()
       WHERE id = $1`,
          [row.operation_database_id, result.providerOperationId ?? null, result.failure.message],
        );
        yield* client.query(
          `UPDATE comments
       SET reply_status = 'needs_reconciliation', reply_error = $2,
           reply_provider_operation_id = $3,
           reply_lease_expires_at = NULL, updated_at = now()
       WHERE id = $1 AND reply_status = 'in_progress'`,
          [row.comment_id, result.failure.message, result.providerOperationId ?? null],
        );
        if (canLookup) {
          yield* emitDelayedReconciliation(
            client,
            row,
            delay,
            message.traceparent,
            message.request_id ?? message.event_id,
          );
        }
        yield* finishJobLease(client, eventKey(message), canLookup ? "failed" : "succeeded", {
          error: canLookup ? result.failure.message : undefined,
        });
      }),
    );
    return canLookup;
  });
}
function recordReplyPending(
  env: AutomationEnv,
  message: ReplyMessage,
  row: ReplyRow,
  providerOperationId: string | null,
  transaction: SystemTransaction,
): Effect.Effect<void, DatabaseError> {
  const delay = replyReconciliationCadenceSeconds(row.reply_reconciliation_attempt_count + 1);
  return transaction(env, (client) =>
    Effect.gen(function* () {
      yield* client.query(
        `UPDATE provider_operations
       SET status = 'needs_reconciliation', provider_operation_id = $2,
           error_class = NULL, last_error = NULL,
           completed_at = NULL, updated_at = now()
       WHERE id = $1`,
        [row.operation_database_id, providerOperationId],
      );
      yield* client.query(
        `UPDATE comments
       SET reply_status = 'needs_reconciliation', reply_error = NULL,
           reply_provider_operation_id = $2,
           reply_lease_expires_at = NULL, updated_at = now()
       WHERE id = $1 AND reply_status = 'in_progress'`,
        [row.comment_id, providerOperationId],
      );
      yield* emitDelayedReconciliation(
        client,
        row,
        delay,
        message.traceparent,
        message.request_id ?? message.event_id,
      );
      yield* finishJobLease(client, eventKey(message), "succeeded");
    }),
  );
}

function recordSendOutcome(
  env: AutomationEnv,
  message: ReplyMessage,
  row: ReplyRow,
  execution: ProviderReplyExecution,
  transaction: SystemTransaction,
): Effect.Effect<boolean, DatabaseError> {
  return Effect.gen(function* () {
    const { result } = execution;
    if (result.outcome === "confirmed_success") {
      if (!result.providerPostId) {
        yield* recordReplyPending(
          env,
          message,
          row,
          result.providerOperationId ?? null,
          transaction,
        );
        return false;
      }
      yield* recordReplySuccess(
        env,
        message,
        row,
        result.providerOperationId ?? null,
        result.providerPostId,
        transaction,
      );
      return false;
    }
    if (result.outcome === "unknown") {
      return yield* recordReplyAmbiguous(env, message, row, result, transaction);
    }
    const retry =
      result.failure.retryable &&
      row.reply_attempt_count < (execution.retryPolicy?.maxAttempts ?? 1);
    yield* recordReplyFailure(env, message, row, result.failure, retry, transaction);
    return retry;
  });
}

interface LookupState {
  failure: ProviderFailure | null;
  providerOperationId: string | null;
  providerPostId: string | null;
  state: "failed" | "manual" | "retry" | "succeeded";
}

function lookupState(execution: DistributionLookupExecution, row: ReplyRow): LookupState {
  if (execution.result.kind === "lookup_failure") {
    const { failure } = execution.result;
    return {
      failure,
      providerOperationId: row.provider_operation_id,
      providerPostId: row.provider_post_id,
      state:
        failure.retryable && row.reply_reconciliation_attempt_count < maximumReconciliationAttempts
          ? "retry"
          : "manual",
    };
  }
  const { status } = execution.result;
  if (status.state === "published") {
    return {
      failure: null,
      providerOperationId: status.result.providerOperationId ?? row.provider_operation_id,
      providerPostId: status.result.providerPostId ?? row.provider_post_id,
      state: "succeeded",
    };
  }
  if (status.state === "failed") {
    return {
      failure: status.result.failure,
      providerOperationId: status.result.providerOperationId ?? row.provider_operation_id,
      providerPostId: row.provider_post_id,
      state: "failed",
    };
  }
  const retry = row.reply_reconciliation_attempt_count < maximumReconciliationAttempts;
  return {
    failure:
      status.state === "unknown"
        ? status.result.failure
        : {
            classification: "ambiguous",
            code:
              status.state === "not_found"
                ? "provider_reply_not_found"
                : "provider_reply_processing",
            message: "The provider reply outcome could not be confirmed.",
            retryable: false,
          },
    providerOperationId:
      status.state === "processing"
        ? status.providerOperationId
        : status.state === "unknown"
          ? (status.result.providerOperationId ?? row.provider_operation_id)
          : row.provider_operation_id,
    providerPostId: row.provider_post_id,
    state: retry ? "retry" : "manual",
  };
}

function recordLookupOutcome(
  env: AutomationEnv,
  message: ReplyMessage,
  row: ReplyRow,
  execution: DistributionLookupExecution,
  transaction: SystemTransaction,
): Effect.Effect<boolean, DatabaseError> {
  const state = lookupState(execution, row);
  return Effect.gen(function* () {
    if (state.state === "succeeded") {
      yield* recordReplySuccess(
        env,
        message,
        row,
        state.providerOperationId,
        state.providerPostId,
        transaction,
      );
      return false;
    }
    if (state.state === "failed" && state.failure) {
      yield* recordReplyFailure(env, message, row, state.failure, false, transaction);
      return false;
    }

    yield* transaction(env, (client) =>
      Effect.gen(function* () {
        const error =
          state.failure?.message ?? "The provider reply outcome could not be confirmed.";
        const delay = replyReconciliationCadenceSeconds(row.reply_reconciliation_attempt_count + 1);
        yield* client.query(
          `UPDATE provider_operations
       SET status = 'needs_reconciliation', provider_operation_id = $2,
            provider_post_id = $3, error_class = $4, last_error = $5,
            completed_at = NULL, updated_at = now()
       WHERE id = $1`,
          [
            row.operation_database_id,
            state.providerOperationId,
            state.providerPostId,
            state.failure?.classification ?? "ambiguous",
            error,
          ],
        );
        yield* client.query(
          `UPDATE comments
       SET reply_status = 'needs_reconciliation', reply_error = $2,
           reply_provider_operation_id = $3,
           reply_provider_post_id = $4,
           reply_lease_expires_at = NULL, updated_at = now()
       WHERE id = $1 AND reply_status = 'needs_reconciliation'`,
          [row.comment_id, error, state.providerOperationId, state.providerPostId],
        );
        if (state.state === "retry") {
          yield* emitDelayedReconciliation(
            client,
            row,
            delay,
            message.traceparent,
            message.request_id ?? message.event_id,
          );
        }
        yield* markAccountReconnectRequired(client, row, state.failure, {
          requestId: message.request_id,
          traceparent: message.traceparent,
        });
        yield* finishJobLease(
          client,
          eventKey(message),
          state.state === "retry" ? "failed" : "succeeded",
          { error: state.state === "retry" ? error : undefined },
        );
      }),
    );
    return state.state === "retry";
  });
}

interface ReplySpanOutcome {
  readonly errorClass: string | null;
  readonly errorCode: string | null;
  readonly errorMessage: string | null;
  readonly providerOperationId: string | null;
  readonly providerPostId: string | null;
  readonly retryable: boolean | null;
  readonly status: "failed" | "pending" | "retrying" | "succeeded";
}

function sendSpanOutcome(execution: ProviderReplyExecution, retry: boolean): ReplySpanOutcome {
  const { result } = execution;
  const providerOperationId = result.providerOperationId ?? null;
  if (result.outcome === "confirmed_success") {
    const providerPostId = result.providerPostId ?? null;
    return {
      errorClass: null,
      errorCode: null,
      errorMessage: null,
      providerOperationId,
      providerPostId,
      retryable: null,
      status: providerPostId === null ? "pending" : "succeeded",
    };
  }
  return {
    errorClass: result.failure.classification,
    errorCode: result.failure.code,
    errorMessage: result.failure.message,
    providerOperationId,
    providerPostId: null,
    retryable: result.failure.retryable,
    status: retry ? "retrying" : "failed",
  };
}

function lookupSpanOutcome(state: LookupState, retry: boolean): ReplySpanOutcome {
  return {
    errorClass: state.failure?.classification ?? null,
    errorCode: state.failure?.code ?? null,
    errorMessage: state.failure?.message ?? null,
    providerOperationId: state.providerOperationId,
    providerPostId: state.providerPostId,
    retryable: state.failure?.retryable ?? (retry ? true : null),
    status:
      state.state === "succeeded" ? "succeeded" : state.state === "retry" ? "retrying" : "failed",
  };
}

function recordReplySpan(input: {
  readonly message: ReplyMessage;
  readonly outcome: ReplySpanOutcome;
  readonly phase: "lookup" | "send";
  readonly row: ReplyRow;
  readonly startedAt: number;
}): Effect.Effect<void> {
  const { message, outcome, phase, row, startedAt } = input;
  return recordActivitySpan({
    action: phase === "send" ? "comment.reply" : "comment.reply_reconcile",
    attempt: message.attempt ?? 1,
    brandProfileId: row.brand_profile_id,
    category: "inbox",
    details: {
      error_class: outcome.errorClass,
      provider_operation_id: outcome.providerOperationId,
      provider_post_id: outcome.providerPostId,
    },
    durationMs: elapsedMilliseconds(startedAt),
    errorCode: outcome.errorCode,
    errorMessage: outcome.errorMessage,
    orgId: row.org_id,
    platform: activityPlatform(row.platform),
    platformAccountId: row.platform_account_id,
    postId: row.post_id,
    retryable: outcome.retryable,
    status: outcome.status,
  });
}

interface ReplyPhaseInput {
  readonly decryptToken: (storedToken: string) => Promise<string>;
  readonly env: AutomationEnv;
  readonly message: ReplyMessage;
  readonly now: Date;
  readonly registry: ProviderRegistry;
  readonly requestContext: ProviderRequestContext;
  readonly row: ReplyRow;
  readonly startedAt: number;
  readonly transaction: SystemTransaction;
}

function runReplySendPhase(
  input: ReplyPhaseInput,
): Effect.Effect<boolean, AutomationJobError, ProviderService> {
  const { decryptToken, env, message, now, registry, requestContext, row, startedAt } = input;
  return Effect.gen(function* () {
    const execution = yield* executeProviderReplyEffect(
      registry,
      requestContext,
      {
        connectionStatus: row.connection_status ?? "unavailable",
        idempotencyKey: idempotencyKey(row.comment_id),
        platform: row.platform,
        providerAccountId: row.platform_user_id ?? undefined,
        providerCommentId: row.platform_comment_id,
        storedAccessToken: row.access_token ?? "",
        text: row.reply_text,
        tokenExpiresAt: row.token_expires_at === null ? null : new Date(row.token_expires_at),
      },
      { decryptToken },
      now,
    );
    const retry = yield* recordSendOutcome(env, message, row, execution, input.transaction).pipe(
      Effect.mapError(classifyJobError),
    );
    yield* recordReplySpan({
      message,
      outcome: sendSpanOutcome(execution, retry),
      phase: "send",
      row,
      startedAt,
    });
    return retry;
  });
}

function runReplyLookupPhase(
  input: ReplyPhaseInput,
): Effect.Effect<boolean, AutomationJobError, ProviderService> {
  const { decryptToken, env, message, now, registry, requestContext, row, startedAt } = input;
  return Effect.gen(function* () {
    const execution = yield* executeProviderLookupEffect(
      registry,
      requestContext,
      {
        connectionStatus: row.connection_status ?? "unavailable",
        platform: row.platform,
        providerAccountId: row.platform_user_id ?? undefined,
        providerOperationId: row.provider_operation_id,
        providerPostId: row.provider_post_id,
        storedAccessToken: row.access_token ?? "",
        tokenExpiresAt: row.token_expires_at === null ? null : new Date(row.token_expires_at),
      },
      { decryptToken },
      now,
    );
    const retry = yield* recordLookupOutcome(env, message, row, execution, input.transaction).pipe(
      Effect.mapError(classifyJobError),
    );
    const state = lookupState(execution, row);
    yield* recordReplySpan({
      message,
      outcome: lookupSpanOutcome(state, retry),
      phase: "lookup",
      row,
      startedAt,
    });
    return retry;
  });
}

function executeReplyMessage(
  env: AutomationEnv,
  message: ReplyMessage,
  dependencies: ReplyProcessingDependencies,
): Effect.Effect<"processed" | "skipped", AutomationJobError, ProviderService> {
  return Effect.gen(function* () {
    const startedAt = performance.now();
    if (!isOutboxMessage(message) || message.topic !== "comment.reply.requested") {
      return "skipped" as const;
    }
    const transaction = dependencies.transaction ?? withSystemTransactionEffect;
    const prepared = yield* prepare(env, message, transaction).pipe(
      Effect.mapError(classifyJobError),
    );
    if (prepared.outcome === "deferred") {
      return yield* Effect.fail(
        new RetryableJobError({
          cause: "RetryableReplyError",
          message: "reply event lease is still active",
        }),
      );
    }
    if (prepared.outcome === "skipped") return "skipped" as const;

    const registry = dependencies.providerRegistry ?? cachedProviderRegistryFromEnvironment(env);
    const decryptToken = dependencies.decryptToken ?? decryptStoredToken(env);
    const now = dependencies.now?.() ?? new Date();
    const requestContext: ProviderRequestContext = {
      environment: env.ENVIRONMENT,
      operationId: idempotencyKey(prepared.row.comment_id),
      requestId: message.request_id ?? message.event_id,
      ...(message.traceparent ? { traceparent: message.traceparent } : {}),
    };
    const phaseInput: ReplyPhaseInput = {
      decryptToken,
      env,
      message,
      now,
      registry,
      requestContext,
      row: prepared.row,
      startedAt,
      transaction,
    };
    const retry =
      prepared.phase === "send"
        ? yield* runReplySendPhase(phaseInput)
        : yield* runReplyLookupPhase(phaseInput);
    if (retry) {
      return yield* Effect.fail(
        new RetryableJobError({
          cause: "RetryableReplyError",
          message: "reply delivery should be retried",
        }),
      );
    }
    return "processed" as const;
  });
}

export function processReplyMessage(
  env: AutomationEnv,
  message: ReplyMessage,
  dependencies: ReplyProcessingDependencies = {},
): Effect.Effect<"processed" | "skipped", AutomationJobError, ProviderService> {
  return withActivityLogScope(
    env,
    outboxActivityCorrelation(message),
    executeReplyMessage(env, message, dependencies),
  );
}
