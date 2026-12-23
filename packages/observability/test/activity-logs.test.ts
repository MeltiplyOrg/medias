import { Effect } from "effect";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import {
  ACTIVITY_LOG_CATEGORIES,
  ACTIVITY_LOG_SERVICES,
  ACTIVITY_LOG_SOURCES,
  ACTIVITY_LOG_STATUSES,
  activityLogDetailsBytes,
  sanitizeActivityLogInput,
  type ActivityLogDetails,
  type ActivityLogDetailValue,
  type ActivityLogInput,
} from "../src/activity-logs";
import {
  createActivityLogBuffer,
  createActivityLogWriter,
  type ActivityLogClient,
  type ActivityLogWriter,
} from "../src/activity-log-writer";

const orgId = "20000000-0000-4000-8000-000000000001";
const brandProfileId = "a0000000-0000-4000-8000-000000000001";
const platformAccountId = "50000000-0000-4000-8000-000000000001";
const userId = "10000000-0000-4000-8000-000000000001";

interface MutableDetails {
  [key: string]: ActivityLogDetailValue | undefined;
}

const baseEntry: ActivityLogInput = {
  orgId,
  traceId: "trace-12345678",
  category: "publishing",
  action: "distribution.publish",
  status: "succeeded",
  source: "automation",
  service: "automation",
};

class FakeClient {
  readonly writes: { sql: string; values: readonly unknown[] | undefined }[] = [];
  failure: Error | undefined;

  readonly client: ActivityLogClient = {
    query: <Row>(sql: string, values?: readonly unknown[]) => {
      const failure = this.failure;
      if (failure) return Effect.fail(failure);
      this.writes.push({ sql, values });
      const rows: Row[] = [];
      return Effect.succeed({ rows });
    },
  };
}

function setupWriter(service: "api" | "automation" = "api") {
  const fake = new FakeClient();
  const writer = createActivityLogWriter({
    env: { ENVIRONMENT: "test", VERSION: "1.0.0-test" },
    runTransaction: (operation) => Effect.runPromise(operation(fake.client)),
    service,
  });
  return { fake, writer };
}

function loggedLines(spy: {
  readonly mock: { readonly calls: readonly (readonly unknown[])[] };
}): string[] {
  return spy.mock.calls.map(([line]) => String(line));
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("activity log constants", () => {
  it("exposes the schema enums", () => {
    expect(ACTIVITY_LOG_CATEGORIES).toContain("publishing");
    expect(ACTIVITY_LOG_STATUSES).toContain("failed");
    expect(ACTIVITY_LOG_SOURCES).toContain("api_key");
    expect(ACTIVITY_LOG_SERVICES).toContain("workflow");
  });
});

describe("sanitizeActivityLogInput", () => {
  it("normalizes a complete entry", () => {
    const sanitized = sanitizeActivityLogInput({
      ...baseEntry,
      occurredAt: new Date("2026-01-02T03:04:05.000Z"),
      traceId: " trace-12345678 ",
      requestId: "req-1",
      spanId: "span-1",
      parentSpanId: "span-0",
      httpMethod: "POST",
      httpStatus: 201,
      route: "/api/v1/posts/:postId",
      platform: "youtube",
      brandProfileId,
      platformAccountId,
      apiKeyId: "60000000-0000-4000-8000-000000000001",
      actorUserId: userId,
      postId: "48000000-0000-4000-8000-000000000001",
      distributionId: "49000000-0000-4000-8000-000000000001",
      assetId: "40000000-0000-4000-8000-000000000001",
      durationMs: 42.9,
      attempt: 2,
      errorCode: "rate_limited",
      errorMessage: "try later",
      retryable: true,
      summary: "Published distribution",
      details: { platform: "youtube", duration: 42 },
    });

    expect(sanitized).toEqual({
      orgId,
      occurredAt: "2026-01-02T03:04:05.000Z",
      traceId: "trace-12345678",
      requestId: "req-1",
      spanId: "span-1",
      parentSpanId: "span-0",
      category: "publishing",
      action: "distribution.publish",
      status: "succeeded",
      source: "automation",
      service: "automation",
      httpMethod: "POST",
      httpStatus: 201,
      route: "/api/v1/posts/:postId",
      platform: "youtube",
      brandProfileId,
      platformAccountId,
      apiKeyId: "60000000-0000-4000-8000-000000000001",
      actorUserId: userId,
      postId: "48000000-0000-4000-8000-000000000001",
      distributionId: "49000000-0000-4000-8000-000000000001",
      assetId: "40000000-0000-4000-8000-000000000001",
      durationMs: 42,
      attempt: 2,
      errorCode: "rate_limited",
      errorMessage: "try later",
      retryable: true,
      summary: "Published distribution",
      details: { platform: "youtube", duration: 42 },
    });
  });

  it("fills safe defaults for missing and invalid optional fields", () => {
    expect(
      sanitizeActivityLogInput(
        {
          orgId,
          traceId: "a",
          category: "api_request",
          action: "   ",
          status: "succeeded",
          source: "web",
          httpStatus: 99,
          durationMs: -5,
          attempt: 0,
          requestId: "",
          spanId: "\t",
          brandProfileId: "not-a-uuid",
          postId: "also-bad",
          route: "/ok\u0000path",
          occurredAt: "not-a-date",
          details: undefined,
        },
        { service: "api" },
      ),
    ).toMatchObject({
      occurredAt: null,
      traceId: "a0000000",
      requestId: null,
      spanId: null,
      service: "api",
      action: "unknown",
      httpStatus: null,
      route: "/ok path",
      brandProfileId: null,
      postId: null,
      durationMs: 0,
      attempt: 1,
      details: {},
    });
  });

  it.each([
    ["bad category", { ...baseEntry, category: "other" as never }],
    ["missing service", { ...baseEntry, service: undefined }],
    ["bad org id", { ...baseEntry, orgId: "bad" }],
    ["bad source", { ...baseEntry, source: "cli" as never }],
    ["bad http method", { ...baseEntry, httpMethod: "TRACE" as never }],
    ["bad platform", { ...baseEntry, platform: "x" as never }],
  ])("rejects %s", (_name, entry) => {
    expect(() => sanitizeActivityLogInput(entry)).toThrow(TypeError);
  });

  it("redacts credentials, cookies, tokens, and signed URL queries", () => {
    const sanitized = sanitizeActivityLogInput({
      ...baseEntry,
      summary: "failed with Bearer super-secret-token",
      errorMessage: "https://api.example.test/path?X-Amz-Signature=abc&token=xyz",
      errorCode: "auth_failed",
      details: {
        authorization: "Bearer secret",
        access_token: "token-value",
        cookie: "session=secret",
        password: "hunter2",
        email: "person@example.test",
        nested: {
          signedUrl: "hidden",
          note: "callback https://cdn.example.test/a.jpg?Signature=abc",
          headers: "sent Bearer nested-token",
        },
        list: ["https://cdn.example.test/b.jpg?token=abc", '{"client_secret": "shh"}', 7],
      },
    });

    expect(sanitized.summary).toBe("failed with Bearer [REDACTED]");
    expect(sanitized.errorMessage).toBe("https://api.example.test/path?[REDACTED]");
    expect(sanitized.details).toEqual({
      authorization: "[REDACTED]",
      access_token: "[REDACTED]",
      cookie: "[REDACTED]",
      password: "[REDACTED]",
      email: "[REDACTED]",
      nested: {
        signedUrl: "[REDACTED]",
        note: "callback https://cdn.example.test/a.jpg?[REDACTED]",
        headers: "sent Bearer [REDACTED]",
      },
      list: ["https://cdn.example.test/b.jpg?[REDACTED]", '{"client_secret=[REDACTED]}', 7],
    });
    expect(JSON.stringify(sanitized.details)).not.toContain("Bearer secret");
    expect(JSON.stringify(sanitized.details)).not.toContain("token-value");
    expect(JSON.stringify(sanitized.details)).not.toContain("session=secret");
    expect(JSON.stringify(sanitized.details)).not.toContain("hunter2");
    expect(JSON.stringify(sanitized.details)).not.toContain("person@example.test");
    expect(JSON.stringify(sanitized.details)).not.toContain("shh");
    expect(JSON.stringify(sanitized.details)).not.toContain("Signature=abc");
  });

  it("bounds every text field to its database limit", () => {
    const sanitized = sanitizeActivityLogInput({
      ...baseEntry,
      traceId: `trace-${"a".repeat(300)}`,
      requestId: "r".repeat(300),
      spanId: "s".repeat(100),
      parentSpanId: "p".repeat(100),
      action: "a".repeat(200),
      route: "r".repeat(300),
      errorCode: "e".repeat(200),
      errorMessage: "m".repeat(900),
      summary: "s".repeat(400),
    });

    expect(sanitized.traceId).toHaveLength(128);
    expect(sanitized.requestId).toHaveLength(128);
    expect(sanitized.spanId).toHaveLength(64);
    expect(sanitized.parentSpanId).toHaveLength(64);
    expect(sanitized.action).toHaveLength(100);
    expect(sanitized.route).toHaveLength(160);
    expect(sanitized.errorCode).toHaveLength(96);
    expect(sanitized.errorMessage).toHaveLength(512);
    expect(sanitized.summary).toHaveLength(240);
    for (const value of [
      sanitized.traceId,
      sanitized.requestId,
      sanitized.spanId,
      sanitized.parentSpanId,
      sanitized.action,
      sanitized.route,
      sanitized.errorCode,
      sanitized.errorMessage,
      sanitized.summary,
    ]) {
      expect(value).not.toMatch(/[\u0000-\u001f\u007f-\u009f]/);
    }
    expect(sanitized.traceId).not.toMatch(/\s/);
  });

  it("caps oversized details deterministically under the 2 KiB jsonb limit", () => {
    const details: MutableDetails = {};
    for (let index = 0; index < 40; index += 1) {
      details[`key_${index}`] = `value-${index}-${"x".repeat(120)}`;
    }
    details.big = "z".repeat(10_000);
    details.authorization = "Bearer secret-token";

    const first = sanitizeActivityLogInput({ ...baseEntry, details });
    const second = sanitizeActivityLogInput({ ...baseEntry, details });

    expect(first.details).toEqual(second.details);
    expect(activityLogDetailsBytes(first.details)).toBeLessThanOrEqual(2048);
    expect(JSON.stringify(first.details).length).toBeLessThanOrEqual(2048);
    expect(first.details["…"]).toBe("details truncated");
    expect(first.details.authorization).toBeUndefined();
  });

  it("keeps a near-limit details payload intact", () => {
    const details = { preview: "x".repeat(1800) };

    const sanitized = sanitizeActivityLogInput({ ...baseEntry, details });

    expect(sanitized.details).toEqual(details);
    expect(activityLogDetailsBytes(sanitized.details)).toBeLessThanOrEqual(2048);
  });

  it("bounds detail depth, entries, arrays, cycles, and invalid values", () => {
    const cyclic: MutableDetails = { ok: true };
    cyclic.self = cyclic;
    const wide: MutableDetails = {};
    for (let index = 0; index < 60; index += 1) wide[`k${index}`] = index;
    const deep: ActivityLogDetails = {
      a: { b: { c: { d: { e: { f: { g: { h: "deep" } } } } } } },
    };

    const sanitized = sanitizeActivityLogInput({
      ...baseEntry,
      details: {
        cyclic,
        wide,
        list: Array.from({ length: 60 }, (_, index) => index),
        deep,
        badNumber: Number.NaN,
        nul: "a\u0000b",
      },
    });

    expect(sanitized.details.cyclic).toEqual({ ok: true, self: "[Circular]" });
    expect(Object.keys(sanitized.details.wide as ActivityLogDetails)).toHaveLength(51);
    expect((sanitized.details.list as readonly unknown[])[50]).toBe("[+10 items]");
    expect(sanitized.details.badNumber).toBeNull();
    expect(sanitized.details.nul).toBe("ab");
    expect(activityLogDetailsBytes(sanitized.details)).toBeLessThanOrEqual(2048);
  });
});

describe("createActivityLogWriter", () => {
  it("does nothing for an empty batch", async () => {
    const { fake, writer } = setupWriter();

    await writer.writeBatch([]);

    expect(fake.writes).toEqual([]);
  });

  it("writes 50 entries in one single-CTE round trip", async () => {
    const { fake, writer } = setupWriter("automation");
    const entries: ActivityLogInput[] = Array.from({ length: 50 }, (_, index) => ({
      ...baseEntry,
      traceId: `trace-${String(index).padStart(8, "0")}`,
      occurredAt: "2026-01-02T03:04:05.000Z",
      durationMs: index,
      details: { index },
    }));

    await writer.writeBatch(entries);

    expect(fake.writes).toHaveLength(1);
    const write = fake.writes[0];
    expect(write?.sql).toContain("UNNEST(");
    expect(write?.sql).toContain("INSERT INTO activity_logs");
    expect(write?.sql).toContain("INSERT INTO activity_log_rollups_hourly");
    expect(write?.values).toHaveLength(29);
    expect(write?.values?.[0]).toEqual(Array(50).fill(orgId));
    expect(write?.values?.[2]).toHaveLength(50);
    expect(write?.values?.[10]).toEqual(Array(50).fill("automation"));
    expect(write?.values?.[28]).toEqual(expect.arrayContaining(['{"index":0}', '{"index":49}']));
    expect(write?.values?.[28]).toHaveLength(50);
  });

  it("stamps the configured service when an entry omits it", async () => {
    const { fake, writer } = setupWriter("automation");

    await writer.writeBatch([{ ...baseEntry, service: undefined }]);

    expect(fake.writes[0]?.values?.[10]).toEqual(["automation"]);
  });

  it("chunks batches over 100 rows", async () => {
    const { fake, writer } = setupWriter();
    const entries = Array.from({ length: 250 }, (_, index) => ({
      ...baseEntry,
      traceId: `trace-${String(index).padStart(8, "0")}`,
    }));

    await writer.writeBatch(entries);

    expect(fake.writes).toHaveLength(3);
    expect(
      fake.writes.map((write) => {
        const orgIds = write.values?.[0];
        return Array.isArray(orgIds) ? orgIds.length : 0;
      }),
    ).toEqual([100, 100, 50]);
  });

  it("isolates database failures and logs one sanitized error", async () => {
    const spy = vi.spyOn(console, "error");
    const { fake, writer } = setupWriter("api");
    fake.failure = new Error("db unavailable for token=secret-value");

    await expect(writer.writeBatch([baseEntry])).resolves.toBeUndefined();

    const lines = loggedLines(spy);
    expect(lines).toHaveLength(1);
    const line = lines[0] ?? "";
    expect(line).toContain('"environment":"test"');
    expect(line).toContain('"service":"api"');
    expect(line).toContain('"trace_id":"activity-logs"');
    expect(line).toContain('"version":"1.0.0-test"');
    expect(line).toContain('"error_code":"activity_log_write_failed"');
    expect(line).toContain('"event":"activity_log_write_failed"');
    expect(line).toContain('"outcome":"internal_error"');
    expect(line).toContain('"retry_class":"none"');
    expect(line).toContain('"message":"db unavailable for token=[REDACTED]"');
    expect(line).not.toContain("secret-value");
  });

  it("isolates invalid entries without throwing", async () => {
    const lines = vi.spyOn(console, "error");
    const { fake, writer } = setupWriter();

    await expect(
      writer.writeBatch([{ ...baseEntry, category: "invalid" as never }]),
    ).resolves.toBeUndefined();

    expect(fake.writes).toEqual([]);
    expect(loggedLines(lines)).toHaveLength(1);
  });

  it("stops after the first failed chunk and logs once", async () => {
    const lines = vi.spyOn(console, "error");
    const { fake, writer } = setupWriter();
    fake.failure = new Error("down");
    const entries = Array.from({ length: 150 }, (_, index) => ({
      ...baseEntry,
      traceId: `trace-${String(index).padStart(8, "0")}`,
    }));

    await writer.writeBatch(entries);

    expect(fake.writes).toEqual([]);
    expect(loggedLines(lines)).toHaveLength(1);
  });
});

describe("createActivityLogBuffer", () => {
  function bufferFor(maxPending: number) {
    const batches: ActivityLogInput[][] = [];
    const writer: ActivityLogWriter = {
      writeBatch: async (entries) => {
        batches.push([...entries]);
      },
    };
    return { batches, buffer: createActivityLogBuffer({ writer, maxPending }) };
  }

  function entry(index: number, overrides: Partial<ActivityLogInput> = {}): ActivityLogInput {
    return {
      ...baseEntry,
      traceId: `trace-${String(index).padStart(8, "0")}`,
      ...overrides,
    };
  }

  it.each([0, -1, 1.5])("rejects maxPending %s", (maxPending) => {
    expect(() =>
      createActivityLogBuffer({ writer: { writeBatch: async () => undefined }, maxPending }),
    ).toThrow(RangeError);
  });

  it("flushes queued entries in order", async () => {
    const { batches, buffer } = bufferFor(4);
    buffer.enqueue(entry(1));
    buffer.enqueue(entry(2));
    buffer.enqueue(entry(3));

    await buffer.flush();
    await buffer.flush();

    expect(batches).toEqual([[entry(1), entry(2), entry(3)]]);
  });

  it("evicts non-error api_request entries first when full", async () => {
    const { batches, buffer } = bufferFor(3);
    const apiSuccess = entry(1, { category: "api_request", status: "succeeded" });
    const publishing = entry(2, { category: "publishing", status: "succeeded" });
    const failed = entry(3, { category: "api_request", status: "failed" });
    const incoming = entry(4, { category: "publishing", status: "failed" });
    buffer.enqueue(apiSuccess);
    buffer.enqueue(publishing);
    buffer.enqueue(failed);

    buffer.enqueue(incoming);
    await buffer.flush();

    expect(batches).toEqual([[publishing, failed, incoming]]);
  });

  it("falls back to any non-protected entry", async () => {
    const { batches, buffer } = bufferFor(2);
    const media = entry(1, { category: "media", status: "succeeded" });
    const channel = entry(2, { category: "channel", status: "succeeded" });
    buffer.enqueue(media);
    buffer.enqueue(channel);

    buffer.enqueue(entry(3, { category: "publishing", status: "succeeded" }));
    await buffer.flush();

    expect(batches).toEqual([[channel, entry(3, { category: "publishing", status: "succeeded" })]]);
  });

  it("never drops failed or publishing entries", async () => {
    const { batches, buffer } = bufferFor(2);
    const failed = entry(1, { category: "publishing", status: "failed" });
    const publishing = entry(2, { category: "publishing", status: "succeeded" });
    const anotherFailed = entry(3, { category: "queue", status: "failed" });
    buffer.enqueue(failed);
    buffer.enqueue(publishing);

    buffer.enqueue(anotherFailed);
    buffer.enqueue(entry(4, { category: "media", status: "succeeded" }));
    await buffer.flush();

    expect(batches).toEqual([[failed, publishing, anotherFailed]]);
  });
});
