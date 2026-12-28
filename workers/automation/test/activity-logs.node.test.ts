import type { ActivityLogInput, ActivityLogWriter } from "@medias/observability";
import { Effect, Exit } from "effect";
import { describe, expect, it } from "vite-plus/test";

import {
  ActivityLogRecorderService,
  activityPlatform,
  automationErrorFields,
  createActivityLogBatch,
  outboxActivityCorrelation,
  recordActivityLog,
  withActivityLogScope,
} from "../src/activity-logs";
import { RetryableJobError, TerminalJobError } from "../src/effect/job-errors";
import type { AutomationEnv } from "../src/env";
import type { OutboxMessage } from "../src/messages";

const env: AutomationEnv = { ENVIRONMENT: "test", VERSION: "test" };

const traceparent = "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01";

function outboxMessage(overrides: Partial<OutboxMessage> = {}): OutboxMessage {
  return {
    aggregate_id: "00000000-0000-4000-8000-000000000301",
    attempt: 2,
    event_id: "00000000-0000-4000-8000-000000000101",
    organization_id: "00000000-0000-4000-8000-000000000001",
    payload: { distribution_id: "00000000-0000-4000-8000-000000000301" },
    request_id: "request-abc-123",
    traceparent,
    topic: "distribution.publish.requested",
    type: "outbox.event",
    version: 1,
    ...overrides,
  };
}

function fakeWriter(options: { fail?: boolean } = {}) {
  const calls: ActivityLogInput[][] = [];
  const writer: ActivityLogWriter = {
    async writeBatch(entries) {
      calls.push(entries.map((entry) => structuredClone(entry)));
      if (options.fail) throw new Error("write failed");
    },
  };
  return { calls, writer };
}

describe("automation activity log batching", () => {
  it("fills correlation defaults, sanitizes entries, and flushes once", async () => {
    const { calls, writer } = fakeWriter();
    const batch = createActivityLogBatch(env, { writer });
    const recorder = batch.recorder({
      orgId: "00000000-0000-4000-8000-000000000001",
      traceId: "4bf92f3577b34da6a3ce929d0e0e4736",
      requestId: "request-abc-123",
      parentSpanId: "00f067aa0ba902b7",
      attempt: 2,
    });

    recorder.record({
      category: "publishing",
      action: "distribution.publish",
      status: "succeeded",
      details: {
        authorization: "Bearer secret-token-value",
        content_type: "image/png",
      },
    });
    recorder.record({
      category: "media",
      action: "asset.inspect",
      status: "failed",
      errorCode: "unsupported_media",
      errorMessage: "bad access_token=super-secret",
      assetId: "00000000-0000-4000-8000-000000000401",
    });

    await batch.flush();
    expect(calls).toHaveLength(1);
    expect(calls[0]).toHaveLength(2);
    const [first, second] = calls[0] ?? [];
    expect(first).toMatchObject({
      orgId: "00000000-0000-4000-8000-000000000001",
      traceId: "4bf92f3577b34da6a3ce929d0e0e4736",
      requestId: "request-abc-123",
      parentSpanId: "00f067aa0ba902b7",
      attempt: 2,
      category: "publishing",
      action: "distribution.publish",
      status: "succeeded",
      source: "automation",
      service: "automation",
    });
    expect(first?.spanId).toMatch(/^[\da-f]{16}$/);
    expect(first?.details).toMatchObject({
      authorization: "[REDACTED]",
      content_type: "image/png",
    });
    expect(second?.details).toBeDefined();
    expect(second?.assetId).toBe("00000000-0000-4000-8000-000000000401");
    expect(second?.errorMessage).not.toContain("super-secret");
    expect(second?.spanId).not.toBe(first?.spanId);
    const serialized = JSON.stringify(calls);
    expect(serialized).not.toContain("secret-token-value");
    expect(serialized).not.toContain("super-secret");

    await batch.flush();
    expect(calls).toHaveLength(1);
  });

  it("drops invalid entries without dropping the valid batch and enforces maxPending", async () => {
    const { calls, writer } = fakeWriter();
    const batch = createActivityLogBatch(env, { maxEntries: 2, writer });
    const recorder = batch.recorder({
      traceId: "trace-string-123",
      requestId: "request-1",
    });
    recorder.record({
      orgId: "not-a-uuid",
      category: "publishing",
      action: "distribution.publish",
      status: "succeeded",
    });
    recorder.record({
      orgId: "00000000-0000-4000-8000-000000000001",
      category: "publishing",
      action: "distribution.publish",
      status: "succeeded",
    });
    recorder.record({
      orgId: "00000000-0000-4000-8000-000000000001",
      category: "media",
      action: "asset.promote",
      status: "succeeded",
    });
    recorder.record({
      orgId: "00000000-0000-4000-8000-000000000001",
      category: "media",
      action: "asset.delete",
      status: "succeeded",
    });

    await batch.flush();
    expect(calls[0]?.map((entry) => entry.action)).toEqual([
      "distribution.publish",
      "asset.promote",
    ]);
    await batch.flush();
    expect(calls).toHaveLength(1);
  });

  it("never rejects flush when the writer fails", async () => {
    const { calls, writer } = fakeWriter({ fail: true });
    const batch = createActivityLogBatch(env, { writer });
    batch.recorder({ traceId: "trace-string-123" }).record({
      orgId: "00000000-0000-4000-8000-000000000001",
      category: "publishing",
      action: "distribution.publish",
      status: "succeeded",
    });

    await expect(batch.flush()).resolves.toBeUndefined();
    expect(calls).toHaveLength(1);
    await expect(batch.flush()).resolves.toBeUndefined();
    expect(calls).toHaveLength(1);
  });
});

describe("automation activity correlation and error fields", () => {
  it("derives trace_id from the outbox traceparent and preserves request_id", () => {
    expect(outboxActivityCorrelation(outboxMessage())).toEqual({
      orgId: "00000000-0000-4000-8000-000000000001",
      traceId: "4bf92f3577b34da6a3ce929d0e0e4736",
      requestId: "request-abc-123",
      parentSpanId: "00f067aa0ba902b7",
      attempt: 2,
    });
    expect(
      outboxActivityCorrelation(
        outboxMessage({ traceparent: null, request_id: "request-fallback-1" }),
      ),
    ).toMatchObject({
      traceId: "request-fallback-1",
      parentSpanId: null,
      requestId: "request-fallback-1",
    });
    expect(
      outboxActivityCorrelation(outboxMessage({ traceparent: null, request_id: null })),
    ).toMatchObject({
      traceId: "00000000-0000-4000-8000-000000000101",
      requestId: null,
    });
  });

  it("keeps terminal and retryable error codes distinct", () => {
    expect(
      automationErrorFields(new TerminalJobError({ code: "bad_payload", message: "bad" })),
    ).toEqual({ errorCode: "bad_payload", errorMessage: "bad", retryable: false });
    expect(
      automationErrorFields(new RetryableJobError({ cause: "busy", message: "try later" })),
    ).toEqual({ errorCode: "busy", errorMessage: "try later", retryable: true });
    expect(automationErrorFields(new Error("boom"))).toEqual({
      errorCode: "Error",
      errorMessage: "boom",
      retryable: null,
    });
  });

  it("validates platform names and leaves direct runs safe without DB", async () => {
    expect(activityPlatform("youtube")).toBe("youtube");
    expect(activityPlatform("pinterest")).toBeNull();
    await expect(
      Effect.runPromise(
        withActivityLogScope(env, { traceId: "trace-string-123" }, Effect.succeed("done")),
      ),
    ).resolves.toBe("done");
    const exit = await Effect.runPromiseExit(
      withActivityLogScope(
        env,
        { traceId: "trace-string-123" },
        Effect.fail(new TerminalJobError({ code: "bad", message: "nope" })),
      ),
    );
    expect(Exit.isFailure(exit)).toBe(true);
  });

  it("records into an active recorder service and no-ops without one", async () => {
    const { calls, writer } = fakeWriter();
    const batch = createActivityLogBatch(env, { writer });
    const recorder = batch.recorder({ traceId: "trace-string-123" });
    await Effect.runPromise(
      recordActivityLog({
        orgId: "00000000-0000-4000-8000-000000000001",
        category: "publishing",
        action: "distribution.publish",
        status: "succeeded",
      }),
    );
    await Effect.runPromise(
      Effect.provideService(
        recordActivityLog({
          orgId: "00000000-0000-4000-8000-000000000001",
          category: "publishing",
          action: "distribution.publish",
          status: "succeeded",
        }),
        ActivityLogRecorderService,
        recorder,
      ),
    );
    await batch.flush();
    expect(calls).toHaveLength(1);
    expect(calls[0]).toHaveLength(1);
    expect(calls[0]?.[0]).toMatchObject({
      action: "distribution.publish",
      traceId: "trace-string-123",
    });
  });
});
