import type { ActivityLogInput, ActivityLogWriter } from "@medias/observability";
import { createExecutionContext, createMessageBatch, env, getQueueResult } from "cloudflare:test";
import { Effect } from "effect";
import { describe, expect, it } from "vite-plus/test";

import { recordActivityLog } from "../src/activity-logs";
import { createAutomationHandler } from "../src/handler";
import type { OutboxMessage } from "../src/messages";

const organizationId = "00000000-0000-4000-8000-000000000001";

function distributionMessage(index: number, traceparent?: string): OutboxMessage {
  return {
    aggregate_id: `00000000-0000-4000-8000-00000000030${index}`,
    attempt: 1,
    event_id: `00000000-0000-4000-8000-00000000010${index}`,
    organization_id: organizationId,
    payload: { distribution_id: `00000000-0000-4000-8000-00000000030${index}` },
    request_id: `request-batch-${index}`,
    ...(traceparent ? { traceparent } : {}),
    topic: "distribution.publish.requested",
    type: "outbox.event",
    version: 1,
  };
}

function batchOf(messages: readonly OutboxMessage[]) {
  return createMessageBatch(
    "medias-publish-youtube-test",
    messages.map((body, index) => ({
      attempts: 1,
      body,
      id: `batch-message-${index}`,
      timestamp: new Date("2026-01-01T00:00:00Z"),
    })),
  );
}

function handlerWithWriter(writer: ActivityLogWriter) {
  return createAutomationHandler({
    activityLogWriterFor: () => writer,
    distributionProcessor: (_targetEnv, message) =>
      Effect.gen(function* () {
        yield* recordActivityLog({
          category: "publishing",
          action: "distribution.publish",
          status: "succeeded",
          distributionId: message.aggregate_id,
        });
        return "processed" as const;
      }),
  });
}

describe("queue activity log batching", () => {
  it("flushes once per real batch and preserves exact trace/request ids", async () => {
    const calls: ActivityLogInput[][] = [];
    const writer: ActivityLogWriter = {
      async writeBatch(entries) {
        calls.push(entries.map((entry) => structuredClone(entry)));
      },
    };
    const handler = handlerWithWriter(writer);
    const batch = batchOf([
      distributionMessage(1, "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01"),
      distributionMessage(2, "00-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa-bbbbbbbbbbbbbbbb-01"),
    ]);
    const context = createExecutionContext();
    await handler.queue?.(batch, env, context);
    const result = await getQueueResult(batch, context);

    expect(result.explicitAcks).toEqual(["batch-message-0", "batch-message-1"]);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toHaveLength(2);
    expect(calls[0]?.[0]).toMatchObject({
      orgId: organizationId,
      traceId: "4bf92f3577b34da6a3ce929d0e0e4736",
      requestId: "request-batch-1",
      parentSpanId: "00f067aa0ba902b7",
      category: "publishing",
      action: "distribution.publish",
      attempt: 1,
    });
    expect(calls[0]?.[1]).toMatchObject({
      orgId: organizationId,
      traceId: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      requestId: "request-batch-2",
      parentSpanId: "bbbbbbbbbbbbbbbb",
    });
  });

  it("keeps queue jobs acked when the activity log writer fails", async () => {
    let calls = 0;
    const writer: ActivityLogWriter = {
      async writeBatch() {
        calls += 1;
        throw new Error("activity log storage unavailable");
      },
    };
    const handler = handlerWithWriter(writer);
    const batch = batchOf([distributionMessage(3)]);
    const context = createExecutionContext();
    await expect(handler.queue?.(batch, env, context)).resolves.toBeUndefined();
    const result = await getQueueResult(batch, context);

    expect(calls).toBe(1);
    expect(result.explicitAcks).toEqual(["batch-message-0"]);
    expect(result.retryMessages).toEqual([]);
  });
});
