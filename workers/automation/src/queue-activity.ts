import { parseTraceparent, type ActivityLogWriter } from "@medias/observability";

import {
  createActivityLogBatch,
  type ActivityLogBatch,
  type ActivityLogRecorder,
} from "./activity-logs";
import type { AutomationEnv } from "./env";
import { queueOrganizationId, type ParsedQueueBody } from "./queue-message-context";

export function createQueueActivityLogBatch(
  env: AutomationEnv,
  writerFor?: (env: AutomationEnv) => ActivityLogWriter | null,
): ActivityLogBatch {
  return createActivityLogBatch(env, writerFor === undefined ? {} : { writer: writerFor(env) });
}

export function queueActivityRecorder(
  batch: ActivityLogBatch,
  parsed: ParsedQueueBody,
  correlation: { readonly requestId?: string; readonly traceId: string },
  rawTraceparent: string | null | undefined,
): ActivityLogRecorder {
  const requestId =
    parsed.kind === "provider_sync"
      ? (parsed.message.request_id ?? parsed.message.event_id)
      : correlation.requestId;
  return batch.recorder({
    orgId: queueOrganizationId(parsed),
    traceId: correlation.traceId,
    requestId: requestId ?? null,
    parentSpanId: parseTraceparent(rawTraceparent)?.spanId ?? null,
    attempt: parsed.kind === "outbox" ? (parsed.message.attempt ?? 1) : 1,
  });
}

export function queueTraceContext(parsed: ParsedQueueBody) {
  const rawTraceparent =
    parsed.kind === "outbox" || parsed.kind === "provider_sync"
      ? parsed.message.traceparent
      : undefined;
  return {
    propagatedTraceparent: parseTraceparent(rawTraceparent) ? (rawTraceparent ?? null) : null,
    rawTraceparent,
  };
}
