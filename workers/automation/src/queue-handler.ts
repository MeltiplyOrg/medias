import {
  addNativeFollowsFromLink,
  elapsedMilliseconds,
  withNativeSpan,
} from "@medias/observability";
import type { ProviderService } from "@medias/providers";
import type { ReportingService } from "@medias/reporting";
import { Effect } from "effect";

import type { ActivityLogBatch } from "./activity-logs";
import type { AssetJobProcessor } from "./assets";
import {
  createQueueActivityLogBatch,
  queueActivityRecorder,
  queueTraceContext,
} from "./queue-activity";
import { settleQueueOutcome } from "./queue-outcome";
import {
  AssetWorkflowDispatcher,
  classifyJobError,
  configureJobLogging,
  jobScope,
  ReplyWorkflowDispatcher,
  runJobProgram,
  TerminalJobError,
  type AutomationJobError,
  type QueuePublisher,
} from "./effect/index";
import type { AutomationEnv } from "./env";
import {
  runDirectProgram,
  scheduleEagerOutboxRelay,
  withLazyModule,
  type AutomationDependencies,
  type WaitUntilExecutionContext,
} from "./handler-support";
import type { OutboxMessage, ProviderSyncMessage } from "./messages";
import {
  beginQueueFlow,
  parseQueueBody,
  queueCorrelation,
  queueEvent,
  queueJob,
  queueOrganizationId,
  queueProvider,
  type ParsedQueueBody,
} from "./queue-message-context";

interface QueueDispatchers {
  enqueueReplyWorkflow: (
    env: AutomationEnv,
    message: OutboxMessage,
  ) => Effect.Effect<"enqueued", AutomationJobError, ReplyWorkflowDispatcher>;
  enqueueAssetWorkflow: (
    env: AutomationEnv,
    message: OutboxMessage,
  ) => Effect.Effect<"enqueued", AutomationJobError, AssetWorkflowDispatcher>;
  processDistribution: (
    env: AutomationEnv,
    message: OutboxMessage,
  ) => Effect.Effect<
    "processed" | "skipped",
    AutomationJobError,
    ProviderService | QueuePublisher | ReportingService
  >;
  processProviderSync: (
    env: AutomationEnv,
    message: ProviderSyncMessage,
  ) => Effect.Effect<"processed" | "skipped", AutomationJobError, ProviderService | QueuePublisher>;
  processChannelRevocation: (
    env: AutomationEnv,
    message: OutboxMessage,
  ) => Effect.Effect<"processed" | "skipped", AutomationJobError>;
}

function buildQueueDispatchers(dependencies: AutomationDependencies): QueueDispatchers {
  const replyEnqueueOverride = dependencies.replyWorkflowEnqueue;
  const assetEnqueueOverride = dependencies.assetWorkflowEnqueue;
  return {
    processProviderSync: withLazyModule(
      dependencies.providerSyncProcessor,
      () => import("./provider-sync"),
      (module, env, message) => module.processProviderSyncMessage(env, message),
    ),
    enqueueReplyWorkflow: replyEnqueueOverride
      ? (env, message) => Effect.suspend(() => replyEnqueueOverride(env, message))
      : (_env, message) =>
          Effect.gen(function* () {
            const dispatcher = yield* ReplyWorkflowDispatcher;
            return yield* dispatcher.enqueue(message);
          }).pipe(Effect.mapError(classifyJobError)),
    enqueueAssetWorkflow: assetEnqueueOverride
      ? (env, message) => Effect.suspend(() => assetEnqueueOverride(env, message))
      : (_env, message) =>
          Effect.gen(function* () {
            const dispatcher = yield* AssetWorkflowDispatcher;
            return yield* dispatcher.enqueue(message);
          }).pipe(Effect.mapError(classifyJobError)),
    processDistribution: withLazyModule(
      dependencies.distributionProcessor,
      () => import("./distribution"),
      (module, env, message) =>
        module.processDistributionMessage(env, message, {
          providerRegistry: dependencies.providerRegistry,
        }),
    ),
    processChannelRevocation: withLazyModule(
      dependencies.channelRevocationProcessor,
      () => import("./channel-revocation"),
      (module, env, message) => module.processChannelRevocationMessage(env, message),
    ),
  };
}

function dispatchQueueMessage(
  env: AutomationEnv,
  parsed: ParsedQueueBody,
  dispatchers: QueueDispatchers,
  processorFor: () => Promise<AssetJobProcessor>,
): Effect.Effect<
  string,
  AutomationJobError,
  | ProviderService
  | ReplyWorkflowDispatcher
  | AssetWorkflowDispatcher
  | QueuePublisher
  | ReportingService
> {
  if (parsed.kind === "provider_sync") {
    return dispatchers.processProviderSync(env, parsed.message);
  }
  if (parsed.kind === "outbox") {
    const { message } = parsed;
    if (message.topic.startsWith("distribution.")) {
      return dispatchers.processDistribution(env, message);
    }
    if (message.topic === "channel.revocation.requested") {
      return dispatchers.processChannelRevocation(env, message);
    }
    if (message.topic === "comment.reply.requested") {
      return dispatchers.enqueueReplyWorkflow(env, message);
    }
    if (message.topic === "asset.processing.requested") {
      return dispatchers.enqueueAssetWorkflow(env, message);
    }
    if (message.topic === "notification.delivery.requested") {
      return Effect.flatMap(
        Effect.tryPromise({
          catch: (cause) => classifyJobError(cause),
          try: () => import("./notifications"),
        }),
        (module) => module.processNotificationMessage(env, message),
      );
    }
    return Effect.flatMap(
      Effect.tryPromise({
        catch: (cause) => classifyJobError(cause),
        try: () => processorFor(),
      }),
      (processor) => processor.process(message),
    );
  }
  return Effect.fail(
    new TerminalJobError({
      code: "unknown_message_type",
      message: "unsupported queue message reached the dispatcher",
    }),
  );
}

interface BatchConsumeContext {
  readonly activityLogBatch: ActivityLogBatch;
  readonly dependencies: AutomationDependencies;
  readonly dispatchers: QueueDispatchers;
  readonly env: AutomationEnv;
  readonly executionCtx: WaitUntilExecutionContext;
  readonly provider: string | undefined;
  readonly queue: string;
  readonly resolveAssetProcessor: () => Promise<AssetJobProcessor>;
}

async function consumeQueueMessage(
  batchCtx: BatchConsumeContext,
  message: Message<unknown>,
): Promise<boolean> {
  const startedAt = performance.now();
  const parsed = parseQueueBody(message);
  const correlation = queueCorrelation(parsed, message.id);
  const event = queueEvent(parsed);
  const job = queueJob(parsed);
  const { propagatedTraceparent, rawTraceparent } = queueTraceContext(parsed);
  const activityLogRecorder = queueActivityRecorder(
    batchCtx.activityLogBatch,
    parsed,
    correlation,
    rawTraceparent,
  );
  const scope = jobScope(
    batchCtx.env,
    {
      jobId: correlation.jobId,
      queue: batchCtx.queue,
      ...(correlation.requestId ? { requestId: correlation.requestId } : {}),
      source: "queue",
      traceId: correlation.traceId,
      ...(propagatedTraceparent ? { traceparent: propagatedTraceparent } : {}),
    },
    {
      activityLog: activityLogRecorder,
      ...(batchCtx.dependencies.providerRegistry
        ? { providerRegistry: batchCtx.dependencies.providerRegistry }
        : {}),
      ...(batchCtx.dependencies.queuePublisherLayer
        ? { queuePublisherLayer: batchCtx.dependencies.queuePublisherLayer(batchCtx.env) }
        : {}),
    },
  );
  const flow = await beginQueueFlow(batchCtx.env, {
    correlation,
    event,
    job,
    organizationId: queueOrganizationId(parsed),
    provider: batchCtx.provider,
    queue: batchCtx.queue,
  });
  const program = dispatchQueueMessage(
    batchCtx.env,
    parsed,
    batchCtx.dispatchers,
    batchCtx.resolveAssetProcessor,
  );
  const exit = await withNativeSpan(
    `queue.process ${job}`,
    {
      "messaging.destination.name": batchCtx.queue,
      "messaging.message.id": message.id,
      "messaging.operation": "process",
      "messaging.system": "cloudflare_queues",
    },
    (span) => {
      addNativeFollowsFromLink(span, rawTraceparent);
      return runJobProgram(program, scope.runtimeLayer);
    },
  );
  return settleQueueOutcome(
    {
      env: batchCtx.env,
      event,
      executionCtx: batchCtx.executionCtx,
      flow,
      job,
      latencyMs: elapsedMilliseconds(startedAt),
      message,
      parsed,
      provider: batchCtx.provider,
      queue: batchCtx.queue,
      scope,
    },
    exit,
  );
}

export function createQueueHandler(
  dependencies: AutomationDependencies,
  processorFor: (env: AutomationEnv) => AssetJobProcessor | Promise<AssetJobProcessor>,
) {
  const dispatchers = buildQueueDispatchers(dependencies);
  return async (
    batch: MessageBatch<unknown>,
    bindings: AutomationEnv,
    executionCtx: WaitUntilExecutionContext,
  ) => {
    const env = { ...bindings };
    configureJobLogging(env);
    let assetProcessor: Promise<AssetJobProcessor> | undefined;
    const provider = queueProvider(batch.queue);
    if (
      env.PUBLISH_BATCH_CONCURRENCY !== undefined &&
      env.PUBLISH_BATCH_CONCURRENCY !== "1" &&
      env.PUBLISH_BATCH_CONCURRENCY !== "2"
    ) {
      throw new RangeError("PUBLISH_BATCH_CONCURRENCY must be 1 or 2");
    }
    const activityLogBatch = createQueueActivityLogBatch(env, dependencies.activityLogWriterFor);
    const batchCtx: BatchConsumeContext = {
      activityLogBatch,
      dependencies,
      dispatchers,
      env,
      executionCtx,
      provider,
      queue: batch.queue,
      resolveAssetProcessor: () => (assetProcessor ??= Promise.resolve(processorFor(env))),
    };
    let eagerRelayPending = false;
    const consume = async (message: Message<unknown>) => {
      if (await consumeQueueMessage(batchCtx, message)) eagerRelayPending = true;
    };
    try {
      if (provider && env.PUBLISH_BATCH_CONCURRENCY === "2") {
        const { consumePublishPartitions, partitionPublishBatch } = await import("./publish-batch");
        const partitions = await runDirectProgram(env, partitionPublishBatch(env, batch.messages));
        await consumePublishPartitions(partitions, consume, 2);
      } else {
        for (const message of batch.messages) await consume(message);
      }
    } finally {
      await activityLogBatch.flush();
    }
    if (eagerRelayPending) {
      scheduleEagerOutboxRelay(
        executionCtx,
        env,
        dependencies.relay,
        dependencies.queuePublisherLayer,
      );
    }
  };
}
