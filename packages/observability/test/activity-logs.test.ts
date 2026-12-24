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
  readonly failedWrites: { sql: string; values: readonly unknown[] | undefined }[] = [];
  failure: Error | undefined;
  failWhen: ((values: readonly unknown[] | undefined) => boolean) | undefined;

  readonly client: ActivityLogClient = {
    query: <Row>(sql: string, values?: readonly unknown[]) => {
      const failure =
        this.failure ??
        (this.failWhen?.(values)
          ? Object.assign(new Error("injected query failure"), { code: "23514" })
          : undefined);
      if (failure) {
        this.failedWrites.push({ sql, values });
        return Effect.fail(failure);
      }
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

function hasLoneSurrogate(value: string): boolean {
  return /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(value);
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

  it("normalizes undefined holes and sparse arrays in details", () => {
    const sparse: ActivityLogDetailValue[] = [];
    sparse.length = 3;
    sparse[1] = "middle";
    const list: ActivityLogDetailValue[] = [undefined as never, "ok"];

    const sanitized = sanitizeActivityLogInput({
      ...baseEntry,
      details: { list, sparse },
    });

    expect(sanitized.details).toEqual({
      list: [null, "ok"],
      sparse: [null, "middle", null],
    });
  });

  it("redacts control-character keys and never overwrites a redacted duplicate", () => {
    const forward: ActivityLogDetails = {
      "pass\u0001word": "hunter2-secret",
      password: "other-secret",
      "to\u0000ken": "tok-secret",
    };
    const reverse: ActivityLogDetails = {
      password: "first-secret",
      "pass\u0001word": "second-secret",
    };

    const sanitized = sanitizeActivityLogInput({
      ...baseEntry,
      details: { forward, reverse },
    });

    expect(sanitized.details.forward).toEqual({
      password: "[REDACTED]",
      token: "[REDACTED]",
    });
    expect(sanitized.details.reverse).toEqual({ password: "[REDACTED]" });
    const serialized = JSON.stringify(sanitized.details);
    for (const secret of [
      "hunter2-secret",
      "other-secret",
      "tok-secret",
      "first-secret",
      "second-secret",
    ]) {
      expect(serialized).not.toContain(secret);
    }
  });

  it("replaces lone surrogates and never splits surrogate pairs when truncating", () => {
    const lone = "\u{1F600}".slice(0, 1);
    const longKey = `${"k".repeat(126)}\u{1F600}tail`;
    const sanitized = sanitizeActivityLogInput({
      ...baseEntry,
      traceId: `trace-${lone}-12345678`,
      summary: `summary ${lone}`,
      details: { [longKey]: `value ${lone} suffix`, note: `emoji ${lone}` },
    });

    const keys = Object.keys(sanitized.details);
    const truncatedKey = keys.find((key) => key.startsWith("k".repeat(126)));
    expect(truncatedKey).toBe(`${"k".repeat(126)}…`);
    expect(sanitized.details.note).toBe("emoji \uFFFD");
    expect(sanitized.summary).toBe("summary \uFFFD");
    expect(sanitized.traceId).toContain("\uFFFD");
    for (const value of [sanitized.traceId, sanitized.summary ?? "", ...keys]) {
      expect(hasLoneSurrogate(value)).toBe(false);
    }
    expect(JSON.stringify(sanitized)).not.toMatch(/\\ud[89ab][0-9a-f]{2}/i);
  });

  it("bounds shared-reference DAG expansion with the node budget", () => {
    let reads = 0;
    const leaf: ActivityLogDetails = {};
    Object.defineProperties(leaf, {
      a: {
        enumerable: true,
        get() {
          reads += 1;
          return "x".repeat(200);
        },
      },
      b: {
        enumerable: true,
        get() {
          reads += 1;
          return "y".repeat(200);
        },
      },
    });
    let shared: ActivityLogDetails = leaf;
    for (let depth = 0; depth < 4; depth += 1) {
      const child: ActivityLogDetailValue = shared;
      const next: { [key: string]: ActivityLogDetailValue } = {};
      for (let index = 0; index < 20; index += 1) {
        next[`k${index}`] = child;
      }
      shared = next;
    }
    const sanitized = sanitizeActivityLogInput({
      ...baseEntry,
      details: shared,
    });

    expect(reads).toBeGreaterThan(0);
    expect(reads).toBeLessThanOrEqual(256);
    expect(activityLogDetailsBytes(sanitized.details)).toBeLessThanOrEqual(2048);
    expect(JSON.stringify(sanitized.details).length).toBeLessThanOrEqual(2048);
    expect(Object.keys(sanitized.details)).toContain("…");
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

  it("keeps valid siblings when one entry is invalid", async () => {
    const lines = vi.spyOn(console, "error");
    const { fake, writer } = setupWriter();
    const validAfter = { ...baseEntry, traceId: "trace-after" };

    await expect(
      writer.writeBatch([baseEntry, { ...baseEntry, category: "invalid" as never }, validAfter]),
    ).resolves.toBeUndefined();

    expect(fake.writes).toHaveLength(1);
    expect(fake.writes[0]?.values?.[2]).toEqual([baseEntry.traceId, validAfter.traceId]);
    expect(loggedLines(lines)).toHaveLength(1);
  });

  it("falls back to per-row writes after a failed chunk and continues with later chunks", async () => {
    const lines = vi.spyOn(console, "error");
    const { fake, writer } = setupWriter();
    const poisonTrace = "trace-00000000";
    fake.failWhen = (values) => {
      const traces = values?.[2];
      return Array.isArray(traces) && traces[0] === poisonTrace;
    };
    const entries: ActivityLogInput[] = Array.from({ length: 150 }, (_, index) => ({
      ...baseEntry,
      traceId: `trace-${String(index).padStart(8, "0")}`,
    }));

    await writer.writeBatch(entries);

    expect(fake.failedWrites).toHaveLength(2);
    expect(fake.writes).toHaveLength(100);
    const writtenTraces = fake.writes.flatMap((write) =>
      Array.isArray(write.values?.[2]) ? (write.values[2] as string[]) : [],
    );
    expect(writtenTraces).toHaveLength(149);
    expect(writtenTraces).not.toContain(poisonTrace);
    expect(loggedLines(lines)).toHaveLength(1);
  });
});

describe("createActivityLogWriter failure handling", () => {
  function failingOnce(cause: unknown) {
    let calls = 0;
    const writer = createActivityLogWriter({
      env: { ENVIRONMENT: "test" },
      service: "api",
      runTransaction: async (operation) => {
        calls += 1;
        if (calls === 1) throw cause;
        return Effect.runPromise(operation(new FakeClient().client));
      },
    });
    return { writer, calls: () => calls };
  }

  it.each([
    ["a lost acknowledgement", new Error("Connection terminated unexpectedly")],
    ["an unknown statement outcome", Object.assign(new Error("unknown"), { code: "40003" })],
    ["a connection failure", Object.assign(new Error("gone"), { code: "08006" })],
  ])("never rewrites a chunk after %s", async (_label, cause) => {
    vi.spyOn(console, "error");
    const failing = failingOnce(cause);

    await failing.writer.writeBatch([baseEntry, { ...baseEntry, traceId: "trace-second" }]);

    expect(failing.calls()).toBe(1);
  });

  it.each(["22001", "23503", "40001", "40P01"])(
    "isolates rows after a proven rollback with SQLSTATE %s",
    async (code) => {
      const failing = failingOnce(new Error("wrapped", { cause: { code } }));

      await failing.writer.writeBatch([baseEntry, { ...baseEntry, traceId: "trace-second" }]);

      expect(failing.calls()).toBe(3);
    },
  );
});

describe("activity log details edge cases", () => {
  it.each([
    [0, 1],
    [-12.5, 5],
    [1e-7, 9],
    [-1.5e-7, 11],
    [1e21, 22],
    [1.25e22, 23],
    [1e300, 301],
  ])("measures %s the way jsonb prints it", (value, bytes) => {
    expect(activityLogDetailsBytes(value)).toBe(bytes);
  });

  it("stores a __proto__ key as ordinary data", () => {
    const details = Object.fromEntries<ActivityLogDetailValue>([["__proto__", { a: 1 }]]);

    const sanitized = sanitizeActivityLogInput({ ...baseEntry, details });

    expect(JSON.stringify(sanitized.details)).toBe('{"__proto__":{"a":1}}');
  });

  it("strips Unicode line separators the database treats as control characters", () => {
    const sanitized = sanitizeActivityLogInput({ ...baseEntry, errorMessage: "a\u2028b\u2029c" });

    expect(sanitized.errorMessage).toBe("a b c");
  });

  it("never shares a generated trace id between entries that had none", () => {
    const first = sanitizeActivityLogInput({ ...baseEntry, traceId: "" });
    const second = sanitizeActivityLogInput({ ...baseEntry, traceId: " " });

    expect(first.traceId).not.toBe(second.traceId);
    expect(first.traceId.length).toBeGreaterThanOrEqual(8);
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

  it("enforces maxPending when every queued entry is protected", async () => {
    const warnings = vi.spyOn(console, "warn");
    const { batches, buffer } = bufferFor(2);
    const failed = entry(1, { category: "publishing", status: "failed" });
    const publishing = entry(2, { category: "publishing", status: "succeeded" });
    const anotherFailed = entry(3, { category: "queue", status: "failed" });
    buffer.enqueue(failed);
    buffer.enqueue(publishing);
    buffer.enqueue(anotherFailed);
    buffer.enqueue(entry(4, { category: "media", status: "succeeded" }));
    await buffer.flush();

    expect(batches).toEqual([[publishing, anotherFailed]]);
    expect(warnings).toHaveBeenCalled();
  });

  it("hard-caps a protected backlog at maxPending", async () => {
    const warnings = vi.spyOn(console, "warn");
    const { batches, buffer } = bufferFor(10);
    for (let index = 1; index <= 50; index += 1) {
      buffer.enqueue(entry(index, { category: "publishing", status: "failed" }));
    }
    await buffer.flush();

    expect(batches).toHaveLength(1);
    expect(batches[0]).toHaveLength(10);
    expect(batches[0]?.[0]).toEqual(entry(41, { category: "publishing", status: "failed" }));
    expect(batches[0]?.[9]).toEqual(entry(50, { category: "publishing", status: "failed" }));
    expect(warnings).toHaveBeenCalledTimes(40);
  });

  it("restores entries when the writer rejects and retries them on the next flush", async () => {
    const attempts: ActivityLogInput[][] = [];
    let rejectNext = true;
    const writer: ActivityLogWriter = {
      writeBatch: async (entries) => {
        attempts.push([...entries]);
        if (rejectNext) {
          rejectNext = false;
          throw new Error("db down");
        }
      },
    };
    const buffer = createActivityLogBuffer({ writer, maxPending: 10 });
    const rows = Array.from({ length: 5 }, (_, index) =>
      entry(index + 1, { category: "publishing", status: "failed" }),
    );
    for (const row of rows) buffer.enqueue(row);

    await expect(buffer.flush()).rejects.toThrow("db down");
    await buffer.flush();
    await buffer.flush();

    expect(attempts).toEqual([rows, rows]);
  });

  it("keeps restored entries capped with newer protected entries after rejection", async () => {
    const warnings = vi.spyOn(console, "warn");
    const attempts: ActivityLogInput[][] = [];
    let rejectNext = true;
    const writer: ActivityLogWriter = {
      writeBatch: async (entries) => {
        attempts.push([...entries]);
        if (rejectNext) {
          rejectNext = false;
          throw new Error("db down");
        }
      },
    };
    const buffer = createActivityLogBuffer({ writer, maxPending: 3 });
    const rows = [1, 2, 3].map((index) =>
      entry(index, { category: "publishing", status: "failed" }),
    );
    for (const row of rows) buffer.enqueue(row);
    await expect(buffer.flush()).rejects.toThrow("db down");

    const newer = [4, 5].map((index) => entry(index, { category: "queue", status: "failed" }));
    for (const row of newer) buffer.enqueue(row);
    await buffer.flush();

    expect(attempts).toHaveLength(2);
    expect(attempts[1]).toEqual([rows[2], ...newer]);
    expect(warnings).toHaveBeenCalledTimes(2);
  });
});
