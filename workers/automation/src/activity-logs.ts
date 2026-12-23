import { isPlatform } from "@medias/domain";
import { Cause, Context, Effect, Exit, Layer, Option } from "effect";
import {
  createActivityLogWriter,
  createTraceId,
  errorDiagnostic,
  log,
  parseTraceparent,
  sanitizeActivityLogInput,
  type ActivityLogDetails,
  type ActivityLogHttpMethod,
  type ActivityLogInput,
  type ActivityLogPlatform,
  type ActivityLogService,
  type ActivityLogSource,
  type ActivityLogStatus,
  type ActivityLogWriter,
} from "@medias/observability";

import { withSystemTransactionEffect } from "./database";
import { runJobProgram } from "./effect/boundary";
import { AmbiguousJobError, RetryableJobError, TerminalJobError } from "./effect/job-errors";
import type { AutomationEnv } from "./env";
import type { OutboxMessage } from "./messages";

export interface ActivityLogRecorder {
  readonly bound?: boolean;
  readonly record: (input: ActivityLogEventInput) => void;
}

export const inactiveActivityLogRecorder: ActivityLogRecorder = {
  bound: false,
  record: () => undefined,
};

export class ActivityLogRecorderService extends Context.Service<
  ActivityLogRecorderService,
  ActivityLogRecorder
>()("@medias/automation/ActivityLogRecorder") {}

export type ActivityLogEventInput = Omit<
  ActivityLogInput,
  | "orgId"
  | "traceId"
  | "requestId"
  | "spanId"
  | "parentSpanId"
  | "occurredAt"
  | "attempt"
  | "source"
  | "service"
> & {
  readonly orgId?: string | null | undefined;
  readonly traceId?: string | null | undefined;
  readonly requestId?: string | null | undefined;
  readonly spanId?: string | null | undefined;
  readonly parentSpanId?: string | null | undefined;
  readonly occurredAt?: string | Date | null | undefined;
  readonly attempt?: number | null | undefined;
  readonly source?: ActivityLogSource | undefined;
  readonly service?: ActivityLogService | undefined;
};

export interface ActivityLogCorrelation {
  readonly orgId?: string | null | undefined;
  readonly traceId: string;
  readonly requestId?: string | null | undefined;
  readonly parentSpanId?: string | null | undefined;
  readonly attempt?: number | null | undefined;
}

export interface ActivityLogBatch {
  readonly flush: () => Promise<void>;
  readonly recorder: (correlation: ActivityLogCorrelation) => ActivityLogRecorder;
}

export interface ActivityLogBatchOptions {
  readonly maxEntries?: number;
  readonly writer?: ActivityLogWriter | null | undefined;
}

export interface ActivityErrorFields {
  readonly errorCode: string | null;
  readonly errorMessage: string | null;
  readonly retryable: boolean | null;
}

const defaultMaxEntries = 1_000;

export function activityPlatform(value: string | null | undefined): ActivityLogPlatform | null {
  return value !== null && value !== undefined && isPlatform(value) ? value : null;
}

export function automationErrorFields(cause: unknown): ActivityErrorFields {
  if (cause instanceof TerminalJobError) {
    return { errorCode: cause.code, errorMessage: cause.message, retryable: false };
  }
  if (cause instanceof AmbiguousJobError) {
    return { errorCode: cause.code, errorMessage: cause.message, retryable: false };
  }
  if (cause instanceof RetryableJobError) {
    return {
      errorCode: cause.cause ?? "retryable_job_error",
      errorMessage: cause.message,
      retryable: true,
    };
  }
  if (cause instanceof Error) {
    return {
      errorCode: cause.name === "" ? "job_error" : cause.name,
      errorMessage: cause.message,
      retryable: null,
    };
  }
  return { errorCode: "job_error", errorMessage: "unknown job error", retryable: null };
}

export function outboxActivityCorrelation(message: OutboxMessage): ActivityLogCorrelation {
  const traceparent = parseTraceparent(message.traceparent);
  const requestId = message.request_id ?? null;
  return {
    orgId: message.organization_id,
    traceId: traceparent?.traceId ?? createTraceId(undefined, requestId ?? message.event_id),
    requestId,
    parentSpanId: traceparent?.spanId ?? null,
    attempt: message.attempt ?? null,
  };
}

function randomSpanId(): string {
  return crypto.randomUUID().replaceAll("-", "").slice(0, 16);
}

function activityLogWriterFor(env: AutomationEnv): ActivityLogWriter | null {
  if (!env.DB_SYSTEM?.connectionString?.trim()) return null;
  return createActivityLogWriter({
    env,
    service: "automation",
    runTransaction: async (operation) => {
      const exit = await runJobProgram(
        withSystemTransactionEffect(env, (client) =>
          operation({
            query: (text, values) => client.query(text, values),
          }),
        ),
        Layer.empty,
      );
      if (Exit.isSuccess(exit)) return exit.value;
      throw Cause.squash(exit.cause);
    },
  });
}

function logActivityFailure(input: {
  readonly cause: unknown;
  readonly env?: AutomationEnv;
  readonly errorCode: string;
  readonly event: string;
  readonly level: "error" | "warn";
  readonly outcome: "failed" | "skipped";
  readonly traceId: string;
}): void {
  log(
    input.level,
    {
      environment: input.env?.ENVIRONMENT ?? "unknown",
      service: "automation",
      trace_id: input.traceId,
      version: input.env?.VERSION ?? "unknown",
    },
    {
      error_code: input.errorCode,
      event: input.event,
      outcome: input.outcome,
      retry_class: "none",
      ...errorDiagnostic(input.cause),
    },
  );
}

function logInvalidEntry(env: AutomationEnv, cause: unknown, traceId: string): void {
  logActivityFailure({
    cause,
    env,
    errorCode: "activity_log_entry_invalid",
    event: "activity_log_entry_dropped",
    level: "warn",
    outcome: "skipped",
    traceId,
  });
}

function logFlushFailure(env: AutomationEnv, cause: unknown): void {
  logActivityFailure({
    cause,
    env,
    errorCode: "activity_log_flush_failed",
    event: "activity_log_flush_failed",
    level: "error",
    outcome: "failed",
    traceId: "activity-logs",
  });
}

export function createActivityLogBatch(
  env: AutomationEnv,
  options: ActivityLogBatchOptions = {},
): ActivityLogBatch {
  const writer = options.writer === undefined ? activityLogWriterFor(env) : options.writer;
  const maxEntries = options.maxEntries ?? defaultMaxEntries;
  const entries: ActivityLogInput[] = [];

  const recordFor =
    (base: ActivityLogCorrelation) =>
    (input: ActivityLogEventInput): void => {
      if (writer === null || writer === undefined || entries.length >= maxEntries) return;
      const orgId = input.orgId ?? base.orgId;
      if (!orgId) return;
      const traceId = input.traceId ?? base.traceId;
      const candidate: ActivityLogInput = {
        ...input,
        orgId,
        traceId,
        requestId: input.requestId === undefined ? (base.requestId ?? null) : input.requestId,
        spanId: input.spanId === undefined ? randomSpanId() : input.spanId,
        parentSpanId:
          input.parentSpanId === undefined ? (base.parentSpanId ?? null) : input.parentSpanId,
        occurredAt: input.occurredAt ?? new Date().toISOString(),
        attempt: input.attempt ?? base.attempt ?? 1,
        source: input.source ?? "automation",
        service: input.service ?? "automation",
      };
      try {
        entries.push(sanitizeActivityLogInput(candidate, { service: "automation" }));
      } catch (cause) {
        logInvalidEntry(env, cause, traceId);
        return;
      }
    };

  return {
    recorder: (correlation) => {
      const record = recordFor(correlation);
      return { bound: true, record };
    },
    async flush() {
      if (entries.length === 0 || writer === null || writer === undefined) return;
      const batch = entries.splice(0);
      try {
        await writer.writeBatch(batch);
      } catch (cause) {
        logFlushFailure(env, cause);
      }
    },
  };
}

export function recordActivityLog(input: ActivityLogEventInput): Effect.Effect<void> {
  return Effect.serviceOption(ActivityLogRecorderService).pipe(
    Effect.map((recorder) => {
      if (Option.isNone(recorder)) return undefined;
      try {
        recorder.value.record(input);
      } catch (cause) {
        logActivityFailure({
          cause,
          errorCode: "activity_log_record_failed",
          event: "activity_log_record_failed",
          level: "warn",
          outcome: "skipped",
          traceId: input.traceId ?? "activity-logs",
        });
      }
      return undefined;
    }),
  );
}

export function withActivityLogScope<A, E, R>(
  env: AutomationEnv,
  correlation: ActivityLogCorrelation,
  program: Effect.Effect<A, E, R>,
): Effect.Effect<A, E, R> {
  return Effect.suspend(() =>
    Effect.gen(function* () {
      const existing = yield* Effect.serviceOption(ActivityLogRecorderService);
      if (Option.isSome(existing) && existing.value.bound === true) return yield* program;
      const batch = createActivityLogBatch(env);
      const recorder = batch.recorder(correlation);
      const exit = yield* program.pipe(
        Effect.provideService(ActivityLogRecorderService, recorder),
        Effect.exit,
      );
      yield* Effect.promise(() => batch.flush());
      if (Exit.isSuccess(exit)) return exit.value;
      return yield* Effect.failCause(exit.cause);
    }),
  );
}

export interface ActivityLogSpanValues {
  readonly action: string;
  readonly assetId?: string | null;
  readonly attempt?: number | null;
  readonly brandProfileId?: string | null;
  readonly category: ActivityLogInput["category"];
  readonly details?: ActivityLogDetails;
  readonly distributionId?: string | null;
  readonly durationMs?: number | null;
  readonly errorCode?: string | null;
  readonly errorMessage?: string | null;
  readonly httpMethod?: ActivityLogHttpMethod | null;
  readonly httpStatus?: number | null;
  readonly orgId?: string | null;
  readonly parentSpanId?: string | null;
  readonly platform?: ActivityLogPlatform | null;
  readonly platformAccountId?: string | null;
  readonly postId?: string | null;
  readonly retryable?: boolean | null;
  readonly route?: string | null;
  readonly source?: ActivityLogSource;
  readonly spanId?: string | null;
  readonly status: ActivityLogStatus;
  readonly summary?: string | null;
}

export function recordActivitySpan(values: ActivityLogSpanValues): Effect.Effect<void> {
  return recordActivityLog({
    ...values,
    source: values.source ?? "automation",
    service: "automation",
  });
}
