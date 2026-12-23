import { log } from "@medias/observability";
import { Exit, Predicate } from "effect";

import { queueDiagnosticReport, registerDiagnostic } from "./diagnostic-reporting";
import {
  exitToJobOutcome,
  queueBackoffDelaySeconds,
  type AutomationJobError,
  type JobScope,
} from "./effect/index";
import type { AutomationEnv } from "./env";
import type { WaitUntilExecutionContext } from "./handler-support";
import { queueTopic, type beginQueueFlow, type ParsedQueueBody } from "./queue-message-context";

export type QueueOutcomeContext = {
  readonly env: AutomationEnv;
  readonly event: string;
  readonly executionCtx: WaitUntilExecutionContext;
  readonly flow: Awaited<ReturnType<typeof beginQueueFlow>>;
  readonly job: string;
  readonly latencyMs: number;
  readonly message: Message<unknown>;
  readonly parsed: ParsedQueueBody;
  readonly provider: string | undefined;
  readonly queue: string;
  readonly scope: JobScope;
};

type JobOutcomeResult = ReturnType<typeof exitToJobOutcome>;

async function settleNonProcessedOutcome(
  ctx: QueueOutcomeContext,
  outcome: "rejected" | "ambiguous" | "retry",
  result: JobOutcomeResult,
) {
  const isRetry = outcome === "retry";
  const flowStatus = outcome === "ambiguous" ? "succeeded" : "failed";
  const level = isRetry ? "error" : "warn";
  const retryClass =
    outcome === "rejected" ? "none" : outcome === "ambiguous" ? "reconciliation" : "queue_backoff";
  if (isRetry) {
    await ctx.flow?.finish(flowStatus);
    ctx.message.retry({ delaySeconds: queueBackoffDelaySeconds(ctx.message.attempts) });
  } else {
    ctx.message.ack();
    await ctx.flow?.finish(flowStatus);
  }
  log(level, ctx.scope.logContext, {
    attempts: ctx.message.attempts,
    ...(result.diagnostic ?? (isRetry ? { error_code: "queue_job_failed" } : {})),
    event: ctx.event,
    job: ctx.job,
    latency_ms: ctx.latencyMs,
    message_id: ctx.message.id,
    outcome,
    ...(ctx.provider ? { provider: ctx.provider } : {}),
    queue: ctx.queue,
    retry_class: retryClass,
  });
  const topic = queueTopic(ctx.parsed);
  registerDiagnostic(
    ctx.executionCtx,
    ctx.env,
    queueDiagnosticReport(result.failure, {
      outcome,
      ...(ctx.provider ? { provider: ctx.provider } : {}),
      ...(topic ? { topic } : {}),
    }),
    ctx.scope.logContext,
  );
}

export async function settleQueueOutcome(
  ctx: QueueOutcomeContext,
  exit: Exit.Exit<string, AutomationJobError>,
): Promise<boolean> {
  const result = exitToJobOutcome(exit);
  if (result.outcome !== "processed") {
    await settleNonProcessedOutcome(ctx, result.outcome, result);
    return false;
  }
  ctx.message.ack();
  await ctx.flow?.finish("succeeded");
  const processorOutcome =
    Exit.isSuccess(exit) && Predicate.isString(exit.value) ? exit.value : "processed";
  log("info", ctx.scope.logContext, {
    attempts: ctx.message.attempts,
    event: ctx.event,
    job: ctx.job,
    latency_ms: ctx.latencyMs,
    message_id: ctx.message.id,
    outcome: processorOutcome,
    ...(ctx.provider ? { provider: ctx.provider } : {}),
    queue: ctx.queue,
    retry_class: "none",
    ...(ctx.parsed.kind === "provider_sync" ? { workload: ctx.parsed.message.workload } : {}),
  });
  return ctx.parsed.kind === "outbox" && ctx.parsed.message.topic.startsWith("distribution.");
}
